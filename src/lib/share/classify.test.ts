import { describe, expect, it } from "vitest";
import {
  classifyIncomingShare,
  combineShareParams,
} from "@/lib/share/classify";

describe("Incoming OS Share Sheet Classifier", () => {
  it("deduplicates overlapping title/text/url params", () => {
    const combined = combineShareParams({
      title: "Routle - SF Muni",
      text: "Routle - SF Muni\n12/09/2026\n🟩 ⬛ ⬛ ⬛ ⬛\nhttps://www.routle.city/muni",
      url: "https://www.routle.city/muni",
    });

    expect(combined.match(/Routle - SF Muni/g)?.length).toBe(1);
    expect(combined.match(/routle\.city\/muni/g)?.length).toBe(1);
  });

  it("classifies Listdle game links as game-link imports", () => {
    const res = classifyIncomingShare({
      title: "Wonderhop | Listdle",
      url: "https://listdle.com/games/wonderhop/",
    });
    expect(res).toEqual({
      kind: "game-link",
      url: "https://listdle.com/games/wonderhop/",
    });
  });

  it("classifies NYT Spelling Bee puzzle and badge share links as score shares", () => {
    const res = classifyIncomingShare({
      url: "https://www.nytimes.com/puzzles/spelling-bee",
    });
    expect(res.kind).toBe("score");

    const badge = classifyIncomingShare({
      url: "https://www.nytimes.com/badges/games/v1/bee.html?d=2026-12-11&l=ueiklpy&p=51&r=Genius&c=0a318df7be6d24938a741e246d85d85c&smid=url-share",
    });
    expect(badge.kind).toBe("score");
  });

  it("classifies bare game URLs as game-link imports and text scores as score shares", () => {
    expect(classifyIncomingShare({ url: "https://bandle.app" })).toEqual({
      kind: "game-link",
      url: "https://bandle.app/",
    });

    const scoreShare = classifyIncomingShare({
      text: "www.maptap.gg December 9\n90👑 98🔥 63🫢 87🎓 41😶\nFinal score: 698",
    });
    expect(scoreShare.kind).toBe("score");

    expect(classifyIncomingShare({})).toEqual({ kind: "empty" });
  });

  it("classifies mobile browser shares with title + URL (no score signals) as game-link", () => {
    expect(
      classifyIncomingShare({
        title: "Bandle — Guess the Song",
        url: "https://bandle.app",
      })
    ).toEqual({
      kind: "game-link",
      url: "https://bandle.app/",
    });
  });
});
