import type {
  DailyEntry,
  Friendship,
  UserProfile,
} from "@/types/dailydex";
import { addDays, toLocalDateKey } from "@/lib/utils/date";

export const CURRENT_USER_ID = "user-you";

export const SEED_USERS: UserProfile[] = [
  {
    id: CURRENT_USER_ID,
    username: "justin",
    displayName: "Justin",
    avatarEmoji: "🧩",
    accentColor: "#10b981",
    tagline: "Daily puzzle completionist",
    isCurrentUser: true,
  },
  {
    id: "friend-maya",
    username: "mayac",
    displayName: "Maya Chen",
    avatarEmoji: "🦊",
    accentColor: "#f59e0b",
    tagline: "MapTap sniper & cryptic fiend",
  },
  {
    id: "friend-devon",
    username: "devonp",
    displayName: "Devon Park",
    avatarEmoji: "🐙",
    accentColor: "#6366f1",
    tagline: "SF Muni & Redactle speedrunner",
  },
  {
    id: "friend-samira",
    username: "samira",
    displayName: "Samira Patel",
    avatarEmoji: "🐝",
    accentColor: "#ec4899",
    tagline: "NYT Queen Bee hunter",
  },
  {
    id: "friend-alex",
    username: "alexr",
    displayName: "Alex Rivera",
    avatarEmoji: "🚀",
    accentColor: "#0ea5e9",
    tagline: "More/Less & LinkedIn Queens",
  },
];

export function createSeedFriendships(todayKey: string): Friendship[] {
  return [
    {
      id: "fr-1",
      friendId: "friend-maya",
      status: "accepted",
      addedAt: `${addDays(todayKey, -18)}T10:00:00.000Z`,
    },
    {
      id: "fr-2",
      friendId: "friend-devon",
      status: "accepted",
      addedAt: `${addDays(todayKey, -12)}T15:30:00.000Z`,
    },
    {
      id: "fr-3",
      friendId: "friend-samira",
      status: "accepted",
      addedAt: `${addDays(todayKey, -7)}T09:15:00.000Z`,
    },
  ];
}

function seededNoise(seed: number): number {
  const x = Math.sin(seed * 9301 + 49297) * 233280;
  return x - Math.floor(x);
}

export function createSeedEntries(todayKey: string = toLocalDateKey()): DailyEntry[] {
  const entries: DailyEntry[] = [];

  // Today's initial sample entries (4 logged so user sees both completed + unplayed queue!)
  entries.push(
    {
      id: "seed-today-routle-sf",
      userId: CURRENT_USER_ID,
      gameId: "routle-sf-muni",
      date: todayKey,
      outcome: "won",
      scoreValue: 1,
      scoreMax: 5,
      scoreDisplay: "1/5",
      normalizedScore: 100,
      emojiGrid: "🟩 ⬛ ⬛ ⬛ ⬛",
      rawText: `Routle - SF Muni\n${todayKey}\n🟩 ⬛ ⬛ ⬛ ⬛\n\nhttps://www.routle.city/muni`,
      metadata: { variant: "SF Muni" },
      source: "paste",
      createdAt: `${todayKey}T08:12:00.000Z`,
      updatedAt: `${todayKey}T08:12:00.000Z`,
    },
    {
      id: "seed-today-maptap",
      userId: CURRENT_USER_ID,
      gameId: "maptap",
      date: todayKey,
      outcome: "none",
      scoreValue: 698,
      scoreMax: 1000,
      scoreDisplay: "698 pts",
      normalizedScore: 70,
      emojiGrid: "90👑 98🔥 63🫢 87🎓 41😶",
      rawText: `www.maptap.gg\n90👑 98🔥 63🫢 87🎓 41😶\nFinal score: 698`,
      metadata: { rounds: [90, 98, 63, 87, 41], avgRound: 76 },
      source: "paste",
      createdAt: `${todayKey}T08:25:00.000Z`,
      updatedAt: `${todayKey}T08:25:00.000Z`,
    },
    {
      id: "seed-today-perceptle",
      userId: CURRENT_USER_ID,
      gameId: "perceptle",
      date: todayKey,
      puzzleNumber: "144",
      outcome: "none",
      scoreValue: 71,
      scoreMax: 100,
      scoreDisplay: "B (71)",
      normalizedScore: 71,
      emojiGrid: "🔢 99  🎯 58  📐 97  🥁 1  ✂️ 100",
      rawText: `Perceptle #144 - B (71)\n🔢 99  🎯 58  📐 97  🥁 1  ✂️ 100\nhttps://perceptle.com`,
      metadata: { grade: "B", categoryScores: [99, 58, 97, 1, 100] },
      source: "paste",
      createdAt: `${todayKey}T08:40:00.000Z`,
      updatedAt: `${todayKey}T08:40:00.000Z`,
    },
    {
      id: "seed-today-minute-cryptic",
      userId: CURRENT_USER_ID,
      gameId: "minute-cryptic",
      date: todayKey,
      outcome: "won",
      scoreValue: 0,
      scoreDisplay: "0 hints (-2 par)",
      normalizedScore: 100,
      emojiGrid: "🟣🟣🟣🟣🟣🟣🟣🟣🟣🟣🟣",
      rawText: `Minute Cryptic\n"Ancient ruins include what’s left of Stonehenge, for example"\n🟣🟣🟣🟣🟣🟣🟣🟣🟣🟣🟣\n🏆 0 hints – 2 under the community par`,
      metadata: { parDelta: -2, solvers: 207983 },
      source: "paste",
      createdAt: `${todayKey}T09:05:00.000Z`,
      updatedAt: `${todayKey}T09:05:00.000Z`,
    }
  );

  // Past 24 days of realistic historical data for current user so charts & heatmap shine!
  for (let offset = 1; offset <= 24; offset++) {
    const d = addDays(todayKey, -offset);
    // Keep a healthy 9-day active streak, plus a gap around day 10 for realistic streaks
    if (offset === 10 || offset === 17) continue;

    // Routle SF Muni
    if (offset % 5 !== 0) {
      const tries = 1 + Math.floor(seededNoise(offset * 11) * 4);
      const grid = Array.from({ length: 5 }, (_, idx) =>
        idx < tries - 1 ? "🟥" : idx === tries - 1 ? "🟩" : "⬛"
      ).join(" ");
      entries.push({
        id: `seed-sf-${offset}`,
        userId: CURRENT_USER_ID,
        gameId: "routle-sf-muni",
        date: d,
        outcome: "won",
        scoreValue: tries,
        scoreMax: 5,
        scoreDisplay: `${tries}/5`,
        normalizedScore: 100 - (tries - 1) * 16,
        emojiGrid: grid,
        source: "paste",
        createdAt: `${d}T08:10:00.000Z`,
        updatedAt: `${d}T08:10:00.000Z`,
      });
    }

    // Routle NYC Subway
    if (offset % 3 !== 0) {
      const tries = 1 + Math.floor(seededNoise(offset * 17) * 5);
      const grid = Array.from({ length: 5 }, (_, idx) =>
        idx < tries - 1 ? "🟨" : idx === tries - 1 ? "🟩" : "⬛"
      ).join(" ");
      entries.push({
        id: `seed-nyc-${offset}`,
        userId: CURRENT_USER_ID,
        gameId: "routle-nyc-subway",
        date: d,
        outcome: "won",
        scoreValue: tries,
        scoreMax: 5,
        scoreDisplay: `${tries}/5`,
        normalizedScore: 100 - (tries - 1) * 16,
        emojiGrid: grid,
        source: "paste",
        createdAt: `${d}T08:18:00.000Z`,
        updatedAt: `${d}T08:18:00.000Z`,
      });
    }

    // MapTap (improving trend over time!)
    const mapScore = Math.round(
      580 + (24 - offset) * 6 + seededNoise(offset * 23) * 150
    );
    entries.push({
      id: `seed-maptap-${offset}`,
      userId: CURRENT_USER_ID,
      gameId: "maptap",
      date: d,
      outcome: "completed",
      scoreValue: mapScore,
      scoreMax: 1000,
      scoreDisplay: `${mapScore} pts`,
      normalizedScore: Math.min(100, Math.round(mapScore / 10)),
      source: "paste",
      createdAt: `${d}T08:30:00.000Z`,
      updatedAt: `${d}T08:30:00.000Z`,
    });

    // Perceptle
    if (offset % 2 === 0 || offset < 7) {
      const pScore = Math.round(62 + seededNoise(offset * 31) * 32);
      const grade = pScore >= 90 ? "A" : pScore >= 80 ? "A-" : pScore >= 70 ? "B" : "C+";
      entries.push({
        id: `seed-perceptle-${offset}`,
        userId: CURRENT_USER_ID,
        gameId: "perceptle",
        date: d,
        puzzleNumber: String(144 - offset),
        outcome: "completed",
        scoreValue: pScore,
        scoreMax: 100,
        scoreDisplay: `${grade} (${pScore})`,
        normalizedScore: pScore,
        source: "paste",
        createdAt: `${d}T09:00:00.000Z`,
        updatedAt: `${d}T09:00:00.000Z`,
      });
    }

    // More/Less
    if (offset % 4 !== 0) {
      const ml = 16 + Math.floor(seededNoise(offset * 41) * 9);
      entries.push({
        id: `seed-moreless-${offset}`,
        userId: CURRENT_USER_ID,
        gameId: "more-less",
        date: d,
        puzzleNumber: String(467 - offset),
        outcome: "won",
        scoreValue: ml,
        scoreMax: 25,
        scoreDisplay: `${ml}/25`,
        normalizedScore: Math.round((ml / 25) * 100),
        source: "paste",
        createdAt: `${d}T09:20:00.000Z`,
        updatedAt: `${d}T09:20:00.000Z`,
      });
    }

    // Krillion
    if (offset <= 14 && offset % 2 === 1) {
      const kScore = Math.round(270 + seededNoise(offset * 53) * 170);
      entries.push({
        id: `seed-krillion-${offset}`,
        userId: CURRENT_USER_ID,
        gameId: "krillion",
        date: d,
        puzzleNumber: String(147 - offset),
        outcome: "completed",
        scoreValue: kScore,
        scoreDisplay: `${kScore} 🦐`,
        normalizedScore: Math.min(100, Math.round((kScore / 500) * 100)),
        source: "paste",
        createdAt: `${d}T09:35:00.000Z`,
        updatedAt: `${d}T09:35:00.000Z`,
      });
    }

    // Minute Cryptic
    if (offset <= 16) {
      const hints = Math.floor(seededNoise(offset * 61) * 3);
      entries.push({
        id: `seed-mc-${offset}`,
        userId: CURRENT_USER_ID,
        gameId: "minute-cryptic",
        date: d,
        outcome: "won",
        scoreValue: hints,
        scoreDisplay: `${hints} ${hints === 1 ? "hint" : "hints"}`,
        normalizedScore: Math.max(40, 100 - hints * 18),
        source: "paste",
        createdAt: `${d}T09:50:00.000Z`,
        updatedAt: `${d}T09:50:00.000Z`,
      });
    }

    // Redactle
    if (offset <= 12 && offset % 2 === 0) {
      const guesses = Math.round(24 + seededNoise(offset * 71) * 58);
      entries.push({
        id: `seed-redactle-${offset}`,
        userId: CURRENT_USER_ID,
        gameId: "redactle",
        date: d,
        puzzleNumber: String(1704 - offset),
        outcome: "won",
        scoreValue: guesses,
        scoreDisplay: `${guesses} guesses`,
        normalizedScore: Math.max(25, Math.min(100, Math.round(108 - guesses * 0.7))),
        source: "paste",
        createdAt: `${d}T10:15:00.000Z`,
        updatedAt: `${d}T10:15:00.000Z`,
      });
    }

    // Wordle
    if (offset <= 14) {
      const attempts = 2 + Math.floor(seededNoise(offset * 79) * 4);
      entries.push({
        id: `seed-wordle-${offset}`,
        userId: CURRENT_USER_ID,
        gameId: "nyt-wordle",
        date: d,
        outcome: "won",
        scoreValue: attempts,
        scoreMax: 6,
        scoreDisplay: `${attempts}/6`,
        normalizedScore: Math.min(100, 112 - attempts * 14),
        source: "paste",
        createdAt: `${d}T10:30:00.000Z`,
        updatedAt: `${d}T10:30:00.000Z`,
      });
    }
  }

  // Friends' entries for TODAY so Friends Hub is immediately fun & alive!
  const friendTodayEntries: Array<Omit<DailyEntry, "date" | "createdAt" | "updatedAt">> = [
    // Maya
    {
      id: "fr-maya-maptap",
      userId: "friend-maya",
      gameId: "maptap",
      outcome: "completed",
      scoreValue: 814,
      scoreMax: 1000,
      scoreDisplay: "814 pts",
      normalizedScore: 81,
      emojiGrid: "96👑 99🔥 88🎓 92👑 79🔥",
      source: "paste",
    },
    {
      id: "fr-maya-mc",
      userId: "friend-maya",
      gameId: "minute-cryptic",
      outcome: "won",
      scoreValue: 1,
      scoreDisplay: "1 hint (-1 par)",
      normalizedScore: 82,
      emojiGrid: "🟣🟣🟡🟣🟣🟣🟣🟣🟣🟣🟣",
      source: "paste",
    },
    {
      id: "fr-maya-perceptle",
      userId: "friend-maya",
      gameId: "perceptle",
      puzzleNumber: "144",
      outcome: "completed",
      scoreValue: 86,
      scoreMax: 100,
      scoreDisplay: "A- (86)",
      normalizedScore: 86,
      emojiGrid: "🔢 94  🎯 81  📐 90  🥁 74  ✂️ 91",
      source: "paste",
    },
    {
      id: "fr-maya-moreless",
      userId: "friend-maya",
      gameId: "more-less",
      puzzleNumber: "467",
      outcome: "won",
      scoreValue: 22,
      scoreMax: 25,
      scoreDisplay: "22/25",
      normalizedScore: 88,
      emojiGrid: "🟩🟩🟩🟩🟩\n🟩🟩🟩🟩🟥\n🟩🟩🟩🟩🟩\n🟩🟩🟥🟩🟩\n🟩🟩🟩🟩🟥",
      source: "paste",
    },
    {
      id: "fr-maya-routle-sf",
      userId: "friend-maya",
      gameId: "routle-sf-muni",
      outcome: "won",
      scoreValue: 2,
      scoreMax: 5,
      scoreDisplay: "2/5",
      normalizedScore: 84,
      emojiGrid: "🟥 🟩 ⬛ ⬛ ⬛",
      source: "paste",
    },

    // Devon
    {
      id: "fr-devon-routle-sf",
      userId: "friend-devon",
      gameId: "routle-sf-muni",
      outcome: "won",
      scoreValue: 1,
      scoreMax: 5,
      scoreDisplay: "1/5",
      normalizedScore: 100,
      emojiGrid: "🟩 ⬛ ⬛ ⬛ ⬛",
      source: "paste",
    },
    {
      id: "fr-devon-routle-nyc",
      userId: "friend-devon",
      gameId: "routle-nyc-subway",
      outcome: "won",
      scoreValue: 3,
      scoreMax: 5,
      scoreDisplay: "3/5",
      normalizedScore: 68,
      emojiGrid: "🟥 🟨 🟩 ⬛ ⬛",
      source: "paste",
    },
    {
      id: "fr-devon-redactle",
      userId: "friend-devon",
      gameId: "redactle",
      puzzleNumber: "1704",
      outcome: "won",
      scoreValue: 29,
      scoreDisplay: "29 guesses",
      normalizedScore: 88,
      emojiGrid: "🎲 29 | 🔥 7 | Avg 41.2 | Hints: none | ⏱️ 5m12s",
      source: "paste",
    },
    {
      id: "fr-devon-krillion",
      userId: "friend-devon",
      gameId: "krillion",
      puzzleNumber: "147",
      outcome: "completed",
      scoreValue: 412,
      scoreDisplay: "412 🦐",
      normalizedScore: 82,
      emojiGrid: "🦑🫧🐟🏮🦑🐟🦐",
      source: "paste",
    },
    {
      id: "fr-devon-maptap",
      userId: "friend-devon",
      gameId: "maptap",
      outcome: "completed",
      scoreValue: 645,
      scoreMax: 1000,
      scoreDisplay: "645 pts",
      normalizedScore: 65,
      emojiGrid: "82🔥 71🎓 66🫢 91👑 52😶",
      source: "paste",
    },

    // Samira
    {
      id: "fr-samira-bee",
      userId: "friend-samira",
      gameId: "nyt-spelling-bee",
      outcome: "completed",
      scoreValue: 100,
      scoreMax: 100,
      scoreDisplay: "Queen Bee 🐝",
      normalizedScore: 100,
      source: "manual",
    },
    {
      id: "fr-samira-wordle",
      userId: "friend-samira",
      gameId: "nyt-wordle",
      outcome: "won",
      scoreValue: 3,
      scoreMax: 6,
      scoreDisplay: "3/6",
      normalizedScore: 70,
      emojiGrid: "⬛🟨⬛⬛🟩\n🟨⬛🟩⬛🟩\n🟩🟩🟩🟩🟩",
      source: "paste",
    },
    {
      id: "fr-samira-perceptle",
      userId: "friend-samira",
      gameId: "perceptle",
      puzzleNumber: "144",
      outcome: "completed",
      scoreValue: 68,
      scoreMax: 100,
      scoreDisplay: "C+ (68)",
      normalizedScore: 68,
      source: "paste",
    },
    {
      id: "fr-samira-orbs",
      userId: "friend-samira",
      gameId: "dailyorbs",
      outcome: "won",
      scoreValue: 7,
      scoreMax: 6,
      scoreDisplay: "🏆 7 orbs (+1 bonus)",
      normalizedScore: 88,
      emojiGrid: "🟠🟢🟢🔵🟣🟡🏆🔵",
      source: "paste",
    },
    {
      id: "fr-samira-queens",
      userId: "friend-samira",
      gameId: "linkedin-queens",
      outcome: "won",
      scoreValue: 34,
      scoreDisplay: "0:34",
      normalizedScore: 90,
      source: "manual",
    },

    // Alex (discoverable friend — shows up immediately when added!)
    {
      id: "fr-alex-moreless",
      userId: "friend-alex",
      gameId: "more-less",
      puzzleNumber: "467",
      outcome: "won",
      scoreValue: 24,
      scoreMax: 25,
      scoreDisplay: "24/25",
      normalizedScore: 96,
      source: "paste",
    },
    {
      id: "fr-alex-queens",
      userId: "friend-alex",
      gameId: "linkedin-queens",
      outcome: "won",
      scoreValue: 28,
      scoreDisplay: "0:28",
      normalizedScore: 92,
      source: "manual",
    },
  ];

  for (const item of friendTodayEntries) {
    entries.push({
      ...item,
      date: todayKey,
      createdAt: `${todayKey}T09:15:00.000Z`,
      updatedAt: `${todayKey}T09:15:00.000Z`,
    });
  }

  return entries;
}
