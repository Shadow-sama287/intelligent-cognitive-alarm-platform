import { useEffect, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

export const MemoryChallenge = ({
  challenge,
  answer,
  onAnswerChange,
  onSubmit,
  disabled = false,
  loading = false,
  strictMode = false,
}) => {
  const memorizeSeconds = Math.max(2, Number(challenge?.memorize_seconds) || 5);

  const [phase, setPhase] = useState('memorizing');
  const [msRemaining, setMsRemaining] = useState(memorizeSeconds * 1000);
  const [peekCount, setPeekCount] = useState(0);

  useEffect(() => {
    if (phase !== 'memorizing' || disabled) return;

    const totalMs = memorizeSeconds * 1000;
    const startTime = Date.now();

    const interval = setInterval(() => {
      const elapsed = Date.now() - startTime;
      const next = Math.max(0, totalMs - elapsed);
      setMsRemaining(next);
      if (next <= 0) {
        clearInterval(interval);
        setPhase('recall');
      }
    }, 100);

    return () => clearInterval(interval);
  }, [phase, peekCount, memorizeSeconds, disabled]);

  const tokens = Array.isArray(challenge?.sequence)
    ? challenge.sequence.map((item) => String(item).trim()).filter(Boolean)
    : (() => {
        const rawSequence = String(challenge?.sequence || '').trim();
        if (!rawSequence) return [];
        if (/[\s,-]/.test(rawSequence)) {
          return rawSequence.split(/[\s,-]+/).filter(Boolean);
        }
        return rawSequence.split('');
      })();

  const rawSequenceText = tokens.join(' ');
  const rawPrompt = String(challenge?.prompt || '').trim();
  const memorizePrompt =
    rawPrompt && (!rawSequenceText || !rawPrompt.includes(rawSequenceText))
      ? rawPrompt
      : 'Memorize this sequence carefully:';

  const percentLeft = Math.max(0, Math.min(100, (msRemaining / (memorizeSeconds * 1000)) * 100));
  const secondsLeft = Math.ceil(msRemaining / 1000);

  const handlePeek = () => {
    if (strictMode || disabled) return;
    setMsRemaining(memorizeSeconds * 1000);
    setPeekCount((c) => c + 1);
    setPhase('memorizing');
  };

  if (phase === 'memorizing' && !disabled) {
    return (
      <div className="space-y-5">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
            <Eye className="w-4 h-4" /> Memorize Phase
          </span>
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Hiding in <strong className="text-slate-800 dark:text-slate-100">{secondsLeft}s</strong>
          </span>
        </div>

        <div className="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
          <div
            className="h-full bg-indigo-500 transition-all duration-100 ease-linear"
            style={{ width: `${percentLeft}%` }}
          />
        </div>

        <div className="rounded-2xl border border-indigo-100 dark:border-indigo-900/60 bg-indigo-50/60 dark:bg-indigo-950/30 p-6 sm:p-8 text-center">
          <p className="text-sm font-medium text-slate-600 dark:text-slate-300 mb-4">
            {memorizePrompt}
          </p>

          <div className="flex flex-wrap items-center justify-center gap-2.5">
            {tokens.map((token, idx) => (
              <span
                key={`${token}-${idx}`}
                className="min-w-[3rem] px-3.5 py-3 rounded-xl bg-white dark:bg-slate-800 border border-indigo-200 dark:border-indigo-700/70 text-2xl sm:text-3xl font-black font-mono text-slate-900 dark:text-slate-100 shadow-xs select-none"
              >
                {token}
              </span>
            ))}
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => setPhase('recall')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-300 transition-colors"
          >
            <EyeOff className="w-3.5 h-3.5" /> Ready — hide now
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
          <EyeOff className="w-4 h-4" /> Recall Phase
        </span>

        {!strictMode && !disabled && (
          <button
            type="button"
            onClick={handlePeek}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
          >
            <Eye className="w-3.5 h-3.5" /> Peek? (Resets timer)
          </button>
        )}
      </div>

      <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100 tracking-tight">
        {challenge?.hidden_prompt || 'Type the sequence you just memorized:'}
      </h2>

      <form onSubmit={onSubmit} className="space-y-4">
        <input
          type="text"
          value={answer}
          onChange={(e) => onAnswerChange(e.target.value)}
          placeholder="Enter the sequence..."
          disabled={disabled || loading}
          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-5 py-4 text-center text-xl font-mono font-semibold text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none disabled:opacity-50"
          autoFocus
        />
        <button
          type="submit"
          disabled={disabled || loading || !String(answer || '').trim()}
          className="w-full rounded-xl bg-slate-900 dark:bg-indigo-600 py-4 text-base font-bold text-white shadow-sm transition hover:bg-slate-800 dark:hover:bg-indigo-500 disabled:opacity-50"
        >
          {loading ? 'Verifying...' : 'Submit Answer'}
        </button>
      </form>
    </div>
  );
};
