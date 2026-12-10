"use client";

import React, { useEffect, useState } from "react";
import { Check, X } from "lucide-react";
import type { DailyEntry, EntryOutcome, GameDefinition } from "@/types/dailydex";
import { useDailydex } from "@/lib/store/DailydexProvider";
import { formatSeconds } from "@/lib/parsers";

interface QuickLogModalProps {
  game: GameDefinition | null;
  existingEntry?: DailyEntry;
  selectedDate: string;
  onClose: () => void;
  onSaved: (message: string) => void;
}

export function QuickLogModal({
  game,
  existingEntry,
  selectedDate,
  onClose,
  onSaved,
}: QuickLogModalProps) {
  const { upsertEntry } = useDailydex();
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

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    let scoreValue: number | null = null;
    let scoreDisplay = "Completed";
    let normalizedScore: number | null = outcome === "lost" ? 15 : 85;

    if (game.scoringKind === "rank" && game.rankOptions) {
      const idx = game.rankOptions.indexOf(selectedRank);
      const ratio =
        idx >= 0 ? (idx + 1) / game.rankOptions.length : 0.85;
      scoreValue = Math.round(ratio * 100);
      scoreDisplay = `${selectedRank} ${game.icon}`;
      normalizedScore = scoreValue;
    } else if (game.scoringKind === "time") {
      const totalSeconds =
        Math.max(0, Number(timeMinutes) || 0) * 60 +
        Math.max(0, Number(timeSeconds) || 0);
      scoreValue = totalSeconds;
      scoreDisplay = formatSeconds(totalSeconds);
      normalizedScore = Math.max(
        25,
        Math.min(100, Math.round(105 - totalSeconds * 0.45))
      );
    } else if (numericValue.trim() !== "") {
      const parsed = Number(numericValue);
      if (!Number.isNaN(parsed)) {
        scoreValue = parsed;
        if (game.scoringKind === "fraction") {
          scoreDisplay = `${parsed}${game.scoreUnit}`;
          normalizedScore = Math.min(100, Math.round((parsed / 25) * 100));
        } else if (game.scoringKind === "attempts") {
          scoreDisplay = `${parsed} ${game.scoreUnit}`;
          normalizedScore = Math.max(20, Math.min(100, 100 - (parsed - 1) * 15));
        } else {
          scoreDisplay = `${parsed} ${game.scoreUnit}`.trim();
          normalizedScore = game.lowerIsBetter
            ? Math.max(20, Math.min(100, Math.round(100 - parsed * 1.2)))
            : Math.min(100, Math.max(20, Math.round(parsed)));
        }
      }
    } else if (customNote.trim()) {
      scoreDisplay = customNote.trim();
    } else {
      scoreDisplay = outcome === "lost" ? "Missed" : "Completed";
    }

    upsertEntry({
      gameId: game.id,
      date,
      puzzleNumber: existingEntry?.puzzleNumber,
      outcome,
      scoreValue,
      scoreMax: existingEntry?.scoreMax,
      scoreDisplay,
      normalizedScore,
      emojiGrid: existingEntry?.emojiGrid,
      rawText: existingEntry?.rawText,
      metadata: {
        ...(existingEntry?.metadata ?? {}),
        ...(game.scoringKind === "rank" ? { rank: selectedRank } : {}),
        ...(customNote.trim() ? { note: customNote.trim() } : {}),
      },
      source: existingEntry?.source ?? "manual",
    });

    onSaved(
      `${existingEntry ? "Updated" : "Logged"} ${game.name}: ${scoreDisplay}`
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
          {/* Date */}
          <div className="flex items-center justify-between">
            <label className="text-xs font-medium text-slate-300">Date</label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="rounded-lg border border-white/15 bg-[#090b10] px-2.5 py-1.5 text-xs text-slate-100"
            />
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
                  max={59}
                  value={timeMinutes}
                  onChange={(e) => setTimeMinutes(e.target.value)}
                  className="w-20 rounded-xl border border-white/15 bg-[#090b10] px-3 py-2 text-center font-mono text-sm text-white"
                />
                <span className="font-mono text-slate-400">:</span>
                <input
                  type="number"
                  min={0}
                  max={59}
                  value={timeSeconds}
                  onChange={(e) => setTimeSeconds(e.target.value)}
                  className="w-20 rounded-xl border border-white/15 bg-[#090b10] px-3 py-2 text-center font-mono text-sm text-white"
                />
              </div>
            </div>
          ) : (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Score ({game.scoreUnit})
              </label>
              <input
                type="number"
                step="any"
                value={numericValue}
                onChange={(e) => setNumericValue(e.target.value)}
                placeholder={`Enter ${game.scoreUnit} (optional)`}
                className="w-full rounded-xl border border-white/15 bg-[#090b10] px-3.5 py-2.5 font-mono text-sm text-white placeholder:font-sans placeholder:text-xs placeholder:text-slate-500"
                autoFocus
              />
            </div>
          )}

          {/* Outcome (optional — defaults to Score-Only for non-win/loss games) */}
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
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              Quick note (optional)
            </label>
            <input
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
