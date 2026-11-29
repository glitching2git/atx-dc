// modules/gameEngines.js
const { Parser } = require("expr-eval");
const mathParser = new Parser();

// ---------------------------
// 1. COMPLEX MULTI-VARIABLE MATH RUSH ENGINE (3-5 NUMBERS)
// ---------------------------
function generateMathRush() {
  const bigNumbers = [25, 50, 75, 100];
  const smallNumbers = [2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 15];

  const numbers = [bigNumbers[Math.floor(Math.random() * bigNumbers.length)]];
  while (numbers.length < 5) {
    numbers.push(smallNumbers[Math.floor(Math.random() * smallNumbers.length)]);
  }

  // Shuffle pool to ensure random slot distribution
  const pool = [...numbers].sort(() => 0.5 - Math.random());
  const [a, b, c, d, e] = pool;

  // Multi-variable templates involving 3, 4, and 5 variables
  const templates = [
    // 3 variables
    { target: (a + b) * c, eq: `(${a} + ${b}) * ${c}` },
    { target: a * b - c, eq: `(${a} * ${b}) - ${c}` },
    {
      target: (a - b) * c,
      eq: `(${Math.max(a, b)} - ${Math.min(a, b)}) * ${c}`,
    },

    // 4 variables
    { target: (a + b) * c - d, eq: `((${a} + ${b}) * ${c}) - ${d}` },
    {
      target: (a - b) * (c + d),
      eq: `(${Math.max(a, b)} - ${Math.min(a, b)}) * (${c} + ${d})`,
    },
    { target: a * b + c * d, eq: `(${a} * ${b}) + (${c} * ${d})` },
    { target: a * c - (b + d), eq: `(${a} * ${c}) - (${b} + ${d})` },

    // 5 variables
    {
      target: (a + b) * (c + d) - e,
      eq: `((${a} + ${b}) * (${c} + ${d})) - ${e}`,
    },
    { target: a * b - c + d * e, eq: `((${a} * ${b}) - ${c}) + (${d} * ${e})` },
    { target: (a + b + c) * d - e, eq: `((${a} + ${b} + ${c}) * ${d}) - ${e}` },
  ];

  // Filter candidates to ensure clean positive integer results between 40 and 450
  const validCandidates = templates.filter(
    (t) => Number.isInteger(t.target) && t.target >= 40 && t.target <= 450,
  );

  const selected =
    validCandidates.length > 0
      ? validCandidates[Math.floor(Math.random() * validCandidates.length)]
      : { target: (a + b) * c, eq: `(${a} + ${b}) * ${c}` };

  return {
    numbers,
    target: selected.target,
    solution: selected.eq,
  };
}

function evaluateMathGuess(expression, allowedNumbers, target) {
  try {
    if (/[^0-9+\-*/()\s]/.test(expression)) return false;

    const usedMatches = expression.match(/\d+/g);
    if (!usedMatches || usedMatches.length < 2) return false;

    const usedNumbers = usedMatches.map(Number);
    const pool = [...allowedNumbers];

    for (const num of usedNumbers) {
      const idx = pool.indexOf(num);
      if (idx === -1) return false;
      pool.splice(idx, 1);
    }

    const calculated = mathParser.evaluate(expression);
    return Math.abs(calculated - target) < 0.0001;
  } catch {
    return false;
  }
}

// ---------------------------
// 2. DYNAMIC ANAGRAM ENGINE (LIVE API + VOWEL BALANCER)
// ---------------------------
let wordsDict = null;
try {
  const checkWord = require("check-word");
  wordsDict = checkWord("en");
} catch (e) {
  console.warn(
    "[ANAGRAM] 'check-word' module not installed. Running without dictionary validation.",
  );
}

const FALLBACK_8_LETTER_WORDS = [
  "RELATION",
  "CREATION",
  "STREAMER",
  "INTERNET",
  "PAINTERS",
  "TERMINAL",
  "REACTION",
  "STARTING",
  "MONITORS",
  "REPORTER",
  "CARPETED",
  "RESTORED",
  "TRAINERS",
  "PARTNERS",
  "PRINTERS",
  "PLATFORM",
  "RESTARTS",
  "FORECAST",
  "CLEARING",
  "PLEASURE",
];

function isRichAnagramWord(word) {
  const upper = word.toUpperCase();
  const vowels = (upper.match(/[AEIOU]/g) || []).length;
  if (vowels < 2 || vowels > 4) return false;
  const commonConsonants = (upper.match(/[RSTLNPDMC]/g) || []).length;
  return commonConsonants >= 3;
}

async function getRandomAnagramSet() {
  let chosenWord = null;

  try {
    const res = await fetch(
      "https://random-word-api.herokuapp.com/word?length=8",
      {
        signal: AbortSignal.timeout(3500),
      },
    );

    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data) && data[0]) {
        const candidate = data[0]
          .toUpperCase()
          .replace(/[^A-Z]/g, "")
          .trim();
        if (candidate.length === 8 && isRichAnagramWord(candidate)) {
          chosenWord = candidate;
        }
      }
    }
  } catch (err) {
    console.warn("[ANAGRAM API] Fetch timed out. Using fallback seed word.");
  }

  if (!chosenWord) {
    chosenWord =
      FALLBACK_8_LETTER_WORDS[
        Math.floor(Math.random() * FALLBACK_8_LETTER_WORDS.length)
      ];
  }

  const letters = chosenWord.split("");
  for (let i = letters.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [letters[i], letters[j]] = [letters[j], letters[i]];
  }

  return {
    letters,
    minLen: 4,
    baseWord: chosenWord,
  };
}

function isValidDictionaryWord(word) {
  if (!wordsDict) return true;
  return wordsDict.check(word.toLowerCase());
}

module.exports = {
  generateMathRush,
  evaluateMathGuess,
  getRandomAnagramSet,
  isValidDictionaryWord,
};
