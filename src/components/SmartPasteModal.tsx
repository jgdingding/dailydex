"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  ClipboardPaste,
  Pencil,
  Plus,
  Sparkles,
  Wand2,
  X,
} from "lucide-react";
import { useDailydex } from "@/lib/store/DailydexProvider";
import { extractFallbackGuess, parseGameShareText } from "@/lib/parsers";
import { getSamplePastesForDate } from "@/lib/games/catalog";
import { sanitizeHttpUrl } from "@/lib/utils/url";
import type { EntryOutcome } from "@/types/dailydex";

interface SmartPasteModalProps {
  open: boolean;
  initialText?: string;
  selectedDate: string;
  onClose: () => void;
  onSaved: (message: string, savedDate?: string) => void;
}

export function SmartPasteModal({
  open,
  initialText = "",
  selectedDate,
  onClose,
  onSaved,
}: SmartPasteModalProps) {
  const { allGames, gamesById, myEntries, upsertEntry, addCustomGame } =
    useDailydex();
  const [rawText, setRawText] = useState(initialText);
  const [overrideDate, setOverrideDate] = useState(selectedDate);
  const [editingDetected, setEditingDetected] = useState(false);

  // Editable overrides (pre-filled automatically from parser)
  const [editName, setEditName] = useState("");
  const [editUrl, setEditUrl] = useState("");
  const [editScoreDisplay, setEditScoreDisplay] = useState("");
  const [editOutcome, setEditOutcome] = useState<EntryOutcome>("none");
  const [assignGameId, setAssignGameId] = useState<string>("__new__");

  useEffect(() => {
    if (open) {
      setRawText(initialText);
      setOverrideDate(selectedDate);
      setEditingDetected(false);
    }
  }, [open, initialText, selectedDate]);

  const parsed = useMemo(() => {
    if (!rawText.trim()) return null;
    return parseGameShareText(rawText, new Date(), allGames, myEntries);
  }, [rawText, allGames, myEntries]);

  const fallback = useMemo(() => {
    if (!rawText.trim() || parsed) return null;
    return extractFallbackGuess(rawText);
  }, [rawText, parsed]);

  useEffect(() => {
    if (parsed) {
      setOverrideDate(parsed.date || selectedDate);
      setEditScoreDisplay(parsed.scoreDisplay);
      setEditOutcome(parsed.outcome);
      if (parsed.suggestedGame) {
        setEditName(parsed.suggestedGame.name);
        setEditUrl(parsed.suggestedGame.url);
        setAssignGameId("__new__");
      } else if (parsed.gameId) {
        const g = gamesById[parsed.gameId];
        setEditName(g?.name ?? "");
        setEditUrl(g?.url ?? "");
        setAssignGameId(parsed.gameId);
      }
      setEditingDetected(false);
    } else if (fallback) {
      setOverrideDate(fallback.guessedDate || selectedDate);
      setEditName(fallback.guessedTitle);
      setEditUrl(fallback.guessedUrl);
      setEditScoreDisplay(fallback.guessedScoreDisplay);
      setEditOutcome("none");
      setAssignGameId("__new__");
    }
  }, [parsed, fallback, selectedDate, gamesById]);

  const samplePastes = useMemo(
    () => getSamplePastesForDate(selectedDate),
    [selectedDate]
  );

  if (!open) return null;

  const detectedExistingGame =
    parsed?.gameId ? gamesById[parsed.gameId] : null;
  const assignedExistingGame =
    assignGameId !== "__new__" ? gamesById[assignGameId] : null;
  const displayIcon =
    assignedExistingGame?.icon ??
    detectedExistingGame?.icon ??
    parsed?.suggestedGame?.icon ??
    "🎮";
  const displayName =
    parsed?.parserMode === "universal" && assignGameId === "__new__"
      ? editName.trim() || parsed?.suggestedGame?.name || "Daily Game"
      : assignedExistingGame?.name ??
        detectedExistingGame?.name ??
        parsed?.suggestedGame?.name ??
        "Daily Game";

  const handleSaveParsed = () => {
    if (!parsed) return;
    let targetGameId = parsed.gameId;
    let targetName = detectedExistingGame?.name ?? editName;

    if (!targetGameId) {
      if (assignGameId !== "__new__" && gamesById[assignGameId]) {
        targetGameId = assignGameId;
        targetName = gamesById[assignGameId].name;
      } else if (parsed.suggestedGame) {
        const finalName = editName.trim() || parsed.suggestedGame.name;
        const created = addCustomGame({
          ...parsed.suggestedGame,
          name: finalName,
          shortName: finalName.slice(0, 14),
          url: sanitizeHttpUrl(editUrl.trim() || parsed.suggestedGame.url),
          hasWinLoss:
            editOutcome === "won" || editOutcome === "lost"
              ? true
              : parsed.suggestedGame.hasWinLoss,
        });
        targetGameId = created.id;
        targetName = created.name;
      }
    }

    if (!targetGameId) return;

    const finalDate = overrideDate || selectedDate;
    const finalDisplay = editScoreDisplay.trim() || parsed.scoreDisplay;

    upsertEntry({
      gameId: targetGameId,
      date: finalDate,
      puzzleNumber: parsed.puzzleNumber,
      outcome: editOutcome,
      scoreValue: parsed.scoreValue,
      scoreMax: parsed.scoreMax,
      scoreDisplay: finalDisplay,
      normalizedScore: parsed.normalizedScore,
      emojiGrid: parsed.emojiGrid,
      rawText: parsed.rawText,
      metadata: parsed.metadata,
      source: "paste",
    });

    const dateSuffix =
      finalDate !== selectedDate ? ` (${finalDate})` : "";
    onSaved(`Logged ${targetName}: ${finalDisplay}${dateSuffix}`, finalDate);
    setRawText("");
    onClose();
  };

  const handleSaveFallback = () => {
    if (!fallback) return;
    let targetGameId = assignGameId;
    let targetName = gamesById[assignGameId]?.name ?? editName;

    if (assignGameId === "__new__") {
      const finalName = editName.trim() || "Custom Daily";
      const created = addCustomGame({
        name: finalName,
        shortName: finalName.slice(0, 14),
        category: "custom",
        url: sanitizeHttpUrl(editUrl.trim()),
        icon: "🎮",
        accentColor: "#ec4899",
        scoringKind: "points",
        scoreUnit: "pts",
        lowerIsBetter: false,
        hasWinLoss: editOutcome === "won" || editOutcome === "lost",
        supportsPaste: true,
        description: "Custom daily game added via Smart Paste.",
      });
      targetGameId = created.id;
      targetName = created.name;
    }

    const finalDate = overrideDate || selectedDate;
    upsertEntry({
      gameId: targetGameId,
      date: finalDate,
      outcome: editOutcome,
      scoreValue: fallback.guessedScoreValue,
      scoreDisplay: editScoreDisplay.trim() || "Logged",
      normalizedScore: editOutcome === "lost" ? 20 : 80,
      emojiGrid: fallback.guessedEmojiGrid || undefined,
      rawText: rawText.trim(),
      source: "paste",
    });

    onSaved(
      `Logged ${targetName}: ${editScoreDisplay.trim() || "Logged"}`,
      finalDate
    );
    setRawText("");
    onClose();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
      e.preventDefault();
      if (parsed) handleSaveParsed();
      else if (fallback) handleSaveFallback();
    }
  };

  const handleClipboardRead = async () => {
    try {
      const clip = await navigator.clipboard.readText();
      if (clip) setRawText(clip);
    } catch {
      // Clipboard permission may be denied; user can still Cmd+V
    }
  };

  const parsedMetaBadges: string[] = [];
  if (parsed?.metadata) {
    if (typeof parsed.metadata.attempts === "number") {
      parsedMetaBadges.push(`Attempts: ${parsed.metadata.attempts}`);
    }
    if (typeof parsed.metadata.guesses === "number") {
      parsedMetaBadges.push(`Guesses: ${parsed.metadata.guesses}`);
    }
    if (typeof parsed.metadata.parDelta === "number") {
      const d = parsed.metadata.parDelta;
      parsedMetaBadges.push(d === 0 ? "On par" : d < 0 ? `${d} par` : `+${d} par`);
    }
    if (typeof parsed.metadata.duration === "string") {
      parsedMetaBadges.push(`⏱️ ${parsed.metadata.duration}`);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="smart-paste-title"
        className="w-full max-w-2xl overflow-hidden rounded-2xl border border-white/10 bg-[#111622] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === "Escape") onClose();
          handleKeyDown(e);
        }}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/8 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
              <Sparkles className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2
                id="smart-paste-title"
                className="text-base font-semibold text-white"
              >
                Universal Smart Paste
              </h2>
              <p className="text-xs text-slate-400">
                Paste any game share text—known games and brand-new ones like Seedle auto-parse in one click.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white/8 hover:text-white"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="max-h-[80vh] space-y-4 overflow-y-auto p-5">
          {/* Textarea */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <label className="text-xs font-medium uppercase tracking-wider text-slate-400">
                Share Text
              </label>
              <div className="flex items-center gap-2">
                {rawText && (
                  <button
                    type="button"
                    onClick={() => setRawText("")}
                    className="text-xs text-slate-400 hover:text-white"
                  >
                    Clear
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleClipboardRead}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-xs font-medium text-slate-200 transition hover:bg-white/10"
                >
                  <ClipboardPaste className="h-3.5 w-3.5" />
                  Paste Clipboard
                </button>
              </div>
            </div>
            <textarea
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder={`Paste results from any daily game — Routle, Seedle, MapTap, Perceptle, DailyOrbs, More/Less, Krillion, Minute Cryptic, Redactle, Wordle…`}
              rows={5}
              autoFocus
              className="w-full rounded-xl border border-white/10 bg-[#090b10] p-3.5 font-mono text-xs leading-relaxed text-slate-100 placeholder:text-slate-500 focus:border-emerald-500/60 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            />
          </div>

          {/* Sample Pastes */}
          <div>
            <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
              <Wand2 className="h-3 w-3 text-violet-400" />
              Try with a real sample share:
            </div>
            <div className="flex flex-wrap gap-1.5">
              {samplePastes.map((sample) => (
                <button
                  key={sample.label}
                  type="button"
                  onClick={() => setRawText(sample.text)}
                  className="rounded-lg border border-white/8 bg-white/[0.04] px-2.5 py-1 text-xs text-slate-300 transition hover:border-emerald-500/40 hover:bg-emerald-500/10 hover:text-emerald-200"
                >
                  {sample.label}
                </button>
              ))}
            </div>
          </div>

          {/* Live Parsed Preview (Built-in, Custom Match, AND Universal Auto-Parsed!) */}
          {parsed && (
            <div
              className={`rounded-xl border p-4 ${
                parsed.parserMode === "universal"
                  ? "border-violet-500/40 bg-violet-500/[0.08]"
                  : "border-emerald-500/35 bg-emerald-500/[0.07]"
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/10 text-2xl">
                    {displayIcon}
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-white">
                        {displayName}
                      </span>
                      {parsed.puzzleNumber && (
                        <span className="rounded-md bg-white/10 px-1.5 py-0.5 font-mono text-[11px] text-slate-300">
                          #{parsed.puzzleNumber}
                        </span>
                      )}
                      {parsed.parserMode === "universal" ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-violet-500/25 px-2 py-0.5 text-[11px] font-medium text-violet-200">
                          <Sparkles className="h-3 w-3" />
                          Smart-detected new game
                        </span>
                      ) : parsed.parserMode === "custom-match" ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/20 px-2 py-0.5 text-[11px] font-medium text-sky-200">
                          <CheckCircle2 className="h-3 w-3" />
                          Matched custom game
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
                          <CheckCircle2 className="h-3 w-3" />
                          Auto-detected
                        </span>
                      )}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-300">
                      <span>
                        Score:{" "}
                        <strong className="font-mono text-emerald-300">
                          {editScoreDisplay || parsed.scoreDisplay}
                        </strong>
                      </span>
                      {(editOutcome === "won" || editOutcome === "lost") && (
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                            editOutcome === "won"
                              ? "bg-emerald-500/20 text-emerald-300"
                              : "bg-rose-500/20 text-rose-300"
                          }`}
                        >
                          {editOutcome}
                        </span>
                      )}
                      {parsedMetaBadges.map((b, idx) => (
                        <span
                          key={`${b}-${idx}`}
                          className="rounded-md bg-white/10 px-1.5 py-0.5 text-[11px] text-slate-200"
                        >
                          {b}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Date & Edit toggle */}
                <div className="flex items-center gap-2">
                  <input
                    type="date"
                    value={overrideDate}
                    onChange={(e) => setOverrideDate(e.target.value)}
                    className="rounded-lg border border-white/15 bg-[#090b10] px-2.5 py-1 text-xs text-slate-200 focus:border-emerald-500/60 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setEditingDetected((v) => !v)}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-[11px] text-slate-300 hover:bg-white/10 hover:text-white"
                  >
                    <Pencil className="h-3 w-3" />
                    {editingDetected ? "Done" : "Tweak"}
                  </button>
                </div>
              </div>

              {parsed.emojiGrid && (
                <pre className="mt-3 overflow-x-auto whitespace-pre-wrap rounded-lg bg-[#090b10]/80 px-3 py-2 font-mono text-xs leading-relaxed text-slate-200">
                  {parsed.emojiGrid}
                </pre>
              )}

              {/* Optional Tweak Drawer */}
              {editingDetected && (
                <div className="mt-3 grid gap-2.5 rounded-xl border border-white/10 bg-[#090b10]/80 p-3 sm:grid-cols-2">
                  {parsed.parserMode === "universal" && (
                    <>
                      <div>
                        <label className="mb-1 block text-[10px] text-slate-400">
                          Game Name
                        </label>
                        <input
                          type="text"
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          className="w-full rounded-lg border border-white/15 bg-[#111622] px-2.5 py-1.5 text-xs text-white"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[10px] text-slate-400">
                          Or assign to existing game
                        </label>
                        <select
                          value={assignGameId}
                          onChange={(e) => setAssignGameId(e.target.value)}
                          className="w-full rounded-lg border border-white/15 bg-[#111622] px-2.5 py-1.5 text-xs text-white"
                        >
                          <option value="__new__">
                            + Auto-create &ldquo;{editName || "New Game"}&rdquo;
                          </option>
                          {allGames.map((g) => (
                            <option key={g.id} value={g.id}>
                              {g.icon} {g.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </>
                  )}
                  <div>
                    <label className="mb-1 block text-[10px] text-slate-400">
                      Score Display
                    </label>
                    <input
                      type="text"
                      value={editScoreDisplay}
                      onChange={(e) => setEditScoreDisplay(e.target.value)}
                      className="w-full rounded-lg border border-white/15 bg-[#111622] px-2.5 py-1.5 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[10px] text-slate-400">
                      Outcome (optional)
                    </label>
                    <select
                      value={editOutcome}
                      onChange={(e) =>
                        setEditOutcome(e.target.value as EntryOutcome)
                      }
                      className="w-full rounded-lg border border-white/15 bg-[#111622] px-2.5 py-1.5 text-xs text-white"
                    >
                      <option value="none">None (Score only)</option>
                      <option value="won">Won</option>
                      <option value="lost">Lost</option>
                      <option value="completed">Completed</option>
                    </select>
                  </div>
                </div>
              )}

              {parsed.detectedNotes && parsed.detectedNotes.length > 0 && (
                <p className="mt-2 text-[11px] text-slate-300/80">
                  {parsed.detectedNotes.join(" ")}
                </p>
              )}
            </div>
          )}

          {/* Raw Fallback (only when text has zero recognizable URL/score/date/emoji signals) */}
          {fallback && (
            <div className="space-y-3 rounded-xl border border-amber-500/35 bg-amber-500/[0.07] p-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-amber-200">
                    Plain note detected
                  </h3>
                  <p className="text-xs text-slate-300">
                    No score, link, or grid found automatically—pick a game to log it.
                  </p>
                </div>
                <input
                  type="date"
                  value={overrideDate}
                  onChange={(e) => setOverrideDate(e.target.value)}
                  className="rounded-lg border border-white/15 bg-[#090b10] px-2.5 py-1 text-xs text-slate-200"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <select
                  value={assignGameId}
                  onChange={(e) => setAssignGameId(e.target.value)}
                  className="w-full rounded-lg border border-white/15 bg-[#090b10] px-3 py-2 text-xs text-slate-100"
                >
                  <option value="__new__">+ Create new custom game</option>
                  {allGames.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.icon} {g.name}
                    </option>
                  ))}
                </select>

                <input
                  type="text"
                  value={editScoreDisplay}
                  onChange={(e) => setEditScoreDisplay(e.target.value)}
                  placeholder="Score label (e.g. 4/6, S, 850 pts)"
                  className="w-full rounded-lg border border-white/15 bg-[#090b10] px-3 py-2 text-xs text-slate-100"
                />
              </div>

              {assignGameId === "__new__" && (
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  placeholder="Game name"
                  className="w-full rounded-lg border border-white/15 bg-[#090b10] px-3 py-2 text-xs text-slate-100"
                />
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-white/8 bg-[#0d111a] px-5 py-3.5 sm:justify-between">
          <span className="hidden text-[11px] text-slate-500 sm:inline">
            Tip: Press{" "}
            <kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-slate-300">
              ⌘↵
            </kbd>{" "}
            to save instantly
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-medium text-slate-300 transition hover:bg-white/8"
            >
              Cancel
            </button>
            {parsed ? (
              <button
                type="button"
                onClick={handleSaveParsed}
                className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl px-4 py-2 text-xs font-semibold transition ${
                  parsed.parserMode === "universal"
                    ? "bg-violet-500 text-white hover:bg-violet-400"
                    : "bg-emerald-500 text-slate-950 hover:bg-emerald-400"
                }`}
              >
                {parsed.parserMode === "universal" && assignGameId === "__new__" ? (
                  <>
                    <Plus className="h-4 w-4" />
                    Save &amp; Add {displayName}
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-4 w-4" />
                    Save to Dailydex
                  </>
                )}
              </button>
            ) : fallback ? (
              <button
                type="button"
                onClick={handleSaveFallback}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl bg-amber-400 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-amber-300"
              >
                <Plus className="h-4 w-4" />
                Save Result
              </button>
            ) : (
              <button
                type="button"
                disabled
                className="cursor-not-allowed whitespace-nowrap rounded-xl bg-white/10 px-4 py-2 text-xs font-medium text-slate-500"
              >
                Paste text to log
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
