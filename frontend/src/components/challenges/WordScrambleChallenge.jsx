import { useMemo, useState } from 'react';
import { Shuffle, RotateCcw } from 'lucide-react';

const buildTiles = (challenge) => {
  const rawLetters =
    Array.isArray(challenge?.letters) && challenge.letters.length > 0
      ? challenge.letters
      : String(challenge?.scrambled_word || '')
          .replace(/\s+/g, '')
          .split('');

  return rawLetters.map((char, idx) => ({
    id: `${idx}-${char}`,
    char: String(char).toUpperCase(),
  }));
};

export const WordScrambleChallenge = ({
  challenge,
  answer,
  onAnswerChange,
  onSubmit,
  disabled = false,
  loading = false,
}) => {
  const [tiles, setTiles] = useState(() => buildTiles(challenge));

  // Match characters currently in `answer` against tiles so typing and clicking stay in sync
  const usedTileIds = useMemo(() => {
    const used = new Set();
    const chars = String(answer || '').toUpperCase().split('');
    for (const ch of chars) {
      const match = tiles.find((t) => !used.has(t.id) && t.char === ch);
      if (match) {
        used.add(match.id);
      }
    }
    return used;
  }, [answer, tiles]);

  const handleShuffle = () => {
    if (disabled) return;
    setTiles((prev) => {
      const copy = [...prev];
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      return copy;
    });
  };

  const handleTileClick = (tile) => {
    if (disabled) return;
    if (usedTileIds.has(tile.id)) {
      const current = String(answer || '');
      const upper = current.toUpperCase();
      const idx = upper.lastIndexOf(tile.char);
      if (idx !== -1) {
        onAnswerChange(current.slice(0, idx) + current.slice(idx + 1));
      }
    } else {
      onAnswerChange(`${answer || ''}${tile.char.toLowerCase()}`);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100 tracking-tight mb-4">
          {challenge?.prompt || 'Unscramble the letters to form a word:'}
        </h2>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 p-5">
          <div className="flex flex-wrap items-center justify-center gap-2.5 mb-4">
            {tiles.map((tile) => {
              const isUsed = usedTileIds.has(tile.id);
              return (
                <button
                  key={tile.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => handleTileClick(tile)}
                  className={`h-12 w-12 sm:h-14 sm:w-14 rounded-xl border-2 text-xl sm:text-2xl font-black uppercase transition-all flex items-center justify-center shadow-xs ${
                    isUsed
                      ? 'border-indigo-300 dark:border-indigo-700 bg-indigo-100/70 dark:bg-indigo-950/60 text-indigo-400 dark:text-indigo-500 scale-95'
                      : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 hover:border-indigo-500 hover:-translate-y-0.5'
                  } disabled:opacity-50 disabled:cursor-not-allowed`}
                  aria-pressed={isUsed}
                >
                  {tile.char}
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-center gap-3">
            <button
              type="button"
              disabled={disabled}
              onClick={handleShuffle}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors disabled:opacity-50"
            >
              <Shuffle className="w-3.5 h-3.5" /> Shuffle Tiles
            </button>
            <button
              type="button"
              disabled={disabled || !answer}
              onClick={() => onAnswerChange('')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors disabled:opacity-50"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Clear
            </button>
          </div>
        </div>
      </div>

      <form onSubmit={onSubmit} className="space-y-4">
        <input
          type="text"
          value={answer}
          onChange={(e) => onAnswerChange(e.target.value)}
          placeholder="Tap tiles or type the unscrambled word..."
          disabled={disabled || loading}
          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-5 py-4 text-center text-xl font-semibold tracking-wider text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none disabled:opacity-50"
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
