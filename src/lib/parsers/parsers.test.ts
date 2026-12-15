import { describe, expect, it } from "vitest";
import {
  extractFallbackGuess,
  formatSeconds,
  parseDurationToSeconds,
  parseGameShareText,
} from "@/lib/parsers";
import { buildDailyDigest } from "@/lib/digest/format";
import {
  DEFAULT_DIGEST_PREFS,
  parseDigestPreferences,
} from "@/lib/digest/preferences";
import { computeGameStats, rankHeadToHeadEntries } from "@/lib/analytics/stats";
import { extractDateFromText, isValidDateKey } from "@/lib/utils/date";
import { gamesRepresentSameGame } from "@/lib/utils/url";
import { BUILT_IN_GAMES } from "@/lib/games/catalog";
import type { DailyEntry, GameDefinition } from "@/types/dailydex";

const REF_DATE = new Date(2026, 11, 8); // Dec 8, 2026

describe("Smart Paste Parser — User Real Game Examples", () => {
  it("parses Routle - SF Muni distinctly from NYC Subway", () => {
    const sf = parseGameShareText(
      `Routle - SF Muni
12/08/2026
🟩 ⬛ ⬛ ⬛ ⬛

https://www.routle.city/muni`,
      REF_DATE
    );

    const nyc = parseGameShareText(
      `Routle - New York Subway
12/08/2026
🟩 ⬛ ⬛ ⬛ ⬛

https://www.routle.city/mta`,
      REF_DATE
    );

    expect(sf).not.toBeNull();
    expect(nyc).not.toBeNull();
    expect(sf!.gameId).toBe("routle-sf-muni");
    expect(nyc!.gameId).toBe("routle-nyc-subway");
    expect(sf!.gameId).not.toBe(nyc!.gameId);
    expect(sf!.date).toBe("2026-12-08");
    expect(sf!.scoreValue).toBe(1);
    expect(sf!.scoreDisplay).toBe("1/5");
    expect(nyc!.scoreDisplay).toBe("1/5");
  });

  it("parses MapTap with inferred year, rounds, and final score", () => {
    const res = parseGameShareText(
      `www.maptap.gg December 8
90👑 98🔥 63🫢 87🎓 41😶
Final score: 698`,
      REF_DATE
    );

    expect(res).not.toBeNull();
    expect(res!.gameId).toBe("maptap");
    expect(res!.date).toBe("2026-12-08");
    expect(res!.scoreValue).toBe(698);
    expect(res!.scoreDisplay).toBe("698 pts");
    expect(res!.metadata?.rounds).toEqual([90, 98, 63, 87, 41]);
  });

  it("parses Pinpoint SF (bare www.pinpointsf.com without https://) directly into global pinpoint-sf", () => {
    const customDuplicate: GameDefinition = {
      id: "custom-pinpointsf-old",
      name: "pinpointsf",
      category: "custom",
      shortName: "pinpointsf",
      url: "https://www.pinpointsf.com",
      icon: "🎮",
      accentColor: "#ec4899",
      scoringKind: "points",
      scoreUnit: "pts",
      lowerIsBetter: false,
      hasWinLoss: false,
      supportsPaste: true,
      description: "Old custom copy",
      isCustom: true,
    };

    const res = parseGameShareText(
      `www.pinpointsf.com December 10
100🌳100🏘️94🌉96📍20🍴
Final Score: 820`,
      new Date(2026, 11, 11),
      [...BUILT_IN_GAMES, customDuplicate]
    );

    expect(res).not.toBeNull();
    expect(res!.gameId).toBe("pinpoint-sf");
    expect(res!.parserMode).toBe("built-in");
    expect(res!.date).toBe("2026-12-10");
    expect(res!.scoreValue).toBe(820);
    expect(res!.scoreMax).toBe(1000);
    expect(res!.scoreDisplay).toBe("820 pts");
    expect(res!.normalizedScore).toBe(82);
    expect(res!.emojiGrid).toBe("100🌳100🏘️94🌉96📍20🍴");
    expect(res!.metadata?.rounds).toEqual([100, 100, 94, 96, 20]);
    expect(res!.metadata?.avgRound).toBe(82);

    // FactMap dedicated parser with comma score, 5 round breakdown, rank, and archive date
    const factmap = parseGameShareText(
      `FactMap · Dec 10, 2026 · Archive 🌍

🪩 1000
🔴 0
🟡 784
🟠 540
🟠 386

2,710 / 5,000 · Wanderer
www.factmap.world/day/2026-12-10`,
      new Date(2026, 11, 12),
      BUILT_IN_GAMES
    );
    expect(factmap).not.toBeNull();
    expect(factmap!.gameId).toBe("factmap");
    expect(factmap!.parserMode).toBe("built-in");
    expect(factmap!.date).toBe("2026-12-10");
    expect(factmap!.scoreValue).toBe(2710);
    expect(factmap!.scoreMax).toBe(5000);
    expect(factmap!.scoreDisplay).toBe("2,710/5,000");
    expect(factmap!.normalizedScore).toBe(54);
    expect(factmap!.emojiGrid).toBe("🪩1000 🔴0 🟡784 🟠540 🟠386");
    expect(factmap!.metadata?.rank).toBe("Wanderer");
    expect(factmap!.metadata?.rounds).toEqual([1000, 0, 784, 540, 386]);
    expect(factmap!.metadata?.avgRound).toBe(542);

    // Bare domain without https:// also matches catalog games via universal matcher
    const timeguessr = parseGameShareText(
      `www.timeguessr.com December 10\nScore: 42500`,
      new Date(2026, 11, 12),
      BUILT_IN_GAMES
    );
    expect(timeguessr).not.toBeNull();
    expect(timeguessr!.gameId).toBe("timeguessr");
    expect(timeguessr!.parserMode).toBe("built-in");
  });

  it("parses Perceptle with puzzle number, grade, numeric score, and categories", () => {
    const res = parseGameShareText(
      `Perceptle #144 - B (71)
🔢 99  🎯 58  📐 97  🥁 1  ✂️ 100
https://perceptle.com`,
      REF_DATE
    );

    expect(res).not.toBeNull();
    expect(res!.gameId).toBe("perceptle");
    expect(res!.puzzleNumber).toBe("144");
    expect(res!.scoreValue).toBe(71);
    expect(res!.normalizedScore).toBe(71);
    expect(res!.scoreDisplay).toBe("B (71)");
    expect(res!.metadata?.grade).toBe("B");

    // Perceptle with modifier emoji (e.g. 🃏) between puzzle # and grade
    const withJoker = parseGameShareText(
      `Perceptle #147 🃏 - D (52)
🔢 97  🎯 1  📐 98  🥁 10  ✂️ 55
https://perceptle.com`,
      REF_DATE
    );
    expect(withJoker).not.toBeNull();
    expect(withJoker!.gameId).toBe("perceptle");
    expect(withJoker!.puzzleNumber).toBe("147");
    expect(withJoker!.scoreValue).toBe(52);
    expect(withJoker!.normalizedScore).toBe(52);
    expect(withJoker!.scoreDisplay).toBe("D (52)");
    expect(withJoker!.metadata?.grade).toBe("D");
    expect(withJoker!.metadata?.categoryScores).toEqual([97, 1, 98, 10, 55]);
  });

  it("parses DailyOrbs with 6-orb win threshold, bonus orbs, and under-6 loss", () => {
    const winRes = parseGameShareText(
      `DailyOrbs December 8 2026
https://DailyOrbs.com/2026-12-08?utm_source=share
🟠🟠🟠🟢🟢🟢🏆🔵🟣`,
      REF_DATE
    );

    expect(winRes).not.toBeNull();
    expect(winRes!.gameId).toBe("dailyorbs");
    expect(winRes!.date).toBe("2026-12-08");
    expect(winRes!.outcome).toBe("won");
    expect(winRes!.scoreValue).toBe(8);
    expect(winRes!.scoreDisplay).toBe("🏆 8 orbs (+2 bonus)");
    expect(winRes!.metadata?.bonusOrbs).toBe(2);

    const lossRes = parseGameShareText(
      `DailyOrbs December 8 2026
https://DailyOrbs.com/2026-12-08?utm_source=share
🟠🟠🟠🟢`,
      REF_DATE
    );

    expect(lossRes).not.toBeNull();
    expect(lossRes!.outcome).toBe("lost");
    expect(lossRes!.scoreValue).toBe(4);
    expect(lossRes!.scoreDisplay).toBe("4/6 orbs");
  });

  it("parses More/Less with puzzle number, fraction score, and category breakdown", () => {
    const res = parseGameShareText(
      `More/Less #467 — 21/25

🟩🟩🟩🟩🟩 Google Searches
🟩🟩🟩🟩🟥 Spotify Streams
🟩🟩🟩🟩🟩 Movie Ratings
🟥🟩🟥🟩🟩 Prices
🟩🟩🟩🟩🟥 Trivia

Play Today's Game: https://less.gg/moreless`,
      REF_DATE
    );

    expect(res).not.toBeNull();
    expect(res!.gameId).toBe("more-less");
    expect(res!.puzzleNumber).toBe("467");
    expect(res!.scoreValue).toBe(21);
    expect(res!.scoreMax).toBe(25);
    expect(res!.scoreDisplay).toBe("21/25");
    expect(res!.normalizedScore).toBe(84);
  });

  it("parses Krillion with puzzle number, score, and sea emoji line", () => {
    const res = parseGameShareText(
      `Krillion #147 🦐
365

🦑🫧🐟🏮🦑🦑🦑`,
      REF_DATE
    );

    expect(res).not.toBeNull();
    expect(res!.gameId).toBe("krillion");
    expect(res!.puzzleNumber).toBe("147");
    expect(res!.scoreValue).toBe(365);
    expect(res!.scoreDisplay).toBe("365 🦐");
    expect(res!.emojiGrid).toBe("🦑🫧🐟🏮🦑🦑🦑");
  });

  it("parses Noillirk and Kabloom with scores, emojis, metadata, and Dec 15 backfill anchors", () => {
    const dec14 = new Date(2026, 11, 14);
    const dec15 = new Date(2026, 11, 15);

    const noillirk = parseGameShareText(
      `Noillirk #61 · 8,600m
Everest Height
🟡🟡🟡🟡🔵🔵🟡🟠🟣🟠
Mind Reader`,
      dec14,
      BUILT_IN_GAMES
    );
    expect(noillirk).not.toBeNull();
    expect(noillirk!.gameId).toBe("noillirk");
    expect(noillirk!.parserMode).toBe("built-in");
    expect(noillirk!.puzzleNumber).toBe("61");
    expect(noillirk!.date).toBe("2026-12-15");
    expect(noillirk!.outcome).toBe("none");
    expect(noillirk!.scoreValue).toBe(8600);
    expect(noillirk!.scoreMax).toBe(10000);
    expect(noillirk!.scoreDisplay).toBe("8,600m");
    expect(noillirk!.normalizedScore).toBe(86);
    expect(noillirk!.emojiGrid).toBe("🟡🟡🟡🟡🔵🔵🟡🟠🟣🟠");
    expect(noillirk!.metadata?.altitude).toBe("Everest Height");
    expect(noillirk!.metadata?.title).toBe("Mind Reader");

    // Backfill earlier Noillirk puzzle number
    const oldNoillirk = parseGameShareText(
      `Noillirk #58 · 5,200m\n🟡🟡🟠🟠🟣🟣🟣🟠🔵🔵`,
      dec15,
      BUILT_IN_GAMES
    );
    expect(oldNoillirk?.date).toBe("2026-12-12");
    expect(oldNoillirk?.scoreValue).toBe(5200);
    expect(oldNoillirk?.normalizedScore).toBe(52);

    const kabloom = parseGameShareText(
      `Kabloom #51 🌋 8/8 · Golden Summit
🟩🟩🟩🟩🟩🟩🟩🟩
Not one answer wasted. Only 12% reached the top.
kabloom.io`,
      dec14,
      BUILT_IN_GAMES
    );
    expect(kabloom).not.toBeNull();
    expect(kabloom!.gameId).toBe("kabloom");
    expect(kabloom!.parserMode).toBe("built-in");
    expect(kabloom!.puzzleNumber).toBe("51");
    expect(kabloom!.date).toBe("2026-12-15");
    expect(kabloom!.outcome).toBe("none");
    expect(kabloom!.scoreValue).toBe(8);
    expect(kabloom!.scoreMax).toBe(8);
    expect(kabloom!.scoreDisplay).toBe("8/8");
    expect(kabloom!.normalizedScore).toBe(100);
    expect(kabloom!.emojiGrid).toBe("🟩🟩🟩🟩🟩🟩🟩🟩");
    expect(kabloom!.metadata?.rank).toBe("Golden Summit");
    expect(kabloom!.metadata?.topPercent).toBe(12);

    // Backfill earlier Kabloom partial score
    const oldKabloom = parseGameShareText(
      `Kabloom #49 🌋 5/8 · Halfway Ridge\n🟩🟩🟩🟩🟩🟥⬛⬛\nkabloom.io`,
      dec15,
      BUILT_IN_GAMES
    );
    expect(oldKabloom?.date).toBe("2026-12-13");
    expect(oldKabloom?.scoreValue).toBe(5);
    expect(oldKabloom?.scoreMax).toBe(8);
    expect(oldKabloom?.scoreDisplay).toBe("5/8");
    expect(oldKabloom?.normalizedScore).toBe(63);
  });

  it("parses Minute Cryptic with date, clue, hints, and par delta", () => {
    const res = parseGameShareText(
      `Minute Cryptic - 8 December, 2026
"Ancient ruins include what’s left of Stonehenge, for example" (😎
🟣🟣🟣🟣🟣🟣🟣🟣🟣🟣🟣
🏆 0 hints – 2 under the community par (207,983 solvers so far).
https://www.minutecryptic.com/?utm_source=share`,
      REF_DATE
    );

    expect(res).not.toBeNull();
    expect(res!.gameId).toBe("minute-cryptic");
    expect(res!.date).toBe("2026-12-08");
    expect(res!.scoreValue).toBe(0);
    expect(res!.scoreDisplay).toBe("0 hints (-2 par)");
    expect(res!.metadata?.parDelta).toBe(-2);
    expect(res!.metadata?.solvers).toBe(207983);
  });

  it("parses Redactle with puzzle number, guesses, streak, avg, and duration", () => {
    const res = parseGameShareText(
      `I cracked Redactle #1704 in 40 guesses!
🎲 40 | 🔥 4 | Avg 50.01 | Hints: none | ⏱️ 8m0s

https://redactle.net/`,
      REF_DATE
    );

    expect(res).not.toBeNull();
    expect(res!.gameId).toBe("redactle");
    expect(res!.puzzleNumber).toBe("1704");
    expect(res!.scoreValue).toBe(40);
    expect(res!.scoreDisplay).toBe("40 guesses");
    expect(res!.metadata?.avgGuesses).toBe(50.01);
    expect(res!.metadata?.duration).toBe("8m0s");
  });

  it("parses NYT Spelling Bee badge URLs (Genius & Queen Bee) and Wordle shares", () => {
    const bee = parseGameShareText(
      "https://www.nytimes.com/puzzles/spelling-bee",
      REF_DATE
    );
    expect(bee?.gameId).toBe("nyt-spelling-bee");
    expect(bee?.scoreDisplay).toBe("Genius 🐝");

    const geniusBadge = parseGameShareText(
      "https://www.nytimes.com/badges/games/v1/bee.html?d=2026-12-11&l=ueiklpy&p=51&r=Genius&c=0a318df7be6d24938a741e246d85d85c&smid=url-share",
      new Date(2026, 11, 11)
    );
    expect(geniusBadge?.gameId).toBe("nyt-spelling-bee");
    expect(geniusBadge?.date).toBe("2026-12-11");
    expect(geniusBadge?.scoreDisplay).toBe("Genius 🐝 (51 pts)");
    expect(geniusBadge?.scoreValue).toBe(51);
    expect(geniusBadge?.normalizedScore).toBe(92);
    expect(geniusBadge?.metadata?.rank).toBe("Genius");
    expect(geniusBadge?.metadata?.points).toBe(51);
    expect(geniusBadge?.metadata?.letters).toBe("UEIKLPY");

    const queenBeeBadge = parseGameShareText(
      "https://www.nytimes.com/badges/games/v1/bee.html?d=2026-12-10&l=abcdefg&p=142&r=Queen%20Bee&smid=url-share",
      new Date(2026, 11, 11)
    );
    expect(queenBeeBadge?.gameId).toBe("nyt-spelling-bee");
    expect(queenBeeBadge?.date).toBe("2026-12-10");
    expect(queenBeeBadge?.scoreDisplay).toBe("Queen Bee 👑 (142 pts)");
    expect(queenBeeBadge?.normalizedScore).toBe(100);

    const wordle = parseGameShareText(
      `Wordle 1,268 3/6\n\n⬛🟨⬛⬛🟩\n🟨⬛🟩⬛🟩\n🟩🟩🟩🟩🟩`,
      REF_DATE
    );
    expect(wordle?.gameId).toBe("nyt-wordle");
    expect(wordle?.scoreDisplay).toBe("3/6");
    expect(wordle?.scoreValue).toBe(3);
    expect(wordle?.emojiGrid?.split("\n")).toHaveLength(3);

    // iOS variation-selector squares (⬜️/⬛️) and High Contrast squares (🟧/🟦) must still capture emojiGrid for Spoiler Shield
    const wordleIosHc = parseGameShareText(
      `Wordle 1,269 4/6\n\n⬜\uFE0F🟦⬜\uFE0F⬜\uFE0F🟧\n⬛\uFE0F🟧⬛\uFE0F🟦🟧\n🟧🟧🟧🟧🟧`,
      REF_DATE
    );
    expect(wordleIosHc?.gameId).toBe("nyt-wordle");
    expect(wordleIosHc?.emojiGrid?.split("\n")).toHaveLength(3);
  });

  it("parses NYT Mini, Midi, and full Crossword solve times accurately (M:SS and H:MM:SS)", () => {
    const dec12 = new Date(2026, 11, 12);

    const mini = parseGameShareText(
      `I solved the 12/12/2026 New York Times Mini Crossword in 0:58!\nhttps://www.nytimes.com/crosswords/game/mini`,
      dec12,
      BUILT_IN_GAMES
    );
    expect(mini).not.toBeNull();
    expect(mini!.gameId).toBe("nyt-mini");
    expect(mini!.parserMode).toBe("built-in");
    expect(mini!.date).toBe("2026-12-12");
    expect(mini!.outcome).toBe("none");
    expect(mini!.scoreValue).toBe(58);
    expect(mini!.scoreDisplay).toBe("0:58");
    expect(mini!.normalizedScore).toBeGreaterThanOrEqual(80);

    const midi = parseGameShareText(
      `I solved the 12/12/2026 New York Times Midi Crossword in 2:31!\nhttps://www.nytimes.com/crosswords/game/midi`,
      dec12,
      BUILT_IN_GAMES
    );
    expect(midi).not.toBeNull();
    expect(midi!.gameId).toBe("nyt-midi");
    expect(midi!.parserMode).toBe("built-in");
    expect(midi!.date).toBe("2026-12-12");
    expect(midi!.outcome).toBe("none");
    expect(midi!.scoreValue).toBe(151);
    expect(midi!.scoreDisplay).toBe("2:31");
    expect(midi!.normalizedScore).toBeGreaterThanOrEqual(75);

    const dailyShort = parseGameShareText(
      `I solved the 12/12/2026 New York Times Crossword in 12:34!\nhttps://www.nytimes.com/crosswords/game/daily`,
      dec12,
      BUILT_IN_GAMES
    );
    expect(dailyShort).not.toBeNull();
    expect(dailyShort!.gameId).toBe("nyt-crossword");
    expect(dailyShort!.date).toBe("2026-12-12");
    expect(dailyShort!.scoreValue).toBe(754);
    expect(dailyShort!.scoreDisplay).toBe("12:34");

    const dailyHour = parseGameShareText(
      `I solved the New York Times Daily Crossword in 1:05:12!\nhttps://www.nytimes.com/crosswords/game/daily/2026/12/10`,
      dec12,
      BUILT_IN_GAMES
    );
    expect(dailyHour).not.toBeNull();
    expect(dailyHour!.gameId).toBe("nyt-crossword");
    expect(dailyHour!.date).toBe("2026-12-10");
    expect(dailyHour!.scoreValue).toBe(3912);
    expect(dailyHour!.scoreDisplay).toBe("1:05:12");

    // Duration helper edge cases
    expect(parseDurationToSeconds("in 0:58!")).toBe(58);
    expect(parseDurationToSeconds("in 1:05:12!")).toBe(3912);
    expect(parseDurationToSeconds("4 steps")).toBeNull();
    expect(formatSeconds(58)).toBe("0:58");
    expect(formatSeconds(151)).toBe("2:31");
    expect(formatSeconds(3912)).toBe("1:05:12");
  });

  it("infers past dates automatically from puzzle numbers (built-in anchors + user history)", () => {
    const dec11 = new Date(2026, 11, 11);

    // Built-in anchors: pasting older shares on Dec 11 backfills to their exact date
    const oldPerceptle = parseGameShareText(
      `Perceptle #144 - B (71)\n🔢 99  🎯 58  📐 97  🥁 1  ✂️ 100\nhttps://perceptle.com`,
      dec11
    );
    expect(oldPerceptle?.date).toBe("2026-12-08");

    const oldMoreLess = parseGameShareText(
      `More/Less #465 — 20/25\nhttps://less.gg/moreless`,
      dec11
    );
    expect(oldMoreLess?.date).toBe("2026-12-06");

    const todayKrillion = parseGameShareText(
      `Krillion #150 🦐\n385\n\n🦑🐟🐟🏮🦑🦑🦑`,
      new Date(2026, 11, 12)
    );
    expect(todayKrillion?.date).toBe("2026-12-12");

    const oldKrillion = parseGameShareText(
      `Krillion #148 🦐\n410\n🦑🫧🐟`,
      new Date(2026, 11, 12)
    );
    expect(oldKrillion?.date).toBe("2026-12-10");

    const todayRedactle = parseGameShareText(
      `I cracked Redactle #1712 in 35 guesses!\nhttps://redactle.net/`,
      new Date(2026, 11, 13)
    );
    expect(todayRedactle?.date).toBe("2026-12-13");

    const anchorRedactle = parseGameShareText(
      `I cracked Redactle #1704 in 40 guesses!\nhttps://redactle.net/`,
      new Date(2026, 11, 13)
    );
    expect(anchorRedactle?.date).toBe("2026-12-05");

    const oldRedactle = parseGameShareText(
      `I cracked Redactle #1700 in 35 guesses!\nhttps://redactle.net/`,
      dec11
    );
    expect(oldRedactle?.date).toBe("2026-12-01");

    // Dynamic anchor from user's own history for a custom/catalog game (Framed)
    const oldFramed = parseGameShareText(
      `Framed #910\n🎥 🟥 🟩 ⬛ ⬛ ⬛ ⬛\nScore: 2/6\nhttps://framed.wtf`,
      dec11,
      BUILT_IN_GAMES,
      [{ gameId: "framed", date: "2026-12-11", puzzleNumber: "912" }]
    );
    expect(oldFramed?.gameId).toBe("framed");
    expect(oldFramed?.date).toBe("2026-12-09");
  });

  it("universally auto-parses unseen games like Seedle and matches on repeat pastes", () => {
    const seedleShare = `🌱 Seedle.io - Friday, December 4 Puzzle

🏆 Grade: S (86/86)
🌾 Attempts: 6

Can you beat this?
https://seedle.io/261204?s=ODY6ODY6Njo1ZGJkMWYwNzp2MjozNw%3D%3D`;

    const firstPaste = parseGameShareText(seedleShare, REF_DATE, []);
    expect(firstPaste).not.toBeNull();
    expect(firstPaste!.parserMode).toBe("universal");
    expect(firstPaste!.gameId).toBeNull();
    expect(firstPaste!.suggestedGame?.name).toBe("Seedle");
    expect(firstPaste!.suggestedGame?.icon).toBe("🌱");
    expect(firstPaste!.suggestedGame?.url).toBe("https://seedle.io");
    expect(firstPaste!.date).toBe("2026-12-04");
    expect(firstPaste!.scoreDisplay).toBe("S (86/86)");
    expect(firstPaste!.scoreValue).toBe(86);
    expect(firstPaste!.scoreMax).toBe(86);
    expect(firstPaste!.normalizedScore).toBe(100);
    expect(firstPaste!.outcome).toBe("none");
    expect(firstPaste!.metadata?.attempts).toBe(6);

    // Repeat paste once Seedle exists in customGames should auto-match by domain/name!
    const savedCustomSeedle: GameDefinition = {
      ...firstPaste!.suggestedGame!,
      id: "custom-seedle-1",
      isCustom: true,
    };
    const secondPaste = parseGameShareText(seedleShare, REF_DATE, [
      savedCustomSeedle,
    ]);
    expect(secondPaste).not.toBeNull();
    expect(secondPaste!.parserMode).toBe("custom-match");
    expect(secondPaste!.gameId).toBe("custom-seedle-1");
  });

  it("universally auto-parses Framed and keeps plain notes as fallback", () => {
    const framed = `Framed #912\n🎥 🟥 🟥 🟩 ⬛ ⬛ ⬛\nScore: 4/6\nhttps://framed.wtf`;
    const parsedFramed = parseGameShareText(framed, REF_DATE);
    expect(parsedFramed).not.toBeNull();
    expect(parsedFramed!.parserMode).toBe("universal");
    expect(parsedFramed!.suggestedGame?.name).toBe("Framed");
    expect(parsedFramed!.suggestedGame?.url).toBe("https://framed.wtf");
    expect(parsedFramed!.scoreDisplay).toBe("4/6");

    const plainNote = "Played a quick puzzle over coffee";
    expect(parseGameShareText(plainNote, REF_DATE)).toBeNull();
    const fallback = extractFallbackGuess(plainNote, REF_DATE);
    expect(fallback.guessedTitle).toBeTruthy();
  });

  it("handles audit edge cases: US dates, DailyOrbs non-orbs, duration boundary, and multi-game hosts", () => {
    // M2: US date 12/08/2026 must NOT be misparsed as fraction 12/8
    const customDateOnly = parseGameShareText(
      `Transitdle\n12/08/2026\nScore: 850\nhttps://transitdle.example`,
      REF_DATE
    );
    expect(customDateOnly).not.toBeNull();
    expect(customDateOnly!.scoreValue).toBe(850);
    expect(customDateOnly!.scoreDisplay).toBe("850 pts");

    // M2: "4 steps" must NOT match duration "4s"
    const stepGame = parseGameShareText(
      `Stepdle #42\n4 steps\nScore: 90\nhttps://stepdle.example`,
      REF_DATE
    );
    expect(stepGame).not.toBeNull();
    expect(stepGame!.scoreValue).toBe(90);

    // M2: DailyOrbs counts only orb emojis, ignoring trophy & hearts
    const orbs = parseGameShareText(
      `DailyOrbs December 8 2026\nhttps://DailyOrbs.com/2026-12-08\n🟠🟠🟠🟢🟢🟢🏆❤️🎉`,
      REF_DATE
    );
    expect(orbs?.scoreValue).toBe(6);
    expect(orbs?.outcome).toBe("won");

    // M1: Shared-domain host (routle.city/cta) must NOT misattribute to SF Muni
    const routleChicago = parseGameShareText(
      `Routle - Chicago L\n12/08/2026\n🟩 ⬛ ⬛ ⬛ ⬛\nhttps://www.routle.city/cta`,
      REF_DATE,
      BUILT_IN_GAMES
    );
    expect(routleChicago).not.toBeNull();
    expect(routleChicago!.gameId).not.toBe("routle-sf-muni");
    expect(routleChicago!.gameId).not.toBe("routle-nyc-subway");
  });
});

describe("Date Extraction & Validation Regression Tests", () => {
  it("rejects impossible calendar dates and handles Dec-Jan rollover + preceding numbers", () => {
    expect(isValidDateKey("2026-02-31")).toBe(false);
    expect(isValidDateKey("2026-02-28")).toBe(true);
    expect(extractDateFromText("2026-02-31", REF_DATE)).toBeNull();

    // "Puzzle 4\nDecember 8" should extract Dec 8, not Dec 4
    expect(extractDateFromText("Puzzle 4\nDecember 8", REF_DATE)).toBe(
      "2026-12-08"
    );

    // On Jan 1, 2027, "December 30" without a year should resolve to 2026-12-30
    const jan1 = new Date(2027, 0, 1);
    expect(extractDateFromText("MapTap December 30", jan1)).toBe("2026-12-30");
  });
});

describe("Stats Analytics Regression Tests", () => {
  it("excludes lost entries from bestScore and counts won games accurately", () => {
    const wordle = BUILT_IN_GAMES.find((g) => g.id === "nyt-wordle")!;
    const entries: DailyEntry[] = [
      {
        id: "w1",
        userId: "u1",
        gameId: "nyt-wordle",
        date: "2026-12-07",
        outcome: "lost",
        scoreValue: 0,
        scoreMax: 6,
        scoreDisplay: "X/6",
        normalizedScore: 10,
        source: "paste",
        createdAt: "2026-12-07T08:00:00Z",
        updatedAt: "2026-12-07T08:00:00Z",
      },
      {
        id: "w2",
        userId: "u1",
        gameId: "nyt-wordle",
        date: "2026-12-08",
        outcome: "won",
        scoreValue: 3,
        scoreMax: 6,
        scoreDisplay: "3/6",
        normalizedScore: 74,
        source: "paste",
        createdAt: "2026-12-08T08:00:00Z",
        updatedAt: "2026-12-08T08:00:00Z",
      },
    ];

    const stats = computeGameStats(entries, wordle, "2026-12-08");
    expect(stats.bestScore).toBe(3);
    expect(stats.winRate).toBe(50);
  });

  it("computes Spelling Bee rank breakdown (Genius, Queen Bee, Best Rank, and other ranks)", () => {
    const bee = BUILT_IN_GAMES.find((g) => g.id === "nyt-spelling-bee")!;
    const mkBee = (
      id: string,
      date: string,
      scoreDisplay: string,
      rank?: string
    ): DailyEntry => ({
      id,
      userId: "u1",
      gameId: "nyt-spelling-bee",
      date,
      outcome: "none",
      scoreValue: 90,
      scoreDisplay,
      normalizedScore: rank === "Queen Bee" ? 100 : 92,
      metadata: rank ? { rank } : undefined,
      source: "paste",
      createdAt: `${date}T10:00:00Z`,
      updatedAt: `${date}T10:00:00Z`,
    });

    const stats = computeGameStats(
      [
        mkBee("b1", "2026-12-10", "Genius 🐝 (51 pts)", "Genius"),
        mkBee("b2", "2026-12-11", "Queen Bee 👑 (142 pts)", "Queen Bee"),
        mkBee("b3", "2026-12-12", "Genius 🐝"),
        mkBee("b4", "2026-12-13", "Amazing 🐝", "Amazing"),
      ],
      bee,
      "2026-12-13"
    );

    expect(stats.rankBreakdown).toBeDefined();
    expect(stats.rankBreakdown!.geniusCount).toBe(2);
    expect(stats.rankBreakdown!.queenBeeCount).toBe(1);
    expect(stats.rankBreakdown!.bestRank).toBe("Queen Bee");
    expect(stats.rankBreakdown!.counts).toEqual({
      Genius: 2,
      "Queen Bee": 1,
      Amazing: 1,
    });
  });
});

describe("Unified Daily Digest Formatter", () => {
  const gamesById: Record<string, GameDefinition> = Object.fromEntries(
    BUILT_IN_GAMES.map((g) => [g.id, g])
  );

  const sampleEntries: DailyEntry[] = [
    {
      id: "e1",
      userId: "u1",
      gameId: "routle-sf-muni",
      date: "2026-12-08",
      outcome: "won",
      scoreValue: 1,
      scoreMax: 5,
      scoreDisplay: "1/5",
      normalizedScore: 100,
      emojiGrid: "🟩 ⬛ ⬛ ⬛ ⬛",
      source: "paste",
      createdAt: "2026-12-08T08:00:00Z",
      updatedAt: "2026-12-08T08:00:00Z",
    },
    {
      id: "e2",
      userId: "u1",
      gameId: "maptap",
      date: "2026-12-08",
      outcome: "completed",
      scoreValue: 698,
      scoreDisplay: "698 pts",
      normalizedScore: 70,
      emojiGrid: "90👑 98🔥 63🫢 87🎓 41😶",
      source: "paste",
      createdAt: "2026-12-08T08:10:00Z",
      updatedAt: "2026-12-08T08:10:00Z",
    },
  ];

  it("builds compact recap with links, progress, streak, and Perceptle/MapTap per-round scores", () => {
    const withPerceptle: DailyEntry[] = [
      ...sampleEntries,
      {
        id: "e3",
        userId: "u1",
        gameId: "perceptle",
        date: "2026-12-08",
        puzzleNumber: "147",
        outcome: "none",
        scoreValue: 52,
        scoreMax: 100,
        scoreDisplay: "D (52)",
        normalizedScore: 52,
        emojiGrid: "🔢 97  🎯 1  📐 98  🥁 10  ✂️ 55",
        source: "paste",
        createdAt: "2026-12-08T08:20:00Z",
        updatedAt: "2026-12-08T08:20:00Z",
      },
    ];

    const digest = buildDailyDigest(withPerceptle, gamesById, 10, 9, {
      format: "compact",
      includeLinks: true,
      includeStreak: true,
      includeUnplayedCount: true,
      date: "2026-12-08",
    });

    expect(digest).toContain("Dailydex — Dec 8 (3/10) • 🔥 9d streak");
    expect(digest).toContain("Routle SF: 1/5 | 🟩 ⬛ ⬛ ⬛ ⬛");
    expect(digest).toContain("https://www.routle.city/muni");
    expect(digest).toContain("MapTap: 698 pts | 90👑 98🔥 63🫢 87🎓 41😶");
    expect(digest).toContain(
      "Perceptle #147: D (52) | 🔢 97 🎯 1 📐 98 🥁 10 ✂️ 55"
    );
  });

  it("builds spoiler-safe recap without emoji grids", () => {
    const digest = buildDailyDigest(sampleEntries, gamesById, 10, 9, {
      format: "spoiler-safe",
      includeLinks: false,
      includeStreak: false,
      includeUnplayedCount: false,
      date: "2026-12-08",
    });

    expect(digest).toContain("Spoiler-safe recap");
    expect(digest).not.toContain("🟩");
    expect(digest).not.toContain("https://");
  });

  it("uses date-aware copy when no games are logged for a past date", () => {
    const emptyDigest = buildDailyDigest([], gamesById, 5, 0, {
      format: "compact",
      includeLinks: true,
      includeStreak: true,
      includeUnplayedCount: true,
      date: "2026-12-01",
    });
    expect(emptyDigest).toContain("No games logged for Dec 1.");
  });

  it("persists and safely validates saved Copy Recap preferences", () => {
    expect(parseDigestPreferences(null)).toEqual(DEFAULT_DIGEST_PREFS);
    expect(parseDigestPreferences("not-json{")).toEqual(DEFAULT_DIGEST_PREFS);
    expect(
      parseDigestPreferences(
        JSON.stringify({
          format: "full",
          includeLinks: false,
          includeStreak: true,
          includeUnplayedCount: false,
        })
      )
    ).toEqual({
      format: "full",
      includeLinks: false,
      includeStreak: true,
      includeUnplayedCount: false,
    });
    // Invalid format falls back to default while keeping valid booleans
    expect(
      parseDigestPreferences(
        JSON.stringify({ format: "unknown", includeLinks: false })
      )
    ).toEqual({
      format: "compact",
      includeLinks: false,
      includeStreak: true,
      includeUnplayedCount: true,
    });
  });
});

describe("Canonical Custom Game Merging (Friends Head-to-Head)", () => {
  it("merges independent custom copies of Pinpoint SF by URL or normalized name", () => {
    const mine = {
      id: "custom-pinpoint-sf-a1b2",
      name: "Pinpoint SF",
      url: "https://www.pinpointsf.com",
      isCustom: true,
    };
    const friendsCopy = {
      id: "custom-pinpointsf-x9y8",
      name: "pinpointsf.com",
      url: "https://pinpointsf.com/play",
      isCustom: true,
    };
    const friendNoUrl = {
      id: "custom-pinpointsf-z1z2",
      name: "PinpointSF",
      url: "",
      isCustom: true,
    };
    const globalPinpointSf = BUILT_IN_GAMES.find((g) => g.id === "pinpoint-sf")!;
    const linkedinPinpoint = BUILT_IN_GAMES.find(
      (g) => g.id === "linkedin-pinpoint"
    )!;

    expect(gamesRepresentSameGame(mine, friendsCopy)).toBe(true);
    expect(gamesRepresentSameGame(mine, friendNoUrl)).toBe(true);
    expect(gamesRepresentSameGame(mine, globalPinpointSf)).toBe(true);
    expect(gamesRepresentSameGame(mine, linkedinPinpoint)).toBe(false);
  });

  it("ranks NYT Mini, Midi, and Crossword head-to-head by fastest solve time (lowest seconds wins)", () => {
    const mini = BUILT_IN_GAMES.find((g) => g.id === "nyt-mini")!;
    const midi = BUILT_IN_GAMES.find((g) => g.id === "nyt-midi")!;
    const crossword = BUILT_IN_GAMES.find((g) => g.id === "nyt-crossword")!;

    const mkEntry = (
      id: string,
      userId: string,
      gameId: string,
      scoreValue: number | null,
      scoreDisplay: string
    ): DailyEntry => ({
      id,
      userId,
      gameId,
      date: "2026-12-12",
      outcome: "none",
      scoreValue,
      scoreDisplay,
      normalizedScore: scoreValue !== null ? 80 : null,
      source: "paste",
      createdAt: "2026-12-12T10:00:00Z",
      updatedAt: "2026-12-12T10:00:00Z",
    });

    // Mini: 0:58 beats 1:24 and untimed Logged entry
    const miniRank = rankHeadToHeadEntries(
      [
        mkEntry("m-slow", "u2", "nyt-mini", 84, "1:24"),
        mkEntry("m-null", "u3", "nyt-mini", null, "Logged"),
        mkEntry("m-fast", "u1", "nyt-mini", 58, "0:58"),
      ],
      mini
    );
    expect(miniRank.sorted.map((e) => e.id)).toEqual([
      "m-fast",
      "m-slow",
      "m-null",
    ]);
    expect(Array.from(miniRank.winnerEntryIds)).toEqual(["m-fast"]);

    // Midi: tie at 2:31 awards crown to both players
    const midiRank = rankHeadToHeadEntries(
      [
        mkEntry("d-slow", "u3", "nyt-midi", 190, "3:10"),
        mkEntry("d-tie1", "u1", "nyt-midi", 151, "2:31"),
        mkEntry("d-tie2", "u2", "nyt-midi", 151, "2:31"),
      ],
      midi
    );
    expect(Array.from(midiRank.winnerEntryIds).sort()).toEqual([
      "d-tie1",
      "d-tie2",
    ]);

    // Full Crossword: 12:34 (754s) beats 1:05:12 (3912s)
    const xwRank = rankHeadToHeadEntries(
      [
        mkEntry("x-hour", "u2", "nyt-crossword", 3912, "1:05:12"),
        mkEntry("x-fast", "u1", "nyt-crossword", 754, "12:34"),
      ],
      crossword
    );
    expect(xwRank.sorted[0].id).toBe("x-fast");
    expect(Array.from(xwRank.winnerEntryIds)).toEqual(["x-fast"]);
  });
});
