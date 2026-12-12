"use client";

import React, { Suspense, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  Grid2X2,
  Link2,
  Loader2,
  Plus,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import { useDailydex } from "@/lib/store/DailydexProvider";
import { parseGameShareText } from "@/lib/parsers";
import { classifyIncomingShare } from "@/lib/share/classify";
import { formatReadableDate } from "@/lib/utils/date";
import { extractSafeOriginPath, sanitizeHttpUrl } from "@/lib/utils/url";
import type { ImportedGameMetadata } from "@/lib/import/scrape";
import type { DailyEntry, GameDefinition } from "@/types/dailydex";

const MULTI_GAME_HOSTS = new Set([
  "nytimes.com",
  "linkedin.com",
  "routle.city",
  "less.gg",
  "listdle.com",
]);

function ShareTargetContent() {
  const searchParams = useSearchParams();
  const {
    ready,
    todayKey,
    allGames,
    gamesById,
    myEntries,
    activeGameIds,
    upsertEntry,
    deleteEntry,
    addCustomGame,
    deleteCustomGame,
    setGameActive,
  } = useDailydex();

  const titleParam = searchParams.get("title");
  const textParam = searchParams.get("text");
  const urlParam = searchParams.get("url");
  const shareKey = `${titleParam ?? ""}||${textParam ?? ""}||${urlParam ?? ""}`;

  const classified = useMemo(
    () =>
      classifyIncomingShare({
        title: titleParam,
        text: textParam,
        url: urlParam,
      }),
    [titleParam, textParam, urlParam]
  );

  // Track which exact shareKey was processed so client-side param changes re-run cleanly (L2 fix)
  const processedKeyRef = useRef<string | null>(null);
  const [savedEntry, setSavedEntry] = useState<DailyEntry | null>(null);
  const [savedGame, setSavedGame] = useState<GameDefinition | null>(null);
  const [autoCreatedNewGame, setAutoCreatedNewGame] = useState(false);
  const [undone, setUndone] = useState(false);
  const [unparsedText, setUnparsedText] = useState<string | null>(null);

  const [linkLoading, setLinkLoading] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [scrapedGame, setScrapedGame] = useState<ImportedGameMetadata | null>(
    null
  );
  const [linkImportedName, setLinkImportedName] = useState<string | null>(null);

  const [fallbackGameId, setFallbackGameId] = useState<string>("");
  const [fallbackScore, setFallbackScore] = useState("Logged");

  useEffect(() => {
    // Wait until both local & Supabase cloud hydration settle (`ready === true`) (C1 fix)
    if (!ready || processedKeyRef.current === shareKey) return;
    processedKeyRef.current = shareKey;

    setSavedEntry(null);
    setSavedGame(null);
    setAutoCreatedNewGame(false);
    setUndone(false);
    setUnparsedText(null);
    setLinkError(null);
    setScrapedGame(null);
    setLinkImportedName(null);

    if (classified.kind === "score") {
      const parsed = parseGameShareText(
        classified.combinedText,
        new Date(),
        allGames,
        myEntries
      );

      if (!parsed) {
        setUnparsedText(classified.combinedText);
        setFallbackGameId(allGames[0]?.id ?? "");
        return;
      }

      let targetGame: GameDefinition | undefined = parsed.gameId
        ? gamesById[parsed.gameId]
        : undefined;

      if (!targetGame && parsed.suggestedGame) {
        targetGame = addCustomGame(parsed.suggestedGame);
        setAutoCreatedNewGame(true);
      }

      if (!targetGame) {
        setUnparsedText(classified.combinedText);
        return;
      }

      const targetDate = parsed.date || todayKey;
      const entry = upsertEntry({
        gameId: targetGame.id,
        date: targetDate,
        puzzleNumber: parsed.puzzleNumber,
        outcome: parsed.outcome,
        scoreValue: parsed.scoreValue,
        scoreMax: parsed.scoreMax,
        scoreDisplay: parsed.scoreDisplay,
        normalizedScore: parsed.normalizedScore,
        emojiGrid: parsed.emojiGrid,
        rawText: parsed.rawText,
        metadata: parsed.metadata,
        source: "paste",
      });

      setSavedGame(targetGame);
      setSavedEntry(entry);
    } else if (classified.kind === "game-link") {
      setLinkLoading(true);
      fetch("/api/import-game", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: classified.url }),
      })
        .then(async (res) => {
          const data = (await res.json()) as {
            game?: ImportedGameMetadata;
            error?: string;
          };
          if (!res.ok || !data.game) {
            setLinkError(data.error ?? "Could not inspect that link.");
          } else {
            setScrapedGame(data.game);
          }
        })
        .catch(() => {
          setLinkError("Network error while fetching link metadata.");
        })
        .finally(() => setLinkLoading(false));
    }
  }, [
    ready,
    shareKey,
    classified,
    allGames,
    gamesById,
    myEntries,
    todayKey,
    addCustomGame,
    upsertEntry,
  ]);

  // M1 fix: path-aware dedup on shared publisher hosts
  const matchingExistingForLink = useMemo(() => {
    if (!scrapedGame) return null;
    const targetInfo = extractSafeOriginPath(scrapedGame.url);
    const lowerName = scrapedGame.name.trim().toLowerCase();
    return (
      allGames.find((g) => {
        if (g.name.trim().toLowerCase() === lowerName) return true;
        if (!targetInfo) return false;
        const gInfo = extractSafeOriginPath(g.url);
        if (!gInfo || gInfo.host !== targetInfo.host) return false;
        if (MULTI_GAME_HOSTS.has(targetInfo.host)) {
          return (
            gInfo.pathname !== "/" &&
            (targetInfo.pathname === gInfo.pathname ||
              targetInfo.pathname.startsWith(`${gInfo.pathname}/`))
          );
        }
        return true;
      }) ?? null
    );
  }, [scrapedGame, allGames]);

  const handleConfirmLinkImport = () => {
    if (!scrapedGame) return;
    if (matchingExistingForLink) {
      if (!activeGameIds.includes(matchingExistingForLink.id)) {
        setGameActive(matchingExistingForLink.id, true);
      }
      setLinkImportedName(matchingExistingForLink.name);
      return;
    }

    const created = addCustomGame({
      name: scrapedGame.name,
      shortName: scrapedGame.shortName,
      publisher: scrapedGame.publisher,
      category: scrapedGame.category,
      url: sanitizeHttpUrl(scrapedGame.url),
      icon: scrapedGame.icon,
      accentColor: scrapedGame.accentColor,
      scoringKind: scrapedGame.scoringKind,
      scoreUnit: scrapedGame.scoreUnit,
      lowerIsBetter: scrapedGame.lowerIsBetter,
      hasWinLoss: scrapedGame.hasWinLoss,
      supportsPaste: true,
      description: scrapedGame.description,
    });
    setLinkImportedName(created.name);
  };

  const handleManualFallbackSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fallbackGameId || !unparsedText) return;
    const g = gamesById[fallbackGameId];
    if (!g) return;
    const entry = upsertEntry({
      gameId: g.id,
      date: todayKey,
      outcome: "none",
      scoreValue: null,
      scoreDisplay: fallbackScore.trim() || "Logged",
      normalizedScore: 80,
      rawText: unparsedText,
      source: "paste",
    });
    setSavedGame(g);
    setSavedEntry(entry);
    setUnparsedText(null);
  };

  const safeScrapedUrl = scrapedGame ? sanitizeHttpUrl(scrapedGame.url) : "";

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#090b10] px-4 py-10 text-slate-100">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 h-80 bg-[radial-gradient(ellipse_at_top,rgba(16,185,129,0.16),transparent_65%)]"
      />

      <div className="relative w-full max-w-lg rounded-3xl border border-white/10 bg-[#111622] p-6 shadow-2xl">
        {/* Brand Header */}
        <div className="mb-5 flex items-center justify-between border-b border-white/8 pb-4">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-400 to-teal-600 text-slate-950">
              <Grid2X2 className="h-5 w-5 stroke-[2.4]" />
            </span>
            <div>
              <div className="text-sm font-extrabold text-white">Dailydex</div>
              <div className="text-[11px] text-slate-400">
                Direct Share Importer
              </div>
            </div>
          </Link>
          <Link
            href="/"
            className="rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/10"
          >
            Open Hub
          </Link>
        </div>

        {/* 1. Loading */}
        {!ready || linkLoading ? (
          <div className="flex flex-col items-center justify-center gap-3 py-10 text-center">
            <Loader2 className="h-7 w-7 animate-spin text-emerald-400" />
            <p className="text-sm font-medium text-slate-200">
              {linkLoading
                ? "Inspecting shared game link…"
                : "Importing shared result…"}
            </p>
          </div>
        ) : savedEntry && savedGame && !undone ? (
          /* 2. Auto-Imported Score Confirmation */
          <div className="space-y-4">
            <div className="flex items-center gap-2 text-emerald-300">
              <CheckCircle2 className="h-5 w-5" />
              <h1 className="text-base font-bold">
                {autoCreatedNewGame
                  ? `Added ${savedGame.name} & Logged Score!`
                  : "Score Imported to Dailydex!"}
              </h1>
            </div>

            <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/[0.07] p-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-white/10 text-2xl">
                    {savedGame.icon}
                  </span>
                  <div>
                    <div className="font-semibold text-white">
                      {savedGame.name}
                      {savedEntry.puzzleNumber
                        ? ` #${savedEntry.puzzleNumber}`
                        : ""}
                    </div>
                    <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-300">
                      <span className="rounded-md bg-emerald-500/20 px-2 py-0.5 font-mono font-bold text-emerald-300">
                        {savedEntry.scoreDisplay}
                      </span>
                      <span className="text-slate-400">
                        {formatReadableDate(savedEntry.date)}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {savedEntry.emojiGrid && (
                <pre className="mt-3 overflow-x-auto whitespace-pre-wrap rounded-xl bg-[#090b10] px-3 py-2 font-mono text-xs leading-relaxed text-slate-200">
                  {savedEntry.emojiGrid}
                </pre>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  deleteEntry(savedEntry.id);
                  if (autoCreatedNewGame) {
                    deleteCustomGame(savedGame.id);
                  }
                  setUndone(true);
                }}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3.5 py-2 text-xs font-medium text-slate-300 transition hover:bg-white/10 hover:text-white"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Undo Import
              </button>

              <Link
                href={`/?date=${savedEntry.date}`}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 transition hover:bg-emerald-400"
              >
                View in Dailydex
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        ) : undone ? (
          <div className="space-y-4 py-4 text-center">
            <p className="text-sm font-semibold text-slate-200">
              Import undone — nothing was saved.
            </p>
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950"
            >
              Back to Today
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        ) : scrapedGame ? (
          /* 3. Listdle / Game Link Import Confirmation */
          <div className="space-y-4">
            <div className="flex items-center gap-2 text-violet-300">
              <Link2 className="h-5 w-5" />
              <h1 className="text-base font-bold">
                {linkImportedName
                  ? `${linkImportedName} Added to Your Rotation!`
                  : "Shared Game Link Ready to Track"}
              </h1>
            </div>

            <div className="rounded-2xl border border-violet-500/30 bg-violet-500/[0.08] p-4">
              <div className="flex items-start gap-3">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white/10 text-2xl">
                  {scrapedGame.icon}
                </span>
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-white">
                      {scrapedGame.name}
                    </span>
                    {scrapedGame.fromListdle && (
                      <span className="rounded-full bg-violet-500/25 px-2 py-0.5 text-[10px] font-semibold text-violet-200">
                        Listdle
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-300">
                    {scrapedGame.description}
                  </p>
                  {safeScrapedUrl && (
                    <a
                      href={safeScrapedUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-mono text-[11px] text-emerald-300 hover:underline"
                    >
                      {safeScrapedUrl}
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2">
              {linkImportedName ? (
                <Link
                  href="/"
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950"
                >
                  Open Today Hub
                  <ArrowRight className="h-4 w-4" />
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={handleConfirmLinkImport}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-violet-500 px-4 py-2 text-xs font-bold text-white transition hover:bg-violet-400"
                >
                  <Plus className="h-4 w-4" />
                  {matchingExistingForLink
                    ? "Enable Tracking"
                    : "Import & Track Game"}
                </button>
              )}
            </div>
          </div>
        ) : linkError ? (
          <div className="space-y-4">
            <h1 className="text-base font-bold text-rose-200">
              Could not import link
            </h1>
            <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
              {linkError}
            </p>
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-4 py-2 text-xs font-semibold text-white"
            >
              Back to Dailydex
            </Link>
          </div>
        ) : unparsedText ? (
          /* 4. Unrecognized Shared Text Quick-Assign */
          <form onSubmit={handleManualFallbackSave} className="space-y-4">
            <div>
              <h1 className="text-base font-bold text-white">
                Assign Shared Result
              </h1>
              <p className="text-xs text-slate-400">
                We received your share—pick which game it belongs to:
              </p>
            </div>
            <pre className="max-h-36 overflow-y-auto whitespace-pre-wrap rounded-xl bg-[#090b10] p-3 font-mono text-xs text-slate-300">
              {unparsedText}
            </pre>
            <div className="grid gap-2.5 sm:grid-cols-2">
              <select
                value={fallbackGameId}
                onChange={(e) => setFallbackGameId(e.target.value)}
                className="rounded-xl border border-white/12 bg-[#090b10] px-3 py-2 text-xs text-white"
              >
                {allGames.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.icon} {g.name}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={fallbackScore}
                onChange={(e) => setFallbackScore(e.target.value)}
                placeholder="Score badge"
                className="rounded-xl border border-white/12 bg-[#090b10] px-3 py-2 text-xs text-white"
              />
            </div>
            <button
              type="submit"
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-bold text-slate-950"
            >
              <Sparkles className="h-4 w-4" />
              Save to Dailydex
            </button>
          </form>
        ) : (
          /* 5. Direct visit to /share with no params */
          <div className="space-y-3 py-4 text-center">
            <h1 className="text-base font-bold text-white">
              Ready for Direct Shares
            </h1>
            <p className="text-xs text-slate-400">
              Share any daily game result or Listdle link directly to Dailydex
              from your phone&apos;s Share Sheet, or visit{" "}
              <Link href="/me" className="text-emerald-300 underline">
                /me
              </Link>{" "}
              for Android PWA &amp; iOS Shortcut setup.
            </p>
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950"
            >
              Go to Today Hub
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        )}
      </div>
    </main>
  );
}

export default function SharePage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#090b10] text-sm text-slate-400">
          Importing shared result…
        </div>
      }
    >
      <ShareTargetContent />
    </Suspense>
  );
}
