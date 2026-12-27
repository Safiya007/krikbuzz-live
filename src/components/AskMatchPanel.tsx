import { useRef, useState, type FormEvent } from 'react';
import { Mic, MicOff, Send, Loader2 } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';

interface AskMatchPanelProps {
  matchId: string;
}

interface QAItem {
  id: string;
  question: string;
  answer: string;
  grounded: boolean;
  refused: boolean;
  sources: string[];
}

const SUGGESTED_QUESTIONS = [
  'Who is the top scorer?',
  'Who is the best bowler?',
  'What is the current run rate?',
  'What is tomorrow’s weather?',
];

export function AskMatchPanel({ matchId }: AskMatchPanelProps) {
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceNote, setVoiceNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<QAItem[]>([]);
  const recogRef = useRef<{ stop: () => void } | null>(null);

  const ask = async (rawQ: string) => {
    const trimmed = rawQ.trim();
    if (!trimmed) return;
    setLoading(true);
    setError(null);
    setVoiceNote(null);
    try {
      const res = await apiFetch<{
        answer: string;
        grounded: boolean;
        refused: boolean;
        sources: string[];
      }>(`/api/matches/${matchId}/ask`, {
        method: 'POST',
        body: JSON.stringify({ question: trimmed }),
      });
      setHistory((prev) => [
        {
          id: `${Date.now()}-${Math.random()}`,
          question: trimmed,
          answer: res.answer,
          grounded: res.grounded,
          refused: res.refused,
          sources: res.sources ?? [],
        },
        ...prev.slice(0, 5),
      ]);
      setQuestion('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to answer right now.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    ask(question);
  };

  const toggleVoice = () => {
    if (listening) {
      recogRef.current?.stop();
      setListening(false);
      return;
    }

    const w = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        maxAlternatives: number;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        maxAlternatives: number;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
      };
    };

    const SpeechCtor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SpeechCtor) {
      setVoiceNote('Voice input is not supported in this browser.');
      return;
    }

    try {
      const recog = new SpeechCtor();
      recog.lang = 'en-IN';
      recog.interimResults = false;
      recog.maxAlternatives = 1;
      recog.onresult = (event) => {
        const transcript = event.results[0]?.[0]?.transcript;
        if (transcript) {
          setQuestion(transcript);
          ask(transcript);
        }
      };
      recog.onerror = () => {
        setVoiceNote('Microphone access was denied or unavailable.');
        setListening(false);
      };
      recog.onend = () => {
        setListening(false);
      };
      recogRef.current = recog;
      setListening(true);
      setVoiceNote('Listening... ask about the match');
      recog.start();
    } catch {
      setVoiceNote('Could not start voice recognition.');
      setListening(false);
    }
  };

  return (
    <section className="rounded-2xl bg-white dark:bg-[#121A29] border border-slate-200 dark:border-slate-800 p-4 shadow-sm space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Ask the match</h2>
        <span className="text-[11px] text-slate-500 dark:text-slate-400">
          Grounded stats only
        </span>
      </div>

      {/* Quick prompt buttons */}
      <div className="flex flex-wrap gap-1.5">
        {SUGGESTED_QUESTIONS.map((q) => (
          <button
            key={q}
            type="button"
            disabled={loading}
            onClick={() => ask(q)}
            className="text-[11px] px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-900 hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 transition-colors"
          >
            {q}
          </button>
        ))}
      </div>

      <form onSubmit={handleSubmit} className="flex items-center gap-2">
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask about batters, bowlers, run rate..."
          maxLength={280}
          aria-label="Ask a question about the match"
          className="flex-1 min-w-0 h-10 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
        />
        <button
          type="button"
          onClick={toggleVoice}
          className={`h-10 min-w-[40px] rounded-lg flex items-center justify-center transition-colors shrink-0 ${
            listening
              ? 'bg-red-500 text-white'
              : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
          }`}
          aria-label={listening ? 'Stop voice question' : 'Ask with voice'}
          title="Voice question"
        >
          {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
        </button>
        <button
          type="submit"
          disabled={loading || !question.trim()}
          className="h-10 min-w-[44px] px-3 rounded-lg bg-slate-900 dark:bg-emerald-500 hover:bg-slate-800 dark:hover:bg-emerald-400 disabled:opacity-50 text-white dark:text-slate-950 font-medium text-xs flex items-center justify-center transition-colors shrink-0"
          aria-label="Submit question"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
        </button>
      </form>

      {voiceNote && <p className="text-[11px] text-emerald-600 dark:text-emerald-400">{voiceNote}</p>}
      {error && <p role="alert" className="text-xs text-red-500">{error}</p>}

      {history.length > 0 && (
        <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800 max-h-[240px] overflow-y-auto clean-scroll">
          {history.map((item) => (
            <div key={item.id} className="space-y-1 text-xs">
              <p className="font-semibold text-slate-900 dark:text-slate-100">{item.question}</p>
              <p className="text-slate-700 dark:text-slate-300 leading-relaxed">{item.answer}</p>
              <p className="text-[10px] font-mono-num text-slate-400">
                {item.refused ? 'Scope guardrail · ' : 'Verified from data · '}
                {item.sources.join(', ')}
              </p>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
