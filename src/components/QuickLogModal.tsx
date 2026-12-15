"use client";

import React, { useEffect, useState } from "react";
import { Check, X } from "lucide-react";
import type { DailyEntry, EntryOutcome, GameDefinition } from "@/types/dailydex";
import { useDailydex } from "@/lib/store/DailydexProvider";
import { formatSeconds, normalizeTimeScore } from "@/lib/parsers";
import { addDays, isValidDateKey } from "@/lib/utils/date";

interface QuickLogModalProps {
  game: GameDefinition | null;
  existingEntry?: DailyEntry;
  selectedDate: string;
  onClose: () => void;
  onSaved: (message: string) => void;
}

function clampScore(n: number): number {
  return Math.max(0, Math.min(100, Math.round(n)));
}

export function QuickLogModal({
  game,
  existingEntry,
  selectedDate,
  onClose,
  onSaved,
}: QuickLogModalProps) {
  const { todayKey, myEntries, upsertEntry } = useDailydex();
  const [date, setDate] = useState(selectedDate);
  const [numericValue, setNumericValue] = useState("");
  const [timeMinutes, setTimeMinutes] = useState("0");
  const [timeSeconds, setTimeSeconds] = useState("45");
  const [selectedRank, setSelectedRank] = useState("Genius");
  const [customNote, setCustomNote] = useState("");
  const [outcome, setOutcome] = useState<EntryOutcome>("none");

  useEffect(() => {
    if (game) {
      setDate(existingEntry?.date ?? selectedDate);
      if (existingEntry) {
        setNumericValue(
          existingEntry.scoreValue !== null
            ? String(existingEntry.scoreValue)
            : ""
        );
        if (game.scoringKind === "time" && existingEntry.scoreValue !== null) {
          setTimeMinutes(String(Math.floor(existingEntry.scoreValue / 60)));
          setTimeSeconds(String(existingEntry.scoreValue % 60));
        } else {
          setTimeMinutes("0");
          setTimeSeconds("42");
        }
        const existingRank =
          typeof existingEntry.metadata?.rank === "string"
            ? existingEntry.metadata.rank
            : game.rankOptions?.find((r) =>
                existingEntry.scoreDisplay.includes(r)
              );
        setSelectedRank(
          existingRank ??
            game.rankOptions?.[Math.max(0, game.rankOptions.length - 2)] ??
            "Genius"
        );
        setCustomNote(
          typeof existingEntry.metadata?.note === "string"
            ? existingEntry.metadata.note
            : ""
        );
        setOutcome(existingEntry.outcome);
      } else {
        setNumericValue("");
        setTimeMinutes("0");
        setTimeSeconds("42");
        setSelectedRank(
          game.rankOptions?.[Math.max(0, game.rankOptions.length - 2)] ??
            "Genius"
        );
        setCustomNote("");
        setOutcome(game.hasWinLoss ? "won" : "none");
      }
    }
  }, [game, existingEntry, selectedDate]);

  if (!game) return null;

  const maxDateKey = addDays(todayKey, 1);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    // M3 fix: guard against empty/invalid date inputs
    const targetDate = isValidDateKey(date) ? date : selectedDate;

    // H3 fix: warn before overwriting an existing entry when moving an entry's date
    if (existingEntry && existingEntry.date !== targetDate) {
      const collision = myEntries.find(
        (entry) =>
          entry.gameId === game.id &&
          entry.date === targetDate &&
          entry.id !== existingEntry.id
      );
      if (
        collision &&
        !window.confirm(
          `You already have a logged ${game.name} entry on ${targetDate} (${collision.scoreDisplay}). Replace it?`
        )
      ) {
        return;
      }
    }

    let scoreValue: number | null = null;
    let scoreDisplay = "Logged";
    let normalizedScore: number | null = outcome === "lost" ? 10 : 85;
    let scoreMax = existingEntry?.scoreMax ?? null;

    if (game.scoringKind === "rank" && game.rankOptions) {
      const idx = game.rankOptions.indexOf(selectedRank);
      const ratio = idx >= 0 ? (idx + 1) / game.rankOptions.length : 0.85;
      scoreValue = clampScore(ratio * 100);
      scoreDisplay = `${selectedRank} ${game.icon}`;
      normalizedScore = scoreValue;
      scoreMax = 100;
    } else if (game.scoringKind === "time") {
      const totalSeconds =
        Math.max(0, Number(timeMinutes) || 0) * 60 +
        Math.max(0, Math.min(59, Number(timeSeconds) || 0));
      scoreValue = totalSeconds;
      scoreDisplay = formatSeconds(totalSeconds);
      normalizedScore =
        outcome === "lost"
          ? 10
          : normalizeTimeScore(game.id, totalSeconds);
    } else if (numericValue.trim() !== "") {
      const parsed = Number(numericValue);
      if (!Number.isNaN(parsed)) {
        scoreValue = parsed;
        if (game.scoringKind === "fraction") {
          const inferredMax =
            scoreMax ??
            (game.scoreUnit.startsWith("/")
              ? Number(game.scoreUnit.slice(1)) || 100
              : 100);
          scoreMax = inferredMax;
          scoreDisplay = game.scoreUnit.startsWith("/")
            ? `${parsed}${game.scoreUnit}`
            : `${parsed}/${inferredMax}`;
          normalizedScore =
            outcome === "lost"
              ? 10
              : inferredMax > 0
                ? clampScore((parsed / inferredMax) * 100)
                : 80;
        } else if (game.scoringKind === "attempts") {
          scoreDisplay = `${parsed} ${game.scoreUnit}`;
          if (outcome === "lost") {
            normalizedScore = 10;
          } else if (game.scoreUnit === "mistakes") {
            // Connections: 0 mistakes = 100, 1 = 84, 2 = 68, 3 = 52
            normalizedScore = clampScore(Math.max(25, 100 - parsed * 16));
          } else {
            normalizedScore = clampScore(
              Math.max(20, 100 - Math.max(0, parsed - 1) * 15)
            );
          }
        } else {
          scoreDisplay = `${parsed} ${game.scoreUnit}`.trim();
          if (outcome === "lost") {
            normalizedScore = 10;
          } else if (game.lowerIsBetter) {
            normalizedScore = clampScore(Math.max(20, 100 - parsed * 1.2));
          } else if (scoreMax && scoreMax > 0) {
            normalizedScore = clampScore((parsed / scoreMax) * 100);
          } else if (game.id === "maptap" || game.id === "pinpoint-sf") {
            normalizedScore = clampScore((parsed / 1000) * 100);
          } else if (game.id === "factmap") {
            normalizedScore = clampScore((parsed / 5000) * 100);
          } else if (game.id === "dailyorbs") {
            normalizedScore =
              parsed >= 6
                ? clampScore(82 + (parsed - 6) * 6)
                : clampScore((parsed / 6) * 70);
          } else if (game.id === "krillion") {
            normalizedScore = clampScore((parsed / 500) * 100);
          } else if (game.id === "noillirk") {
            normalizedScore = clampScore((parsed / 10000) * 100);
          } else {
            normalizedScore = clampScore(
              parsed <= 100 ? parsed : (parsed / 1000) * 100
            );
          }
        }
      }
    } else if (customNote.trim()) {
      scoreDisplay = customNote.trim();
    } else {
      scoreDisplay = outcome === "lost" ? "Missed" : "Logged";
    }

    // Preserve rich pasted scoreDisplay & normalizedScore (e.g. "385 🦐", "D (52)", "2,710/5,000")
    // when the user is only moving the entry's date or editing the note!
    if (existingEntry) {
      const rankUnchanged =
        game.scoringKind === "rank" &&
        selectedRank ===
          (typeof existingEntry.metadata?.rank === "string"
            ? existingEntry.metadata.rank
            : "");
      const valueUnchanged =
        game.scoringKind !== "rank" &&
        scoreValue === existingEntry.scoreValue &&
        outcome === existingEntry.outcome;

      if (rankUnchanged || valueUnchanged) {
        scoreDisplay = existingEntry.scoreDisplay;
        normalizedScore = existingEntry.normalizedScore;
      }
    }

    // H3 fix: explicitly delete metadata.note when user clears the note field
    const nextMetadata: NonNullable<DailyEntry["metadata"]> = {
      ...(existingEntry?.metadata ?? {}),
    };
    if (game.scoringKind === "rank") {
      nextMetadata.rank = selectedRank;
    }
    if (customNote.trim()) {
      nextMetadata.note = customNote.trim();
    } else {
      delete nextMetadata.note;
    }

    upsertEntry({
      gameId: game.id,
      date: targetDate,
      previousDate:
        existingEntry && existingEntry.date !== targetDate
          ? existingEntry.date
          : undefined,
      puzzleNumber: existingEntry?.puzzleNumber,
      outcome,
      scoreValue,
      scoreMax,
      scoreDisplay,
      normalizedScore,
      emojiGrid: existingEntry?.emojiGrid,
      rawText: existingEntry?.rawText,
      metadata: Object.keys(nextMetadata).length > 0 ? nextMetadata : undefined,
      source: existingEntry?.source ?? "manual",
    });

    const movedDate = existingEntry && existingEntry.date !== targetDate;
    onSaved(
      movedDate
        ? `Moved ${game.name} (${scoreDisplay}) to ${targetDate}`
        : `${existingEntry ? "Updated" : "Logged"} ${game.name}: ${scoreDisplay}`
    );
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="quick-log-title"
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === "Escape") onClose();
        }}
        className="w-full max-w-md overflow-hidden rounded-2xl border border-white/10 bg-[#111622] shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-white/8 px-5 py-4">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/8 text-2xl">
              {game.icon}
            </span>
            <div>
              <h2
                id="quick-log-title"
                className="text-sm font-semibold text-white"
              >
                {existingEntry ? "Edit Entry" : "Quick Log"} — {game.name}
              </h2>
              <p className="text-xs text-slate-400">
                {existingEntry
                  ? "Update your logged score, date, outcome, or note."
                  : "Fast manual check-in (great for NYT, LinkedIn & link-only games)"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/8 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          {/* Date (with quick 1-tap Move buttons when editing an existing entry) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="quick-log-date"
                className="text-xs font-medium text-slate-300"
              >
                {existingEntry ? "Date (Move to another day)" : "Date"}
              </label>
              <input
                id="quick-log-date"
                type="date"
                required
                max={maxDateKey}
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="rounded-lg border border-white/15 bg-[#090b10] px-2.5 py-1.5 text-xs text-slate-100"
              />
            </div>

            {existingEntry && (
              <div className="flex flex-wrap items-center justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    setDate(addDays(isValidDateKey(date) ? date : todayKey, -1))
                  }
                  className="rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-slate-300 transition hover:bg-white/10 hover:text-white"
                >
                  ← -1 day
                </button>
                {date !== todayKey && (
                  <button
                    type="button"
                    onClick={() => setDate(todayKey)}
                    className="rounded-lg border border-emerald-500/35 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-200 transition hover:bg-emerald-500/25"
                  >
                    Move to Today
                  </button>
                )}
                <button
                  type="button"
                  disabled={date >= maxDateKey}
                  onClick={() => {
                    const next = addDays(
                      isValidDateKey(date) ? date : todayKey,
                      1
                    );
                    if (next <= maxDateKey) setDate(next);
                  }}
                  className="rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-slate-300 transition hover:bg-white/10 hover:text-white disabled:opacity-40"
                >
                  +1 day →
                </button>
              </div>
            )}
          </div>

          {/* Game-specific score control */}
          {game.scoringKind === "rank" && game.rankOptions ? (
            <div>
              <label className="mb-2 block text-xs font-medium text-slate-300">
                Select Rank
              </label>
              <div className="flex flex-wrap gap-2">
                {game.rankOptions.map((rank) => (
                  <button
                    key={rank}
                    type="button"
                    onClick={() => setSelectedRank(rank)}
                    className={`rounded-xl px-3 py-1.5 text-xs font-medium transition ${
                      selectedRank === rank
                        ? "bg-amber-400 text-slate-950 shadow"
                        : "border border-white/10 bg-white/5 text-slate-300 hover:bg-white/10"
                    }`}
                  >
                    {rank}
                  </button>
                ))}
              </div>
            </div>
          ) : game.scoringKind === "time" ? (
            <div>
              <label className="mb-2 block text-xs font-medium text-slate-300">
                Solve Time (min : sec)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={0}
                  max={999}
                  aria-label="Minutes"
                  value={timeMinutes}
                  onChange={(e) => setTimeMinutes(e.target.value)}
                  className="w-20 rounded-xl border border-white/15 bg-[#090b10] px-3 py-2 text-center font-mono text-sm text-white"
                />
                <span className="font-mono text-slate-400">:</span>
                <input
                  type="number"
                  min={0}
                  max={59}
                  aria-label="Seconds"
                  value={timeSeconds}
                  onChange={(e) => setTimeSeconds(e.target.value)}
                  className="w-20 rounded-xl border border-white/15 bg-[#090b10] px-3 py-2 text-center font-mono text-sm text-white"
                />
              </div>
            </div>
          ) : (
            <div>
              <label
                htmlFor="quick-log-score"
                className="mb-1.5 block text-xs font-medium text-slate-300"
              >
                Score ({game.scoreUnit})
              </label>
              <input
                id="quick-log-score"
                type="number"
                step="any"
                min={0}
                value={numericValue}
                onChange={(e) => setNumericValue(e.target.value)}
                placeholder={`Enter ${game.scoreUnit} (optional)`}
                className="w-full rounded-xl border border-white/15 bg-[#090b10] px-3.5 py-2.5 font-mono text-sm text-white placeholder:font-sans placeholder:text-xs placeholder:text-slate-500"
                autoFocus
              />
            </div>
          )}

          {/* Outcome (optional) */}
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              Outcome <span className="text-slate-500">(optional)</span>
            </label>
            <div className="grid grid-cols-4 gap-1.5">
              {(
                [
                  { id: "none", label: "Score only" },
                  { id: "won", label: "Won" },
                  { id: "completed", label: "Done" },
                  { id: "lost", label: "Lost" },
                ] as Array<{ id: EntryOutcome; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setOutcome(opt.id)}
                  className={`rounded-xl py-2 text-xs font-medium transition ${
                    outcome === opt.id
                      ? "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/50"
                      : "border border-white/10 bg-white/[0.03] text-slate-400 hover:text-white"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Optional note */}
          <div>
            <label
              htmlFor="quick-log-note"
              className="mb-1.5 block text-xs font-medium text-slate-300"
            >
              Quick note (optional)
            </label>
            <input
              id="quick-log-note"
              type="text"
              value={customNote}
              onChange={(e) => setCustomNote(e.target.value)}
              placeholder="e.g. No hints, pangram on first word"
              className="w-full rounded-xl border border-white/15 bg-[#090b10] px-3.5 py-2 text-xs text-slate-100 placeholder:text-slate-500"
            />
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-white/8 bg-[#0d111a] px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl px-3.5 py-2 text-xs font-medium text-slate-300 hover:bg-white/8"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400"
          >
            <Check className="h-4 w-4" />
            {existingEntry ? "Save Changes" : "Save Check-In"}
          </button>
        </div>
      </form>
    </div>
  );
}
