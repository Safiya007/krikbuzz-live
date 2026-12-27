import type { Server as HttpServer } from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import type { PersistentStore } from './db.ts';
import { computeScorecard } from './cricket.ts';
import type { BallEvent, WSMessage } from '../src/shared/types.ts';

interface ClientMeta {
  ws: WebSocket;
  matchId: string;
  lastSentSeq: number;
  isAlive: boolean;
}

/**
 * High-throughput WebSocket fan-out hub at `/ws?matchId=<id>&since=<seq>`.
 * Supports:
 * - Ordered replay of all missed balls (seq > since) before live deliveries
 * - Per-socket sequence deduplication (`lastSentSeq`) so no ball is emitted twice
 * - Optional Redis pub/sub horizontal scaling bridge when REDIS_URL is configured (G1)
 */
export class MatchWebSocketHub {
  private wss: WebSocketServer;
  private rooms = new Map<string, Set<ClientMeta>>();
  private pingTimer: NodeJS.Timeout;
  private redisPub: { publish: (ch: string, msg: string) => Promise<unknown> } | null = null;
  private instanceId = `node-${process.pid}-${Math.random().toString(36).slice(2, 8)}`;

  constructor(httpServer: HttpServer, private store: PersistentStore) {
    this.wss = new WebSocketServer({ server: httpServer, path: '/ws' });
    this.wss.on('connection', (ws, req) => this.handleConnection(ws, req.url || '/ws'));

    this.pingTimer = setInterval(() => {
      for (const clients of this.rooms.values()) {
        for (const client of clients) {
          if (!client.isAlive) {
            client.ws.terminate();
            clients.delete(client);
            continue;
          }
          client.isAlive = false;
          client.ws.ping();
        }
      }
    }, 25000);

    this.initOptionalRedisBridge();
  }

  private async initOptionalRedisBridge(): Promise<void> {
    const redisUrl = process.env.REDIS_URL?.trim();
    if (!redisUrl) return;
    try {
      // Dynamic import so single-node builds don't require the optional redis package.
      const redisPkg = 'redis';
      const mod = (await import(/* @vite-ignore */ redisPkg)) as {
        createClient: (opts: { url: string }) => {
          connect: () => Promise<void>;
          subscribe: (ch: string, cb: (msg: string) => void) => Promise<void>;
          publish: (ch: string, msg: string) => Promise<unknown>;
          duplicate: () => ReturnType<typeof mod.createClient>;
        };
      };
      const pub = mod.createClient({ url: redisUrl });
      const sub = pub.duplicate();
      await pub.connect();
      await sub.connect();
      await sub.subscribe('krikbuzz:match-events', (raw) => {
        try {
          const envelope = JSON.parse(raw) as { origin: string; matchId: string; payload: WSMessage };
          if (envelope.origin === this.instanceId) return;
          this.deliverLocal(envelope.matchId, envelope.payload);
        } catch (err) {
          console.warn('[redis-bridge] invalid message:', err);
        }
      });
      this.redisPub = pub;
      console.log('[ws-hub] Redis pub/sub bridge active (G1 multi-instance mode)');
    } catch (err) {
      console.warn('[ws-hub] REDIS_URL set but redis driver unavailable; using local pub/sub:', err instanceof Error ? err.message : err);
    }
  }

  private handleConnection(ws: WebSocket, rawUrl: string): void {
    const parsed = new URL(rawUrl, 'http://localhost');
    const matchId = parsed.searchParams.get('matchId') || 'demo';
    const sinceParam = parsed.searchParams.get('since');
    const since = sinceParam !== null && /^\d+$/.test(sinceParam) ? Number.parseInt(sinceParam, 10) : 0;

    const match = this.store.getMatch(matchId);
    if (!match) {
      this.safeSend(ws, { type: 'error', message: `Match "${matchId}" not found` });
      ws.close(1008, 'Match not found');
      return;
    }

    const client: ClientMeta = {
      ws,
      matchId,
      lastSentSeq: since,
      isAlive: true,
    };

    let room = this.rooms.get(matchId);
    if (!room) {
      room = new Set();
      this.rooms.set(matchId, room);
    }
    room.add(client);

    ws.on('pong', () => {
      client.isAlive = true;
    });

    ws.on('message', (data) => {
      try {
        const msg = JSON.parse(String(data)) as { type?: string };
        if (msg.type === 'ping') {
          this.safeSend(ws, { type: 'pong', ts: Date.now() });
        }
      } catch {
        // Ignore malformed client frames
      }
    });

    const cleanup = () => {
      const r = this.rooms.get(matchId);
      if (r) {
        r.delete(client);
        this.deliverLocal(matchId, { type: 'viewers', count: r.size });
        if (r.size === 0) this.rooms.delete(matchId);
      }
    };

    ws.on('close', cleanup);
    ws.on('error', cleanup);

    // Phase 1: Synchronous ordered replay of every missed ball strictly after `since`
    const missedBalls = this.store.getBalls(matchId, since).sort((a, b) => a.seq - b.seq);
    for (const ball of missedBalls) {
      this.sendBallToClient(client, ball);
    }

    this.safeSend(ws, {
      type: 'replay_complete',
      replayedCount: missedBalls.length,
      lastSeq: match.lastSeq,
    });

    // Send latest scorecard snapshot right after replay so UI reconciles cleanly
    const allBalls = this.store.getBalls(matchId);
    this.safeSend(ws, {
      type: 'scorecard',
      scorecard: computeScorecard(match, allBalls),
    });

    // Notify room of live viewer count
    this.deliverLocal(matchId, { type: 'viewers', count: room.size });
  }

  private sendBallToClient(client: ClientMeta, ball: BallEvent): void {
    if (ball.seq <= client.lastSentSeq) return; // Idempotency guard
    if (this.safeSend(client.ws, { type: 'ball', ...ball })) {
      client.lastSentSeq = ball.seq;
    }
  }

  private safeSend(ws: WebSocket, payload: WSMessage): boolean {
    if (ws.readyState !== WebSocket.OPEN) return false;
    try {
      ws.send(JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  }

  public broadcastBall(matchId: string, ball: BallEvent): void {
    const payload: WSMessage = { type: 'ball', ...ball };
    this.deliverLocal(matchId, payload);
    this.publishRedis(matchId, payload);
  }

  public broadcast(matchId: string, payload: WSMessage): void {
    this.deliverLocal(matchId, payload);
    this.publishRedis(matchId, payload);
  }

  private deliverLocal(matchId: string, payload: WSMessage): void {
    const room = this.rooms.get(matchId);
    if (!room || room.size === 0) return;

    if (payload.type === 'ball' && typeof payload.seq === 'number') {
      const ballSeq = payload.seq;
      const serialized = JSON.stringify(payload);
      for (const client of room) {
        if (ballSeq <= client.lastSentSeq) continue;
        if (client.ws.readyState === WebSocket.OPEN) {
          client.ws.send(serialized);
          client.lastSentSeq = ballSeq;
        }
      }
      return;
    }

    const serialized = JSON.stringify(payload);
    for (const client of room) {
      if (client.ws.readyState === WebSocket.OPEN) {
        client.ws.send(serialized);
      }
    }
  }

  public resetClientCursors(matchId: string): void {
    const room = this.rooms.get(matchId);
    if (!room) return;
    for (const client of room) {
      client.lastSentSeq = 0;
    }
  }

  private publishRedis(matchId: string, payload: WSMessage): void {
    if (!this.redisPub) return;
    this.redisPub
      .publish('krikbuzz:match-events', JSON.stringify({ origin: this.instanceId, matchId, payload }))
      .catch(() => {});
  }

  public viewerCount(matchId: string): number {
    return this.rooms.get(matchId)?.size ?? 0;
  }

  public close(): void {
    clearInterval(this.pingTimer);
    this.wss.close();
  }
}
