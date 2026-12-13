import { useEffect } from 'react';

const DEFAULT_STROOP_OPTIONS = ['RED', 'BLUE', 'GREEN', 'YELLOW'];

const COLOR_HEX_MAP = {
  red: '#ef4444',
  blue: '#3b82f6',
  green: '#22c55e',
  yellow: '#eab308',
  purple: '#a855f7',
  violet: '#8b5cf6',
  indigo: '#6366f1',
  orange: '#f97316',
  amber: '#f59e0b',
  pink: '#ec4899',
  magenta: '#d946ef',
  rose: '#f43f5e',
  cyan: '#06b6d4',
  teal: '#14b8a6',
  lime: '#84cc16',
  brown: '#92400e',
  gray: '#64748b',
  grey: '#64748b',
};

const getHexForColor = (colorName, fallback = '#6366f1') => {
  if (!colorName) return fallback;
  return COLOR_HEX_MAP[String(colorName).trim().toLowerCase()] || fallback;
};

export const StroopChallenge = ({
  challenge,
  onSelectOption,
  disabled = false,
  selectedAnswer = '',
}) => {
  const displayWord =
    challenge?.word ||
    challenge?.stroop_word ||
    'COLOR';

  const inkHex =
    challenge?.ink_hex ||
    getHexForColor(challenge?.ink_color || challenge?.correct_answer || challenge?.answer, '#ef4444');

  const options =
    Array.isArray(challenge?.options) && challenge.options.length > 0
      ? challenge.options
      : DEFAULT_STROOP_OPTIONS;

  useEffect(() => {
    if (disabled) return;

    const handleKeyDown = (e) => {
      const tag = e.target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      const idx = Number(e.key) - 1;
      if (idx >= 0 && idx < Math.min(options.length, 4)) {
        e.preventDefault();
        onSelectOption?.(options[idx]);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [disabled, options, onSelectOption]);

  return (
    <div className="space-y-6">
      <div className="text-center">
        <p className="text-sm font-medium text-slate-500 dark:text-slate-400 mb-3">
          {challenge?.prompt || 'Select the INK color of the word below (ignore what the word says):'}
        </p>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 px-6 py-10 flex flex-col items-center justify-center shadow-inner">
          <span
            className="text-5xl sm:text-6xl font-black tracking-widest uppercase select-none drop-shadow-[0_1px_1px_rgba(0,0,0,0.22)]"
            style={{ color: inkHex }}
            aria-label={`Word ${displayWord}`}
          >
            {displayWord}
          </span>
          <span className="mt-3 text-xs font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
            Identify the ink color
          </span>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        {options.map((option, index) => {
          const swatchHex = getHexForColor(option, '#64748b');
          const isSelected =
            selectedAnswer &&
            String(selectedAnswer).trim().toLowerCase() === String(option).trim().toLowerCase();

          return (
            <button
              key={`${option}-${index}`}
              type="button"
              disabled={disabled}
              onClick={() => onSelectOption?.(option)}
              className={`group relative flex items-center justify-between gap-3 rounded-xl border px-4 py-3.5 text-left font-bold transition-all ${
                isSelected
                  ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 ring-2 ring-indigo-500/20'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:border-indigo-400 hover:bg-slate-50 dark:hover:bg-slate-700/80'
              } disabled:opacity-50 disabled:cursor-not-allowed`}
            >
              <span className="flex items-center gap-3">
                <span
                  className="h-4 w-4 rounded-full shrink-0 border border-black/15 shadow-xs"
                  style={{ backgroundColor: swatchHex }}
                />
                <span className="uppercase tracking-wide text-sm">{option}</span>
              </span>

              {index < 4 && (
                <kbd className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-slate-200 dark:border-slate-600 bg-slate-100 dark:bg-slate-700 text-[11px] font-bold text-slate-500 dark:text-slate-300">
                  {index + 1}
                </kbd>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
};
