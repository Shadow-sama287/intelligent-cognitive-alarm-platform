import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  FaArrowLeft,
  FaBrain,
  FaWandMagicSparkles,
  FaBookOpen,
  FaFire,
  FaCircleCheck,
  FaBullseye,
  FaGaugeHigh,
  FaMicrochip,
} from "react-icons/fa6";
import { ChallengeWidget } from "../components/challenges/ChallengeWidget";
import { apiClient } from "../api/client";

function normalizeAnswer(value) {
  let cleaned = String(value ?? "").trim().toLowerCase();
  cleaned = cleaned.replace(/^[^\w\s-]+|[^\w\s]+$/g, "");
  cleaned = cleaned.replace(/^(a|an|the)\s+/i, "");
  cleaned = cleaned.replace(/\s+/g, " ").trim();
  if (/^-?\d+(\.\d+)?$/.test(cleaned)) {
    const parsed = parseFloat(cleaned);
    if (!Number.isNaN(parsed)) {
      return String(parsed);
    }
  }
  return cleaned;
}

const CATEGORIES = [
  { id: "math", label: "Math Problems" },
  { id: "logic", label: "Logic Puzzles" },
  { id: "memory", label: "Memory Challenges" },
  { id: "stroop", label: "Stroop Color Test" },
  { id: "word", label: "Word Games" },
  { id: "pattern", label: "Pattern Recognition" },
  { id: "riddles", label: "Riddles" },
  { id: "trivia", label: "Quick Quizzes" },
];

const DIFFICULTIES = [
  { id: "beginner", label: "Beginner" },
  { id: "easy", label: "Easy" },
  { id: "medium", label: "Medium" },
  { id: "hard", label: "Hard" },
  { id: "expert", label: "Expert" },
];

const STROOP_PALETTE = [
  { name: "RED", hex: "#ef4444" },
  { name: "BLUE", hex: "#3b82f6" },
  { name: "GREEN", hex: "#22c55e" },
  { name: "YELLOW", hex: "#eab308" },
  { name: "PURPLE", hex: "#a855f7" },
  { name: "ORANGE", hex: "#f97316" },
  { name: "PINK", hex: "#ec4899" },
  { name: "CYAN", hex: "#06b6d4" },
];

const randInt = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;

const shuffleArray = (arr) => {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
};

const makeUid = () =>
  `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

const scrambleWord = (word) => {
  const letters = word.toUpperCase().split("");
  let scrambled = shuffleArray(letters);
  let tries = 0;
  while (scrambled.join("") === word.toUpperCase() && tries < 8) {
    scrambled = shuffleArray(letters);
    tries += 1;
  }
  return scrambled;
};

// Curated bank covering logic, word, riddles, trivia across all 5 canonical tiers
const CURATED_BANK = {
  logic: {
    beginner: [
      {
        prompt: "If all Bloops are Razzies and all Razzies are Lizzies, are all Bloops definitely Lizzies?",
        options: ["Yes", "No", "Only some", "Cannot determine"],
        answer: "Yes",
        hints: ["Follow the chain: Bloops → Razzies → Lizzies."],
        time_limit_seconds: 35,
      },
      {
        prompt: "Maya is taller than Sam. Sam is taller than Leo. Who is the shortest?",
        options: ["Maya", "Sam", "Leo", "Sam and Leo"],
        answer: "Leo",
        hints: ["Order them from tallest to shortest: Maya > Sam > Leo."],
        time_limit_seconds: 35,
      },
    ],
    easy: [
      {
        prompt: "Every square is a rectangle. Shape X is not a rectangle. What can we conclude about Shape X?",
        options: ["It is not a square", "It is a triangle", "It might be a square", "It has 3 sides"],
        answer: "It is not a square",
        hints: ["Use the contrapositive: if A → B, then not B → not A."],
        time_limit_seconds: 40,
      },
      {
        prompt: "In a race, you overtake the person in 2nd place. What place are you in now?",
        options: ["1st", "2nd", "3rd", "4th"],
        answer: "2nd",
        hints: ["You took the spot of the runner who was in 2nd."],
        time_limit_seconds: 35,
      },
    ],
    medium: [
      {
        prompt: "A clock shows 3:15. What is the angle (in degrees) between the hour and minute hands?",
        options: ["0", "7.5", "15", "22.5"],
        answer: "7.5",
        hints: ["The minute hand is at 90°, and the hour hand moves 0.5° per minute past 3:00."],
        time_limit_seconds: 45,
      },
      {
        prompt: "Three boxes are labeled 'Apples', 'Oranges', and 'Mixed' — all labels are WRONG. You pick one fruit from 'Mixed' and get an apple. What is actually inside 'Oranges'?",
        options: ["Apples", "Oranges", "Mixed", "Empty"],
        answer: "Mixed",
        hints: ["'Mixed' must be Apples. Since 'Oranges' can't be Oranges or Apples, it must be Mixed."],
        time_limit_seconds: 50,
      },
    ],
    hard: [
      {
        prompt: "You have 8 identical-looking balls; one is heavier. What is the minimum number of balance-scale weighings needed to guarantee finding it?",
        options: ["1", "2", "3", "4"],
        answer: "2",
        hints: ["Split the 8 balls into groups of 3, 3, and 2 for the first weighing."],
        time_limit_seconds: 50,
      },
      {
        prompt: "If 5 machines take 5 minutes to make 5 widgets, how many minutes would 100 machines take to make 100 widgets?",
        options: ["1", "5", "20", "100"],
        answer: "5",
        hints: ["Find the rate of a single machine first."],
        time_limit_seconds: 45,
      },
    ],
    expert: [
      {
        prompt: "A snail climbs 3m up a 10m wall each day and slips 2m down each night. On which day does it reach the top?",
        options: ["7", "8", "9", "10"],
        answer: "8",
        hints: ["After 7 full days it is at 7m; on Day 8 it climbs 3m and reaches 10m before slipping."],
        time_limit_seconds: 55,
      },
      {
        prompt: "There are 12 coins and 1 counterfeit (unknown whether heavier or lighter). What is the minimum number of balance-scale weighings to guarantee identifying it?",
        options: ["2", "3", "4", "5"],
        answer: "3",
        hints: ["Each weighing has 3 outcomes (left, right, balanced), giving 3^3 = 27 states for 24 possibilities."],
        time_limit_seconds: 60,
      },
    ],
  },

  word: {
    beginner: [
      { word: "MANGO", hint: "A sweet tropical yellow-orange fruit." },
      { word: "CLOUD", hint: "White and fluffy in the sky." },
      { word: "TRAIN", hint: "Travels along steel tracks." },
    ],
    easy: [
      { word: "PLANET", hint: "Orbits a star in space." },
      { word: "BRIDGE", hint: "Structure built to span a river or road." },
      { word: "GARDEN", hint: "A plot of land for growing flowers or vegetables." },
    ],
    medium: [
      { word: "DOPAMINE", hint: "A neurotransmitter linked to motivation and reward." },
      { word: "HORIZON", hint: "The line where earth and sky appear to meet." },
      { word: "COMPASS", hint: "Magnetic instrument that points north." },
    ],
    hard: [
      { word: "COGNITIVE", hint: "Related to mental processes like memory and reasoning." },
      { word: "ALGORITHM", hint: "Step-by-step procedure for solving a problem." },
      { word: "SYNAPSE", hint: "Junction between two nerve cells." },
    ],
    expert: [
      { word: "CIRCADIAN", hint: "Internal ~24-hour biological sleep-wake rhythm." },
      { word: "LABYRINTH", hint: "An intricate maze of paths and passages." },
      { word: "MNEMONIC", hint: "A memory aid or pattern of letters/associations." },
    ],
  },

  riddles: {
    beginner: [
      {
        prompt: "What has hands but cannot clap?",
        options: ["Clock", "Chair", "Glove", "Tree"],
        answer: "Clock",
        hints: ["It hangs on a wall or sits on your wrist."],
        time_limit_seconds: 35,
      },
      {
        prompt: "What has to be broken before you can use it?",
        options: ["Egg", "Glass", "Lock", "Pencil"],
        answer: "Egg",
        hints: ["Common breakfast food."],
        time_limit_seconds: 35,
      },
    ],
    easy: [
      {
        prompt: "I speak without a mouth and hear without ears. I have no body, but I come alive with wind. What am I?",
        answer: "echo",
        hints: ["Shout in a canyon and you will hear me."],
        time_limit_seconds: 45,
      },
      {
        prompt: "What gets wetter the more it dries?",
        answer: "towel",
        hints: ["You reach for it right after a shower."],
        time_limit_seconds: 40,
      },
    ],
    medium: [
      {
        prompt: "What has keys that open no locks, space but no room, and lets you enter without going inside?",
        answer: "keyboard",
        hints: ["You are probably using one right now."],
        time_limit_seconds: 45,
      },
      {
        prompt: "The more of this there is, the less you see. What is it?",
        answer: "darkness",
        hints: ["It fills a room when you turn off the lights."],
        time_limit_seconds: 45,
      },
    ],
    hard: [
      {
        prompt: "I have cities, but no houses. I have mountains, but no trees. I have water, but no fish. What am I?",
        answer: "map",
        hints: ["Travelers use me to navigate."],
        time_limit_seconds: 50,
      },
      {
        prompt: "Forward I am heavy, but backward I am not. What word am I?",
        answer: "ton",
        hints: ["Spell a unit of weight backward."],
        time_limit_seconds: 50,
      },
    ],
    expert: [
      {
        prompt: "What is seen in the middle of March and April that can't be seen at the beginning or end of either month?",
        answer: "r",
        hints: ["Look closely at the spelling of the two month names."],
        time_limit_seconds: 50,
      },
      {
        prompt: "The person who makes it sells it. The person who buys it never uses it. The person who uses it never sees it. What is it?",
        answer: "coffin",
        hints: ["It is used at the very end of life."],
        time_limit_seconds: 55,
      },
    ],
  },

  trivia: {
    beginner: [
      {
        prompt: "What is the capital city of France?",
        options: ["London", "Paris", "Berlin", "Rome"],
        answer: "Paris",
        hints: ["Home to the Eiffel Tower."],
        time_limit_seconds: 30,
      },
      {
        prompt: "Which planet is known as the Red Planet?",
        options: ["Venus", "Mars", "Jupiter", "Saturn"],
        answer: "Mars",
        hints: ["Fourth planet from the Sun."],
        time_limit_seconds: 30,
      },
    ],
    easy: [
      {
        prompt: "What is the chemical symbol for Gold?",
        options: ["Gd", "Go", "Ag", "Au"],
        answer: "Au",
        hints: ["Comes from the Latin word 'aurum'."],
        time_limit_seconds: 30,
      },
      {
        prompt: "How many continents are there on Earth?",
        options: ["5", "6", "7", "8"],
        answer: "7",
        hints: ["Asia, Africa, North America, South America, Antarctica, Europe, Australia."],
        time_limit_seconds: 30,
      },
    ],
    medium: [
      {
        prompt: "In which year did the Apollo 11 moon landing take place?",
        options: ["1965", "1969", "1971", "1973"],
        answer: "1969",
        hints: ["The final year of the 1960s."],
        time_limit_seconds: 35,
      },
      {
        prompt: "Which part of the brain is primarily responsible for consolidating short-term memory into long-term memory?",
        options: ["Hippocampus", "Cerebellum", "Medulla", "Occipital lobe"],
        answer: "Hippocampus",
        hints: ["Named after its seahorse-like shape."],
        time_limit_seconds: 40,
      },
    ],
    hard: [
      {
        prompt: "What is the approximate speed of light in vacuum (in km/s)?",
        options: ["150,000", "300,000", "450,000", "600,000"],
        answer: "300,000",
        hints: ["Roughly 3 × 10^8 meters per second."],
        time_limit_seconds: 40,
      },
      {
        prompt: "Which hormone regulates the human sleep-wake circadian cycle?",
        options: ["Cortisol", "Melatonin", "Insulin", "Adrenaline"],
        answer: "Melatonin",
        hints: ["Secreted by the pineal gland when it gets dark."],
        time_limit_seconds: 40,
      },
    ],
    expert: [
      {
        prompt: "What is the only metal that is liquid at standard room temperature (25°C)?",
        options: ["Gallium", "Mercury", "Cesium", "Bromine"],
        answer: "Mercury",
        hints: ["Its chemical symbol is Hg."],
        time_limit_seconds: 40,
      },
      {
        prompt: "Who formulated the three laws of planetary motion?",
        options: ["Galileo Galilei", "Johannes Kepler", "Isaac Newton", "Tycho Brahe"],
        answer: "Johannes Kepler",
        hints: ["German astronomer who worked with Tycho Brahe's observations."],
        time_limit_seconds: 45,
      },
    ],
  },
};

const generateProceduralMath = (difficulty) => {
  if (difficulty === "beginner") {
    const a = randInt(4, 18);
    const b = randInt(3, 15);
    const isAdd = Math.random() > 0.4;
    return {
      category: "math",
      difficulty,
      prompt: `What is ${isAdd ? `${a} + ${b}` : `${a + b} - ${b}`}?`,
      correct_answer: String(isAdd ? a + b : a),
      hints: ["Take it step by step using mental arithmetic."],
      time_limit_seconds: 30,
    };
  }
  if (difficulty === "easy") {
    const a = randInt(6, 14);
    const b = randInt(3, 9);
    const c = randInt(4, 15);
    return {
      category: "math",
      difficulty,
      prompt: `Calculate: ${a} × ${b} + ${c}`,
      correct_answer: String(a * b + c),
      hints: [`Multiply ${a} × ${b} first, then add ${c}.`],
      time_limit_seconds: 35,
    };
  }
  if (difficulty === "medium") {
    const a = randInt(12, 28);
    const b = randInt(6, 16);
    const c = randInt(3, 8);
    const d = randInt(5, 25);
    return {
      category: "math",
      difficulty,
      prompt: `Solve: (${a} + ${b}) × ${c} - ${d}`,
      correct_answer: String((a + b) * c - d),
      hints: [`Start inside the parentheses: ${a} + ${b} = ${a + b}.`],
      time_limit_seconds: 45,
    };
  }
  if (difficulty === "hard") {
    const x = randInt(5, 19);
    const m = randInt(3, 8);
    const k = randInt(7, 25);
    const rhs = m * x + k;
    return {
      category: "math",
      difficulty,
      prompt: `Solve for x: ${m}x + ${k} = ${rhs}`,
      correct_answer: String(x),
      hints: [`Subtract ${k} from ${rhs}, then divide by ${m}.`],
      time_limit_seconds: 45,
    };
  }
  // expert
  const base = randInt(2, 5);
  const exp = base === 2 ? randInt(5, 7) : randInt(3, 4);
  const sub = randInt(12, 48);
  const mult = randInt(3, 9);
  const result = Math.pow(base, exp) - sub + mult * 4;
  return {
    category: "math",
    difficulty,
    prompt: `Evaluate: ${base}^${exp} - ${sub} + (${mult} × 4)`,
    correct_answer: String(result),
    hints: [`Compute ${base}^${exp} = ${Math.pow(base, exp)} first.`],
    time_limit_seconds: 55,
  };
};

const generateProceduralStroop = (difficulty) => {
  const poolSize =
    difficulty === "beginner"
      ? 4
      : difficulty === "easy"
        ? 5
        : difficulty === "medium"
          ? 6
          : difficulty === "hard"
            ? 7
            : 8;
  const pool = STROOP_PALETTE.slice(0, poolSize);
  const wordObj = pool[randInt(0, pool.length - 1)];
  const inkCandidates = pool.filter((c) => c.name !== wordObj.name);
  const inkObj = inkCandidates[randInt(0, inkCandidates.length - 1)];

  const distractors = shuffleArray(pool.filter((c) => c.name !== inkObj.name)).slice(0, 3);
  const options = shuffleArray([inkObj.name, ...distractors.map((d) => d.name)]);

  const timeByDiff = {
    beginner: 30,
    easy: 25,
    medium: 20,
    hard: 18,
    expert: 15,
  };

  return {
    category: "stroop",
    difficulty,
    prompt: "Select the INK color of the word below (ignore what the word says):",
    word: wordObj.name,
    ink_color: inkObj.name,
    ink_hex: inkObj.hex,
    options,
    correct_answer: inkObj.name,
    hints: ["Focus only on the visual color of the letters, not the spelling."],
    time_limit_seconds: timeByDiff[difficulty] || 25,
  };
};

const generateProceduralMemory = (difficulty) => {
  const config = {
    beginner: { len: 4, memSec: 5, timeLimit: 35, alphanumeric: false },
    easy: { len: 5, memSec: 5, timeLimit: 35, alphanumeric: false },
    medium: { len: 6, memSec: 5, timeLimit: 40, alphanumeric: false },
    hard: { len: 7, memSec: 4, timeLimit: 45, alphanumeric: true },
    expert: { len: 8, memSec: 4, timeLimit: 50, alphanumeric: true },
  }[difficulty] || { len: 5, memSec: 5, timeLimit: 35, alphanumeric: false };

  const chars = config.alphanumeric
    ? "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"
    : "0123456789";

  const items = [];
  for (let i = 0; i < config.len; i++) {
    items.push(chars[randInt(0, chars.length - 1)]);
  }
  const sequence = items.join(" ");

  return {
    category: "memory",
    difficulty,
    prompt: `Memorize this ${config.len}-item sequence before it disappears:`,
    hidden_prompt: `Enter the ${config.len}-item sequence you just memorized (spaces optional):`,
    sequence,
    memorize_seconds: config.memSec,
    correct_answer: sequence,
    hints: [`Group the sequence into chunks of 2 or 3. It starts with "${items[0]}".`],
    time_limit_seconds: config.timeLimit,
  };
};

const generateProceduralPattern = (difficulty) => {
  if (difficulty === "beginner") {
    const start = randInt(2, 12);
    const step = randInt(2, 7);
    const seq = [0, 1, 2, 3].map((i) => start + i * step);
    return {
      category: "pattern",
      difficulty,
      prompt: `Find the next number in the sequence: ${seq.join(", ")}, ?`,
      correct_answer: String(start + 4 * step),
      hints: [`Each number increases by ${step}.`],
      time_limit_seconds: 30,
    };
  }
  if (difficulty === "easy") {
    const start = randInt(2, 5);
    const ratio = randInt(2, 3);
    const seq = [0, 1, 2, 3].map((i) => start * Math.pow(ratio, i));
    return {
      category: "pattern",
      difficulty,
      prompt: `Find the next number: ${seq.join(", ")}, ?`,
      correct_answer: String(start * Math.pow(ratio, 4)),
      hints: [`Each term is multiplied by ${ratio}.`],
      time_limit_seconds: 35,
    };
  }
  if (difficulty === "medium") {
    const start = randInt(3, 9);
    const seq = [start];
    for (let i = 0; i < 3; i++) {
      seq.push(seq[seq.length - 1] * 2 + 1);
    }
    const next = seq[seq.length - 1] * 2 + 1;
    return {
      category: "pattern",
      difficulty,
      prompt: `What comes next? ${seq.join(", ")}, ?`,
      correct_answer: String(next),
      hints: ["Try doubling the previous number and adding 1."],
      time_limit_seconds: 40,
    };
  }
  if (difficulty === "hard") {
    const offset = randInt(2, 5);
    const seq = [0, 1, 2, 3].map((i) => (offset + i) * (offset + i) + i);
    const next = (offset + 4) * (offset + 4) + 4;
    return {
      category: "pattern",
      difficulty,
      prompt: `Find the next term: ${seq.join(", ")}, ?`,
      correct_answer: String(next),
      hints: ["Look at the differences between consecutive terms — they grow by 2 each step."],
      time_limit_seconds: 45,
    };
  }
  // expert: Fibonacci-like with custom seeds
  const a = randInt(2, 6);
  const b = randInt(3, 9);
  const seq = [a, b];
  for (let i = 0; i < 4; i++) {
    seq.push(seq[seq.length - 1] + seq[seq.length - 2]);
  }
  const next = seq[seq.length - 1] + seq[seq.length - 2];
  return {
    category: "pattern",
    difficulty,
    prompt: `Identify the next number in this sequence: ${seq.join(", ")}, ?`,
    correct_answer: String(next),
    hints: ["Add the last two numbers together to get the next one."],
    time_limit_seconds: 50,
  };
};

const generateLocalChallenge = (category, difficulty, lastKey = null) => {
  if (category === "math") {
    return { ...generateProceduralMath(difficulty), _uid: makeUid(), _source: "procedural" };
  }
  if (category === "stroop") {
    return { ...generateProceduralStroop(difficulty), _uid: makeUid(), _source: "procedural" };
  }
  if (category === "memory") {
    return { ...generateProceduralMemory(difficulty), _uid: makeUid(), _source: "procedural" };
  }
  if (category === "pattern") {
    return { ...generateProceduralPattern(difficulty), _uid: makeUid(), _source: "procedural" };
  }

  if (category === "word") {
    const bucket = CURATED_BANK.word[difficulty] || CURATED_BANK.word.medium;
    const filtered = bucket.filter((w) => !lastKey || w.word.toLowerCase() !== lastKey);
    const pool = filtered.length > 0 ? filtered : bucket;
    const picked = pool[randInt(0, pool.length - 1)];
    const letters = scrambleWord(picked.word);
    return {
      category: "word",
      difficulty,
      prompt: `Unscramble the letters (${picked.word.length} letters):`,
      scrambled_word: letters.join(""),
      letters,
      correct_answer: picked.word.toLowerCase(),
      hints: [picked.hint, `Starts with "${picked.word[0]}".`],
      time_limit_seconds: difficulty === "beginner" || difficulty === "easy" ? 35 : 45,
      _uid: makeUid(),
      _source: "bank",
    };
  }

  const bucket =
    CURATED_BANK[category]?.[difficulty] ||
    CURATED_BANK[category]?.medium ||
    CURATED_BANK.logic.medium;

  const nonRepeating = bucket.filter((item) => item.prompt !== lastKey);
  const pool = nonRepeating.length > 0 ? nonRepeating : bucket;
  const picked = pool[randInt(0, pool.length - 1)];

  return {
    ...picked,
    category,
    difficulty,
    correct_answer: picked.correct_answer || picked.answer,
    _uid: makeUid(),
    _source: "bank",
  };
};

const resolveSourceType = (data, fallbackSource) => {
  const raw = String(data?.source || data?.generator || "").toLowerCase();
  if (raw.includes("llm") || raw.includes("gemini") || raw.includes("ai")) return "ai";
  if (raw.includes("fallback") || raw.includes("procedural")) return "procedural";
  if (raw.includes("db") || raw.includes("mongo") || raw.includes("bank") || raw.includes("curated")) {
    return "bank";
  }
  if (data?.is_ai_generated === true) return "ai";
  if (data?.is_ai_generated === false) return "bank";
  return fallbackSource;
};

const SOURCE_BADGE_MAP = {
  ai: {
    label: "AI Generated",
    icon: FaWandMagicSparkles,
    className:
      "text-amber-600 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/60",
  },
  bank: {
    label: "Curated Bank",
    icon: FaBookOpen,
    className:
      "text-indigo-600 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800/60",
  },
  procedural: {
    label: "Procedural",
    icon: FaMicrochip,
    className:
      "text-emerald-600 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/60",
  },
};

const TOAST_STYLES = {
  success:
    "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800",
  info:
    "bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800",
  error:
    "bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800",
};

export default function Practice() {
  const [toast, setToast] = useState(null);
  const [mode, setMode] = useState("static"); // 'static' | 'generate'
  const [selectedCategory, setSelectedCategory] = useState("math");
  const [selectedDifficulty, setSelectedDifficulty] = useState("medium");

  const [challenge, setChallenge] = useState(null);
  const [isActive, setIsActive] = useState(false);
  const [loadingChallenge, setLoadingChallenge] = useState(false);

  // Live Session HUD stats
  const [sessionStats, setSessionStats] = useState({
    streak: 0,
    solved: 0,
    attempts: 0,
    totalSolveSeconds: 0,
  });

  const lastKeyRef = useRef(null);
  const requestIdRef = useRef(0);

  // Load local challenge whenever category/difficulty/mode changes in static mode
  useEffect(() => {
    requestIdRef.current += 1;
    if (mode === "static") {
      const next = generateLocalChallenge(selectedCategory, selectedDifficulty, lastKeyRef.current);
      lastKeyRef.current = next.category === "word" ? next.correct_answer : next.prompt;
      setChallenge(next);
      setIsActive(false);
      setToast(null);
    }
  }, [selectedCategory, selectedDifficulty, mode]);

  const generateDynamicChallenge = async () => {
    const reqId = ++requestIdRef.current;
    setLoadingChallenge(true);
    setToast(null);
    try {
      const res = await apiClient.post("/challenges/generate", {
        category: selectedCategory,
        difficulty: selectedDifficulty,
      });
      if (reqId !== requestIdRef.current) return;
      const data = res.data?.data || res.data;
      if (!data || !data.prompt) {
        throw new Error("Invalid challenge payload");
      }
      const source = resolveSourceType(data, "ai");
      const hydrated = {
        ...data,
        category: String(data.category || selectedCategory).toLowerCase(),
        difficulty: String(data.difficulty || data.level || selectedDifficulty).toLowerCase(),
        _uid: makeUid(),
        _source: source,
      };
      lastKeyRef.current = hydrated.category === "word" ? hydrated.correct_answer : hydrated.prompt;
      setChallenge(hydrated);
      setIsActive(true);
    } catch {
      if (reqId !== requestIdRef.current) return;
      const fallback = generateLocalChallenge(
        selectedCategory,
        selectedDifficulty,
        lastKeyRef.current
      );
      lastKeyRef.current = fallback.category === "word" ? fallback.correct_answer : fallback.prompt;
      setChallenge(fallback);
      setIsActive(true);
      setToast({
        type: "info",
        message: "Offline fallback active — generated a fresh local challenge for you.",
      });
    } finally {
      if (reqId === requestIdRef.current) {
        setLoadingChallenge(false);
      }
    }
  };

  const handleNextChallenge = () => {
    setToast(null);
    if (mode === "static") {
      const next = generateLocalChallenge(selectedCategory, selectedDifficulty, lastKeyRef.current);
      lastKeyRef.current = next.category === "word" ? next.correct_answer : next.prompt;
      setChallenge(next);
      setIsActive(true);
    } else {
      generateDynamicChallenge();
    }
  };

  const handleVerify = async (submittedAnswer, timeTakenSeconds = 1) => {
    const normalizedUser = normalizeAnswer(submittedAnswer);
    const expectedRaw = String(challenge?.correct_answer ?? challenge?.answer ?? "").trim();
    const normalizedExpected = normalizeAnswer(expectedRaw);
    const elapsed = Math.max(1, Number(timeTakenSeconds) || 1);

    let is_correct = false;
    const isMemoryCompactMatch =
      challenge?.category === "memory" &&
      normalizedExpected.length > 0 &&
      normalizedUser.replace(/\s+/g, "") === normalizedExpected.replace(/\s+/g, "");

    if (mode === "generate" && expectedRaw && !isMemoryCompactMatch) {
      try {
        const res = await apiClient.post("/challenges/practice/verify", {
          user_answer: String(submittedAnswer ?? ""),
          correct_answer: expectedRaw,
        });
        const data = res.data?.data || res.data;
        if (typeof data?.is_correct === "boolean") {
          is_correct = data.is_correct;
        } else {
          is_correct = normalizedUser === normalizedExpected;
        }
      } catch {
        is_correct = normalizedUser === normalizedExpected;
      }
    } else {
      is_correct =
        (normalizedExpected.length > 0 && normalizedUser === normalizedExpected) ||
        isMemoryCompactMatch;
    }

    setSessionStats((prev) => ({
      streak: is_correct ? prev.streak + 1 : 0,
      solved: is_correct ? prev.solved + 1 : prev.solved,
      attempts: prev.attempts + 1,
      totalSolveSeconds: is_correct ? prev.totalSolveSeconds + elapsed : prev.totalSolveSeconds,
    }));

    if (is_correct) {
      setToast({
        type: "success",
        message: `Solved in ${elapsed}s! Keep your streak going.`,
      });
    } else {
      setToast({
        type: "error",
        message: "Not quite right — give it another shot or use a hint.",
      });
    }

    return {
      is_correct,
      time_taken_seconds: elapsed,
    };
  };

  const handleTimeout = () => {
    setSessionStats((prev) => ({ ...prev, streak: 0 }));
    setToast({ type: "error", message: "Time is up! Reveal the answer or try the next one." });
  };

  const handleReveal = () => {
    setSessionStats((prev) => ({ ...prev, streak: 0 }));
    setToast({ type: "info", message: "Answer revealed. Ready for the next challenge?" });
  };

  const accuracyPct =
    sessionStats.attempts > 0
      ? Math.round((sessionStats.solved / sessionStats.attempts) * 100)
      : 0;

  const avgSpeed =
    sessionStats.solved > 0
      ? `${(sessionStats.totalSolveSeconds / sessionStats.solved).toFixed(1)}s`
      : "—";

  const sourceInfo = SOURCE_BADGE_MAP[challenge?._source || "bank"] || SOURCE_BADGE_MAP.bank;
  const SourceIcon = sourceInfo.icon;

  return (
    <div className="max-w-6xl mx-auto p-4 md:p-8 text-slate-800 dark:text-slate-100">
      {/* Header */}
      <div className="flex flex-col md:flex-row justify-between md:items-end gap-4 mb-6">
        <div>
          <Link
            to="/dashboard"
            className="inline-flex items-center gap-2 text-indigo-500 hover:text-indigo-600 dark:text-indigo-400 font-bold text-sm mb-3"
          >
            <FaArrowLeft /> Back to Dashboard
          </Link>
          <h1 className="text-3xl font-bold text-slate-900 dark:text-slate-50 mb-1.5">
            Practice Playground
          </h1>
          <p className="text-slate-500 dark:text-slate-400 text-sm max-w-xl">
            Train across all 8 cognitive domains and 5 difficulty tiers. Switch between instant local drills and AI-generated puzzles.
          </p>
        </div>

        {/* Mode Toggle */}
        <div className="flex items-center bg-slate-200 dark:bg-slate-800 p-1 rounded-xl w-fit">
          <button
            type="button"
            onClick={() => setMode("static")}
            className={`px-4 py-2 rounded-lg text-sm font-semibold flex items-center gap-2 transition-all ${
              mode === "static"
                ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm"
                : "text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            }`}
          >
            <FaBookOpen /> Instant Local
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("generate");
              setChallenge(null);
              setIsActive(false);
              setToast(null);
            }}
            className={`px-4 py-2 rounded-lg text-sm font-semibold flex items-center gap-2 transition-all ${
              mode === "generate"
                ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm"
                : "text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            }`}
          >
            <FaWandMagicSparkles className="text-amber-500" /> AI Generate
          </button>
        </div>
      </div>

      {/* Live Session HUD */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs flex items-center gap-3">
          <div className="h-10 w-10 rounded-lg bg-amber-50 dark:bg-amber-950/50 text-amber-500 flex items-center justify-center shrink-0">
            <FaFire className="text-lg" />
          </div>
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Current Streak
            </div>
            <div className="text-xl font-black text-slate-900 dark:text-slate-50">
              {sessionStats.streak}
            </div>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs flex items-center gap-3">
          <div className="h-10 w-10 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-500 flex items-center justify-center shrink-0">
            <FaCircleCheck className="text-lg" />
          </div>
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Solved
            </div>
            <div className="text-xl font-black text-slate-900 dark:text-slate-50">
              {sessionStats.solved}
            </div>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs flex items-center gap-3">
          <div className="h-10 w-10 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 text-indigo-500 flex items-center justify-center shrink-0">
            <FaBullseye className="text-lg" />
          </div>
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Accuracy
            </div>
            <div className="text-xl font-black text-slate-900 dark:text-slate-50">
              {sessionStats.attempts > 0 ? `${accuracyPct}%` : "—"}
            </div>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs flex items-center gap-3">
          <div className="h-10 w-10 rounded-lg bg-rose-50 dark:bg-rose-950/50 text-rose-500 flex items-center justify-center shrink-0">
            <FaGaugeHigh className="text-lg" />
          </div>
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Avg Speed
            </div>
            <div className="text-xl font-black text-slate-900 dark:text-slate-50">
              {avgSpeed}
            </div>
          </div>
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-[290px_minmax(0,1fr)]">
        {/* Left Sidebar */}
        <aside className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm p-6 h-fit">
          <div className="mb-3 text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
            Topic (8 Categories)
          </div>
          <div className="grid gap-1.5">
            {CATEGORIES.map((category) => (
              <button
                key={category.id}
                type="button"
                onClick={() => {
                  setSelectedCategory(category.id);
                  setIsActive(false);
                  if (mode === "generate") setChallenge(null);
                }}
                className={`rounded-lg px-3.5 py-2.5 text-left text-sm font-semibold transition-colors ${
                  selectedCategory === category.id
                    ? "bg-slate-900 dark:bg-indigo-600 text-white shadow-sm"
                    : "bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700"
                }`}
              >
                {category.label}
              </button>
            ))}
          </div>

          <div className="mt-7 mb-3 text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
            Difficulty Tier
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 xl:grid-cols-1 gap-1.5">
            {DIFFICULTIES.map((tier) => (
              <button
                key={tier.id}
                type="button"
                onClick={() => {
                  setSelectedDifficulty(tier.id);
                  setIsActive(false);
                  if (mode === "generate") setChallenge(null);
                }}
                className={`rounded-lg px-3.5 py-2 text-left text-sm font-semibold transition-colors ${
                  selectedDifficulty === tier.id
                    ? "bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-700"
                    : "bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700"
                }`}
              >
                {tier.label}
              </button>
            ))}
          </div>

          <div className="mt-7 pt-5 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={handleNextChallenge}
              disabled={loadingChallenge}
              className="w-full rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold px-4 py-3 text-sm hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors disabled:opacity-50"
            >
              {loadingChallenge ? "Loading..." : "Skip / Next Challenge"}
            </button>
          </div>
        </aside>

        {/* Right Content Area */}
        <section className="flex flex-col gap-5">
          {toast && (
            <div
              className={`p-4 rounded-xl flex items-center gap-3 text-sm font-medium ${
                TOAST_STYLES[toast.type] || TOAST_STYLES.info
              }`}
            >
              {toast.message}
            </div>
          )}

          {mode === "generate" && !challenge && (
            <div className="bg-white dark:bg-slate-900 border-2 border-dashed border-slate-300 dark:border-slate-700 rounded-2xl flex flex-col items-center justify-center p-12 min-h-[380px] text-slate-500 dark:text-slate-400">
              <FaBrain className="text-4xl text-indigo-300 dark:text-indigo-500 mb-4" />
              <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100 mb-2">
                Ready for an AI challenge?
              </h3>
              <p className="text-sm text-center max-w-sm mb-6">
                Generate a fresh{" "}
                <strong className="capitalize text-slate-700 dark:text-slate-200">
                  {selectedCategory}
                </strong>{" "}
                challenge at{" "}
                <strong className="capitalize text-slate-700 dark:text-slate-200">
                  {selectedDifficulty}
                </strong>{" "}
                difficulty.
              </p>
              <button
                type="button"
                onClick={generateDynamicChallenge}
                disabled={loadingChallenge}
                className="bg-rose-500 hover:bg-rose-600 text-white font-bold py-3 px-8 rounded-xl shadow-sm transition-colors flex items-center gap-2 disabled:opacity-50"
              >
                <FaWandMagicSparkles />{" "}
                {loadingChallenge ? "Generating..." : "Generate Challenge"}
              </button>
            </div>
          )}

          {challenge && (
            <div className="flex flex-col gap-6 lg:flex-row">
              <div className="flex-1">
                <ChallengeWidget
                  challenge={challenge}
                  onVerify={handleVerify}
                  isActive={isActive}
                  onStart={() => setIsActive(true)}
                  onTimeout={handleTimeout}
                  onReveal={handleReveal}
                  onNext={handleNextChallenge}
                />
              </div>

              <div className="lg:w-68 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm p-6 h-fit">
                <div className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-4">
                  Challenge Details
                </div>
                <div className="space-y-4">
                  <div>
                    <p className="text-xs text-slate-400 uppercase">Category</p>
                    <p className="text-sm font-semibold text-slate-800 dark:text-slate-100 capitalize">
                      {challenge.category}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-400 uppercase">Difficulty</p>
                    <p className="text-sm font-semibold text-slate-800 dark:text-slate-100 capitalize">
                      {challenge.difficulty || challenge.level}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-400 uppercase">Time Limit</p>
                    <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                      {challenge.time_limit_seconds || 45}s
                    </p>
                  </div>
                  <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
                    <p className="text-xs text-slate-400 uppercase mb-2">Source</p>
                    <span
                      className={`inline-flex items-center gap-1.5 text-[11px] uppercase font-bold px-2.5 py-1 rounded-full ${sourceInfo.className}`}
                    >
                      <SourceIcon /> {sourceInfo.label}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
