import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  CheckCircle2,
  XCircle,
  Clock,
  Play,
  Lightbulb,
  Eye,
  ArrowRight,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { StroopChallenge } from './StroopChallenge';
import { MemoryChallenge } from './MemoryChallenge';
import { WordScrambleChallenge } from './WordScrambleChallenge';

function normalizeAnswer(value) {
  const trimmed = String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');

  if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
    const parsed = parseFloat(trimmed);
    if (!Number.isNaN(parsed)) {
      return String(parsed);
    }
  }
  return trimmed;
}

const ChallengeWidgetInner = ({
  challenge,
  onVerify,
  isActive,
  onStart,
  onTimeout,
  onReveal,
  onNext,
  strictMode = false,
}) => {
  const timeLimit = Math.max(5, Number(challenge?.time_limit_seconds) || 45);

  const [answer, setAnswer] = useState('');
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [attempts, setAttempts] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [isTimedOut, setIsTimedOut] = useState(false);
  const [timeLeft, setTimeLeft] = useState(timeLimit);
  const [showHint, setShowHint] = useState(false);
  const [hintCount, setHintCount] = useState(1);

  const onTimeoutRef = useRef(onTimeout);
  const startedAtRef = useRef(null);
  const remainingRef = useRef(timeLimit);
  const attemptsRef = useRef(0);

  useEffect(() => {
    onTimeoutRef.current = onTimeout;
  }, [onTimeout]);

  useEffect(() => {
    if (isActive && !startedAtRef.current) {
      startedAtRef.current = Date.now();
    }
  }, [isActive]);

  const isSolved = Boolean(feedback?.success);
  const isFinished = isSolved || revealed || isTimedOut;

  // Stable 1s countdown interval — pure state updates, StrictMode safe
  useEffect(() => {
    if (!isActive || isFinished) return;

    const timer = setInterval(() => {
      const next = remainingRef.current - 1;
      if (next <= 0) {
        remainingRef.current = 0;
        clearInterval(timer);
        setTimeLeft(0);
        setIsTimedOut(true);
        onTimeoutRef.current?.();
      } else {
        remainingRef.current = next;
        setTimeLeft(next);
      }
    }, 1000);

    return () => clearInterval(timer);
  }, [isActive, isFinished]);

  const hints = useMemo(() => {
    const list = [];
    if (Array.isArray(challenge?.hints)) {
      for (const h of challenge.hints) {
        if (h && String(h).trim()) list.push(String(h).trim());
      }
    }
    if (challenge?.hint && String(challenge.hint).trim()) {
      const single = String(challenge.hint).trim();
      if (!list.includes(single)) list.push(single);
    }
    return list;
  }, [challenge]);

  const expectedAnswer = String(
    challenge?.correct_answer ?? challenge?.answer ?? ''
  ).trim();

  const submitAnswer = useCallback(
    async (rawSubmitted) => {
      const submitted = String(rawSubmitted ?? '').trim();
      if (!submitted || !isActive || isFinished || loading) return;

      setLoading(true);
      setAnswer(submitted);

      const elapsedSeconds = startedAtRef.current
        ? Math.min(timeLimit, Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000)))
        : Math.max(1, timeLimit - remainingRef.current);

      try {
        const result = await onVerify(submitted, elapsedSeconds);
        const solvedTime =
          typeof result?.time_taken_seconds === 'number' && result.time_taken_seconds > 0
            ? result.time_taken_seconds
            : elapsedSeconds;

        if (result?.is_correct) {
          setFeedback({
            success: true,
            message: `Correct! Solved in ${solvedTime}s`,
          });
        } else {
          const next = attemptsRef.current + 1;
          attemptsRef.current = next;
          setAttempts(next);
          setFeedback({
            success: false,
            message: `Not quite right — try again! (Attempt ${next})`,
          });
        }
      } catch (error) {
        console.error('Verification failed', error);
        setFeedback({
          success: false,
          message: 'Unable to verify answer. Please try again.',
        });
      } finally {
        setLoading(false);
      }
    },
    [isActive, isFinished, loading, onVerify, timeLimit]
  );

  const handleFormSubmit = (e) => {
    e.preventDefault();
    submitAnswer(answer);
  };

  const handleReveal = () => {
    if (revealed || isSolved) return;
    setRevealed(true);
    onReveal?.();
  };

  const category = String(challenge?.category || '').toLowerCase();
  const isStroop =
    category === 'stroop' &&
    Boolean(challenge?.word || challenge?.stroop_word || challenge?.ink_hex || challenge?.ink_color);
  const isMemory = category === 'memory' && Boolean(challenge?.sequence);
  const isWordScramble =
    category === 'word' &&
    Boolean((Array.isArray(challenge?.letters) && challenge.letters.length > 0) || challenge?.scrambled_word);
  const hasMultipleChoice =
    !isStroop &&
    !isMemory &&
    !isWordScramble &&
    Array.isArray(challenge?.options) &&
    challenge.options.length > 0;

  // Keyboard shortcuts 1-4 for generic multiple-choice options
  useEffect(() => {
    if (!isActive || !hasMultipleChoice || isFinished || loading) return;

    const opts = challenge.options;
    const handleKeyDown = (e) => {
      const tag = e.target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      const idx = Number(e.key) - 1;
      if (idx >= 0 && idx < Math.min(opts.length, 4)) {
        e.preventDefault();
        submitAnswer(opts[idx]);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isActive, hasMultipleChoice, isFinished, loading, challenge, submitAnswer]);

  if (!isActive) {
    return (
      <div className="bg-white dark:bg-slate-900 p-8 rounded-2xl w-full border border-slate-200 dark:border-slate-800 shadow-sm text-center flex flex-col items-center justify-center min-h-[320px]">
        <div className="mb-3 inline-flex items-center gap-2 rounded-full bg-indigo-50 dark:bg-indigo-950/60 px-3.5 py-1 text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
          {category || 'challenge'} • {challenge?.difficulty || challenge?.level || 'medium'}
        </div>
        <h3 className="text-xl font-bold text-slate-900 dark:text-slate-100 mb-2">Ready?</h3>
        <p className="text-slate-500 dark:text-slate-400 mb-6 text-sm max-w-md">
          Start the timer to reveal the challenge. You will have{' '}
          <strong className="text-slate-800 dark:text-slate-200">{timeLimit} seconds</strong> to solve it.
        </p>
        <button
          type="button"
          onClick={onStart}
          className="bg-indigo-600 hover:bg-indigo-500 text-white font-semibold py-3 px-8 rounded-xl shadow-sm flex items-center gap-2 transition-colors"
        >
          <Play className="w-5 h-5" /> Start Challenge
        </button>
      </div>
    );
  }

  const remainingPercent = Math.max(0, Math.min(100, (timeLeft / timeLimit) * 100));

  return (
    <div className="bg-white dark:bg-slate-900 p-6 sm:p-8 rounded-2xl w-full space-y-6 border border-slate-200 dark:border-slate-800 shadow-sm text-left">
      {/* Top Bar: Timer + Hints */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-2 rounded-full bg-slate-100 dark:bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
          <Clock
            className={`w-4 h-4 ${
              timeLeft <= 10 && !isFinished
                ? 'text-rose-500 animate-pulse'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          />
          <span className={timeLeft <= 10 && !isFinished ? 'text-rose-600 dark:text-rose-400 font-bold' : ''}>
            {timeLeft}s Remaining
          </span>
        </div>

        <div className="flex items-center gap-2">
          {hints.length > 0 && !isFinished && (
            <button
              type="button"
              onClick={() => setShowHint((prev) => !prev)}
              className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/40 px-3.5 py-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50 transition-colors"
            >
              <Lightbulb className="w-3.5 h-3.5" />
              {showHint ? 'Hide Hint' : 'Hint'}
              {showHint ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          )}

          {(attempts > 0 || isTimedOut) && !isSolved && !revealed && expectedAnswer && (
            <button
              type="button"
              onClick={handleReveal}
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
            >
              <Eye className="w-3.5 h-3.5" /> Reveal Answer
            </button>
          )}
        </div>
      </div>

      {/* Timer Progress Bar */}
      <div className="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
        <div
          className={`h-full transition-all duration-1000 ease-linear ${
            isSolved
              ? 'bg-emerald-500'
              : timeLeft <= 10
                ? 'bg-rose-500'
                : 'bg-indigo-500'
          }`}
          style={{ width: `${remainingPercent}%` }}
        />
      </div>

      {/* Collapsible Hint Drawer */}
      {showHint && hints.length > 0 && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/30 p-4 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400">
              Hint {hints.length > 1 ? `(${Math.min(hintCount, hints.length)}/${hints.length})` : ''}
            </span>
            {hintCount < hints.length && (
              <button
                type="button"
                onClick={() => setHintCount((c) => Math.min(hints.length, c + 1))}
                className="text-xs font-semibold text-amber-700 dark:text-amber-300 underline"
              >
                Show another hint
              </button>
            )}
          </div>
          <ul className="space-y-1 text-sm text-amber-900 dark:text-amber-200">
            {hints.slice(0, hintCount).map((hint, idx) => (
              <li key={idx} className="flex items-start gap-2">
                <Lightbulb className="w-4 h-4 shrink-0 mt-0.5 text-amber-500" />
                <span>{hint}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Challenge Body — Modular Renderer Dispatch */}
      {isStroop ? (
        <StroopChallenge
          challenge={challenge}
          onSelectOption={submitAnswer}
          disabled={isFinished || loading}
          selectedAnswer={answer}
        />
      ) : isMemory ? (
        <MemoryChallenge
          challenge={challenge}
          answer={answer}
          onAnswerChange={setAnswer}
          onSubmit={handleFormSubmit}
          disabled={isFinished}
          loading={loading}
          strictMode={strictMode}
        />
      ) : isWordScramble ? (
        <WordScrambleChallenge
          challenge={challenge}
          answer={answer}
          onAnswerChange={setAnswer}
          onSubmit={handleFormSubmit}
          disabled={isFinished}
          loading={loading}
        />
      ) : hasMultipleChoice ? (
        <div className="space-y-5">
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100 tracking-tight">
            {challenge.prompt}
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {challenge.options.map((opt, idx) => {
              const isSelected =
                answer && normalizeAnswer(answer) === normalizeAnswer(opt);
              return (
                <button
                  key={`${opt}-${idx}`}
                  type="button"
                  disabled={isFinished || loading}
                  onClick={() => submitAnswer(opt)}
                  className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3.5 text-left text-sm font-semibold transition-all ${
                    isSelected
                      ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 ring-2 ring-indigo-500/20'
                      : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:border-indigo-400 hover:bg-white dark:hover:bg-slate-700/80'
                  } disabled:opacity-50 disabled:cursor-not-allowed`}
                >
                  <span>{opt}</span>
                  {idx < 4 && (
                    <kbd className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-700 text-[11px] font-bold text-slate-500 dark:text-slate-300">
                      {idx + 1}
                    </kbd>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100 tracking-tight">
            {challenge.prompt}
          </h2>

          <form onSubmit={handleFormSubmit} className="space-y-4">
            <input
              type="text"
              value={answer}
              onChange={(e) => setAnswer(e.target.value)}
              placeholder="Type your answer..."
              disabled={isFinished || loading}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-5 py-4 text-center text-xl font-semibold text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none disabled:opacity-50"
              autoFocus
            />
            <button
              type="submit"
              disabled={loading || isFinished || !answer.trim()}
              className="w-full rounded-xl bg-slate-900 dark:bg-indigo-600 py-4 text-base font-bold text-white shadow-sm transition hover:bg-slate-800 dark:hover:bg-indigo-500 disabled:opacity-50"
            >
              {loading ? 'Verifying...' : 'Submit Answer'}
            </button>
          </form>
        </div>
      )}

      {/* Timeout Banner */}
      {isTimedOut && !isSolved && (
        <div className="p-4 rounded-xl flex items-center justify-center gap-2 font-semibold bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
          <XCircle className="w-5 h-5 shrink-0" /> Time is up!
        </div>
      )}

      {/* Feedback Banner */}
      {feedback && !revealed && (
        <div
          className={`p-4 rounded-xl flex items-center justify-center gap-2 font-semibold ${
            feedback.success
              ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
              : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
          }`}
        >
          {feedback.success ? (
            <CheckCircle2 className="w-5 h-5 shrink-0" />
          ) : (
            <XCircle className="w-5 h-5 shrink-0" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}

      {/* Revealed Answer Box */}
      {revealed && expectedAnswer && (
        <div className="p-4 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 text-indigo-800 dark:text-indigo-200 border border-indigo-200 dark:border-indigo-800 space-y-1">
          <div className="text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
            Answer Revealed
          </div>
          <div className="text-lg font-bold">{expectedAnswer}</div>
          {challenge?.explanation && (
            <p className="text-xs text-indigo-700 dark:text-indigo-300 pt-1">
              {challenge.explanation}
            </p>
          )}
        </div>
      )}

      {/* Inline Next Challenge CTA */}
      {isFinished && onNext && (
        <button
          type="button"
          onClick={onNext}
          className="w-full rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold py-3.5 px-6 shadow-sm flex items-center justify-center gap-2 transition-colors"
        >
          Next Challenge <ArrowRight className="w-4 h-4" />
        </button>
      )}
    </div>
  );
};

export const ChallengeWidget = (props) => {
  const challengeKey =
    props.challenge?._uid ||
    props.challenge?._id ||
    props.challenge?.id ||
    props.challenge?.prompt ||
    'empty';

  return <ChallengeWidgetInner key={challengeKey} {...props} />;
};
