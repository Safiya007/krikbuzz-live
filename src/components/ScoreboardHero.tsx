import { useEffect, useState } from 'react';
import { Bell, BellOff, Volume2, VolumeX } from 'lucide-react';
import type { BallEvent, MatchMeta, ScorecardSnapshot } from '../shared/types.ts';

interface ScoreboardHeroProps {
  match: MatchMeta;
  scorecard: ScorecardSnapshot | null;
  lastBall: BallEvent | null;
  wsStatus: 'connecting' | 'live' | 'reconnecting' | 'offline';
  viewers: number;
  replayCount: number;
  soundEnabled: boolean;
  onToggleSound: () => void;
  wicketAlertsEnabled: boolean;
  onToggleWicketAlerts: () => void;
}

export function ScoreboardHero({
  match,
  scorecard,
  lastBall,
  wsStatus,
  viewers,
  replayCount,
  soundEnabled,
  onToggleSound,
  wicketAlertsEnabled,
  onToggleWicketAlerts,
}: ScoreboardHeroProps) {
  const [scoreAnimClass, setScoreAnimClass] = useState('');

  useEffect(() => {
    if (!lastBall) return;
    if (lastBall.isWicket) {
      setScoreAnimClass('animate-score-wicket');
    } else if (lastBall.runsOffBat === 6) {
      setScoreAnimClass('animate-score-six');
    } else if (lastBall.totalRuns > 0) {
      setScoreAnimClass('animate-score-pop');
    } else {
      return;
    }
    const t = setTimeout(() => setScoreAnimClass(''), 560);
    return () => clearTimeout(t);
  }, [lastBall?.seq]);

  const activeBatters = scorecard?.batters.filter((b) => b.isAtCrease).slice(0, 2) ?? [];
  const currentBowler = scorecard?.bowlers.find((b) => b.isCurrent) ?? scorecard?.bowlers[scorecard.bowlers.length - 1] ?? null;

  const statusLabel =
    wsStatus === 'live'
      ? 'Live'
      : wsStatus === 'reconnecting'
      ? 'Catching up'
      : wsStatus === 'connecting'
      ? 'Connecting'
      : 'Offline cache';

  return (
    <section
      aria-label="Live Match Scoreboard"
      className="relative overflow-hidden rounded-2xl bg-[#0B1220] text-white shadow-lg border border-slate-800/80"
    >
      {/* Stadium floodlights photograph with measured contrast scrim */}
      <img
        src="/src/assets/images/stadium_floodlights_1798293122632.jpg"
        alt="Floodlit cricket stadium at night"
        referrerPolicy="no-referrer"
        className="absolute inset-0 h-full w-full object-cover object-center opacity-35 pointer-events-none select-none"
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-t from-[#080D18] via-[#0B1220]/85 to-[#0B1220]/70 pointer-events-none"
      />

      <div className="relative p-4 sm:p-6">
        {/* Top quiet unboxed metadata row */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
          <div className="flex items-center gap-2 min-w-0 truncate">
            <span className="flex items-center gap-1.5 font-medium text-white shrink-0">
              {wsStatus === 'live' ? (
                <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" aria-hidden="true" />
              ) : wsStatus === 'reconnecting' || wsStatus === 'connecting' ? (
                <span className="h-2 w-2 rounded-full bg-amber-400 animate-pulse" aria-hidden="true" />
              ) : (
                <span className="h-2 w-2 rounded-full bg-slate-400" aria-hidden="true" />
              )}
              <span>{statusLabel}</span>
            </span>
            <span aria-hidden="true" className="text-slate-500">·</span>
            <span className="truncate">{match.format}</span>
            <span aria-hidden="true" className="hidden sm:inline text-slate-500">·</span>
            <span className="hidden sm:inline truncate">{match.venue}, {match.city}</span>
            {viewers > 0 && (
              <>
                <span aria-hidden="true" className="text-slate-500">·</span>
                <span className="font-mono-num shrink-0">{viewers} watching</span>
              </>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onToggleSound}
              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg bg-white/10 hover:bg-white/20 text-slate-200 transition-colors"
              aria-label={soundEnabled ? 'Mute sound effects' : 'Enable sound effects'}
              title={soundEnabled ? 'Sound on' : 'Sound off'}
            >
              {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onToggleWicketAlerts}
              className={`min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg transition-colors ${
                wicketAlertsEnabled
                  ? 'bg-emerald-500/25 text-emerald-300 hover:bg-emerald-500/35'
                  : 'bg-white/10 text-slate-200 hover:bg-white/20'
              }`}
              aria-label={wicketAlertsEnabled ? 'Disable wicket push notifications' : 'Enable wicket push notifications'}
              title={wicketAlertsEnabled ? 'Wicket alerts on' : 'Enable wicket alerts'}
            >
              {wicketAlertsEnabled ? <Bell className="w-4 h-4" /> : <BellOff className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Main scoreboard headline */}
        <div className="mt-4 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5 text-sm font-medium text-slate-300">
              <span>{scorecard?.battingTeam ?? match.teamA.name}</span>
              <span aria-hidden="true" className="text-slate-500">vs</span>
              <span className="text-slate-400">{scorecard?.bowlingTeam ?? match.teamB.name}</span>
            </div>

            <div className="mt-1 flex items-baseline gap-3">
              <h1
                aria-live="polite"
                aria-atomic="true"
                className={`font-display text-6xl sm:text-7xl font-bold tracking-tight leading-none tabular-nums origin-left transition-colors ${scoreAnimClass}`}
              >
                {scorecard ? `${scorecard.runs}/${scorecard.wickets}` : '0/0'}
              </h1>
              <div className="flex flex-col">
                <span className="font-mono-num text-lg sm:text-xl font-semibold text-emerald-300 leading-tight">
                  ({scorecard?.overs ?? '0.0'})
                </span>
                <span className="text-xs text-slate-400 font-mono-num">
                  CRR {scorecard ? scorecard.runRate.toFixed(2) : '0.00'}
                </span>
              </div>
            </div>

            <p className="mt-2 text-sm text-slate-200 font-medium">
              {scorecard?.statusText ?? match.toss}
            </p>
            {scorecard?.firstInnings && (
              <p className="mt-0.5 text-xs text-slate-400 font-mono-num">
                {scorecard.firstInnings.battingShort}: {scorecard.firstInnings.runs}/{scorecard.firstInnings.wickets} ({scorecard.firstInnings.overs})
                {scorecard.requiredRunRate !== null ? ` · RRR ${scorecard.requiredRunRate.toFixed(2)}` : ''}
              </p>
            )}
          </div>

          {/* Right side: Partnership & This Over */}
          <div className="flex flex-col sm:items-end gap-2">
            <div className="flex items-center gap-3 text-xs text-slate-300 font-mono-num">
              <span>P&apos;ship {scorecard?.partnership.runs ?? 0} ({scorecard?.partnership.balls ?? 0})</span>
              <span aria-hidden="true" className="text-slate-600">·</span>
              <span>Seq #{scorecard?.lastSeq ?? 0}</span>
              {replayCount > 0 && (
                <>
                  <span aria-hidden="true" className="text-slate-600">·</span>
                  <span className="text-emerald-300">Caught up +{replayCount}</span>
                </>
              )}
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[11px] font-medium text-slate-400 mr-1">This over</span>
              {(scorecard?.thisOver ?? []).length === 0 ? (
                <span className="text-xs text-slate-500">New over</span>
              ) : (
                scorecard!.thisOver.map((b) => {
                  const style =
                    b.kind === 'wicket'
                      ? 'bg-red-500 text-white'
                      : b.kind === 'six'
                      ? 'bg-amber-400 text-slate-950 font-bold'
                      : b.kind === 'four'
                      ? 'bg-sky-400 text-slate-950 font-bold'
                      : b.kind === 'extra'
                      ? 'bg-violet-500/80 text-white'
                      : b.kind === 'dot'
                      ? 'bg-slate-700/90 text-slate-200'
                      : 'bg-emerald-500/25 text-emerald-200 border border-emerald-400/40';
                  return (
                    <span
                      key={b.seq}
                      className={`animate-over-orb inline-flex items-center justify-center min-w-[28px] h-7 px-1.5 rounded-full text-xs font-mono-num font-semibold ${style}`}
                    >
                      {b.label}
                    </span>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* Hairline active crease strip */}
        {(activeBatters.length > 0 || currentBowler) && (
          <div className="mt-5 pt-3.5 border-t border-white/10 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            {activeBatters.map((bat) => (
              <div key={bat.name} className="flex items-center justify-between gap-2">
                <span className="font-medium text-slate-100 truncate">
                  {bat.name}
                  {bat.isOnStrike ? <span className="text-emerald-400 ml-1" aria-label="on strike">*</span> : null}
                </span>
                <span className="font-mono-num text-slate-300 shrink-0">
                  <strong className="text-white">{bat.runs}</strong> ({bat.balls})
                  <span className="text-slate-500 ml-1.5">SR {bat.strikeRate}</span>
                </span>
              </div>
            ))}
            {currentBowler && (
              <div className="flex items-center justify-between gap-2 sm:pl-3 sm:border-l sm:border-white/10">
                <span className="font-medium text-slate-200 truncate">{currentBowler.name}</span>
                <span className="font-mono-num text-slate-300 shrink-0">
                  <strong className="text-white">{currentBowler.wickets}/{currentBowler.runs}</strong> ({currentBowler.overs})
                </span>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
