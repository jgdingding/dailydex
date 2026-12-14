"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check, Copy, Send, Share2, X } from "lucide-react";
import { useDailydex } from "@/lib/store/DailydexProvider";
import { buildDailyDigest } from "@/lib/digest/format";
import {
  DEFAULT_DIGEST_PREFS,
  loadDigestPreferences,
  saveDigestPreferences,
  type DigestPreferences,
} from "@/lib/digest/preferences";
import { computeOverallStreak } from "@/lib/analytics/stats";
import type { DigestFormat } from "@/types/dailydex";

interface DigestModalProps {
  open: boolean;
  selectedDate: string;
  onClose: () => void;
  onCopied: (message: string) => void;
}

export function DigestModal({
  open,
  selectedDate,
  onClose,
  onCopied,
}: DigestModalProps) {
  const { myEntries, skippedGames, gamesById, activeGames, todayKey } =
    useDailydex();
  const [prefs, setPrefs] = useState<DigestPreferences>(DEFAULT_DIGEST_PREFS);
  const [copiedNow, setCopiedNow] = useState(false);
  const [canNativeShare, setCanNativeShare] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  const { format, includeLinks, includeStreak, includeUnplayedCount } = prefs;

  const updatePrefs = (patch: Partial<DigestPreferences>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      saveDigestPreferences(next);
      return next;
    });
  };

  useEffect(() => {
    setPrefs(loadDigestPreferences());
    setCanNativeShare(
      typeof navigator !== "undefined" && typeof navigator.share === "function"
    );
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (open) {
      setPrefs(loadDigestPreferences());
    }
  }, [open]);

  const streak = useMemo(
    () => computeOverallStreak(myEntries, todayKey).current,
    [myEntries, todayKey]
  );

  // M8 fix: exclude skipped games from total target count to match TodayView
  const totalTargetForDate = useMemo(() => {
    const loggedIds = new Set(
      myEntries.filter((e) => e.date === selectedDate).map((e) => e.gameId)
    );
    const skippedIds = new Set(
      skippedGames.filter((s) => s.date === selectedDate).map((s) => s.gameId)
    );
    const unplayedCount = activeGames.filter(
      (g) => !loggedIds.has(g.id) && !skippedIds.has(g.id)
    ).length;
    return loggedIds.size + unplayedCount;
  }, [myEntries, skippedGames, activeGames, selectedDate]);

  const digestText = useMemo(
    () =>
      buildDailyDigest(myEntries, gamesById, totalTargetForDate, streak, {
        format,
        includeLinks,
        includeStreak,
        includeUnplayedCount,
        date: selectedDate,
      }),
    [
      myEntries,
      gamesById,
      totalTargetForDate,
      streak,
      format,
      includeLinks,
      includeStreak,
      includeUnplayedCount,
      selectedDate,
    ]
  );

  if (!open) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(digestText);
      setCopiedNow(true);
      onCopied("Copied unified daily recap to clipboard!");
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => setCopiedNow(false), 1800);
    } catch {
      onCopied("Could not access clipboard—select and copy the text above.");
    }
  };

  const handleNativeShare = async () => {
    if (!canNativeShare) return;
    try {
      await navigator.share({
        title: "Dailydex Daily Recap",
        text: digestText,
      });
      onCopied("Shared daily recap!");
    } catch {
      // User cancelled native share sheet
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="digest-modal-title"
        className="w-full max-w-xl overflow-hidden rounded-2xl border border-white/10 bg-[#111622] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === "Escape") onClose();
        }}
      >
        <div className="flex items-center justify-between border-b border-white/8 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-500/15 text-violet-300">
              <Share2 className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2
                id="digest-modal-title"
                className="text-base font-semibold text-white"
              >
                One-Click Daily Recap
              </h2>
              <p className="text-xs text-slate-400">
                Bundle all of today&apos;s games into a single message for friends.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/8 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          {/* Format Selector */}
          <div>
            <label className="mb-2 block text-[11px] font-medium uppercase tracking-wider text-slate-400">
              Message Style
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  {
                    id: "compact",
                    label: "Compact",
                    sub: "1 line per game",
                  },
                  {
                    id: "full",
                    label: "Full Grids",
                    sub: "Includes all emojis",
                  },
                  {
                    id: "spoiler-safe",
                    label: "Spoiler-Safe",
                    sub: "Scores only",
                  },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => updatePrefs({ format: opt.id as DigestFormat })}
                  className={`rounded-xl border px-3 py-2.5 text-left transition ${
                    format === opt.id
                      ? "border-violet-400/60 bg-violet-500/15 text-white"
                      : "border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/[0.06]"
                  }`}
                >
                  <div className="text-xs font-semibold">{opt.label}</div>
                  <div className="text-[11px] text-slate-400">{opt.sub}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Toggles */}
          <div className="flex flex-wrap gap-3">
            {[
              {
                label: "Include game links",
                checked: includeLinks,
                toggle: () => updatePrefs({ includeLinks: !includeLinks }),
              },
              {
                label: "Include streak",
                checked: includeStreak,
                toggle: () => updatePrefs({ includeStreak: !includeStreak }),
              },
              {
                label: "Show X/Y progress",
                checked: includeUnplayedCount,
                toggle: () =>
                  updatePrefs({ includeUnplayedCount: !includeUnplayedCount }),
              },
            ].map((item) => (
              <label
                key={item.label}
                className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-white/8 bg-white/[0.03] px-3 py-1.5 text-xs text-slate-300 hover:bg-white/[0.06]"
              >
                <input
                  type="checkbox"
                  checked={item.checked}
                  onChange={item.toggle}
                  className="accent-violet-500"
                />
                {item.label}
              </label>
            ))}
          </div>

          {/* Live Preview */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                Preview
              </span>
              <span className="font-mono text-[11px] text-slate-500">
                {digestText.length} chars
              </span>
            </div>
            <pre className="max-h-64 overflow-y-auto whitespace-pre-wrap rounded-xl border border-white/10 bg-[#090b10] p-4 font-mono text-xs leading-relaxed text-slate-200">
              {digestText}
            </pre>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-white/8 bg-[#0d111a] px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl px-3.5 py-2 text-xs font-medium text-slate-300 hover:bg-white/8"
          >
            Close
          </button>
          {canNativeShare && (
            <button
              type="button"
              onClick={handleNativeShare}
              className="inline-flex items-center gap-1.5 rounded-xl border border-violet-400/40 bg-violet-500/15 px-3.5 py-2 text-xs font-semibold text-violet-200 transition hover:bg-violet-500/25"
            >
              <Send className="h-3.5 w-3.5" />
              Share…
            </button>
          )}
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 rounded-xl bg-violet-500 px-4 py-2 text-xs font-semibold text-white transition hover:bg-violet-400"
          >
            {copiedNow ? (
              <>
                <Check className="h-4 w-4" />
                Copied!
              </>
            ) : (
              <>
                <Copy className="h-4 w-4" />
                Copy All Results
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
