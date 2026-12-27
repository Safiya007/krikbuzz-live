import fs from 'node:fs';
import path from 'node:path';
import type {
  BallEvent,
  ChatMessage,
  InningsSummary,
  LeaderboardEntry,
  MatchMeta,
  PredictionRecord,
  PublicUser,
  UserRole,
} from '../src/shared/types.ts';
import { TEAM_SQUADS } from './cricket.ts';

export interface StoredUser extends PublicUser {
  passwordHash: string;
  passwordSalt: string;
}

export interface StoreSchema {
  version: 1;
  users: StoredUser[];
  matches: MatchMeta[];
  balls: Record<string, BallEvent[]>;
  predictions: Record<string, PredictionRecord[]>;
  chat: Record<string, ChatMessage[]>;
  inningsSummaries: Record<string, InningsSummary[]>;
}

const DATA_DIR = path.resolve(process.cwd(), process.env.DATA_DIR || './data');
const STORE_PATH = path.join(DATA_DIR, 'store.json');

function createInitialDemoMatch(): MatchMeta {
  return {
    id: 'demo',
    title: 'Mumbai Strikers vs Chennai Kings',
    format: 'T20 Live Demo',
    venue: 'Wankhede Stadium',
    city: 'Mumbai',
    teamA: {
      name: TEAM_SQUADS.IND.name,
      shortName: TEAM_SQUADS.IND.shortName,
      color: TEAM_SQUADS.IND.color,
    },
    teamB: {
      name: TEAM_SQUADS.CSK.name,
      shortName: TEAM_SQUADS.CSK.shortName,
      color: TEAM_SQUADS.CSK.color,
    },
    oversLimit: 20,
    status: 'live',
    simulatorRunning: true,
    simulatorIntervalMs: 3000,
    lastSeq: 0,
    toss: 'Mumbai Strikers won the toss and elected to bat',
  };
}

function defaultStore(): StoreSchema {
  return {
    version: 1,
    users: [],
    matches: [createInitialDemoMatch()],
    balls: { demo: [] },
    predictions: { demo: [] },
    chat: { demo: [] },
    inningsSummaries: { demo: [] },
  };
}

export class PersistentStore {
  public data: StoreSchema;
  private saveTimer: NodeJS.Timeout | null = null;
  private writing = false;
  private dirty = false;

  constructor() {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    if (fs.existsSync(STORE_PATH)) {
      try {
        const raw = fs.readFileSync(STORE_PATH, 'utf8');
        const parsed = JSON.parse(raw) as StoreSchema;
        if (parsed && Array.isArray(parsed.matches) && parsed.matches.length > 0) {
          this.data = parsed;
          if (!this.data.inningsSummaries) this.data.inningsSummaries = {};
          if (!this.data.matches.find((m) => m.id === 'demo')) {
            this.data.matches.unshift(createInitialDemoMatch());
          }
          if (!this.data.balls.demo) this.data.balls.demo = [];
          if (!this.data.predictions.demo) this.data.predictions.demo = [];
          if (!this.data.chat.demo) this.data.chat.demo = [];
          if (!this.data.inningsSummaries.demo) this.data.inningsSummaries.demo = [];
          return;
        }
      } catch (err) {
        console.warn('[store] Failed to load existing store, initializing fresh:', err);
      }
    }
    this.data = defaultStore();
    this.flushSync();
  }

  public scheduleSave(): void {
    this.dirty = true;
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      this.flushAsync();
    }, 120);
  }

  public flushSync(): void {
    const tmpPath = `${STORE_PATH}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(this.data), 'utf8');
    fs.renameSync(tmpPath, STORE_PATH);
    this.dirty = false;
  }

  private flushAsync(): void {
    if (this.writing || !this.dirty) return;
    this.writing = true;
    this.dirty = false;
    const payload = JSON.stringify(this.data);
    const tmpPath = `${STORE_PATH}.tmp`;
    fs.writeFile(tmpPath, payload, 'utf8', (writeErr) => {
      if (writeErr) {
        console.error('[store] Write error:', writeErr);
        this.writing = false;
        return;
      }
      fs.rename(tmpPath, STORE_PATH, (renameErr) => {
        if (renameErr) console.error('[store] Rename error:', renameErr);
        this.writing = false;
        if (this.dirty) this.flushAsync();
      });
    });
  }

  public getMatch(matchId: string): MatchMeta | undefined {
    return this.data.matches.find((m) => m.id === matchId);
  }

  public getBalls(matchId: string, since = 0): BallEvent[] {
    const all = this.data.balls[matchId] ?? [];
    if (since <= 0) return all;
    return all.filter((b) => b.seq > since);
  }

  public addBall(matchId: string, ball: BallEvent): void {
    const match = this.getMatch(matchId);
    if (!match) return;
    if (!this.data.balls[matchId]) this.data.balls[matchId] = [];
    this.data.balls[matchId].push(ball);
    match.lastSeq = ball.seq;
    this.scheduleSave();
  }

  public updateBallCommentary(matchId: string, seq: number, commentary: string): BallEvent | null {
    const list = this.data.balls[matchId];
    if (!list) return null;
    const ball = list.find((b) => b.seq === seq);
    if (!ball) return null;
    ball.commentary = commentary;
    ball.commentaryStatus = 'ready';
    this.scheduleSave();
    return ball;
  }

  public resetMatch(matchId: string): MatchMeta | null {
    const match = this.getMatch(matchId);
    if (!match) return null;
    this.data.balls[matchId] = [];
    this.data.predictions[matchId] = [];
    this.data.inningsSummaries[matchId] = [];
    match.lastSeq = 0;
    match.status = 'live';
    this.scheduleSave();
    return match;
  }

  public getPredictions(matchId: string): PredictionRecord[] {
    return this.data.predictions[matchId] ?? [];
  }

  public addPrediction(record: PredictionRecord): void {
    if (!this.data.predictions[record.matchId]) this.data.predictions[record.matchId] = [];
    this.data.predictions[record.matchId].push(record);
    this.scheduleSave();
  }

  public getLeaderboard(matchId: string): LeaderboardEntry[] {
    const preds = this.getPredictions(matchId);
    const agg = new Map<
      string,
      { userId: string; name: string; points: number; exactHits: number; closeHits: number; totalPredictions: number }
    >();

    for (const p of preds) {
      const entry = agg.get(p.userId) ?? {
        userId: p.userId,
        name: p.userName,
        points: 0,
        exactHits: 0,
        closeHits: 0,
        totalPredictions: 0,
      };
      entry.totalPredictions += 1;
      if (p.status === 'scored') {
        entry.points += p.pointsAwarded;
        if (p.pointsAwarded === 10) entry.exactHits += 1;
        else if (p.pointsAwarded === 3) entry.closeHits += 1;
      }
      agg.set(p.userId, entry);
    }

    return Array.from(agg.values())
      .sort((a, b) => b.points - a.points || b.exactHits - a.exactHits || a.name.localeCompare(b.name))
      .map((entry, idx) => ({ rank: idx + 1, ...entry }));
  }

  public addChatMessage(msg: ChatMessage): void {
    if (!this.data.chat[msg.matchId]) this.data.chat[msg.matchId] = [];
    const list = this.data.chat[msg.matchId];
    list.push(msg);
    if (list.length > 300) {
      list.splice(0, list.length - 300);
    }
    this.scheduleSave();
  }

  public getChatMessages(matchId: string, limit = 100): ChatMessage[] {
    const list = this.data.chat[matchId] ?? [];
    return list.slice(-limit);
  }

  public addInningsSummary(matchId: string, summary: InningsSummary): void {
    if (!this.data.inningsSummaries[matchId]) this.data.inningsSummaries[matchId] = [];
    const list = this.data.inningsSummaries[matchId];
    const idx = list.findIndex((s) => s.innings === summary.innings);
    if (idx >= 0) list[idx] = summary;
    else list.push(summary);
    this.scheduleSave();
  }

  public getInningsSummaries(matchId: string): InningsSummary[] {
    return this.data.inningsSummaries[matchId] ?? [];
  }

  public findUserByEmail(email: string): StoredUser | undefined {
    const normalized = email.trim().toLowerCase();
    return this.data.users.find((u) => u.email.toLowerCase() === normalized);
  }

  public findUserById(id: string): StoredUser | undefined {
    return this.data.users.find((u) => u.id === id);
  }

  public hasAdminUser(): boolean {
    return this.data.users.some((u) => u.role === 'admin');
  }

  public createUser(params: {
    id: string;
    email: string;
    name: string;
    role: UserRole;
    passwordHash: string;
    passwordSalt: string;
  }): PublicUser {
    const user: StoredUser = {
      id: params.id,
      email: params.email.trim().toLowerCase(),
      name: params.name.trim(),
      role: params.role,
      passwordHash: params.passwordHash,
      passwordSalt: params.passwordSalt,
      createdAt: new Date().toISOString(),
    };
    this.data.users.push(user);
    this.flushSync();
    return toPublicUser(user);
  }
}

export function toPublicUser(user: StoredUser): PublicUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    createdAt: user.createdAt,
  };
}
