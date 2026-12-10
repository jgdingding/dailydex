import { describe, expect, it } from "vitest";
import { extractFallbackGuess, parseGameShareText } from "@/lib/parsers";
import { buildDailyDigest } from "@/lib/digest/format";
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
    expect(res!.scoreDisplay).toBe("B (71)");
    expect(res!.metadata?.grade).toBe("B");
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

  it("parses NYT Spelling Bee Genius link and Wordle shares", () => {
    const bee = parseGameShareText(
      "https://www.nytimes.com/puzzles/spelling-bee",
      REF_DATE
    );
    expect(bee?.gameId).toBe("nyt-spelling-bee");
    expect(bee?.scoreDisplay).toBe("Genius 🐝");

    const wordle = parseGameShareText(
      `Wordle 1,268 3/6\n\n⬛🟨⬛⬛🟩\n🟨⬛🟩⬛🟩\n🟩🟩🟩🟩🟩`,
      REF_DATE
    );
    expect(wordle?.gameId).toBe("nyt-wordle");
    expect(wordle?.scoreDisplay).toBe("3/6");
    expect(wordle?.scoreValue).toBe(3);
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

  it("builds compact recap with links, progress, and streak", () => {
    const digest = buildDailyDigest(sampleEntries, gamesById, 10, 9, {
      format: "compact",
      includeLinks: true,
      includeStreak: true,
      includeUnplayedCount: true,
      date: "2026-12-08",
    });

    expect(digest).toContain("Dailydex — Dec 8 (2/10) • 🔥 9d streak");
    expect(digest).toContain("Routle SF: 1/5");
    expect(digest).toContain("https://www.routle.city/muni");
    expect(digest).toContain("MapTap: 698 pts");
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
});
