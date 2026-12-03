// modules/gameEngines.js
const { Parser } = require("expr-eval");
const mathParser = new Parser();

// ---------------------------
// 1. COMPLEX MULTI-VARIABLE MATH RUSH ENGINE
// ---------------------------
function generateMathRush() {
  const bigNumbers = [25, 50, 75, 100];
  const smallNumbers = [2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 15];

  const numbers = [bigNumbers[Math.floor(Math.random() * bigNumbers.length)]];
  while (numbers.length < 5) {
    numbers.push(smallNumbers[Math.floor(Math.random() * smallNumbers.length)]);
  }

  const pool = [...numbers].sort(() => 0.5 - Math.random());
  const [a, b, c, d, e] = pool;

  const templates = [
    { target: (a + b) * c, eq: `(${a} + ${b}) * ${c}` },
    { target: a * b - c, eq: `(${a} * ${b}) - ${c}` },
    {
      target: (a - b) * c,
      eq: `(${Math.max(a, b)} - ${Math.min(a, b)}) * ${c}`,
    },
    { target: (a + b) * c - d, eq: `((${a} + ${b}) * ${c}) - ${d}` },
    {
      target: (a - b) * (c + d),
      eq: `(${Math.max(a, b)} - ${Math.min(a, b)}) * (${c} + ${d})`,
    },
    { target: a * b + c * d, eq: `(${a} * ${b}) + (${c} * ${d})` },
    {
      target: (a + b) * (c + d) - e,
      eq: `((${a} + ${b}) * (${c} + ${d})) - ${e}`,
    },
  ];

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
// 2. DYNAMIC ANAGRAM ENGINE
// ---------------------------
let wordsDict = null;
try {
  const checkWord = require("check-word");
  wordsDict = checkWord("en");
} catch (e) {
  console.warn(
    "[ANAGRAM] 'check-word' missing. Dictionary validation disabled.",
  );
}

const FALLBACK_WORDS = [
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
  "FORECAST",
  "CLEARING",
  "PLEASURE",
  "PLATFORM",
  "RESTARTS",
];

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
      if (Array.isArray(data) && data[0])
        chosenWord = data[0].toUpperCase().trim();
    }
  } catch {}

  if (!chosenWord || chosenWord.length !== 8) {
    chosenWord =
      FALLBACK_WORDS[Math.floor(Math.random() * FALLBACK_WORDS.length)];
  }

  const letters = chosenWord.split("");
  for (let i = letters.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [letters[i], letters[j]] = [letters[j], letters[i]];
  }

  return { letters, minLen: 4, baseWord: chosenWord };
}

function isValidDictionaryWord(word) {
  if (!wordsDict) return true;
  return wordsDict.check(word.toLowerCase());
}

// ---------------------------
// 3. MULTI-LANGUAGE & GENRE LYRIC CIPHER ENGINE
// ---------------------------
const SEED_CATALOG = {
  // Indian Regional
  hindi: [
    "Arijit Singh",
    "Atif Aslam",
    "Sonu Nigam",
    "Shreya Ghoshal",
    "Kishore Kumar",
    "Mohit Chauhan",
    "KK",
    "Lata Mangeshkar",
    "Sunidhi Chauhan",
    "Jubin Nautiyal",
    "Lucky Ali",
    "Pritam",
    "A.R. Rahman",
    "Amit Trivedi",
  ],
  tamil: [
    "Anirudh Ravichander",
    "Sid Sriram",
    "Dhanush",
    "Yuvan Shankar Raja",
    "Harris Jayaraj",
    "S.P. Balasubrahmanyam",
    "Hariharan",
    "D. Imman",
  ],
  telugu: [
    "Sid Sriram",
    "Armaan Malik",
    "Devi Sri Prasad",
    "Thaman S",
    "S.P. Balasubrahmanyam",
    "Ram Miriyala",
    "Anurag Kulkarni",
  ],
  kannada: [
    "Vijay Prakash",
    "Sanjith Hegde",
    "Raghu Dixit",
    "Sonu Nigam",
    "Arjun Janya",
    "Charan Raj",
    "C. Ashwath",
  ],
  punjabi: [
    "Diljit Dosanjh",
    "AP Dhillon",
    "Sidhu Moose Wala",
    "Karan Aujla",
    "Shubh",
    "Gurdas Maan",
    "Amrinder Gill",
    "B Praak",
  ],
  urdu: [
    "Nusrat Fateh Ali Khan",
    "Rahat Fateh Ali Khan",
    "Ali Sethi",
    "Abida Parveen",
    "Shafqat Amanat Ali",
    "Atif Aslam",
    "Mehdi Hassan",
  ],

  // Global Languages
  english: [
    "The Weeknd",
    "Taylor Swift",
    "Queen",
    "Coldplay",
    "Ed Sheeran",
    "Eminem",
    "Billie Eilish",
    "Bruno Mars",
    "Dua Lipa",
    "Post Malone",
    "Adele",
    "Maroon 5",
    "Imagine Dragons",
    "Drake",
    "Linkin Park",
  ],
  spanish: [
    "Bad Bunny",
    "Rosalía",
    "J Balvin",
    "Enrique Iglesias",
    "Shakira",
    "Daddy Yankee",
    "Rauw Alejandro",
    "Maluma",
    "Luis Fonsi",
  ],
  german: [
    "Rammstein",
    "Cro",
    "Alligatoah",
    "Peter Fox",
    "Apache 207",
    "Nena",
    "Herbert Grönemeyer",
    "Kraftwerk",
  ],
  kpop: [
    "BTS",
    "BLACKPINK",
    "TWICE",
    "Stray Kids",
    "EXO",
    "NewJeans",
    "SEVENTEEN",
    "IU",
    "Red Velvet",
    "TXT",
    "ENHYPEN",
    "LE SSERAFIM",
  ],
  japanese: [
    "YOASOBI",
    "Kenshi Yonezu",
    "Ado",
    "LiSA",
    "Eve",
    "RADWIMPS",
    "Official HIGE DANdism",
    "Aimer",
    "Fujii Kaze",
  ],
  french: ["Stromae", "Indila", "Angèle", "Gims", "Daft Punk", "Édith Piaf"],

  // Specific Genres
  rap: [
    "Eminem",
    "Kendrick Lamar",
    "Drake",
    "Travis Scott",
    "DIVINE",
    "Seedhe Maut",
    "KR$NA",
    "J. Cole",
    "Kanye West",
    "Snoop Dogg",
  ],
  rock: [
    "Linkin Park",
    "Queen",
    "AC/DC",
    "Nirvana",
    "Green Day",
    "Guns N' Roses",
    "Bon Jovi",
    "Red Hot Chili Peppers",
    "Metallica",
  ],
  indie: [
    "Anuv Jain",
    "Prateek Kuhad",
    "The Local Train",
    "When Chai Met Toast",
    "BoyWithUke",
    "Cigarettes After Sex",
    "Cavetown",
    "Lauv",
  ],
};

function normalizeString(str) {
  return (str || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .trim();
}

async function fetchDynamicLyricPuzzle(inputCategory = "all") {
  const queryClean = (inputCategory || "all").toLowerCase().trim();
  let searchArtist = "";
  let displayCategory = "";

  // 1. Direct Catalog Match
  if (SEED_CATALOG[queryClean]) {
    const list = SEED_CATALOG[queryClean];
    searchArtist = list[Math.floor(Math.random() * list.length)];
    displayCategory = queryClean.toUpperCase();
  } else if (queryClean === "all" || queryClean === "random") {
    const allKeys = Object.keys(SEED_CATALOG);
    const randomKey = allKeys[Math.floor(Math.random() * allKeys.length)];
    const list = SEED_CATALOG[randomKey];
    searchArtist = list[Math.floor(Math.random() * list.length)];
    displayCategory = randomKey.toUpperCase();
  } else {
    searchArtist = inputCategory.trim();
    displayCategory = inputCategory.toUpperCase();
  }

  try {
    const searchUrl = `https://lrclib.net/api/search?q=${encodeURIComponent(searchArtist)}`;
    const res = await fetch(searchUrl, {
      headers: {
        "User-Agent": "ATXDiscordBot/2.5.0 (contact: support@arixbot.io)",
      },
      signal: AbortSignal.timeout(6000),
    });

    if (res.ok) {
      const records = await res.json();
      const valid = records.filter(
        (r) =>
          !r.instrumental &&
          r.plainLyrics &&
          r.plainLyrics.trim().length > 60 &&
          r.trackName &&
          r.artistName,
      );

      if (valid.length > 0) {
        // Pick random valid track
        const item = valid[Math.floor(Math.random() * valid.length)];
        const cleanLines = item.plainLyrics
          .split("\n")
          .map((l) => l.trim())
          .filter(
            (l) =>
              l.length > 10 &&
              !l.startsWith("[") &&
              !l.startsWith("(") &&
              !l.toLowerCase().includes(item.trackName.toLowerCase()),
          );

        if (cleanLines.length >= 2) {
          const startIdx = Math.floor(
            Math.random() * Math.max(1, cleanLines.length - 3),
          );
          const snippet = cleanLines.slice(startIdx, startIdx + 3);

          return {
            category: displayCategory,
            song: item.trackName.trim(),
            artist: item.artistName.trim(),
            album: (item.albumName || "Single").trim(),
            snippet,
          };
        }
      }
    }
  } catch (err) {
    console.warn("[LYRICS ENGINE] Live LRCLIB fetch failed:", err.message);
  }

  // Multi-Language Resilient Fallbacks if API times out
  const fallbackMatrix = [
    {
      category: "HINDI",
      song: "Tum Hi Ho",
      artist: "Arijit Singh",
      album: "Aashiqui 2",
      snippet: ["Hum tere bin ab reh nahi sakte", "Tere bina kya wajood mera"],
    },
    {
      category: "ENGLISH",
      song: "Shape of You",
      artist: "Ed Sheeran",
      album: "Divide",
      snippet: [
        "The club isn't the best place to find a lover",
        "So the bar is where I go",
      ],
    },
    {
      category: "PUNJABI",
      song: "Lover",
      artist: "Diljit Dosanjh",
      album: "MoonChild Era",
      snippet: [
        "Tera ni mai lover, tera ni mai lover",
        "Karda haan tere utte trust soniye",
      ],
    },
    {
      category: "TAMIL",
      song: "Arabic Kuthu",
      artist: "Anirudh Ravichander",
      album: "Beast",
      snippet: ["Halamithi Habibo, halamithi habibo", "Malama Pitha Pithadhe"],
    },
    {
      category: "SPANISH",
      song: "Despacito",
      artist: "Luis Fonsi",
      album: "Vida",
      snippet: [
        "Quiero respirar tu cuello despacito",
        "Deja que te diga cosas al oído",
      ],
    },
    {
      category: "KPOP",
      song: "Dynamite",
      artist: "BTS",
      album: "BE",
      snippet: [
        "Cause I, I, I'm in the stars tonight",
        "So watch me bring the fire and set the night alight",
      ],
    },
  ];

  return fallbackMatrix[Math.floor(Math.random() * fallbackMatrix.length)];
}

function evaluateLyricGuess(input, puzzle) {
  const cleanInput = normalizeString(input);
  if (!cleanInput || cleanInput.length < 2) return null;

  const cleanSong = normalizeString(puzzle.song);
  const cleanArtist = normalizeString(puzzle.artist);
  const cleanAlbum = normalizeString(puzzle.album);

  // 1. Song Name: 100 EP
  if (
    cleanInput === cleanSong ||
    (cleanSong.includes(cleanInput) && cleanInput.length >= 4)
  ) {
    return { type: "Song Title", ep: 100, label: puzzle.song };
  }

  // 2. Artist / Singer: 75 EP
  if (
    cleanInput === cleanArtist ||
    (cleanArtist.includes(cleanInput) && cleanInput.length >= 4)
  ) {
    return { type: "Artist / Singer", ep: 75, label: puzzle.artist };
  }

  // 3. Album / Movie: 50 EP
  if (
    cleanAlbum &&
    cleanAlbum !== "single" &&
    (cleanInput === cleanAlbum ||
      (cleanAlbum.includes(cleanInput) && cleanInput.length >= 4))
  ) {
    return { type: "Album / Movie", ep: 50, label: puzzle.album };
  }

  return null;
}

module.exports = {
  generateMathRush,
  evaluateMathGuess,
  getRandomAnagramSet,
  isValidDictionaryWord,
  fetchDynamicLyricPuzzle,
  evaluateLyricGuess,
};
