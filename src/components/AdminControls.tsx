import { useState } from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';
import type { ScorecardSnapshot } from '../shared/types.ts';
import { apiFetch } from '../lib/api.ts';

interface AdminControlsProps {
  matchId: string;
  token: string;
  scorecard: ScorecardSnapshot | null;
}

export function AdminControls({ matchId, token, scorecard }: AdminControlsProps) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const send = async (payload: Record<string, unknown>, label: string) => {
    setBusy(true);
    setMsg(null);
    try {
      await apiFetch(`/api/matches/${matchId}/simulate`, {
        method: 'POST',
        token,
        body: JSON.stringify(payload),
      });
      setMsg(label);
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setBusy(false);
    }
  };

  const running = scorecard?.simulatorRunning ?? true;

  return (
    <section className="rounded-2xl bg-slate-900 text-slate-100 border border-emerald-500/30 p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-xs font-semibold text-emerald-300">Admin match controls</h2>
          <p className="text-[11px] text-slate-400">
            Bowl instant deliveries or control the live 3-second loop
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={busy}
            onClick={() => send({ action: running ? 'pause' : 'start', intervalMs: 3000 }, running ? 'Paused' : 'Running')}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-medium whitespace-nowrap"
          >
            {running ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span>{running ? 'Pause' : 'Resume'}</span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => send({ action: 'reset' }, 'Match reset')}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-red-500/30 text-xs font-medium whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[11px] text-slate-400 mr-1">Bowl:</span>
        {[
          { label: 'Random', payload: { action: 'bowl' }, cls: 'bg-emerald-500 text-slate-950 font-semibold' },
          { label: 'Dot', payload: { action: 'bowl', runs: 0 }, cls: 'bg-slate-700 text-white' },
          { label: '1', payload: { action: 'bowl', runs: 1 }, cls: 'bg-slate-700 text-white' },
          { label: '4', payload: { action: 'bowl', runs: 4 }, cls: 'bg-sky-500 text-slate-950 font-bold' },
          { label: '6', payload: { action: 'bowl', runs: 6 }, cls: 'bg-amber-400 text-slate-950 font-bold' },
          { label: 'W', payload: { action: 'bowl', isWicket: true }, cls: 'bg-red-500 text-white font-bold' },
          { label: 'Wd', payload: { action: 'bowl', extraType: 'wide', runs: 1 }, cls: 'bg-violet-500 text-white' },
          { label: 'Nb', payload: { action: 'bowl', extraType: 'no_ball', runs: 1 }, cls: 'bg-violet-500 text-white' },
        ].map((btn) => (
          <button
            key={btn.label}
            type="button"
            disabled={busy}
            onClick={() => send(btn.payload, `Bowled ${btn.label}`)}
            className={`min-h-[34px] px-3 rounded-lg text-xs hover:opacity-90 disabled:opacity-40 transition-opacity ${btn.cls}`}
          >
            {btn.label}
          </button>
        ))}
        {msg && <span className="ml-auto text-[11px] text-emerald-300 font-mono-num">{msg}</span>}
      </div>
    </section>
  );
}
