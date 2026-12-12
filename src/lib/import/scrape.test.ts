import { describe, expect, it } from "vitest";
import {
  cleanPlayableUrl,
  extractGameMetadataFromHtml,
} from "@/lib/import/scrape";

describe("Listdle & Game URL Metadata Scraper", () => {
  it("extracts Wonderhop metadata cleanly from Listdle JSON-LD & strips utm params", () => {
    const wonderhopHtml = `
      <!doctype html>
      <html>
        <head>
          <title>Wonderhop: Daily Common Answer Trivia Game | Listdle</title>
          <meta name="description" content="Climb with the answer everyone gives, or dive with the one nobody gives.">
          <meta property="og:title" content="Wonderhop: Daily Common Answer Trivia Game">
          <meta property="og:image" content="https://listdle.com/screenshots/wonderhop.webp">
          <script type="application/ld+json">{"@context":"https://schema.org","@type":"SoftwareApplication","name":"Wonderhop","description":"Climb with the answer everyone gives, or dive with the one nobody gives.","applicationCategory":"Game","operatingSystem":"Web","url":"https://wonderhop.io/en/?utm_source=listdle&utm_source=listdle","author":{"@type":"Person","name":"Wonderhop"}}</script>
          <script type="application/ld+json">{"@context":"https://schema.org","@type":"BreadcrumbList","itemListElement":[{"@type":"ListItem","position":1,"name":"Home","item":"https://listdle.com/"},{"@type":"ListItem","position":2,"name":"The best daily trivia games","item":"https://listdle.com/category/trivia/"},{"@type":"ListItem","position":3,"name":"Wonderhop","item":"https://listdle.com/games/wonderhop/"}]}</script>
        </head>
      </html>
    `;

    const result = extractGameMetadataFromHtml(
      wonderhopHtml,
      "https://listdle.com/games/wonderhop/"
    );

    expect(result.name).toBe("Wonderhop");
    expect(result.url).toBe("https://wonderhop.io/en/");
    expect(result.description).toBe(
      "Climb with the answer everyone gives, or dive with the one nobody gives."
    );
    expect(result.category).toBe("trivia");
    expect(result.fromListdle).toBe(true);
    expect(result.imageUrl).toBe("https://listdle.com/screenshots/wonderhop.webp");
  });

  it("extracts metadata from generic non-Listdle game pages via OpenGraph", () => {
    const genericHtml = `
      <html>
        <head>
          <title>Chronophoto - Daily Historical Photo Game</title>
          <meta property="og:title" content="Chronophoto - Daily Historical Photo Game">
          <meta property="og:description" content="Guess the exact year a historic photo was taken in 5 rounds.">
        </head>
      </html>
    `;

    const result = extractGameMetadataFromHtml(
      genericHtml,
      "https://www.chronophoto.app/?ref=friend"
    );

    expect(result.name).toBe("Chronophoto");
    expect(result.url).toBe("https://www.chronophoto.app");
    expect(result.fromListdle).toBe(false);
    expect(result.scoringKind).toBe("attempts");
  });

  it("strips tracking query params while preserving meaningful query params", () => {
    expect(
      cleanPlayableUrl("https://wonderhop.io/en/?utm_source=listdle&lang=en")
    ).toBe("https://wonderhop.io/en/?lang=en");
  });

  it("decodes hex & non-BMP entities and strips dangerous javascript: URLs safely", () => {
    const maliciousHtml = `
      <html>
        <head>
          <title>Puzzle &#x1F3AE; &amp; Fun &#x2014; Daily</title>
          <meta property="og:image" content="javascript:alert(1)">
          <script type="application/ld+json">{"@type":"SoftwareApplication","name":"Puzzle &#x1F3AE;","url":"javascript:alert(2)"}</script>
        </head>
      </html>
    `;

    const result = extractGameMetadataFromHtml(
      maliciousHtml,
      "https://safe-game.example/play"
    );

    expect(result.name).toBe("Puzzle 🎮");
    expect(result.url).toBe("https://safe-game.example/play");
    expect(result.imageUrl).toBeUndefined();
  });
});
