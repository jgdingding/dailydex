"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  CheckCircle2,
  ClipboardPaste,
  Copy,
  ExternalLink,
  Flame,
  Pencil,
  Plus,
  RotateCcw,
  Share2,
  SkipForward,
  Sparkles,
  Trash2,
  Trophy,
  Wand2,
  X,
} from "lucide-react";
import { useDailydex } from "@/lib/store/DailydexProvider";
import { parseGameShareText } from "@/lib/parsers";
import { CATEGORY_META, getSamplePastesForDate } from "@/lib/games/catalog";
import { computeOverallStreak } from "@/lib/analytics/stats";
import { buildDailyDigest } from "@/lib/digest/format";
import { loadDigestPreferences } from "@/lib/digest/preferences";
import { formatShortDate } from "@/lib/utils/date";
import { sanitizeHttpUrl } from "@/lib/utils/url";
import type { DailyEntry, GameDefinition } from "@/types/dailydex";
import type { ToastPayload } from "@/components/DailydexApp";

interface TodayViewProps {
  selectedDate: string;
  onSelectDate: (dateKey: string) => void;
  onOpenPasteModal: (prefill?: string) => void;
  onOpenQuickLog: (game: GameDefinition, existingEntry?: DailyEntry) => void;
  onOpenDigest: () => void;
  onOpenCatalog: () => void;
  onToast: (toast: string | ToastPayload) => void;
}

export function TodayView({
  selectedDate,
  onSelectDate,
  onOpenPasteModal,
  onOpenQuickLog,
  onOpenDigest,
  onOpenCatalog,
  onToast,
}: TodayViewProps) {
  const {
    activeGameIds,
    activeGames,
    allGames,
    gamesById,
    myEntries,
    skippedGames,
    todayKey,
    upsertEntry,
    addCustomGame,
    deleteEntry,
    setGameActive,
    skipGameForDate,
    unskipGameForDate,
  } = useDailydex();

  const [inlinePaste, setInlinePaste] = useState("");
  const [quickCopied, setQuickCopied] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const isToday = selectedDate === todayKey;
  const dateLabel = formatShortDate(selectedDate);

  const dayEntries = useMemo(
    () =>
      myEntries
        .filter((e) => e.date === selectedDate)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [myEntries, selectedDate]
  );

  const loggedGameIds = useMemo(
    () => new Set(dayEntries.map((e) => e.gameId)),
    [dayEntries]
  );

  const skippedGameIdsForDate = useMemo(
    () =>
      new Set(
        skippedGames
          .filter((s) => s.date === selectedDate)
          .map((s) => s.gameId)
      ),
    [skippedGames, selectedDate]
  );

  const skippedActiveGames = useMemo(
    () =>
      activeGames.filter(
        (g) => !loggedGameIds.has(g.id) && skippedGameIdsForDate.has(g.id)
      ),
    [activeGames, loggedGameIds, skippedGameIdsForDate]
  );

  const unplayedGames = useMemo(
    () =>
      activeGames.filter(
        (g) => !loggedGameIds.has(g.id) && !skippedGameIdsForDate.has(g.id)
      ),
    [activeGames, loggedGameIds, skippedGameIdsForDate]
  );

  const streak = useMemo(
    () => computeOverallStreak(myEntries, todayKey),
    [myEntries, todayKey]
  );

  const avgNormalized = useMemo(() => {
    const vals = dayEntries
      .map((e) => e.normalizedScore)
      .filter((v): v is number => v !== null);
    if (vals.length === 0) return null;
    return Math.round(vals.reduce((a, b) => a + b, 0) / vals.length);
  }, [dayEntries]);

  // Skipped games don't block reaching 100% completion for the day
  const totalTargetToday = Math.max(
    dayEntries.length + unplayedGames.length,
    dayEntries.length
  );
  const hasTrackedGames = activeGames.length > 0 || dayEntries.length > 0;
  const completionPct =
    totalTargetToday > 0
      ? Math.min(100, Math.round((dayEntries.length / totalTargetToday) * 100))
      : 0;

  const inlineParsed = useMemo(() => {
    if (!inlinePaste.trim()) return null;
    return parseGameShareText(inlinePaste, new Date(), allGames, myEntries);
  }, [inlinePaste, allGames, myEntries]);

  const inlineDetectedGame = inlineParsed?.gameId
    ? gamesById[inlineParsed.gameId]
    : null;

  const handleSaveInline = () => {
    if (!inlineParsed) return;
    let targetGameId = inlineParsed.gameId;
    let targetName = inlineDetectedGame?.name ?? "Daily Game";

    if (!targetGameId && inlineParsed.suggestedGame) {
      const created = addCustomGame(inlineParsed.suggestedGame);
      targetGameId = created.id;
      targetName = created.name;
    }

    if (!targetGameId) return;

    const targetDate = inlineParsed.date || selectedDate;
    upsertEntry({
      gameId: targetGameId,
      date: targetDate,
      puzzleNumber: inlineParsed.puzzleNumber,
      outcome: inlineParsed.outcome,
      scoreValue: inlineParsed.scoreValue,
      scoreMax: inlineParsed.scoreMax,
      scoreDisplay: inlineParsed.scoreDisplay,
      normalizedScore: inlineParsed.normalizedScore,
      emojiGrid: inlineParsed.emojiGrid,
      rawText: inlineParsed.rawText,
      metadata: inlineParsed.metadata,
      source: "paste",
    });
    setInlinePaste("");
    if (targetDate !== selectedDate) {
      onSelectDate(targetDate);
      onToast(
        `Logged ${targetName} (${inlineParsed.scoreDisplay}) on ${targetDate}`
      );
    } else {
      onToast(`Logged ${targetName}: ${inlineParsed.scoreDisplay}`);
    }
  };

  const handleOneClickCopy = async () => {
    const prefs = loadDigestPreferences();
    const text = buildDailyDigest(
      myEntries,
      gamesById,
      totalTargetToday,
      streak.current,
      {
        ...prefs,
        date: selectedDate,
      }
    );
    try {
      await navigator.clipboard.writeText(text);
      setQuickCopied(true);
      onToast("Copied unified daily recap!");
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setQuickCopied(false), 1800);
    } catch {
      onOpenDigest();
    }
  };

  const quickSamples = useMemo(() => {
    const samples = getSamplePastesForDate(selectedDate);
    const unplayed = samples.filter((s) => !loggedGameIds.has(s.gameId));
    return unplayed.length > 0 ? unplayed.slice(0, 5) : samples.slice(0, 5);
  }, [loggedGameIds, selectedDate]);

  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  const strokeOffset = circumference * (1 - completionPct / 100);

  return (
    <div className="space-y-6">
      {/* Top Progress Hero + Instant Smart Paste */}
      <section className="grid gap-4 lg:grid-cols-12">
        <div className="flex flex-col justify-between gap-4 rounded-2xl border border-white/8 bg-gradient-to-br from-[#131a29] via-[#111622] to-[#0e1420] p-5 sm:flex-row sm:items-center lg:col-span-7">
          <div className="flex items-center gap-5">
            {/* Completion Ring */}
            <div className="relative flex h-22 w-22 shrink-0 items-center justify-center">
              <svg className="h-22 w-22 -rotate-90" viewBox="0 0 84 84">
                <circle
                  cx="42"
                  cy="42"
                  r={radius}
                  fill="none"
                  stroke="rgba(255,255,255,0.08)"
                  strokeWidth="7"
                />
                <circle
                  cx="42"
                  cy="42"
                  r={radius}
                  fill="none"
                  stroke="#10b981"
                  strokeWidth="7"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={strokeOffset}
                  className="transition-all duration-500 ease-out"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="font-mono text-lg font-bold text-white">
                  {dayEntries.length}
                  <span className="text-xs font-normal text-slate-400">
                    /{totalTargetToday}
                  </span>
                </span>
                <span className="text-[10px] uppercase tracking-wider text-slate-400">
                  Dex
                </span>
              </div>
            </div>

            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-semibold text-amber-300">
                  <Flame className="h-3.5 w-3.5" />
                  {streak.current}d streak
                </span>
                {avgNormalized !== null && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-300">
                    <Trophy className="h-3.5 w-3.5" />
                    Avg {avgNormalized}/100
                  </span>
                )}
                {skippedActiveGames.length > 0 && (
                  <span className="rounded-full bg-white/8 px-2.5 py-0.5 text-xs font-medium text-slate-300">
                    {skippedActiveGames.length} skipped
                  </span>
                )}
              </div>
              <h1 className="mt-2 text-xl font-bold tracking-tight text-white">
                {!hasTrackedGames
                  ? "Build your daily rotation"
                  : unplayedGames.length === 0
                    ? isToday
                      ? "Full Daily Sweep Complete!"
                      : `Full Sweep for ${dateLabel}!`
                    : isToday
                      ? `${unplayedGames.length} ${unplayedGames.length === 1 ? "game" : "games"} left in today's rotation`
                      : `${unplayedGames.length} ${unplayedGames.length === 1 ? "game" : "games"} unlogged for ${dateLabel}`}
              </h1>
              <p className="mt-0.5 text-xs text-slate-400">
                {!hasTrackedGames
                  ? "Paste a game result on the right (we'll add it automatically) or pick games in Catalog."
                  : "Paste share text below, Quick Log, or skip any game for the day."}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap gap-2 sm:flex-col">
            <button
              type="button"
              onClick={handleOneClickCopy}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-violet-500 px-3.5 py-2 text-xs font-semibold text-white shadow-lg shadow-violet-500/20 transition hover:bg-violet-400"
            >
              {quickCopied ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  Copied Recap!
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  Copy All Results
                </>
              )}
            </button>
            <button
              type="button"
              onClick={onOpenDigest}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:bg-white/10"
            >
              <Share2 className="h-3.5 w-3.5" />
              Recap Options
            </button>
          </div>
        </div>

        {/* Inline Smart Paste Dropzone */}
        <div className="flex flex-col justify-between rounded-2xl border border-emerald-500/25 bg-[#111622] p-4 lg:col-span-5">
          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                <Sparkles className="h-3.5 w-3.5" />
                Instant Smart Paste
              </span>
              <button
                type="button"
                onClick={() => onOpenPasteModal(inlinePaste)}
                className="text-[11px] text-slate-400 hover:text-white"
              >
                Expand modal ↗
              </button>
            </div>

            <textarea
              value={inlinePaste}
              onChange={(e) => setInlinePaste(e.target.value)}
              onKeyDown={(e) => {
                if (
                  (e.metaKey || e.ctrlKey) &&
                  e.key === "Enter" &&
                  inlineParsed
                ) {
                  e.preventDefault();
                  handleSaveInline();
                }
              }}
              rows={3}
              placeholder="Paste any daily game share text right here (Routle, Seedle, MapTap, More/Less, Krillion, Redactle, Wordle…)"
              className="w-full resize-none rounded-xl border border-white/10 bg-[#090b10] p-2.5 font-mono text-xs text-slate-100 placeholder:font-sans placeholder:text-slate-500 focus:border-emerald-500/60 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            />
          </div>

          {inlineParsed ? (
            <div
              className={`mt-2.5 flex items-center justify-between gap-2 rounded-xl border px-3 py-2 ${
                inlineParsed.parserMode === "universal"
                  ? "border-violet-500/40 bg-violet-500/10"
                  : "border-emerald-500/35 bg-emerald-500/10"
              }`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                  <span>
                    {inlineDetectedGame?.icon ??
                      inlineParsed.suggestedGame?.icon ??
                      "🎮"}
                  </span>
                  <span className="truncate">
                    {inlineDetectedGame?.name ??
                      inlineParsed.suggestedGame?.name ??
                      "New Game"}
                  </span>
                  <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 font-mono text-[11px] text-emerald-300">
                    {inlineParsed.scoreDisplay}
                  </span>
                  {inlineParsed.parserMode === "universal" && (
                    <span className="rounded bg-violet-500/25 px-1.5 py-0.5 text-[10px] font-medium text-violet-200">
                      New
                    </span>
                  )}
                </div>
                <p className="truncate text-[11px] text-slate-400">
                  Date: {inlineParsed.date || selectedDate}
                  {inlineParsed.puzzleNumber
                    ? ` • #${inlineParsed.puzzleNumber}`
                    : ""}
                  {typeof inlineParsed.metadata?.attempts === "number"
                    ? ` • ${inlineParsed.metadata.attempts} attempts`
                    : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={handleSaveInline}
                className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  inlineParsed.parserMode === "universal"
                    ? "bg-violet-500 text-white hover:bg-violet-400"
                    : "bg-emerald-500 text-slate-950 hover:bg-emerald-400"
                }`}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {inlineParsed.parserMode === "universal"
                  ? "Add & Save"
                  : "Save"}
              </button>
            </div>
          ) : inlinePaste.trim() ? (
            <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2">
              <span className="text-xs text-amber-200">
                Plain note—assign to a game in the modal
              </span>
              <button
                type="button"
                onClick={() => onOpenPasteModal(inlinePaste)}
                className="shrink-0 rounded-lg bg-amber-400 px-2.5 py-1 text-xs font-semibold text-slate-950 hover:bg-amber-300"
              >
                Assign →
              </button>
            </div>
          ) : (
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                <Wand2 className="h-3 w-3 text-violet-400" />
                Try sample:
              </span>
              {quickSamples.map((s) => (
                <button
                  key={s.label}
                  type="button"
                  onClick={() => setInlinePaste(s.text)}
                  className="rounded-md border border-white/8 bg-white/[0.04] px-2 py-0.5 text-[11px] text-slate-300 transition hover:border-emerald-500/40 hover:text-emerald-200"
                >
                  {s.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Still To Play */}
      <section>
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-300">
              Still To Play
            </h2>
            <span className="rounded-full bg-white/8 px-2 py-0.5 font-mono text-xs text-slate-300">
              {unplayedGames.length}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onOpenPasteModal("")}
            className="inline-flex items-center gap-1 text-xs font-medium text-emerald-400 hover:text-emerald-300"
          >
            <ClipboardPaste className="h-3.5 w-3.5" />
            Paste any result
          </button>
        </div>

        {!hasTrackedGames ? (
          <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-white/15 bg-[#111622]/70 p-8 text-center">
            <p className="text-sm font-semibold text-white">
              No games in your daily rotation yet
            </p>
            <p className="max-w-md text-xs text-slate-400">
              Pick the games you actually play from the {allGames.length}-game catalog (NYT,
              LinkedIn, Routle, Listdle favorites, or import any Listdle link) —
              or just paste your first score above and we&apos;ll track it automatically.
            </p>
            <div className="mt-1 flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={onOpenCatalog}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400"
              >
                <Plus className="h-3.5 w-3.5" />
                Browse Catalog ({allGames.length} games)
              </button>
              <button
                type="button"
                onClick={() => onOpenPasteModal("")}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/12 bg-white/5 px-4 py-2 text-xs font-medium text-slate-200 transition hover:bg-white/10"
              >
                <ClipboardPaste className="h-3.5 w-3.5" />
                Paste a Result
              </button>
            </div>
          </div>
        ) : unplayedGames.length === 0 ? (
          <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.06] p-6 text-center">
            <p className="text-sm font-semibold text-emerald-300">
              🎉{" "}
              {isToday
                ? "All games done for today!"
                : `All games accounted for on ${dateLabel}!`}
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Hit &ldquo;Copy All Results&rdquo; above to share your daily recap
              with friends.
            </p>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {unplayedGames.map((game) => {
              const cat = CATEGORY_META[game.category];
              const originalIndex = activeGameIds.indexOf(game.id);
              return (
                <div
                  key={game.id}
                  className="group flex flex-col justify-between rounded-2xl border border-white/8 bg-[#111622] p-4 transition hover:border-white/18 hover:bg-[#151b2a]"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/[0.06] text-xl">
                          {game.icon}
                        </span>
                        <div className="min-w-0">
                          <h3 className="line-clamp-2 text-sm font-semibold leading-snug text-white">
                            {game.name}
                          </h3>
                          <span
                            className={`mt-0.5 inline-block rounded-md border px-1.5 py-0.5 text-[10px] font-medium ${cat.badgeClass}`}
                          >
                            {cat.label}
                          </span>
                        </div>
                      </div>

                      {/* Skip Day & Stop Tracking Controls */}
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            skipGameForDate(game.id, selectedDate);
                            onToast({
                              message: `Skipped ${game.shortName} for ${isToday ? "today" : dateLabel}`,
                              undoLabel: "Undo",
                              onUndo: () =>
                                unskipGameForDate(game.id, selectedDate),
                            });
                          }}
                          title={`Skip ${game.name} for ${isToday ? "today" : dateLabel}`}
                          aria-label={`Skip ${game.name} for ${isToday ? "today" : dateLabel}`}
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-white/8 bg-white/[0.03] px-2.5 py-1.5 text-[11px] font-medium text-slate-400 transition hover:border-white/20 hover:bg-white/10 hover:text-slate-100 sm:min-h-0 sm:px-2 sm:py-1"
                        >
                          <SkipForward className="h-3 w-3" />
                          <span>Skip</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setGameActive(game.id, false);
                            onToast({
                              message: `Stopped tracking ${game.name}`,
                              undoLabel: "Undo",
                              onUndo: () =>
                                setGameActive(game.id, true, originalIndex),
                            });
                          }}
                          title={`Remove ${game.name} from tracking`}
                          aria-label={`Remove ${game.name} from tracking`}
                          className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 transition hover:bg-rose-500/15 hover:text-rose-300 sm:h-7 sm:w-7"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    <p className="mt-2.5 line-clamp-2 text-xs text-slate-400">
                      {game.description}
                    </p>
                  </div>

                  <div className="mt-4 flex items-center gap-2">
                    {(() => {
                      const safeHref = sanitizeHttpUrl(game.url);
                      return safeHref ? (
                        <a
                          href={safeHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-medium text-slate-200 transition hover:bg-white/10 sm:min-h-0 sm:py-1.5"
                        >
                          Play
                          <ExternalLink className="h-3 w-3 opacity-75" />
                        </a>
                      ) : null;
                    })()}
                    <button
                      type="button"
                      onClick={() => onOpenQuickLog(game)}
                      className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1 rounded-xl bg-emerald-500/15 px-3 py-2 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/25 sm:min-h-0 sm:py-1.5"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Quick Log
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Skipped for this day pill tray */}
        {skippedActiveGames.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-white/8 bg-[#111622]/70 px-3.5 py-2.5">
            <span className="text-[11px] font-medium text-slate-400">
              Skipped for {isToday ? "today" : dateLabel} (
              {skippedActiveGames.length}):
            </span>
            {skippedActiveGames.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => {
                  unskipGameForDate(g.id, selectedDate);
                  onToast(`Restored ${g.name} to Still To Play`);
                }}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-xs text-slate-300 transition hover:border-emerald-500/40 hover:bg-emerald-500/10 hover:text-emerald-200 sm:min-h-0"
                title={`Restore ${g.name}`}
                aria-label={`Restore ${g.name}`}
              >
                <span>{g.icon}</span>
                <span>{g.shortName}</span>
                <RotateCcw className="h-3 w-3 opacity-70" />
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Logged Results */}
      <section>
        <div className="mb-3 flex items-center gap-2">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-300">
            Logged Results
          </h2>
          <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 font-mono text-xs text-emerald-300">
            {dayEntries.length}
          </span>
        </div>

        {dayEntries.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-white/12 bg-[#111622]/50 p-8 text-center">
            <p className="text-sm text-slate-400">
              No games logged for {isToday ? "today" : dateLabel} yet. Paste a
              share result above or click Quick Log on any game!
            </p>
          </div>
        ) : (
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {dayEntries.map((entry) => {
              const game = gamesById[entry.gameId];
              const metaPills: string[] = [];
              if (entry.metadata) {
                if (typeof entry.metadata.attempts === "number") {
                  metaPills.push(`Attempts: ${entry.metadata.attempts}`);
                }
                if (typeof entry.metadata.parDelta === "number") {
                  const d = entry.metadata.parDelta;
                  metaPills.push(
                    d === 0 ? "On par" : d < 0 ? `${d} par` : `+${d} par`
                  );
                }
                if (typeof entry.metadata.duration === "string") {
                  metaPills.push(`⏱️ ${entry.metadata.duration}`);
                }
                if (typeof entry.metadata.avgGuesses === "number") {
                  metaPills.push(`Avg ${entry.metadata.avgGuesses}`);
                }
                if (
                  typeof entry.metadata.rank === "string" &&
                  !entry.scoreDisplay
                    .toLowerCase()
                    .includes(entry.metadata.rank.toLowerCase())
                ) {
                  metaPills.push(entry.metadata.rank);
                }
                if (typeof entry.metadata.avgRound === "number") {
                  metaPills.push(`Avg round ${entry.metadata.avgRound}`);
                }
                if (typeof entry.metadata.note === "string") {
                  metaPills.push(entry.metadata.note);
                }
              }

              return (
                <div
                  key={entry.id}
                  className="group relative flex flex-col justify-between rounded-2xl border border-white/10 bg-[#111622] p-4 transition hover:border-emerald-500/30"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/[0.07] text-xl">
                          {game?.icon ?? "🎮"}
                        </span>
                        <div>
                          <div className="flex items-center gap-1.5">
                            <h3 className="text-sm font-semibold text-white">
                              {game?.name ?? entry.gameId}
                            </h3>
                            {entry.puzzleNumber && (
                              <span className="font-mono text-[11px] text-slate-400">
                                #{entry.puzzleNumber}
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                            <span
                              className={`inline-flex items-center rounded-md px-2 py-0.5 font-mono text-xs font-bold ${
                                entry.outcome === "lost"
                                  ? "bg-rose-500/20 text-rose-300"
                                  : "bg-emerald-500/20 text-emerald-300"
                              }`}
                            >
                              {entry.scoreDisplay}
                            </span>
                            {game?.hasWinLoss &&
                              (entry.outcome === "won" ||
                                entry.outcome === "lost") && (
                                <span
                                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                                    entry.outcome === "won"
                                      ? "bg-emerald-500/15 text-emerald-300"
                                      : "bg-rose-500/15 text-rose-300"
                                  }`}
                                >
                                  {entry.outcome}
                                </span>
                              )}
                            <span className="text-[11px] text-slate-500">
                              via {entry.source}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 opacity-75 transition group-hover:opacity-100">
                        {game && (
                          <button
                            type="button"
                            onClick={() => onOpenQuickLog(game, entry)}
                            title="Edit entry"
                            aria-label={`Edit ${game.name} entry`}
                            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 transition hover:bg-white/10 hover:text-white sm:h-7 sm:w-7"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            const backup = entry;
                            deleteEntry(entry.id);
                            onToast({
                              message: `Removed ${game?.name ?? "entry"}`,
                              undoLabel: "Undo",
                              onUndo: () =>
                                upsertEntry({
                                  gameId: backup.gameId,
                                  date: backup.date,
                                  puzzleNumber: backup.puzzleNumber,
                                  outcome: backup.outcome,
                                  scoreValue: backup.scoreValue,
                                  scoreMax: backup.scoreMax,
                                  scoreDisplay: backup.scoreDisplay,
                                  normalizedScore: backup.normalizedScore,
                                  emojiGrid: backup.emojiGrid,
                                  rawText: backup.rawText,
                                  metadata: backup.metadata,
                                  source: backup.source,
                                }),
                            });
                          }}
                          title="Remove entry"
                          aria-label={`Remove ${game?.name ?? "entry"}`}
                          className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 transition hover:bg-rose-500/15 hover:text-rose-300 sm:h-7 sm:w-7"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {entry.emojiGrid && (
                      <pre className="mt-3 overflow-x-auto whitespace-pre-wrap rounded-xl bg-[#090b10] px-3 py-2 font-mono text-xs leading-relaxed text-slate-200">
                        {entry.emojiGrid}
                      </pre>
                    )}

                    {metaPills.length > 0 && (
                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {metaPills.map((pill, idx) => (
                          <span
                            key={`${entry.id}-meta-${idx}`}
                            className="rounded-md bg-white/[0.05] px-2 py-0.5 text-[11px] text-slate-300"
                          >
                            {pill}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Performance index bar */}
                  {entry.normalizedScore !== null && (
                    <div className="mt-3.5">
                      <div className="mb-1 flex items-center justify-between text-[10px] text-slate-500">
                        <span>Performance Index</span>
                        <span className="font-mono text-slate-300">
                          {entry.normalizedScore}/100
                        </span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-300 transition-all"
                          style={{ width: `${entry.normalizedScore}%` }}
                        />
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
