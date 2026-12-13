/**
 * Local Procedural Challenge Engine
 * Generates dynamic 8-category × 5-tier cognitive challenges on-device
 * for offline alarm dismissal and instant practice mode.
 */

export const CATEGORIES = [
  { id: 'math',    label: 'Math',    emoji: '➗' },
  { id: 'logic',   label: 'Logic',   emoji: '🧩' },
  { id: 'memory',  label: 'Memory',  emoji: '🧠' },
  { id: 'stroop',  label: 'Stroop',  emoji: '🎨' },
  { id: 'word',    label: 'Word',    emoji: '📝' },
  { id: 'pattern', label: 'Pattern', emoji: '🔷' },
  { id: 'riddles', label: 'Riddles', emoji: '❓' },
  { id: 'trivia',  label: 'Trivia',  emoji: '💡' },
];

export const DIFFICULTIES = ['beginner', 'easy', 'medium', 'hard', 'expert'];

const CATEGORY_ALIASES = {
  riddle: 'riddles',
  word_game: 'word',
  wordgame: 'word',
  quiz: 'trivia',
};

const VALID_CATEGORIES = new Set(CATEGORIES.map((c) => c.id));
const VALID_DIFFICULTIES = new Set(DIFFICULTIES);

export function normalizeCategory(category) {
  const raw = String(category || 'math').trim().toLowerCase();
  const mapped = CATEGORY_ALIASES[raw] || raw;
  return VALID_CATEGORIES.has(mapped) ? mapped : 'math';
}

export function normalizeDifficulty(difficulty) {
  const raw = String(difficulty || 'medium').trim().toLowerCase();
  return VALID_DIFFICULTIES.has(raw) ? raw : 'medium';
}

/**
 * Shared strict answer normalizer.
 * Uses strict numeric regex /^-?\d+(\.\d+)?$/ so strings like "2:30" or "3rd"
 * are NOT corrupted by parseFloat().
 */
export function normalizeAnswer(s) {
  if (s === null || s === undefined) return '';
  let v = String(s).trim().toLowerCase();
  if (!v) return '';

  // Check strict numeric before stripping leading punctuation so negative/decimal numbers stay intact
  const trailingStripped = v.replace(/[.,!?;:]+$/, '').trim();
  if (/^-?\d+(\.\d+)?$/.test(trailingStripped)) {
    const n = Number(trailingStripped);
    return Number.isInteger(n) ? String(n) : String(n);
  }

  v = v
    .replace(/^[^\w\s.-]+|[^\w\s]+$/g, '')
    .replace(/^\.+(?!\d)/, '')
    .replace(/^(a|an|the)\s+/, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (/^-?(?:\d+(\.\d+)?|\.\d+)$/.test(v)) {
    const n = Number(v);
    return Number.isInteger(n) ? String(n) : String(n);
  }

  return v;
}

/**
 * Category-aware answer matcher.
 * - For `memory`: tolerates spaces/hyphens between memorized digits (e.g. "4 7 2 9" === "4729")
 *   and preserves leading zeros (e.g. "0482" !== "482").
 * - For all other categories: compares via strict `normalizeAnswer`.
 */
export function isAnswerCorrect(userAnswer, correctAnswer, category = '') {
  if (userAnswer === null || userAnswer === undefined || correctAnswer === null || correctAnswer === undefined) {
    return false;
  }
  const cat = String(category || '').trim().toLowerCase();
  if (cat === 'memory') {
    const cleanUser = String(userAnswer).trim().toLowerCase().replace(/[.,!?;:]+$/, '').replace(/[\s-]+/g, '');
    const cleanExpected = String(correctAnswer).trim().toLowerCase().replace(/[.,!?;:]+$/, '').replace(/[\s-]+/g, '');
    return cleanUser.length > 0 && cleanUser === cleanExpected;
  }
  return normalizeAnswer(userAnswer) === normalizeAnswer(correctAnswer);
}

const lastPickedByPool = new Map();

function pickRandomAvoiding(arr, poolKey, getKey = (item) => item.prompt || item.word) {
  if (!Array.isArray(arr) || arr.length === 0) return null;
  if (arr.length === 1) return arr[0];
  const lastKey = lastPickedByPool.get(poolKey);
  const candidates = lastKey ? arr.filter((item) => getKey(item) !== lastKey) : arr;
  const chosen = pickRandom(candidates.length > 0 ? candidates : arr);
  lastPickedByPool.set(poolKey, getKey(chosen));
  return chosen;
}

function makeId(category) {
  return `local-${category}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function randInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function pickRandom(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function shuffle(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function generateLocalChallenge(category = 'math', difficulty = 'medium') {
  const cat = normalizeCategory(category);
  const tier = normalizeDifficulty(difficulty);

  switch (cat) {
    case 'math':
      return generateMathPuzzle(tier);
    case 'logic':
      return generateLogicPuzzle(tier);
    case 'memory':
      return generateMemoryPuzzle(tier);
    case 'stroop':
      return generateStroopPuzzle(tier);
    case 'word':
      return generateWordPuzzle(tier);
    case 'pattern':
      return generatePatternPuzzle(tier);
    case 'riddles':
      return generateRiddlePuzzle(tier);
    case 'trivia':
      return generateTriviaPuzzle(tier);
    default:
      return generateMathPuzzle(tier);
  }
}

// ─── 1. MATH (5-Tier Procedural) ──────────────────────────────────────────────

function generateMathPuzzle(tier) {
  let prompt;
  let answer;
  let hint;
  let timeLimit = 60;

  if (tier === 'beginner') {
    const a = randInt(5, 25);
    const b = randInt(3, 19);
    if (Math.random() < 0.5) {
      answer = a + b;
      prompt = `What is ${a} + ${b}?`;
      hint = 'Add the ones place first, then the tens place.';
    } else {
      const hi = Math.max(a, b) + 5;
      const lo = Math.min(a, b);
      answer = hi - lo;
      prompt = `What is ${hi} - ${lo}?`;
      hint = 'Count up from the smaller number to check your subtraction.';
    }
    timeLimit = 45;
  } else if (tier === 'easy') {
    if (Math.random() < 0.5) {
      const a = randInt(22, 68);
      const b = randInt(14, 49);
      answer = a + b;
      prompt = `What is ${a} + ${b}?`;
      hint = 'Break the second number into tens and ones.';
    } else {
      const a = randInt(3, 9);
      const b = randInt(3, 9);
      answer = a * b;
      prompt = `What is ${a} × ${b}?`;
      hint = 'Use your standard multiplication table.';
    }
    timeLimit = 45;
  } else if (tier === 'medium') {
    if (Math.random() < 0.5) {
      const a = randInt(7, 16);
      const b = randInt(4, 12);
      answer = a * b;
      prompt = `What is ${a} × ${b}?`;
      hint =
        a > 10
          ? `Split ${a} into 10 and ${a - 10} to multiply faster.`
          : a === 10
          ? `Multiplying by 10 simply appends a 0 to ${b}.`
          : `Break ${b} into smaller parts or use repeated addition for ${a} × ${b}.`;
    } else {
      const a = randInt(4, 11);
      const b = randInt(3, 8);
      const c = randInt(11, 35);
      answer = a * b + c;
      prompt = `What is (${a} × ${b}) + ${c}?`;
      hint = 'Multiply inside the parentheses first, then add.';
    }
    timeLimit = 55;
  } else if (tier === 'hard') {
    if (Math.random() < 0.5) {
      const a = randInt(6, 15);
      const b = randInt(4, 11);
      const c = randInt(12, 40);
      answer = a * b - c;
      prompt = `What is (${a} × ${b}) - ${c}?`;
      hint = 'Compute the product first, then subtract carefully.';
    } else {
      const a = randInt(5, 12);
      const b = randInt(3, 9);
      const c = randInt(4, 9);
      const d = randInt(3, 8);
      answer = a * b + c * d;
      prompt = `What is (${a} × ${b}) + (${c} × ${d})?`;
      hint = 'Evaluate both products separately, then sum them.';
    }
    timeLimit = 60;
  } else {
    // expert
    if (Math.random() < 0.5) {
      const a = randInt(8, 17);
      const b = randInt(5, 12);
      const c = randInt(4, 11);
      answer = a * b + c * c;
      prompt = `What is (${a} × ${b}) + ${c}²?`;
      hint = `Remember ${c}² = ${c} × ${c}.`;
    } else {
      const a = randInt(7, 15);
      const b = randInt(4, 12);
      const c = randInt(3, 8);
      const d = randInt(15, 45);
      answer = (a + b) * c - d;
      prompt = `What is ((${a} + ${b}) × ${c}) - ${d}?`;
      hint = 'Work from the innermost parentheses outward.';
    }
    timeLimit = 75;
  }

  return {
    id: makeId('math'),
    title: 'Math Challenge',
    category: 'math',
    difficulty: tier,
    prompt,
    correct_answer: String(answer),
    hints: [hint],
    time_limit_seconds: timeLimit,
    is_local: true,
    source: 'procedural',
  };
}

// ─── 2. STROOP (Color-Word Interference) ──────────────────────────────────────

const STROOP_COLORS = [
  { name: 'RED',    hex: '#EF4444' },
  { name: 'BLUE',   hex: '#3B82F6' },
  { name: 'GREEN',  hex: '#22C55E' },
  { name: 'YELLOW', hex: '#EAB308' },
  { name: 'PURPLE', hex: '#A855F7' },
  { name: 'ORANGE', hex: '#F97316' },
  { name: 'PINK',   hex: '#EC4899' },
  { name: 'CYAN',   hex: '#06B6D4' },
];

function generateStroopPuzzle(tier) {
  const poolSize =
    tier === 'beginner' ? 4 :
    tier === 'easy'     ? 4 :
    tier === 'medium'   ? 6 :
    tier === 'hard'     ? 7 : 8;

  const palette = STROOP_COLORS.slice(0, poolSize);
  const inkObj = pickRandom(palette);
  const otherColors = palette.filter((c) => c.name !== inkObj.name);
  const wordObj = pickRandom(otherColors);

  const distractors = shuffle(
    otherColors.filter((c) => c.name !== wordObj.name)
  ).slice(0, 2);

  const options = shuffle([
    inkObj.name,
    wordObj.name,
    ...distractors.map((d) => d.name),
  ]);

  const timeLimit =
    tier === 'beginner' ? 30 :
    tier === 'easy'     ? 25 :
    tier === 'medium'   ? 20 :
    tier === 'hard'     ? 15 : 12;

  return {
    id: makeId('stroop'),
    title: 'Stroop Color Test',
    category: 'stroop',
    difficulty: tier,
    prompt: 'Tap the INK COLOR of the word (not what the word says):',
    word: wordObj.name,
    ink_color: inkObj.name,
    ink_hex: inkObj.hex,
    options,
    correct_answer: inkObj.name,
    hints: ['Ignore the text itself — focus only on the color of the letters.'],
    time_limit_seconds: timeLimit,
    is_local: true,
    source: 'procedural',
  };
}

// ─── 3. MEMORY (Two-Phase Sequence Recall) ────────────────────────────────────

function generateMemoryPuzzle(tier) {
  const config = {
    beginner: { len: 4, secs: 6 },
    easy:     { len: 5, secs: 5 },
    medium:   { len: 6, secs: 5 },
    hard:     { len: 7, secs: 4 },
    expert:   { len: 8, secs: 4 },
  }[tier] || { len: 5, secs: 5 };

  const digits = Array.from({ length: config.len }, () => randInt(1, 9));
  const sequence = digits.join(' ');
  const answer = digits.join('');

  return {
    id: makeId('memory'),
    title: 'Memory Recall',
    category: 'memory',
    difficulty: tier,
    prompt: `Memorize this ${config.len}-digit code before it vanishes:`,
    sequence,
    memorize_seconds: config.secs,
    hidden_prompt: `Code hidden! Enter the ${config.len}-digit sequence you memorized:`,
    correct_answer: answer,
    hints: ['Group the digits in pairs or triples while memorizing.'],
    time_limit_seconds: 45,
    is_local: true,
    source: 'procedural',
  };
}

// ─── 4. WORD SCRAMBLE (5-Tier Curated + Shuffled Tiles) ───────────────────────

const WORD_POOLS = {
  beginner: [
    { word: 'DAWN', hint: 'The first light of day.' },
    { word: 'WAKE', hint: 'Stop sleeping in the morning.' },
    { word: 'MIND', hint: 'Where thoughts and memories live.' },
    { word: 'TIME', hint: 'Measured by clocks and calendars.' },
    { word: 'STAR', hint: 'Shines brightly in the night sky.' },
    { word: 'GLOW', hint: 'A soft, steady light.' },
  ],
  easy: [
    { word: 'ALARM', hint: 'Rings to get you out of bed.' },
    { word: 'FOCUS', hint: 'Concentrated mental attention.' },
    { word: 'BRAIN', hint: 'The organ inside your skull.' },
    { word: 'DREAM', hint: 'Stories your mind creates during sleep.' },
    { word: 'SPARK', hint: 'A tiny flash of light or inspiration.' },
    { word: 'CLOCK', hint: 'Shows hours and minutes.' },
  ],
  medium: [
    { word: 'MEMORY', hint: 'Ability to store and recall information.' },
    { word: 'PUZZLE', hint: 'A problem designed to test ingenuity.' },
    { word: 'RHYTHM', hint: 'A regular repeated pattern, like circadian cycles.' },
    { word: 'ENERGY', hint: 'Power and vitality to start the day.' },
    { word: 'BRIGHT', hint: 'Full of light or quick-witted.' },
    { word: 'HABITS', hint: 'Regular behaviors built through repetition.' },
  ],
  hard: [
    { word: 'MORNING', hint: 'The period from sunrise to noon.' },
    { word: 'CLARITY', hint: 'Clearness of thought and perception.' },
    { word: 'ROUTINE', hint: 'A sequence of actions regularly followed.' },
    { word: 'PATTERN', hint: 'A repeated decorative or logical design.' },
    { word: 'INSIGHT', hint: 'A deep, sudden understanding.' },
    { word: 'BALANCE', hint: 'Even distribution of weight or lifestyle.' },
  ],
  expert: [
    { word: 'COGNITIVE',  hint: 'Relating to mental processes of thinking and knowing.' },
    { word: 'ATTENTION',  hint: 'Notice taken of someone or something.' },
    { word: 'DISCIPLINE', hint: 'Training oneself to follow a consistent code.' },
    { word: 'SYNAPSES',   hint: 'Junctions between nerve cells in the brain.' },
    { word: 'CIRCADIAN',  hint: 'Relating to 24-hour biological sleep-wake cycles.' },
    { word: 'AWAKENING',  hint: 'The act of waking from sleep or realizing something.' },
  ],
};

function scrambleWord(word) {
  const letters = word.split('');
  let scrambled = shuffle(letters);
  let attempts = 0;
  while (scrambled.join('') === word && attempts < 10) {
    scrambled = shuffle(letters);
    attempts++;
  }
  if (scrambled.join('') === word) {
    scrambled = [...letters.slice(1), letters[0]];
  }
  return scrambled;
}

function generateWordPuzzle(tier) {
  const entry = pickRandomAvoiding(WORD_POOLS[tier] || WORD_POOLS.medium, `word:${tier}`);
  const letters = scrambleWord(entry.word);

  return {
    id: makeId('word'),
    title: 'Word Scramble',
    category: 'word',
    difficulty: tier,
    prompt: 'Unscramble the letters to form a valid word:',
    scrambled_word: letters.join(' '),
    letters,
    correct_answer: entry.word,
    hints: [entry.hint, `Starts with "${entry.word[0]}" and has ${entry.word.length} letters.`],
    time_limit_seconds: 60,
    is_local: true,
    source: 'procedural',
  };
}

// ─── 5. PATTERN (5-Tier Procedural Sequences) ─────────────────────────────────

function generatePatternPuzzle(tier) {
  let seq;
  let answer;
  let hint;

  if (tier === 'beginner') {
    const start = randInt(2, 15);
    const step = randInt(2, 6);
    seq = [0, 1, 2, 3].map((i) => start + i * step);
    answer = start + 4 * step;
    hint = `Each number increases by ${step}.`;
  } else if (tier === 'easy') {
    if (Math.random() < 0.5) {
      const start = randInt(5, 25);
      const step = randInt(7, 14);
      seq = [0, 1, 2, 3].map((i) => start + i * step);
      answer = start + 4 * step;
      hint = 'Find the constant difference between consecutive numbers.';
    } else {
      const step = randInt(4, 9);
      const start = randInt(50, 90);
      seq = [0, 1, 2, 3].map((i) => start - i * step);
      answer = start - 4 * step;
      hint = 'The sequence decreases by a fixed amount each step.';
    }
  } else if (tier === 'medium') {
    if (Math.random() < 0.5) {
      const start = randInt(2, 5);
      const ratio = Math.random() < 0.7 ? 2 : 3;
      seq = [0, 1, 2, 3].map((i) => start * Math.pow(ratio, i));
      answer = start * Math.pow(ratio, 4);
      hint = `Each term is multiplied by ${ratio}.`;
    } else {
      const base = randInt(2, 6);
      seq = [0, 1, 2, 3].map((i) => (base + i) * (base + i));
      answer = (base + 4) * (base + 4);
      hint = 'Look closely — these are consecutive perfect squares.';
    }
  } else if (tier === 'hard') {
    // Increasing differences: +d, +(d+2), +(d+4), +(d+6)...
    const start = randInt(2, 12);
    const d0 = randInt(2, 5);
    const inc = randInt(2, 4);
    seq = [start];
    for (let i = 0; i < 4; i++) {
      seq.push(seq[seq.length - 1] + d0 + i * inc);
    }
    answer = seq.pop();
    hint = `Look at the gaps between numbers — each gap grows by +${inc}.`;
  } else {
    // expert: 2 * prev + k OR Fibonacci-style
    if (Math.random() < 0.5) {
      const start = randInt(2, 5);
      const k = randInt(1, 5);
      seq = [start];
      for (let i = 0; i < 4; i++) {
        seq.push(seq[seq.length - 1] * 2 + k);
      }
      answer = seq.pop();
      hint = `Try doubling the previous number and adding ${k}.`;
    } else {
      const a = randInt(2, 7);
      const b = randInt(3, 9);
      seq = [a, b, a + b, a + 2 * b, 2 * a + 3 * b];
      answer = 3 * a + 5 * b;
      hint = 'Each number is the sum of the two numbers before it.';
    }
  }

  return {
    id: makeId('pattern'),
    title: 'Pattern Recognition',
    category: 'pattern',
    difficulty: tier,
    prompt: `What number comes next?\n${seq.join(', ')}, __`,
    correct_answer: String(answer),
    hints: [hint],
    time_limit_seconds: 60,
    is_local: true,
    source: 'procedural',
  };
}

// ─── 6. LOGIC (5-Tier Curated Pool with Options) ──────────────────────────────

const LOGIC_POOLS = {
  beginner: [
    {
      prompt: 'Which number is the odd one out: 12, 24, 37, 48?',
      options: ['12', '24', '37', '48'],
      answer: '37',
      hint: 'Check which number is not divisible by 2.',
    },
    {
      prompt: 'If today is Monday, what day is two days after tomorrow?',
      options: ['Wednesday', 'Thursday', 'Friday', 'Tuesday'],
      answer: 'Thursday',
      hint: 'Tomorrow is Tuesday; count 2 days forward.',
    },
    {
      prompt: 'All cats are mammals. Whiskers is a cat. Therefore, Whiskers is a:',
      options: ['Mammal', 'Reptile', 'Bird', 'Fish'],
      answer: 'Mammal',
      hint: 'Apply basic deductive reasoning.',
    },
  ],
  easy: [
    {
      prompt: 'If ALL BLOOPS are FOOS, and ALL FOOS are LAAS, are ALL BLOOPS definitely LAAS?',
      options: ['Yes', 'No', 'Only some', 'Cannot be determined'],
      answer: 'Yes',
      hint: 'Picture nested circles: Bloops inside Foos inside Laas.',
    },
    {
      prompt: 'Anna is taller than Ben. Ben is taller than Cara. Who is the shortest?',
      options: ['Anna', 'Ben', 'Cara', 'Cannot tell'],
      answer: 'Cara',
      hint: 'Order them from tallest to shortest: Anna > Ben > Cara.',
    },
    {
      prompt: 'Which word does NOT belong with the others?',
      options: ['Triangle', 'Square', 'Circle', 'Cube'],
      answer: 'Cube',
      hint: 'Compare 2D shapes vs. 3D shapes.',
    },
  ],
  medium: [
    {
      prompt: 'A clock shows 3:00. What is the smaller angle in degrees between the hour and minute hands?',
      options: ['60', '75', '90', '120'],
      answer: '90',
      hint: 'Each hour mark represents 30 degrees (360° / 12).',
    },
    {
      prompt: 'You overtake the person in 2nd place during a race. What place are you in now?',
      options: ['1st', '2nd', '3rd', '4th'],
      answer: '2nd',
      hint: 'You took their spot, not the leader’s spot.',
    },
    {
      prompt: 'If it takes 5 machines 5 minutes to make 5 widgets, how many minutes does it take 100 machines to make 100 widgets?',
      options: ['1', '5', '20', '100'],
      answer: '5',
      hint: 'Each individual machine takes 5 minutes to make 1 widget.',
    },
  ],
  hard: [
    {
      prompt: 'A lily pad doubles in size every day. It covers the whole pond on Day 48. On which day did it cover HALF the pond?',
      options: ['Day 24', 'Day 36', 'Day 46', 'Day 47'],
      answer: 'Day 47',
      hint: 'Work backwards one day from Day 48.',
    },
    {
      prompt: 'A bat and a ball cost $1.10 total. The bat costs $1.00 more than the ball. How much does the ball cost?',
      options: ['$0.05', '$0.10', '$0.15', '$0.50'],
      answer: '$0.05',
      hint: 'If the ball were $0.10, the bat would be $1.10 (total $1.20).',
    },
    {
      prompt: 'If some Pens are Pencils and no Pencils are Erasers, which statement MUST be true?',
      options: [
        'Some Pens are not Erasers',
        'No Pens are Erasers',
        'All Erasers are Pens',
        'All Pens are Pencils',
      ],
      answer: 'Some Pens are not Erasers',
      hint: 'The Pens that are Pencils cannot be Erasers.',
    },
  ],
  expert: [
    {
      prompt: 'In a room of 23 people, the probability that at least two share a birthday is closest to:',
      options: ['6%', '25%', '50%', '75%'],
      answer: '50%',
      hint: 'Famous Birthday Paradox: 23 people yield 253 pairs!',
    },
    {
      prompt: 'You have 3 switches outside a closed room controlling 3 bulbs inside. You may enter the room once. How many bulbs can you uniquely identify?',
      options: ['1', '2', '3', 'None'],
      answer: '3',
      hint: 'Use both light and heat (leave one switch on for a few minutes, then turn it off).',
    },
    {
      prompt: 'A snail climbs 3m up a 10m wall each day and slips 2m each night. On which day does it reach the top?',
      options: ['Day 7', 'Day 8', 'Day 9', 'Day 10'],
      answer: 'Day 8',
      hint: 'At the end of Day 7 it is at 7m; on Day 8 it climbs 3m to hit 10m before nightfall.',
    },
  ],
};

function generateLogicPuzzle(tier) {
  const item = pickRandomAvoiding(LOGIC_POOLS[tier] || LOGIC_POOLS.medium, `logic:${tier}`);
  return {
    id: makeId('logic'),
    title: 'Logic Puzzle',
    category: 'logic',
    difficulty: tier,
    prompt: item.prompt,
    options: shuffle(item.options),
    correct_answer: item.answer,
    hints: [item.hint],
    time_limit_seconds: 60,
    is_local: true,
    source: 'curated',
  };
}

// ─── 7. RIDDLES (5-Tier Curated Pool) ─────────────────────────────────────────

const RIDDLE_POOLS = {
  beginner: [
    { prompt: 'What has to be broken before you can use it?', answer: 'EGG', hint: 'You crack it for breakfast.' },
    { prompt: 'What gets wetter the more it dries?', answer: 'TOWEL', hint: 'You use it after a shower.' },
    { prompt: 'What has hands, a face, and runs all day, yet cannot walk?', answer: 'CLOCK', hint: 'It tells time.' },
  ],
  easy: [
    { prompt: 'What has keys that open no locks and space but no room?', answer: 'KEYBOARD', hint: 'You type on it.' },
    { prompt: 'What goes up but never comes down?', answer: 'AGE', hint: 'It increases every birthday.' },
    { prompt: 'What can you catch, but never throw?', answer: 'COLD', hint: 'Makes you sneeze.' },
  ],
  medium: [
    { prompt: 'I speak without a mouth and hear without ears. I come alive with wind. What am I?', answer: 'ECHO', hint: 'Shout in a canyon to hear it.' },
    { prompt: 'The more of this there is, the less you see. What is it?', answer: 'DARKNESS', hint: 'Happens when the lights go out.' },
    { prompt: 'I have cities, but no houses; mountains, but no trees; and water, but no fish. What am I?', answer: 'MAP', hint: 'Used for navigation.' },
  ],
  hard: [
    { prompt: 'What belongs to you, yet other people use it far more than you do?', answer: 'NAME', hint: 'People call you by it.' },
    { prompt: 'Forward I am heavy, backward I am not. What word am I?', answer: 'TON', hint: 'Spell the unit of weight backwards.' },
    { prompt: 'I am tall when I am young, and short when I am old. What am I?', answer: 'CANDLE', hint: 'It melts as it burns.' },
  ],
  expert: [
    { prompt: 'The person who makes it sells it. The person who buys it never uses it. The person who uses it never sees it. What is it?', answer: 'COFFIN', hint: 'Used at a funeral.' },
    { prompt: 'I follow you all day long, vanish in the dark, and mimic your every move. What am I?', answer: 'SHADOW', hint: 'Created by blocking light.' },
    { prompt: 'What five-letter word becomes shorter when you add two letters to it?', answer: 'SHORT', hint: 'Add "er" to the end.' },
  ],
};

function generateRiddlePuzzle(tier) {
  const item = pickRandomAvoiding(RIDDLE_POOLS[tier] || RIDDLE_POOLS.medium, `riddles:${tier}`);
  return {
    id: makeId('riddles'),
    title: 'Brain Riddle',
    category: 'riddles',
    difficulty: tier,
    prompt: item.prompt,
    correct_answer: item.answer,
    hints: [item.hint],
    time_limit_seconds: 60,
    is_local: true,
    source: 'curated',
  };
}

// ─── 8. TRIVIA (5-Tier Curated MCQ Pool) ──────────────────────────────────────

const TRIVIA_POOLS = {
  beginner: [
    {
      prompt: 'Which planet is known as the Red Planet?',
      options: ['Venus', 'Mars', 'Jupiter', 'Saturn'],
      answer: 'Mars',
      hint: 'Its iron-rich dust gives it a rusty color.',
    },
    {
      prompt: 'How many continents are there on Earth?',
      options: ['5', '6', '7', '8'],
      answer: '7',
      hint: 'Asia, Africa, North America, South America, Antarctica, Europe, Australia.',
    },
    {
      prompt: 'What gas do plants primarily absorb from the atmosphere for photosynthesis?',
      options: ['Oxygen', 'Nitrogen', 'Carbon Dioxide', 'Helium'],
      answer: 'Carbon Dioxide',
      hint: 'Its chemical formula is CO₂.',
    },
  ],
  easy: [
    {
      prompt: 'What is the chemical symbol for Gold?',
      options: ['Gd', 'Go', 'Ag', 'Au'],
      answer: 'Au',
      hint: 'Comes from the Latin word "aurum".',
    },
    {
      prompt: 'Which organ in the human body consumes about 20% of the body’s oxygen and energy?',
      options: ['Heart', 'Liver', 'Brain', 'Lungs'],
      answer: 'Brain',
      hint: 'It is the command center of your nervous system.',
    },
    {
      prompt: 'What is the largest ocean on Earth?',
      options: ['Atlantic Ocean', 'Indian Ocean', 'Arctic Ocean', 'Pacific Ocean'],
      answer: 'Pacific Ocean',
      hint: 'It lies between Asia/Australia and the Americas.',
    },
  ],
  medium: [
    {
      prompt: 'Which stage of sleep is most strongly associated with vivid dreaming?',
      options: ['Stage 1 NREM', 'Stage 2 NREM', 'Deep Slow-Wave Sleep', 'REM Sleep'],
      answer: 'REM Sleep',
      hint: 'Stands for Rapid Eye Movement.',
    },
    {
      prompt: 'What is the speed of light in a vacuum (approximately)?',
      options: ['30,000 km/s', '150,000 km/s', '300,000 km/s', '1,000,000 km/s'],
      answer: '300,000 km/s',
      hint: 'Roughly 3 × 10⁸ meters per second.',
    },
    {
      prompt: 'Which hormone primarily regulates the human sleep-wake cycle?',
      options: ['Adrenaline', 'Melatonin', 'Insulin', 'Dopamine'],
      answer: 'Melatonin',
      hint: 'Produced by the pineal gland in darkness.',
    },
  ],
  hard: [
    {
      prompt: 'Which scientist formulated the three laws of planetary motion?',
      options: ['Galileo Galilei', 'Johannes Kepler', 'Nikola Tesla', 'Niels Bohr'],
      answer: 'Johannes Kepler',
      hint: 'He discovered that planetary orbits are elliptical.',
    },
    {
      prompt: 'What is the powerhouse organelle responsible for producing ATP in eukaryotic cells?',
      options: ['Ribosome', 'Golgi Apparatus', 'Mitochondrion', 'Lysosome'],
      answer: 'Mitochondrion',
      hint: 'It has its own small circular DNA.',
    },
    {
      prompt: 'In computer science, what is the worst-case time complexity of binary search on a sorted array of n items?',
      options: ['O(1)', 'O(log n)', 'O(n)', 'O(n log n)'],
      answer: 'O(log n)',
      hint: 'The search space is halved on every comparison.',
    },
  ],
  expert: [
    {
      prompt: 'Which brain region acts as the master circadian pacemaker in mammals?',
      options: ['Amygdala', 'Hippocampus', 'Suprachiasmatic Nucleus', 'Cerebellum'],
      answer: 'Suprachiasmatic Nucleus',
      hint: 'Located in the hypothalamus, abbreviated SCN.',
    },
    {
      prompt: 'Which psychological phenomenon describes the delay in reaction time between congruent and incongruent color-word stimuli?',
      options: ['Halo Effect', 'Stroop Effect', 'Zeigarnik Effect', 'Dunning-Kruger Effect'],
      answer: 'Stroop Effect',
      hint: 'Named after John Ridley Stroop in 1935.',
    },
    {
      prompt: 'What is the only even prime number?',
      options: ['0', '2', '4', '6'],
      answer: '2',
      hint: 'Every larger even number is divisible by 2.',
    },
  ],
};

function generateTriviaPuzzle(tier) {
  const item = pickRandomAvoiding(TRIVIA_POOLS[tier] || TRIVIA_POOLS.medium, `trivia:${tier}`);
  return {
    id: makeId('trivia'),
    title: 'Quick Trivia',
    category: 'trivia',
    difficulty: tier,
    prompt: item.prompt,
    options: shuffle(item.options),
    correct_answer: item.answer,
    hints: [item.hint],
    time_limit_seconds: 45,
    is_local: true,
    source: 'curated',
  };
}
