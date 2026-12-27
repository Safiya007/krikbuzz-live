import 'dotenv/config';
import crypto from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import express from 'express';
import { z } from 'zod';
import { createServer as createViteServer } from 'vite';
import { PersistentStore, toPublicUser } from './server/db.ts';
import {
  buildNextBall,
  computeScorecard,
  scorePrediction,
  type SimulateBallOverride,
} from './server/cricket.ts';
import {
  hashPassword,
  verifyPassword,
  signToken,
  requireAuth,
  requireAdmin,
  type AuthenticatedRequest,
} from './server/auth.ts';
import {
  askTheMatch,
  generateBallCommentary,
  generateInningsSummary,
  moderateChatMessage,
} from './server/ai.ts';
import { MatchWebSocketHub } from './server/hub.ts';
import { buildProjectZipBuffer } from './server/exporter.ts';
import type { MatchListItem, PredictionBucket } from './src/shared/types.ts';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production' || fs.existsSync(path.resolve(process.cwd(), 'dist/index.html'));

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));

// Minimal secure response headers
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

const store = new PersistentStore();
const httpServer = http.createServer(app);
const wsHub = new MatchWebSocketHub(httpServer, store);

// Sliding-window chat rate limiter: max 5 messages per 10 seconds per user
const chatRateMap = new Map<string, number[]>();
const CHAT_WINDOW_MS = 10_000;
const CHAT_MAX_MSGS = 5;

function checkChatRateLimit(userId: string): { allowed: boolean; retryAfterMs: number } {
  const now = Date.now();
  const timestamps = (chatRateMap.get(userId) ?? []).filter((ts) => now - ts < CHAT_WINDOW_MS);
  if (timestamps.length >= CHAT_MAX_MSGS) {
    const oldest = timestamps[0];
    return { allowed: false, retryAfterMs: Math.max(250, CHAT_WINDOW_MS - (now - oldest)) };
  }
  timestamps.push(now);
  chatRateMap.set(userId, timestamps);
  return { allowed: true, retryAfterMs: 0 };
}

// Track simulator timers per match
const simulatorTimers = new Map<string, NodeJS.Timeout>();
const restartTimers = new Map<string, NodeJS.Timeout>();

function scoreCompletedOverPredictions(matchId: string, innings: 1 | 2, completedOver: number): void {
  const allBalls = store.getBalls(matchId);
  const overBalls = allBalls.filter((b) => b.innings === innings && b.over === completedOver);
  const actualRuns = overBalls.reduce((sum, b) => sum + b.totalRuns, 0);
  const pending = store
    .getPredictions(matchId)
    .filter((p) => p.status === 'pending' && p.innings === innings && p.over === completedOver);

  if (pending.length === 0) return;

  const scoredItems: Array<{
    userId: string;
    userName: string;
    innings: 1 | 2;
    over: number;
    bucket: PredictionBucket;
    actualRuns: number;
    actualBucket: PredictionBucket;
    pointsAwarded: number;
  }> = [];

  for (const p of pending) {
    const result = scorePrediction(p.bucket, actualRuns);
    p.status = 'scored';
    p.actualRuns = actualRuns;
    p.actualBucket = result.actualBucket;
    p.pointsAwarded = result.points;
    p.scoredAt = new Date().toISOString();
    scoredItems.push({
      userId: p.userId,
      userName: p.userName,
      innings,
      over: completedOver,
      bucket: p.bucket,
      actualRuns,
      actualBucket: result.actualBucket,
      pointsAwarded: result.points,
    });
  }

  store.scheduleSave();
  const leaderboard = store.getLeaderboard(matchId);
  wsHub.broadcast(matchId, {
    type: 'prediction_scored',
    innings,
    over: completedOver,
    actualRuns,
    items: scoredItems,
  });
  wsHub.broadcast(matchId, {
    type: 'leaderboard',
    leaderboard,
  });
}

function emitNextBall(matchId: string, override?: SimulateBallOverride) {
  const match = store.getMatch(matchId);
  if (!match) return null;

  // If match is completed on manual bowl or tick, seamlessly loop demo match into a fresh game
  if (match.status === 'completed') {
    store.resetMatch(matchId);
    wsHub.resetClientCursors(matchId);
    wsHub.broadcast(matchId, {
      type: 'match_reset',
      matchId,
      scorecard: computeScorecard(match, []),
    });
  }

  const existingBalls = store.getBalls(matchId);
  const { ball, inningsJustEnded, matchCompleted } = buildNextBall(match, existingBalls, override);
  store.addBall(matchId, ball);

  if (inningsJustEnded === 1) {
    match.status = 'innings_break';
    // Brief innings break flag; transitions straight into 2nd innings on the next delivery
    setTimeout(() => {
      const m = store.getMatch(matchId);
      if (m && m.status === 'innings_break') {
        m.status = 'live';
        store.scheduleSave();
      }
    }, Math.max(2500, match.simulatorIntervalMs));
  } else if (matchCompleted) {
    match.status = 'completed';
    if (matchId === 'demo' && match.simulatorRunning) {
      const existingRestart = restartTimers.get(matchId);
      if (existingRestart) clearTimeout(existingRestart);
      restartTimers.set(
        matchId,
        setTimeout(() => {
          const m = store.getMatch(matchId);
          if (!m || !m.simulatorRunning) return;
          store.resetMatch(matchId);
          wsHub.resetClientCursors(matchId);
          wsHub.broadcast(matchId, {
            type: 'match_reset',
            matchId,
            scorecard: computeScorecard(m, []),
          });
        }, 7000)
      );
    }
  } else {
    match.status = 'live';
  }

  // Score predictions immediately when an over finishes or innings ends during an over
  if ((ball.isLegal && ball.ballInOver === 6) || inningsJustEnded !== null) {
    scoreCompletedOverPredictions(matchId, ball.innings, ball.over);
  }

  const updatedBalls = store.getBalls(matchId);
  const scorecard = computeScorecard(match, updatedBalls);

  // Immediately fan out the ball & scorecard (sub-second, NEVER waits for Gemini!)
  wsHub.broadcastBall(matchId, ball);
  wsHub.broadcast(matchId, { type: 'scorecard', scorecard });

  // Fire-and-forget async AI one-line commentary update
  generateBallCommentary(ball)
    .then((line) => {
      if (!line) return;
      const updated = store.updateBallCommentary(matchId, ball.seq, line);
      if (updated) {
        wsHub.broadcast(matchId, {
          type: 'commentary',
          seq: ball.seq,
          commentary: line,
        });
      }
    })
    .catch(() => {});

  // Fire-and-forget G2 AI innings summary with 3 highlights when innings ends
  if (inningsJustEnded !== null) {
    generateInningsSummary(inningsJustEnded, match, updatedBalls)
      .then((summary) => {
        store.addInningsSummary(matchId, summary);
        wsHub.broadcast(matchId, {
          type: 'innings_summary',
          summary,
        });
      })
      .catch(() => {});
  }

  return { ball, scorecard };
}

function startSimulator(matchId: string, intervalMs = 3000): void {
  const existing = simulatorTimers.get(matchId);
  if (existing) clearInterval(existing);
  const match = store.getMatch(matchId);
  if (!match) return;
  match.simulatorRunning = true;
  match.simulatorIntervalMs = Math.max(1500, Math.min(10000, intervalMs));
  store.scheduleSave();

  const timer = setInterval(() => {
    const m = store.getMatch(matchId);
    if (!m || !m.simulatorRunning) {
      clearInterval(timer);
      simulatorTimers.delete(matchId);
      return;
    }
    if (m.status === 'completed') return; // waiting for auto-reset timer
    emitNextBall(matchId);
  }, match.simulatorIntervalMs);
  simulatorTimers.set(matchId, timer);
}

function pauseSimulator(matchId: string): void {
  const existing = simulatorTimers.get(matchId);
  if (existing) {
    clearInterval(existing);
    simulatorTimers.delete(matchId);
  }
  const rTimer = restartTimers.get(matchId);
  if (rTimer) {
    clearTimeout(rTimer);
    restartTimers.delete(matchId);
  }
  const match = store.getMatch(matchId);
  if (match) {
    match.simulatorRunning = false;
    store.scheduleSave();
  }
}

// Seed initial 8 balls if demo match is brand new so first load immediately feels alive!
const demoMatch = store.getMatch('demo');
if (demoMatch && store.getBalls('demo').length === 0) {
  for (let i = 0; i < 8; i++) {
    emitNextBall('demo');
  }
}
if (demoMatch && demoMatch.simulatorRunning) {
  startSimulator('demo', demoMatch.simulatorIntervalMs || 3000);
}

// ==================== API ROUTES ====================

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', uptimeSec: Math.floor(process.uptime()), viewers: wsHub.viewerCount('demo') });
});

// Auth schemas
const signupSchema = z.object({
  email: z.string().email().max(160),
  password: z.string().min(6).max(128),
  name: z.string().min(2).max(60),
});

const loginSchema = z.object({
  email: z.string().email().max(160),
  password: z.string().min(1).max(128),
});

function isEnvAdminConfigured(): boolean {
  return Boolean(process.env.ADMIN_PASSWORD && process.env.ADMIN_PASSWORD.trim().length > 0);
}

app.get('/api/auth/admin-status', (_req, res) => {
  res.json({
    envConfigured: isEnvAdminConfigured(),
    claimed: store.hasAdminUser(),
  });
});

app.post('/api/auth/signup', (req, res) => {
  const parsed = signupSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Please provide a valid name (2+ chars), email, and password (6+ chars).' });
  }
  const { email, password, name } = parsed.data;
  if (store.findUserByEmail(email)) {
    return res.status(409).json({ error: 'An account with this email already exists.' });
  }
  const { hash, salt } = hashPassword(password);
  const user = store.createUser({
    id: crypto.randomUUID(),
    email,
    name,
    role: 'fan', // Server enforces 'fan' role on signup
    passwordHash: hash,
    passwordSalt: salt,
  });
  const token = signToken(user);
  return res.status(201).json({ token, user });
});

app.post('/api/auth/claim-admin', (req, res) => {
  if (isEnvAdminConfigured() || store.hasAdminUser()) {
    return res.status(409).json({ error: 'Admin account is already configured.' });
  }
  const parsed = signupSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Please provide a valid name, email, and password (6+ chars).' });
  }
  const { email, password, name } = parsed.data;
  if (store.findUserByEmail(email)) {
    return res.status(409).json({ error: 'Email already registered.' });
  }
  const { hash, salt } = hashPassword(password);
  const user = store.createUser({
    id: crypto.randomUUID(),
    email,
    name,
    role: 'admin',
    passwordHash: hash,
    passwordSalt: salt,
  });
  const token = signToken(user);
  return res.status(201).json({ token, user });
});

app.post('/api/auth/login', (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Please enter a valid email and password.' });
  }
  const { email, password } = parsed.data;
  const normalizedEmail = email.trim().toLowerCase();

  // Check env-configured admin credentials first (always overrides fallback)
  const envAdminPass = process.env.ADMIN_PASSWORD?.trim();
  const envAdminEmail = (process.env.ADMIN_EMAIL || 'admin@krikbuzz.live').trim().toLowerCase();
  if (envAdminPass && normalizedEmail === envAdminEmail) {
    const passBuf = Buffer.from(password);
    const expectedBuf = Buffer.from(envAdminPass);
    if (passBuf.length === expectedBuf.length && crypto.timingSafeEqual(passBuf, expectedBuf)) {
      const adminUser = {
        id: 'env-admin',
        email: envAdminEmail,
        name: 'Match Admin',
        role: 'admin' as const,
        createdAt: new Date().toISOString(),
      };
      return res.json({ token: signToken(adminUser), user: adminUser });
    }
  }

  const dbUser = store.findUserByEmail(normalizedEmail);
  if (!dbUser || !verifyPassword(password, dbUser.passwordSalt, dbUser.passwordHash)) {
    return res.status(401).json({ error: 'Invalid email or password.' });
  }
  const user = toPublicUser(dbUser);
  const token = signToken(user);
  return res.json({ token, user });
});

app.get('/api/auth/me', requireAuth(store), (req: AuthenticatedRequest, res) => {
  return res.json({ user: req.user });
});

// Matches & Balls
app.get('/api/matches', (_req, res) => {
  const matches: MatchListItem[] = store.data.matches.map((m) => {
    const sc = computeScorecard(m, store.getBalls(m.id));
    return {
      ...m,
      scorecard: {
        innings: sc.innings,
        battingTeam: sc.battingTeam,
        battingShort: sc.battingShort,
        bowlingTeam: sc.bowlingTeam,
        bowlingShort: sc.bowlingShort,
        runs: sc.runs,
        wickets: sc.wickets,
        overs: sc.overs,
        runRate: sc.runRate,
        target: sc.target,
        statusText: sc.statusText,
        firstInnings: sc.firstInnings,
        lastBall: sc.lastBall,
      },
    };
  });
  res.json({ matches });
});

app.get('/api/matches/:id', (req, res) => {
  const match = store.getMatch(req.params.id);
  if (!match) return res.status(404).json({ error: 'Match not found.' });
  const balls = store.getBalls(match.id);
  const scorecard = computeScorecard(match, balls);
  res.json({
    match,
    scorecard,
    inningsSummaries: store.getInningsSummaries(match.id),
    viewers: wsHub.viewerCount(match.id),
  });
});

app.get('/api/matches/:id/balls', (req, res) => {
  const match = store.getMatch(req.params.id);
  if (!match) return res.status(404).json({ error: 'Match not found.' });
  const sinceRaw = req.query.since;
  const since = typeof sinceRaw === 'string' && /^\d+$/.test(sinceRaw) ? Number.parseInt(sinceRaw, 10) : 0;
  const balls = store.getBalls(match.id, since).sort((a, b) => a.seq - b.seq);
  res.json({ balls, lastSeq: match.lastSeq });
});

// Predictions
const predictionSchema = z.object({
  innings: z.union([z.literal(1), z.literal(2)]).optional(),
  over: z.number().int().min(1).max(20),
  bucket: z.enum(['0-5', '6-10', '11+']),
});

app.post('/api/matches/:id/predictions', requireAuth(store), (req: AuthenticatedRequest, res) => {
  const match = store.getMatch(String(req.params.id));
  if (!match) return res.status(404).json({ error: 'Match not found.' });
  const parsed = predictionSchema.safeParse({
    ...req.body,
    innings: req.body?.innings !== undefined ? Number(req.body.innings) : undefined,
    over: Number(req.body?.over),
  });
  if (!parsed.success) {
    return res.status(400).json({ error: 'Provide innings (1 or 2), over (1-20), and bucket (0-5, 6-10, or 11+).' });
  }

  const balls = store.getBalls(match.id);
  const scorecard = computeScorecard(match, balls);
  const innings: 1 | 2 = parsed.data.innings ?? scorecard.innings;
  const over = parsed.data.over;
  const bucket = parsed.data.bucket;

  // Enforce lock: once any ball has been bowled in (innings, over) or match passed that innings, predictions lock!
  if (scorecard.innings > innings || match.status === 'completed') {
    return res.status(409).json({ error: `Over ${over} in innings ${innings} is already locked.` });
  }
  const overStarted = balls.some((b) => b.innings === innings && b.over >= over);
  if (overStarted) {
    return res.status(409).json({
      error: `Over ${over} has already started and is locked for predictions.`,
      nextOpenOver: scorecard.nextOpenOver,
    });
  }
  if (over > match.oversLimit) {
    return res.status(400).json({ error: `Over ${over} exceeds the ${match.oversLimit}-over limit.` });
  }

  const user = req.user!;
  const duplicate = store
    .getPredictions(match.id)
    .find((p) => p.userId === user.id && p.innings === innings && p.over === over);
  if (duplicate) {
    return res.status(409).json({
      error: `You already predicted "${duplicate.bucket}" for Innings ${innings}, Over ${over}.`,
    });
  }

  const record = {
    id: crypto.randomUUID(),
    matchId: match.id,
    userId: user.id,
    userName: user.name,
    innings,
    over,
    bucket,
    status: 'pending' as const,
    actualRuns: null,
    actualBucket: null,
    pointsAwarded: 0,
    createdAt: new Date().toISOString(),
    scoredAt: null,
  };
  store.addPrediction(record);

  const leaderboard = store.getLeaderboard(match.id);
  wsHub.broadcast(match.id, { type: 'leaderboard', leaderboard });
  return res.status(201).json({ prediction: record, leaderboard });
});

app.get('/api/matches/:id/predictions/me', requireAuth(store), (req: AuthenticatedRequest, res) => {
  const matchId = String(req.params.id);
  if (!store.getMatch(matchId)) return res.status(404).json({ error: 'Match not found.' });
  const predictions = store
    .getPredictions(matchId)
    .filter((p) => p.userId === req.user!.id)
    .sort((a, b) => b.innings - a.innings || b.over - a.over);
  res.json({ predictions });
});

app.get('/api/matches/:id/leaderboard', (req, res) => {
  const match = store.getMatch(req.params.id);
  if (!match) return res.status(404).json({ error: 'Match not found.' });
  res.json({ leaderboard: store.getLeaderboard(match.id) });
});

// Fan chat
const chatSchema = z.object({
  text: z.string().trim().min(1).max(320),
});

app.get('/api/matches/:id/chat', (req, res) => {
  const match = store.getMatch(req.params.id);
  if (!match) return res.status(404).json({ error: 'Match not found.' });
  res.json({ messages: store.getChatMessages(match.id, 100) });
});

app.post('/api/matches/:id/chat', requireAuth(store), async (req: AuthenticatedRequest, res) => {
  const matchId = String(req.params.id);
  const match = store.getMatch(matchId);
  if (!match) return res.status(404).json({ error: 'Match not found.' });

  const parsed = chatSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Message text must be between 1 and 320 characters.' });
  }

  const user = req.user!;
  const rate = checkChatRateLimit(user.id);
  if (!rate.allowed) {
    return res.status(429).json({
      error: `Slow down! Limit is 5 messages per 10 seconds. Try again in ${(rate.retryAfterMs / 1000).toFixed(1)}s.`,
      retryAfterMs: rate.retryAfterMs,
    });
  }

  const moderation = await moderateChatMessage(parsed.data.text);
  if (!moderation.allowed) {
    return res.status(422).json({
      error: 'Message blocked by AI moderation.',
      reason: moderation.reason || 'Abusive or inappropriate content is not permitted.',
    });
  }

  const message = {
    id: crypto.randomUUID(),
    matchId: match.id,
    userId: user.id,
    userName: user.name,
    userRole: user.role,
    text: parsed.data.text,
    createdAt: new Date().toISOString(),
  };
  store.addChatMessage(message);
  wsHub.broadcast(match.id, { type: 'chat', message });
  return res.status(201).json({ message });
});

// Grounded "Ask the match"
const askSchema = z.object({
  question: z.string().trim().min(2).max(280),
});

app.post('/api/matches/:id/ask', async (req, res) => {
  const match = store.getMatch(req.params.id);
  if (!match) return res.status(404).json({ error: 'Match not found.' });

  const parsed = askSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Please ask a question (2-280 characters).' });
  }

  const balls = store.getBalls(match.id);
  const scorecard = computeScorecard(match, balls);
  const result = await askTheMatch(parsed.data.question, match, balls, scorecard);
  return res.json(result);
});

// Admin-only simulator control
const simulateSchema = z
  .object({
    action: z.enum(['bowl', 'start', 'pause', 'reset', 'speed']).optional(),
    intervalMs: z.number().int().min(1500).max(10000).optional(),
    runs: z.number().int().min(0).max(6).optional(),
    isWicket: z.boolean().optional(),
    extraType: z.enum(['wide', 'no_ball', 'bye', 'leg_bye']).nullable().optional(),
  })
  .optional();

app.post('/api/matches/:id/simulate', requireAdmin(store), (req: AuthenticatedRequest, res) => {
  const matchId = String(req.params.id);
  const match = store.getMatch(matchId);
  if (!match) return res.status(404).json({ error: 'Match not found.' });

  const parsed = simulateSchema.safeParse(req.body ?? {});
  const body = parsed.success && parsed.data ? parsed.data : {};
  const action = body.action ?? 'bowl';

  if (action === 'start') {
    startSimulator(match.id, body.intervalMs ?? match.simulatorIntervalMs ?? 3000);
    return res.json({ status: 'running', intervalMs: match.simulatorIntervalMs });
  }
  if (action === 'pause') {
    pauseSimulator(match.id);
    return res.json({ status: 'paused' });
  }
  if (action === 'speed') {
    startSimulator(match.id, body.intervalMs ?? 3000);
    return res.json({ status: 'running', intervalMs: match.simulatorIntervalMs });
  }
  if (action === 'reset') {
    store.resetMatch(match.id);
    wsHub.resetClientCursors(match.id);
    const scorecard = computeScorecard(match, []);
    wsHub.broadcast(match.id, { type: 'match_reset', matchId: match.id, scorecard });
    return res.json({ status: 'reset', scorecard });
  }

  const emitted = emitNextBall(match.id, {
    runs: body.runs,
    isWicket: body.isWicket,
    extraType: body.extraType ?? undefined,
  });
  return res.json({
    status: 'bowled',
    ball: emitted?.ball ?? null,
    scorecard: emitted?.scorecard ?? null,
  });
});

// Download complete ready-to-run project as ZIP
app.get('/api/export/zip', async (_req, res) => {
  try {
    const buffer = await buildProjectZipBuffer();
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="krikbuzz-live.zip"');
    res.setHeader('Content-Length', String(buffer.length));
    res.send(buffer);
  } catch (err) {
    console.error('[export/zip] error:', err);
    res.status(500).json({ error: 'Failed to generate ZIP archive.' });
  }
});

// ==================== FRONTEND / VITE ====================

async function startServer() {
  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) {
        return res.status(404).json({ error: 'API route not found.' });
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`[krikbuzz-live] Server listening on http://localhost:${PORT} (ws://localhost:${PORT}/ws?matchId=demo&since=0)`);
  });
}

startServer().catch((err) => {
  console.error('[krikbuzz-live] Fatal startup error:', err);
  process.exit(1);
});

process.on('SIGTERM', () => {
  for (const t of simulatorTimers.values()) clearInterval(t);
  for (const t of restartTimers.values()) clearTimeout(t);
  store.flushSync();
  wsHub.close();
  httpServer.close(() => process.exit(0));
});
