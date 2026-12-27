import { useState } from 'react';
import { Lock, Trophy } from 'lucide-react';
import type {
  LeaderboardEntry,
  PredictionBucket,
  PredictionRecord,
  PublicUser,
  ScorecardSnapshot,
} from '../shared/types.ts';
import { apiFetch } from '../lib/api.ts';

interface PredictionsPanelProps {
  matchId: string;
  scorecard: ScorecardSnapshot | null;
  user: PublicUser | null;
  token: string | null;
  myPredictions: PredictionRecord[];
  leaderboard: LeaderboardEntry[];
  onRequireAuth: () => void;
  onPredicted: (pred: PredictionRecord, leaderboard: LeaderboardEntry[]) => void;
}

const BUCKETS: Array<{ value: PredictionBucket; label: string; sub: string }> = [
  { value: '0-5', label: '0–5', sub: 'Tight over' },
  { value: '6-10', label: '6–10', sub: 'Par over' },
  { value: '11+', label: '11+', sub: 'Big over' },
];

export function PredictionsPanel({
  matchId,
  scorecard,
  user,
  token,
  myPredictions,
  leaderboard,
  onRequireAuth,
  onPredicted,
}: PredictionsPanelProps) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const openInnings = scorecard?.innings ?? 1;
  const openOver = scorecard?.nextOpenOver ?? null;
  const existingForOpen =
    openOver !== null
      ? myPredictions.find((p) => p.innings === openInnings && p.over === openOver)
      : undefined;

  const submitPrediction = async (bucket: PredictionBucket) => {
    if (!user || !token) {
      onRequireAuth();
      return;
    }
    if (openOver === null) return;
    setError(null);
    setFeedback(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{ prediction: PredictionRecord; leaderboard: LeaderboardEntry[] }>(
        `/api/matches/${matchId}/predictions`,
        {
          method: 'POST',
          token,
          body: JSON.stringify({ innings: openInnings, over: openOver, bucket }),
        }
      );
      onPredicted(res.prediction, res.leaderboard);
      setFeedback(`Locked in "${bucket}" for Over ${openOver}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save prediction.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="rounded-2xl bg-white dark:bg-[#121A29] border border-slate-200 dark:border-slate-800 p-4 shadow-sm space-y-5">
      <div>
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Predict the next over
          </h2>
          {openOver !== null ? (
            <span className="text-xs font-mono-num text-emerald-600 dark:text-emerald-400 font-medium">
              Over {openOver} open
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-xs text-slate-500">
              <Lock className="w-3 h-3" />
              <span>Locked</span>
            </span>
          )}
        </div>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Exact bucket earns 10 pts · Adjacent bucket earns 3 pts
        </p>

        <div className="mt-3 grid grid-cols-3 gap-2">
          {BUCKETS.map((b) => {
            const isPicked = existingForOpen?.bucket === b.value;
            const disabled = submitting || openOver === null || Boolean(existingForOpen);
            return (
              <button
                key={b.value}
                type="button"
                disabled={disabled}
                onClick={() => submitPrediction(b.value)}
                className={`min-h-[56px] rounded-xl border px-2 py-2 text-center transition-all focus-visible:outline-2 focus-visible:outline-emerald-500 ${
                  isPicked
                    ? 'bg-emerald-500 border-emerald-500 text-slate-950 font-semibold shadow-sm'
                    : disabled
                    ? 'bg-slate-50 dark:bg-slate-900/50 border-slate-200 dark:border-slate-800 text-slate-400 cursor-not-allowed'
                    : 'bg-slate-50 dark:bg-slate-900/70 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 hover:border-emerald-500 hover:bg-emerald-50 dark:hover:bg-emerald-950/30'
                }`}
              >
                <div className="font-mono-num text-sm font-bold">{b.label}</div>
                <div className={`text-[10px] mt-0.5 ${isPicked ? 'text-slate-900/80' : 'text-slate-500 dark:text-slate-400'}`}>
                  {isPicked ? 'Locked in' : b.sub}
                </div>
              </button>
            );
          })}
        </div>

        {!user && (
          <button
            type="button"
            onClick={onRequireAuth}
            className="mt-2.5 text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline"
          >
            Sign in to submit predictions and climb the leaderboard
          </button>
        )}
        {feedback && <p className="mt-2 text-xs text-emerald-600 dark:text-emerald-400 font-medium">{feedback}</p>}
        {error && <p role="alert" className="mt-2 text-xs text-red-500 font-medium">{error}</p>}
      </div>

      {/* Recent user predictions */}
      {myPredictions.length > 0 && (
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
          <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">Your calls</h3>
          <div className="space-y-1.5 max-h-28 overflow-y-auto clean-scroll">
            {myPredictions.slice(0, 5).map((p) => (
              <div key={p.id} className="flex items-center justify-between text-xs font-mono-num">
                <span className="text-slate-600 dark:text-slate-400">
                  Inn {p.innings} · Ov {p.over} · <strong className="text-slate-900 dark:text-slate-100">{p.bucket}</strong>
                </span>
                {p.status === 'scored' ? (
                  <span
                    className={
                      p.pointsAwarded === 10
                        ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                        : p.pointsAwarded === 3
                        ? 'text-amber-600 dark:text-amber-400 font-semibold'
                        : 'text-slate-400'
                    }
                  >
                    +{p.pointsAwarded} ({p.actualRuns}r)
                  </span>
                ) : (
                  <span className="text-slate-400">Pending</span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Live Leaderboard */}
      <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-white">
            <Trophy className="w-4 h-4 text-amber-500" />
            <span>Leaderboard</span>
          </h3>
          <span className="text-xs text-slate-500 dark:text-slate-400 font-mono-num">
            {leaderboard.length} {leaderboard.length === 1 ? 'fan' : 'fans'}
          </span>
        </div>

        {leaderboard.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
            No predictions scored yet. Make the first call for Over {openOver ?? 1}!
          </p>
        ) : (
          <ol className="divide-y divide-slate-100 dark:divide-slate-800/70">
            {leaderboard.slice(0, 8).map((entry) => (
              <li key={entry.userId} className="flex items-center justify-between gap-2 py-2 text-xs">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="font-mono-num font-semibold w-5 text-slate-400">#{entry.rank}</span>
                  <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
                    {entry.name}
                    {user?.id === entry.userId ? ' (You)' : ''}
                  </span>
                </div>
                <div className="flex items-center gap-2.5 shrink-0 font-mono-num">
                  <span className="text-[11px] text-slate-400">
                    {entry.exactHits} exact
                  </span>
                  <span className="font-bold text-slate-900 dark:text-white">
                    {entry.points} pts
                  </span>
                </div>
              </li>
            ))}
          </ol>
        )}
      </div>
    </section>
  );
}
