import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Download,
  LogOut,
  MessageSquare,
  Mic,
  Moon,
  Sun,
  Trophy,
  WifiOff,
} from 'lucide-react';
import type {
  BallEvent,
  ChatMessage,
  InningsSummary,
  LeaderboardEntry,
  MatchMeta,
  PredictionRecord,
  PublicUser,
  ScorecardSnapshot,
  WSMessage,
} from './shared/types.ts';
import { apiFetch } from './lib/api.ts';
import { playBatCrack, playWicketTimber } from './lib/audioFx.ts';
import { useOnlineStatus } from './hooks/useOnlineStatus.ts';
import { ScoreboardHero } from './components/ScoreboardHero.tsx';
import { LivePitchStage } from './components/LivePitchStage.tsx';
import { BallFeedAndCard } from './components/BallFeedAndCard.tsx';
import { PredictionsPanel } from './components/PredictionsPanel.tsx';
import { FanChatPanel } from './components/FanChatPanel.tsx';
import { AskMatchPanel } from './components/AskMatchPanel.tsx';
import { AuthModal } from './components/AuthModal.tsx';
import { AdminControls } from './components/AdminControls.tsx';
import { PWAInstallButton } from './components/PWAInstallButton.tsx';
import { CricketBallMark, OpeningLogoSplash } from './components/OpeningLogoSplash.tsx';

const MATCH_ID = 'demo';
const OFFLINE_CACHE_KEY = 'krikbuzz_offline_scorecard_demo';

type MobileTab = 'score' | 'predict' | 'chat' | 'ask';

const DEFAULT_MATCH: MatchMeta = {
  id: 'demo',
  title: 'Mumbai Strikers vs Chennai Kings',
  format: 'T20 Live Demo',
  venue: 'Wankhede Stadium',
  city: 'Mumbai',
  teamA: { name: 'Mumbai Strikers', shortName: 'MST', color: '#3B82F6' },
  teamB: { name: 'Chennai Kings', shortName: 'CKG', color: '#F59E0B' },
  oversLimit: 20,
  status: 'live',
  simulatorRunning: true,
  simulatorIntervalMs: 3000,
  lastSeq: 0,
  toss: 'Mumbai Strikers won the toss and elected to bat',
};

export default function App() {
  const isOnline = useOnlineStatus();
  const [darkMode, setDarkMode] = useState(true);
  const [mobileTab, setMobileTab] = useState<MobileTab>('score');
  const [showSplash, setShowSplash] = useState(true);

  // Auth held strictly in React memory (never localStorage)
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<PublicUser | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  // Live match state
  const [match, setMatch] = useState<MatchMeta>(DEFAULT_MATCH);
  const [scorecard, setScorecard] = useState<ScorecardSnapshot | null>(null);
  const [balls, setBalls] = useState<BallEvent[]>([]);
  const [inningsSummaries, setInningsSummaries] = useState<InningsSummary[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [myPredictions, setMyPredictions] = useState<PredictionRecord[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [viewers, setViewers] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Connection & replay telemetry
  const [wsStatus, setWsStatus] = useState<'connecting' | 'live' | 'reconnecting' | 'offline'>('connecting');
  const [replayCount, setReplayCount] = useState(0);
  const [replayNonce, setReplayNonce] = useState(0);
  const [toast, setToast] = useState<string | null>(null);

  // Sound & Push notification toggles
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [wicketAlertsEnabled, setWicketAlertsEnabled] = useState(false);

  const lastSeqRef = useRef(0);
  const seenSeqsRef = useRef<Set<number>>(new Set());
  const soundEnabledRef = useRef(false);
  const wicketAlertsRef = useRef(false);
  const initialReplayDoneRef = useRef(false);

  soundEnabledRef.current = soundEnabled;
  wicketAlertsRef.current = wicketAlertsEnabled;

  // Keep Tailwind dark class synced with state
  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  const showToast = useCallback((text: string) => {
    setToast(text);
    setTimeout(() => {
      setToast((curr) => (curr === text ? null : curr));
    }, 3500);
  }, []);

  // Load initial snapshot (with offline cache fallback for PWA)
  useEffect(() => {
    let cancelled = false;
    async function loadInitial() {
      setLoading(true);
      setLoadError(null);
      try {
        const [matchRes, ballsRes, lbRes, chatRes] = await Promise.all([
          apiFetch<{
            match: MatchMeta;
            scorecard: ScorecardSnapshot;
            inningsSummaries: InningsSummary[];
            viewers: number;
          }>(`/api/matches/${MATCH_ID}`),
          apiFetch<{ balls: BallEvent[]; lastSeq: number }>(`/api/matches/${MATCH_ID}/balls?since=0`),
          apiFetch<{ leaderboard: LeaderboardEntry[] }>(`/api/matches/${MATCH_ID}/leaderboard`),
          apiFetch<{ messages: ChatMessage[] }>(`/api/matches/${MATCH_ID}/chat`),
        ]);
        if (cancelled) return;
        setMatch(matchRes.match);
        setScorecard(matchRes.scorecard);
        setInningsSummaries(matchRes.inningsSummaries ?? []);
        setViewers(matchRes.viewers ?? 0);
        setLeaderboard(lbRes.leaderboard ?? []);
        setChatMessages(chatRes.messages ?? []);

        const sorted = [...ballsRes.balls].sort((a, b) => a.seq - b.seq);
        seenSeqsRef.current = new Set(sorted.map((b) => b.seq));
        lastSeqRef.current = sorted.length > 0 ? sorted[sorted.length - 1].seq : 0;
        setBalls(sorted);

        // Save public match scorecard to local cache for offline PWA viewing
        try {
          localStorage.setItem(
            OFFLINE_CACHE_KEY,
            JSON.stringify({
              match: matchRes.match,
              scorecard: matchRes.scorecard,
              balls: sorted.slice(-40),
              savedAt: new Date().toISOString(),
            })
          );
        } catch {
          // Ignore quota errors
        }
      } catch (err) {
        if (cancelled) return;
        // Try offline cached scorecard
        try {
          const cached = localStorage.getItem(OFFLINE_CACHE_KEY);
          if (cached) {
            const parsed = JSON.parse(cached) as {
              match: MatchMeta;
              scorecard: ScorecardSnapshot;
              balls: BallEvent[];
            };
            setMatch(parsed.match);
            setScorecard(parsed.scorecard);
            setBalls(parsed.balls ?? []);
            setWsStatus('offline');
            return;
          }
        } catch {
          // Ignore cache parse error
        }
        setLoadError(err instanceof Error ? err.message : 'Could not load live match data.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    loadInitial();
    return () => {
      cancelled = true;
    };
  }, []);

  // Load current user's predictions when signed in
  useEffect(() => {
    if (!token) {
      setMyPredictions([]);
      return;
    }
    apiFetch<{ predictions: PredictionRecord[] }>(`/api/matches/${MATCH_ID}/predictions/me`, { token })
      .then((res) => setMyPredictions(res.predictions))
      .catch(() => {});
  }, [token]);

  // Persist public scorecard snapshot whenever updated so offline reloads stay current
  useEffect(() => {
    if (!scorecard) return;
    try {
      localStorage.setItem(
        OFFLINE_CACHE_KEY,
        JSON.stringify({
          match,
          scorecard,
          balls: balls.slice(-40),
          savedAt: new Date().toISOString(),
        })
      );
    } catch {
      // Ignore storage limits
    }
  }, [match, scorecard, balls]);

  // Real-time WebSocket hub connection with automatic reconnect + exact sequence catch-up
  useEffect(() => {
    if (!isOnline) {
      setWsStatus('offline');
      return;
    }

    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let retryMs = 800;
    let disposed = false;

    const connect = () => {
      if (disposed) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const since = lastSeqRef.current;
      const url = `${protocol}//${window.location.host}/ws?matchId=${MATCH_ID}&since=${since}`;
      setWsStatus((prev) => (prev === 'live' ? 'reconnecting' : 'connecting'));

      ws = new WebSocket(url);

      ws.onopen = () => {
        retryMs = 800;
        setWsStatus('live');
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as WSMessage;

          if (msg.type === 'ball') {
            const ball = msg as unknown as BallEvent;
            if (seenSeqsRef.current.has(ball.seq)) return; // Idempotency guard
            seenSeqsRef.current.add(ball.seq);
            if (ball.seq > lastSeqRef.current) lastSeqRef.current = ball.seq;

            setBalls((prev) => {
              const next = [...prev, ball];
              next.sort((a, b) => a.seq - b.seq);
              return next.slice(-260);
            });

            // Audio FX & Wicket Push Notification
            if (soundEnabledRef.current) {
              if (ball.isWicket) playWicketTimber();
              else if (ball.runsOffBat === 6) playBatCrack('six');
              else if (ball.runsOffBat === 4) playBatCrack('four');
              else if (ball.runsOffBat > 0) playBatCrack('soft');
            }
            if (
              ball.isWicket &&
              wicketAlertsRef.current &&
              typeof Notification !== 'undefined' &&
              Notification.permission === 'granted'
            ) {
              try {
                new Notification(`WICKET! ${ball.scoreAfter.runs}/${ball.scoreAfter.wickets}`, {
                  body: `${ball.batter} ${ball.wicketType || 'out'} b ${ball.bowler} (${ball.overLabel})`,
                  icon: '/pwa-192x192.png',
                });
              } catch {
                // Ignore notification constructor failures
              }
            }
          } else if (msg.type === 'replay_complete') {
            const count = typeof msg.replayedCount === 'number' ? msg.replayedCount : 0;
            if (initialReplayDoneRef.current && count > 0) {
              setReplayCount(count);
              showToast(`Caught up on ${count} missed ball${count === 1 ? '' : 's'}!`);
              setTimeout(() => setReplayCount(0), 5000);
            }
            initialReplayDoneRef.current = true;
          } else if (msg.type === 'commentary') {
            const seq = Number(msg.seq);
            const text = String(msg.commentary || '');
            if (seq && text) {
              setBalls((prev) =>
                prev.map((b) => (b.seq === seq ? { ...b, commentary: text, commentaryStatus: 'ready' } : b))
              );
            }
          } else if (msg.type === 'scorecard' && msg.scorecard) {
            const sc = msg.scorecard as ScorecardSnapshot;
            setScorecard(sc);
            setMatch((prev) => ({
              ...prev,
              status: sc.status,
              lastSeq: sc.lastSeq,
              simulatorRunning: sc.simulatorRunning,
              simulatorIntervalMs: sc.simulatorIntervalMs,
            }));
          } else if (msg.type === 'chat' && msg.message) {
            const chatMsg = msg.message as ChatMessage;
            setChatMessages((prev) => {
              if (prev.some((m) => m.id === chatMsg.id)) return prev;
              return [...prev.slice(-119), chatMsg];
            });
          } else if (msg.type === 'leaderboard' && Array.isArray(msg.leaderboard)) {
            setLeaderboard(msg.leaderboard as LeaderboardEntry[]);
          } else if (msg.type === 'prediction_scored' && Array.isArray(msg.items)) {
            const items = msg.items as Array<{
              userId: string;
              innings: 1 | 2;
              over: number;
              actualRuns: number;
              actualBucket: PredictionRecord['actualBucket'];
              pointsAwarded: number;
            }>;
            setMyPredictions((prev) =>
              prev.map((p) => {
                const hit = items.find((x) => x.userId === p.userId && x.innings === p.innings && x.over === p.over);
                if (!hit) return p;
                return {
                  ...p,
                  status: 'scored',
                  actualRuns: hit.actualRuns,
                  actualBucket: hit.actualBucket,
                  pointsAwarded: hit.pointsAwarded,
                };
              })
            );
          } else if (msg.type === 'innings_summary' && msg.summary) {
            const summary = msg.summary as InningsSummary;
            setInningsSummaries((prev) => {
              const filtered = prev.filter((s) => s.innings !== summary.innings);
              return [...filtered, summary].sort((a, b) => a.innings - b.innings);
            });
          } else if (msg.type === 'match_reset' && msg.scorecard) {
            seenSeqsRef.current.clear();
            lastSeqRef.current = 0;
            setBalls([]);
            setInningsSummaries([]);
            setMyPredictions([]);
            setLeaderboard([]);
            setScorecard(msg.scorecard as ScorecardSnapshot);
            showToast('New live demo match started!');
          } else if (msg.type === 'viewers' && typeof msg.count === 'number') {
            setViewers(msg.count);
          }
        } catch {
          // Ignore malformed WS frame
        }
      };

      ws.onclose = () => {
        if (disposed) return;
        setWsStatus('reconnecting');
        reconnectTimer = setTimeout(connect, retryMs);
        retryMs = Math.min(5000, Math.round(retryMs * 1.6));
      };

      ws.onerror = () => {
        ws?.close();
      };
    };

    connect();
    return () => {
      disposed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, [isOnline, showToast]);

  const handleToggleWicketAlerts = async () => {
    if (wicketAlertsEnabled) {
      setWicketAlertsEnabled(false);
      return;
    }
    if (typeof Notification === 'undefined') {
      showToast('Push notifications are not supported in this browser.');
      return;
    }
    const permission = await Notification.requestPermission();
    if (permission === 'granted') {
      setWicketAlertsEnabled(true);
      showToast('Wicket push notifications enabled!');
    } else {
      showToast('Notification permission denied.');
    }
  };

  const lastBall = balls.length > 0 ? balls[balls.length - 1] : null;
  const activeInningsBalls = useMemo(
    () => balls.filter((b) => b.innings === (scorecard?.innings ?? 1)),
    [balls, scorecard?.innings]
  );

  return (
    <div className="min-h-screen bg-[#F4F6F9] text-slate-900 dark:bg-[#0B101B] dark:text-slate-50 transition-colors">
      {showSplash && <OpeningLogoSplash onComplete={() => setShowSplash(false)} />}

      {/* Strict 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-30 h-14 bg-white/90 dark:bg-[#0B101B]/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-800/80">
        <div className="max-w-[1280px] mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-8">
          <a
            href="#scoreboard"
            onClick={(e) => {
              e.preventDefault();
              setShowSplash(true);
            }}
            title="Replay opening logo animation"
            className="flex items-center gap-2 font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0 hover:opacity-90 transition-opacity"
          >
            <CricketBallMark size={24} />
            <span>Krikbuzz Live</span>
          </a>

          <nav aria-label="Primary sections" className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-400">
            <a href="#scoreboard" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Scoreboard
            </a>
            <a href="#pitch" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Live Pitch
            </a>
            <a href="#predictions" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Predict
            </a>
            <a href="#chat" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Fan Chat
            </a>
            <a href="#ask" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Ask Match
            </a>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            {user ? (
              <button
                type="button"
                onClick={() => {
                  setToken(null);
                  setUser(null);
                  showToast('Signed out.');
                }}
                className="flex items-center gap-2 px-3.5 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-medium text-slate-900 dark:text-white whitespace-nowrap shrink-0 transition-colors"
                title="Sign out"
              >
                <span className="max-w-[110px] truncate">{user.name}</span>
                <LogOut className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-xs font-semibold text-slate-950 whitespace-nowrap shrink-0 transition-colors"
              >
                Sign in
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Match Centre */}
      <main className="max-w-[1280px] mx-auto px-4 sm:px-6 pt-4 pb-24 lg:pb-12 space-y-4">
        {/* Compact workspace utility row below header */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400 min-w-0 truncate">
            <span className="font-medium text-slate-700 dark:text-slate-200 truncate">{match.title}</span>
            <span aria-hidden="true">·</span>
            <span className="truncate hidden sm:inline">{match.toss}</span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton />
            <a
              href="/api/export/zip"
              download="krikbuzz-live.zip"
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-100 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download ZIP</span>
            </a>
            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg bg-white dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              aria-label={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
            >
              {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>

        {/* Loading / Error / Offline notices */}
        {!isOnline && (
          <div className="flex items-center gap-2 rounded-xl bg-amber-500/15 border border-amber-500/40 px-4 py-2.5 text-xs font-medium text-amber-800 dark:text-amber-200">
            <WifiOff className="w-4 h-4 shrink-0" />
            <span>Offline mode — showing your cached live scorecard until connection returns.</span>
          </div>
        )}

        {loadError && (
          <div role="alert" className="rounded-xl bg-red-500/10 border border-red-500/30 px-4 py-3 text-sm text-red-600 dark:text-red-300">
            {loadError}
          </div>
        )}

        {loading && !scorecard ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 animate-pulse">
            <div className="lg:col-span-8 space-y-4">
              <div className="h-56 rounded-2xl bg-slate-200 dark:bg-slate-800/60" />
              <div className="h-64 rounded-2xl bg-slate-200 dark:bg-slate-800/60" />
            </div>
            <div className="lg:col-span-4 space-y-4">
              <div className="h-72 rounded-2xl bg-slate-200 dark:bg-slate-800/60" />
              <div className="h-64 rounded-2xl bg-slate-200 dark:bg-slate-800/60" />
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Primary 8-col broadcast stage */}
            <div className={`lg:col-span-8 space-y-4 ${mobileTab !== 'score' ? 'hidden lg:block' : ''}`}>
              <div id="scoreboard">
                <ScoreboardHero
                  match={match}
                  scorecard={scorecard}
                  lastBall={lastBall}
                  wsStatus={wsStatus}
                  viewers={viewers}
                  replayCount={replayCount}
                  soundEnabled={soundEnabled}
                  onToggleSound={() => setSoundEnabled((s) => !s)}
                  wicketAlertsEnabled={wicketAlertsEnabled}
                  onToggleWicketAlerts={handleToggleWicketAlerts}
                />
              </div>

              {user?.role === 'admin' && token && (
                <AdminControls matchId={MATCH_ID} token={token} scorecard={scorecard} />
              )}

              <div id="pitch">
                <LivePitchStage
                  ball={lastBall}
                  inningsBalls={activeInningsBalls}
                  replayNonce={replayNonce}
                  onReplay={() => setReplayNonce((n) => n + 1)}
                />
              </div>

              <BallFeedAndCard
                balls={balls}
                scorecard={scorecard}
                inningsSummaries={inningsSummaries}
              />
            </div>

            {/* Right 4-col interactive fan rail */}
            <div className="lg:col-span-4 space-y-4">
              <div id="predictions" className={mobileTab !== 'predict' ? 'hidden lg:block' : ''}>
                <PredictionsPanel
                  matchId={MATCH_ID}
                  scorecard={scorecard}
                  user={user}
                  token={token}
                  myPredictions={myPredictions}
                  leaderboard={leaderboard}
                  onRequireAuth={() => setAuthModalOpen(true)}
                  onPredicted={(pred, lb) => {
                    setMyPredictions((prev) => [pred, ...prev]);
                    setLeaderboard(lb);
                  }}
                />
              </div>

              <div id="chat" className={mobileTab !== 'chat' ? 'hidden lg:block' : ''}>
                <FanChatPanel
                  matchId={MATCH_ID}
                  messages={chatMessages}
                  user={user}
                  token={token}
                  onRequireAuth={() => setAuthModalOpen(true)}
                />
              </div>

              <div id="ask" className={mobileTab !== 'ask' ? 'hidden lg:block' : ''}>
                <AskMatchPanel matchId={MATCH_ID} />
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Mobile thumb-zone bottom navigation */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-14 pb-safe bg-white/95 dark:bg-[#0B101B]/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 grid grid-cols-4 items-center"
      >
        {[
          { id: 'score' as const, label: 'Score', Icon: Activity },
          { id: 'predict' as const, label: 'Predict', Icon: Trophy },
          { id: 'chat' as const, label: 'Chat', Icon: MessageSquare },
          { id: 'ask' as const, label: 'Ask', Icon: Mic },
        ].map(({ id, label, Icon }) => {
          const active = mobileTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setMobileTab(id)}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
                active
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
              aria-current={active ? 'page' : undefined}
            >
              <Icon className="w-5 h-5" />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>

      {/* Toast notification */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-18 lg:bottom-6 right-4 z-50 rounded-xl bg-slate-900 dark:bg-emerald-500 text-white dark:text-slate-950 px-4 py-2.5 text-xs font-semibold shadow-xl"
        >
          {toast}
        </div>
      )}

      {/* Auth Modal */}
      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={(newToken, newUser) => {
          setToken(newToken);
          setUser(newUser);
          showToast(`Welcome, ${newUser.name}!`);
        }}
      />
    </div>
  );
}
