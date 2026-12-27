# Krikbuzz Live

A real-time, mobile-first cricket match centre with sub-second WebSocket fan-out, ordered reconnect replay, interactive 60fps bat-and-ball pitch animations, over predictions & live leaderboard, AI-moderated fan chat, grounded "Ask the match" Q&A (with voice input), offline PWA scorecard caching, and push alerts for wickets.

## Quick start

```bash
npm install
cp .env.example .env
# Add GEMINI_API_KEY in .env (optional: app runs smoothly with deterministic fallbacks if unset)
npm run dev
```

Visit `http://localhost:3000`. The always-live `demo` match automatically emits a new delivery every 3 seconds and loops forever.

## Run tests

```bash
npm test
npm run lint
npm run build
```

## API contract

- `GET /api/health` → `{ "status": "ok" }`
- `POST /api/auth/signup` `{ email, password, name }` → `{ token, user }` (enforces `role: "fan"`)
- `POST /api/auth/login` `{ email, password }` → `{ token, user }`
- `GET /api/auth/admin-status` & `POST /api/auth/claim-admin` (one-time setup when `ADMIN_PASSWORD` is unset)
- `GET /api/matches`
- `GET /api/matches/:id`
- `GET /api/matches/:id/balls?since=<seq>` → `{ balls }` (every ball strictly after `seq`)
- `WS /ws?matchId=<id>&since=<seq>` → replays missed balls in ascending `seq` order, then live `{ type: "ball", seq, ... }`
- `POST /api/matches/:id/predictions` `{ innings, over, bucket }` (`0-5`, `6-10`, `11+`; Bearer auth; locked once over starts; 1 per fan per over; 10 pts exact / 3 pts adjacent)
- `GET /api/matches/:id/leaderboard`
- `POST /api/matches/:id/chat` `{ text }` (Bearer auth; 5 msgs / 10s rate limit → HTTP 429; AI moderation → HTTP 422)
- `POST /api/matches/:id/ask` `{ question }` → `{ answer, grounded, refused, sources }`
- `POST /api/matches/:id/simulate` (Admin only — HTTP 401/403 enforced on server)
- `GET /api/export/zip` → downloads the complete ready-to-run source bundle

## Architecture walkthrough

### 1. How a reconnecting fan gets every missed ball without duplicates
Every delivery persisted in the match store receives a strictly monotonic integer sequence ID (`seq`). When a client disconnects and reconnects, it opens `/ws?matchId=demo&since=<lastSeq>`. The server synchronously replays every persisted ball where `seq > since` in ascending order, sends a `replay_complete` marker plus the latest authoritative scorecard snapshot, and tracks `lastSentSeq` per socket so overlapping live broadcasts can never emit the same ball twice. On the client, a `Set<number>` of seen sequence IDs provides a second idempotency layer.

### 2. How the AI is stopped from inventing cricket stats
1. **Deterministic Fact Sheet**: Before calling Gemini, `buildGroundedFactSheet()` computes every batter figure, bowler figure, run rate, extras, fall of wickets, and recent over directly from persisted ball rows.
2. **Scope Guardrail & Strict System Prompt**: Out-of-scope questions (weather, future ball predictions, biographies) are refused immediately. Gemini is instructed to cite only the provided JSON.
3. **Post-Generation Numeric Verification**: Every numeric token in Gemini's candidate answer is checked against the exact `allowedNumbers` set extracted from the fact sheet. Any ungrounded number triggers a safe fallback response built straight from the stored data.

### 3. What breaks first at 100,000 concurrent fans
- **First bottleneck**: Single-node Node.js WebSocket fan-out CPU & memory (JSON-serializing every ball inside one event loop + 100k TLS sockets on one process).
- **Mitigations**:
  1. Serialize each ball payload once per match tick (already done in `server/hub.ts`) and batch writes asynchronously.
  2. Horizontally scale stateless WS gateway pods behind an L7 load balancer using Redis Pub/Sub (`REDIS_URL` activates the built-in bridge in `server/hub.ts` — see `docker-compose.yml`).
  3. Move persistent state from single-file JSON to PostgreSQL (partitioned `balls` table indexed on `(match_id, seq)`) + Redis sorted sets for the live leaderboard.
  4. Decouple AI commentary generation onto a background queue worker so LLM latency never contends with fan-out throughput.
  5. Serve read-heavy catch-up replay chunks (`GET /api/matches/:id/balls?since=...`) from an edge CDN cache when catching up across large bursts.

## Horizontal scaling with Docker + Redis (G1)

```bash
docker compose up --build
```
