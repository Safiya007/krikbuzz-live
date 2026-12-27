import { useState } from 'react';
import { Award, List, Table2 } from 'lucide-react';
import type { BallEvent, InningsSummary, ScorecardSnapshot } from '../shared/types.ts';

interface BallFeedAndCardProps {
  balls: BallEvent[];
  scorecard: ScorecardSnapshot | null;
  inningsSummaries: InningsSummary[];
}

export function BallFeedAndCard({ balls, scorecard, inningsSummaries }: BallFeedAndCardProps) {
  const [tab, setTab] = useState<'feed' | 'scorecard' | 'overs'>('feed');
  const recentBalls = [...balls].reverse().slice(0, 60);

  return (
    <section className="rounded-2xl bg-white dark:bg-[#121A29] border border-slate-200 dark:border-slate-800 overflow-hidden shadow-sm">
      {/* Segmented header tabs */}
      <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-slate-200 dark:border-slate-800">
        <div role="tablist" aria-label="Match details" className="flex items-center gap-1 bg-slate-100 dark:bg-slate-900/90 p-1 rounded-lg">
          <button
            role="tab"
            type="button"
            aria-selected={tab === 'feed'}
            onClick={() => setTab('feed')}
            className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 min-h-[36px] ${
              tab === 'feed'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <List className="w-3.5 h-3.5" />
            <span>Commentary</span>
          </button>
          <button
            role="tab"
            type="button"
            aria-selected={tab === 'scorecard'}
            onClick={() => setTab('scorecard')}
            className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 min-h-[36px] ${
              tab === 'scorecard'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Table2 className="w-3.5 h-3.5" />
            <span>Scorecard</span>
          </button>
          <button
            role="tab"
            type="button"
            aria-selected={tab === 'overs'}
            onClick={() => setTab('overs')}
            className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 min-h-[36px] ${
              tab === 'overs'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Award className="w-3.5 h-3.5" />
            <span>Overs</span>
          </button>
        </div>

        <span className="hidden sm:inline text-xs text-slate-500 dark:text-slate-400 font-mono-num shrink-0">
          {balls.length} deliveries
        </span>
      </div>

      {/* G2 Innings Summary Highlights (appears automatically when innings completes) */}
      {inningsSummaries.length > 0 && (
        <div className="px-4 py-3 bg-emerald-50/70 dark:bg-emerald-950/30 border-b border-emerald-200/70 dark:border-emerald-900/50 space-y-2.5">
          {inningsSummaries.map((sum) => (
            <div key={sum.innings}>
              <div className="flex items-center justify-between gap-2 text-xs font-semibold text-emerald-900 dark:text-emerald-300">
                <span>
                  Innings {sum.innings} Summary · {sum.battingTeam} {sum.runs}/{sum.wickets} ({sum.overs})
                </span>
                <span className="font-mono-num font-normal opacity-80">RR {sum.runRate}</span>
              </div>
              <ul className="mt-1.5 space-y-1 text-xs text-slate-700 dark:text-slate-300">
                {sum.highlights.map((h, i) => (
                  <li key={i} className="leading-relaxed">
                    {i + 1}. {h}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}

      {/* Tab content */}
      {tab === 'feed' && (
        <div className="max-h-[460px] overflow-y-auto clean-scroll divide-y divide-slate-100 dark:divide-slate-800/80">
          {recentBalls.length === 0 ? (
            <div className="py-12 px-6 text-center text-sm text-slate-500 dark:text-slate-400">
              Deliveries will appear here the moment the bowler runs in.
            </div>
          ) : (
            recentBalls.map((b, idx) => {
              const badgeColor = b.isWicket
                ? 'bg-red-500 text-white'
                : b.runsOffBat === 6
                ? 'bg-amber-400 text-slate-950'
                : b.runsOffBat === 4
                ? 'bg-sky-500 text-white'
                : b.extraType
                ? 'bg-violet-500/90 text-white'
                : b.totalRuns === 0
                ? 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300';
              const badgeLabel = b.isWicket
                ? 'W'
                : b.extraType === 'wide'
                ? 'Wd'
                : b.extraType === 'no_ball'
                ? 'Nb'
                : b.totalRuns === 0
                ? '•'
                : String(b.totalRuns);

              return (
                <article
                  key={b.seq}
                  className={`flex items-start gap-3.5 px-4 py-3.5 transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/35 ${
                    idx === 0 ? 'animate-ball-in' : ''
                  }`}
                >
                  <div className="flex flex-col items-center shrink-0 w-10">
                    <span className="font-mono-num text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      {b.overLabel}
                    </span>
                    <span
                      className={`mt-1 inline-flex items-center justify-center w-8 h-8 rounded-full text-xs font-mono-num font-bold ${badgeColor}`}
                    >
                      {badgeLabel}
                    </span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
                        {b.bowler} to {b.batter}
                      </span>
                      <span className="font-mono-num shrink-0">
                        {b.scoreAfter.runs}/{b.scoreAfter.wickets} · #{b.seq}
                      </span>
                    </div>
                    <p className="mt-1 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                      {b.commentary}
                    </p>
                  </div>
                </article>
              );
            })
          )}
        </div>
      )}

      {tab === 'scorecard' && (
        <div className="p-4 space-y-6 overflow-x-auto">
          {!scorecard || scorecard.batters.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
              Scorecard populates automatically with the first delivery.
            </p>
          ) : (
            <>
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-2">
                  Batting · {scorecard.battingTeam}
                </h3>
                <table className="w-full text-left text-xs tabular-nums">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                      <th className="py-2 pr-3 font-medium">Batter</th>
                      <th className="py-2 px-2 text-right font-medium">R</th>
                      <th className="py-2 px-2 text-right font-medium">B</th>
                      <th className="py-2 px-2 text-right font-medium">4s</th>
                      <th className="py-2 px-2 text-right font-medium">6s</th>
                      <th className="py-2 pl-2 text-right font-medium">SR</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                    {scorecard.batters.map((bat) => (
                      <tr key={bat.name}>
                        <td className="py-2.5 pr-3">
                          <div className="font-medium text-slate-900 dark:text-slate-100">
                            {bat.name}
                            {bat.isOnStrike ? <span className="text-emerald-500 ml-1">*</span> : null}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {bat.isOut ? bat.dismissal : bat.isAtCrease ? 'not out' : 'yet to resume'}
                          </div>
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono-num font-semibold text-slate-900 dark:text-white">{bat.runs}</td>
                        <td className="py-2.5 px-2 text-right font-mono-num text-slate-600 dark:text-slate-300">{bat.balls}</td>
                        <td className="py-2.5 px-2 text-right font-mono-num text-slate-600 dark:text-slate-300">{bat.fours}</td>
                        <td className="py-2.5 px-2 text-right font-mono-num text-slate-600 dark:text-slate-300">{bat.sixes}</td>
                        <td className="py-2.5 pl-2 text-right font-mono-num text-slate-600 dark:text-slate-300">{bat.strikeRate.toFixed(1)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="mt-2.5 text-xs text-slate-500 dark:text-slate-400 font-mono-num">
                  Extras: {scorecard.extras.total} (wd {scorecard.extras.wides}, nb {scorecard.extras.noBalls}, b {scorecard.extras.byes}, lb {scorecard.extras.legByes})
                </p>
              </div>

              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-2">
                  Bowling · {scorecard.bowlingTeam}
                </h3>
                <table className="w-full text-left text-xs tabular-nums">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                      <th className="py-2 pr-3 font-medium">Bowler</th>
                      <th className="py-2 px-2 text-right font-medium">O</th>
                      <th className="py-2 px-2 text-right font-medium">M</th>
                      <th className="py-2 px-2 text-right font-medium">R</th>
                      <th className="py-2 px-2 text-right font-medium">W</th>
                      <th className="py-2 pl-2 text-right font-medium">Econ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                    {scorecard.bowlers.map((bw) => (
                      <tr key={bw.name}>
                        <td className="py-2.5 pr-3 font-medium text-slate-900 dark:text-slate-100">
                          {bw.name}
                          {bw.isCurrent ? <span className="text-emerald-500 ml-1">*</span> : null}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono-num text-slate-600 dark:text-slate-300">{bw.overs}</td>
                        <td className="py-2.5 px-2 text-right font-mono-num text-slate-600 dark:text-slate-300">{bw.maidens}</td>
                        <td className="py-2.5 px-2 text-right font-mono-num text-slate-600 dark:text-slate-300">{bw.runs}</td>
                        <td className="py-2.5 px-2 text-right font-mono-num font-semibold text-slate-900 dark:text-white">{bw.wickets}</td>
                        <td className="py-2.5 pl-2 text-right font-mono-num text-slate-600 dark:text-slate-300">{bw.economy.toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {scorecard.fallOfWickets.length > 0 && (
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                  <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Fall of wickets</h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed font-mono-num">
                    {scorecard.fallOfWickets
                      .map((f) => `${f.wicket}-${f.runs} (${f.batter}, ${f.over})`)
                      .join(' · ')}
                  </p>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {tab === 'overs' && (
        <div className="p-4 space-y-2.5 max-h-[420px] overflow-y-auto clean-scroll">
          {!scorecard || scorecard.overHistory.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
              Over-by-over breakdown will appear once deliveries are bowled.
            </p>
          ) : (
            [...scorecard.overHistory].reverse().map((ov) => (
              <div
                key={`${ov.innings}-${ov.over}`}
                className="flex items-center justify-between gap-3 py-2.5 border-b border-slate-100 dark:border-slate-800/70 last:border-0"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-mono-num font-semibold text-slate-900 dark:text-white">
                      Over {ov.over}
                    </span>
                    <span className="text-slate-400">·</span>
                    <span className="text-slate-600 dark:text-slate-400 truncate">{ov.bowler}</span>
                  </div>
                  <div className="mt-1 flex items-center gap-1 flex-wrap text-[11px] font-mono-num text-slate-500 dark:text-slate-400">
                    {ov.balls.map((lbl, idx) => (
                      <span
                        key={idx}
                        className={
                          lbl === 'W'
                            ? 'text-red-500 font-bold'
                            : lbl === '6'
                            ? 'text-amber-500 font-bold'
                            : lbl === '4'
                            ? 'text-sky-500 font-bold'
                            : ''
                        }
                      >
                        {lbl}
                        {idx < ov.balls.length - 1 ? ' ' : ''}
                      </span>
                    ))}
                  </div>
                </div>
                <div className="text-right shrink-0 font-mono-num">
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">{ov.runs} runs</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Bucket {ov.bucket} {ov.completed ? '' : '· live'}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </section>
  );
}
