import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Send, ShieldAlert } from 'lucide-react';
import type { ChatMessage, PublicUser } from '../shared/types.ts';
import { apiFetch, type ApiError } from '../lib/api.ts';

interface FanChatPanelProps {
  matchId: string;
  messages: ChatMessage[];
  user: PublicUser | null;
  token: string | null;
  onRequireAuth: () => void;
}

export function FanChatPanel({
  matchId,
  messages,
  user,
  token,
  onRequireAuth,
}: FanChatPanelProps) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<{ kind: 'moderation' | 'rate' | 'generic'; msg: string } | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [messages.length]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !token) {
      onRequireAuth();
      return;
    }
    const trimmed = text.trim();
    if (!trimmed) return;

    setSending(true);
    setError(null);
    try {
      await apiFetch(`/api/matches/${matchId}/chat`, {
        method: 'POST',
        token,
        body: JSON.stringify({ text: trimmed }),
      });
      setText('');
    } catch (err) {
      const apiErr = err as ApiError;
      if (apiErr.status === 422) {
        setError({
          kind: 'moderation',
          msg:
            typeof apiErr.data?.reason === 'string'
              ? `Blocked by AI moderation: ${apiErr.data.reason}`
              : 'Blocked by AI moderation for inappropriate language.',
        });
      } else if (apiErr.status === 429) {
        setError({ kind: 'rate', msg: apiErr.message });
      } else {
        setError({ kind: 'generic', msg: apiErr.message || 'Could not send message.' });
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <section className="rounded-2xl bg-white dark:bg-[#121A29] border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col overflow-hidden">
      <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-slate-200 dark:border-slate-800">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Fan chat</h2>
        <span className="text-[11px] text-slate-500 dark:text-slate-400">
          AI moderated · 5 / 10s
        </span>
      </div>

      <div
        ref={scrollRef}
        className="h-[250px] overflow-y-auto clean-scroll px-4 py-3 space-y-2.5"
        aria-live="polite"
      >
        {messages.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-10">
            Be the first to cheer in the match thread.
          </p>
        ) : (
          messages.map((m) => (
            <div key={m.id} className="text-xs leading-relaxed">
              <div className="flex items-baseline gap-1.5">
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  {m.userName}
                </span>
                {m.userRole === 'admin' && (
                  <span className="text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
                    Admin
                  </span>
                )}
                <span className="text-[10px] text-slate-400 font-mono-num">
                  {new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
              <p className="text-slate-700 dark:text-slate-300 break-words">{m.text}</p>
            </div>
          ))
        )}
      </div>

      {error && (
        <div
          role="alert"
          className={`mx-3 mb-2 flex items-start gap-2 rounded-lg px-3 py-2 text-xs ${
            error.kind === 'moderation'
              ? 'bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-900/60'
              : 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-900/50'
          }`}
        >
          <ShieldAlert className="w-3.5 h-3.5 mt-0.5 shrink-0" />
          <span>{error.msg}</span>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-2 p-3 border-t border-slate-200 dark:border-slate-800"
      >
        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={user ? 'React to the last ball...' : 'Sign in to join fan chat...'}
          maxLength={320}
          aria-label="Chat message"
          className="flex-1 min-w-0 h-10 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
        />
        <button
          type="submit"
          disabled={sending || (Boolean(user) && !text.trim())}
          className="h-10 min-w-[44px] px-3 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-medium text-xs flex items-center justify-center transition-colors shrink-0"
          aria-label="Send chat message"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </section>
  );
}
