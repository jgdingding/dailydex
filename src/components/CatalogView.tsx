"use client";

import React, { useMemo, useState } from "react";
import {
  Check,
  Database,
  ExternalLink,
  Link2,
  Loader2,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useDailydex } from "@/lib/store/DailydexProvider";
import { CATEGORY_META } from "@/lib/games/catalog";
import type { GameCategory, ScoringKind } from "@/types/dailydex";
import type { ImportedGameMetadata } from "@/lib/import/scrape";

interface CatalogViewProps {
  onToast: (message: string) => void;
}

const ICON_CHOICES = ["🎮", "🧠", "🗺️", "🔤", "🎯", "🎲", "⚡", "🪐", "🏆", "🐝"];

function normalizeHost(raw: string): string {
  try {
    return new URL(raw).hostname.replace(/^www\./i, "").toLowerCase();
  } catch {
    return "";
  }
}

export function CatalogView({ onToast }: CatalogViewProps) {
  const {
    allGames,
    activeGameIds,
    toggleActiveGame,
    addCustomGame,
    deleteCustomGame,
    isSupabaseReady,
    isLiveSupabaseSession,
    resetDemoData,
  } = useDailydex();

  const [categoryFilter, setCategoryFilter] = useState<GameCategory | "all">(
    "all"
  );
  const [searchQuery, setSearchQuery] = useState("");

  // Listdle / URL Importer state
  const [importUrl, setImportUrl] = useState("");
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [preview, setPreview] = useState<ImportedGameMetadata | null>(null);

  // Manual Custom Game Creator state
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [icon, setIcon] = useState("🎮");
  const [scoringKind, setScoringKind] = useState<ScoringKind>("points");
  const [scoreUnit, setScoreUnit] = useState("pts");
  const [lowerIsBetter, setLowerIsBetter] = useState(false);

  const activeSet = useMemo(() => new Set(activeGameIds), [activeGameIds]);

  const filteredGames = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allGames.filter((g) => {
      if (categoryFilter !== "all" && g.category !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        g.name.toLowerCase().includes(q) ||
        g.description.toLowerCase().includes(q) ||
        (g.publisher ?? "").toLowerCase().includes(q)
      );
    });
  }, [allGames, categoryFilter, searchQuery]);

  // Check if scraped preview already exists in catalog (by URL host or exact name)
  const matchingExisting = useMemo(() => {
    if (!preview) return null;
    const previewHost = normalizeHost(preview.url);
    const previewName = preview.name.trim().toLowerCase();
    return (
      allGames.find((g) => {
        if (g.name.trim().toLowerCase() === previewName) return true;
        const gHost = normalizeHost(g.url);
        return Boolean(previewHost && gHost && gHost === previewHost);
      }) ?? null
    );
  }, [preview, allGames]);

  const handleFetchImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!importUrl.trim()) return;
    setImporting(true);
    setImportError(null);
    setPreview(null);
    try {
      const res = await fetch("/api/import-game", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: importUrl.trim() }),
      });
      const data = (await res.json()) as {
        game?: ImportedGameMetadata;
        error?: string;
      };
      if (!res.ok || !data.game) {
        setImportError(data.error ?? "Failed to import link.");
        return;
      }
      setPreview(data.game);
    } catch {
      setImportError(
        "Could not reach the import endpoint. Check your connection and try again."
      );
    } finally {
      setImporting(false);
    }
  };

  const handleConfirmImport = () => {
    if (!preview) return;
    if (matchingExisting) {
      if (!activeSet.has(matchingExisting.id)) {
        toggleActiveGame(matchingExisting.id);
        onToast(`Enabled tracking for ${matchingExisting.name}!`);
      } else {
        onToast(`${matchingExisting.name} is already in your rotation!`);
      }
      setPreview(null);
      setImportUrl("");
      return;
    }

    const created = addCustomGame({
      name: preview.name.trim() || "Daily Game",
      shortName: (preview.name.trim() || "Daily Game").slice(0, 14),
      publisher: preview.publisher,
      category: preview.category,
      url: preview.url,
      icon: preview.icon,
      accentColor: preview.accentColor,
      scoringKind: preview.scoringKind,
      scoreUnit: preview.scoreUnit,
      lowerIsBetter: preview.lowerIsBetter,
      hasWinLoss: preview.hasWinLoss,
      supportsPaste: true,
      description: preview.description,
    });
    onToast(`Imported & added ${created.name} to Today's rotation!`);
    setPreview(null);
    setImportUrl("");
  };

  const handleCreateCustom = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const created = addCustomGame({
      name: name.trim(),
      shortName: name.trim().slice(0, 14),
      category: "custom",
      url: url.trim(),
      icon,
      accentColor: "#ec4899",
      scoringKind,
      scoreUnit: scoreUnit.trim() || "pts",
      lowerIsBetter,
      hasWinLoss: scoringKind === "attempts",
      supportsPaste: true,
      description: "Custom game in your daily rotation.",
    });
    onToast(`Added ${created.name} to your daily rotation!`);
    setName("");
    setUrl("");
    setIcon("🎮");
    setScoringKind("points");
    setScoreUnit("pts");
    setLowerIsBetter(false);
  };

  return (
    <div className="space-y-6">
      {/* Import from Listdle or Any Game URL */}
      <section className="rounded-2xl border border-violet-500/25 bg-gradient-to-br from-[#16152b] via-[#111622] to-[#111622] p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-violet-500/20 text-violet-300">
                <Link2 className="h-4 w-4" />
              </span>
              <h2 className="text-sm font-bold text-white">
                Import from Listdle or Any Game Link
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-400">
              Paste a Listdle game link (like{" "}
              <button
                type="button"
                onClick={() =>
                  setImportUrl("https://listdle.com/games/wonderhop/")
                }
                className="font-mono text-violet-300 underline decoration-violet-400/40 underline-offset-2 hover:text-violet-200"
              >
                listdle.com/games/wonderhop/
              </button>
              ) or any daily game URL to scrape its title, playable link, category &amp; description automatically.
            </p>
          </div>

          <form
            onSubmit={handleFetchImport}
            className="flex w-full flex-col gap-2 sm:flex-row lg:max-w-xl"
          >
            <input
              type="text"
              value={importUrl}
              onChange={(e) => {
                setImportUrl(e.target.value);
                setImportError(null);
              }}
              placeholder="https://listdle.com/games/wonderhop/ or https://..."
              aria-label="Listdle or game URL to import"
              className="flex-1 rounded-xl border border-white/12 bg-[#090b10] px-3.5 py-2.5 text-xs text-white placeholder:text-slate-500 focus:border-violet-500/60 focus:outline-none focus:ring-2 focus:ring-violet-500/20"
            />
            <button
              type="submit"
              disabled={importing || !importUrl.trim()}
              className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-violet-500 px-4 py-2.5 text-xs font-semibold text-white shadow-lg shadow-violet-500/20 transition hover:bg-violet-400 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {importing ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Fetching…
                </>
              ) : (
                <>
                  <Sparkles className="h-3.5 w-3.5" />
                  Fetch Game
                </>
              )}
            </button>
          </form>
        </div>

        {importError && (
          <p className="mt-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-200">
            {importError}
          </p>
        )}

        {preview && (
          <div className="mt-4 rounded-xl border border-violet-400/35 bg-[#0b0f18] p-4">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
              <div className="flex items-start gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/10 text-2xl">
                  {preview.icon}
                </span>
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={preview.name}
                      onChange={(e) =>
                        setPreview({ ...preview, name: e.target.value })
                      }
                      aria-label="Imported game name"
                      className="rounded-lg border border-white/12 bg-[#111622] px-2.5 py-1 text-sm font-semibold text-white focus:border-violet-400 focus:outline-none"
                    />
                    {preview.fromListdle && (
                      <span className="rounded-full bg-violet-500/20 px-2 py-0.5 text-[10px] font-semibold text-violet-200">
                        Imported via Listdle
                      </span>
                    )}
                    <select
                      value={preview.category}
                      onChange={(e) =>
                        setPreview({
                          ...preview,
                          category: e.target.value as GameCategory,
                        })
                      }
                      aria-label="Imported game category"
                      className="rounded-lg border border-white/12 bg-[#111622] px-2 py-1 text-[11px] text-slate-200"
                    >
                      {(Object.keys(CATEGORY_META) as GameCategory[]).map(
                        (c) => (
                          <option key={c} value={c}>
                            {CATEGORY_META[c].label}
                          </option>
                        )
                      )}
                    </select>
                  </div>
                  <p className="text-xs text-slate-300">{preview.description}</p>
                  <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-400">
                    <a
                      href={preview.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-mono text-emerald-300 hover:underline"
                    >
                      {preview.url}
                      <ExternalLink className="h-3 w-3" />
                    </a>
                    {matchingExisting && (
                      <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-emerald-300">
                        Already in catalog as &ldquo;{matchingExisting.name}&rdquo;
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPreview(null)}
                  className="rounded-xl px-3 py-2 text-xs text-slate-400 hover:bg-white/8 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmImport}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400"
                >
                  <Plus className="h-4 w-4" />
                  {matchingExisting
                    ? activeSet.has(matchingExisting.id)
                      ? "Already Tracking"
                      : "Track Existing"
                    : "Import & Track"}
                </button>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Header, Search & Category Filter */}
      <section className="space-y-4 rounded-2xl border border-white/8 bg-[#111622] p-5">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-lg font-bold text-white">
              Daily Rotation &amp; Game Catalog
            </h1>
            <p className="mt-0.5 text-xs text-slate-400">
              Toggle which games appear on your Today board ({activeGameIds.length} active of {allGames.length} games).
              Prepopulated with Listdle favorites, Routle variants, NYT Games &amp; LinkedIn Games.
            </p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search games…"
              aria-label="Search games"
              className="w-full rounded-xl border border-white/10 bg-[#090b10] py-2 pl-8 pr-3 text-xs text-white placeholder:text-slate-500 focus:border-emerald-500/60 focus:outline-none"
            />
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setCategoryFilter("all")}
            className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
              categoryFilter === "all"
                ? "bg-emerald-500 text-slate-950"
                : "bg-white/5 text-slate-300 hover:bg-white/10"
            }`}
          >
            All ({allGames.length})
          </button>
          {(Object.keys(CATEGORY_META) as GameCategory[]).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                categoryFilter === cat
                  ? "bg-emerald-500 text-slate-950"
                  : "bg-white/5 text-slate-300 hover:bg-white/10"
              }`}
            >
              {CATEGORY_META[cat].label}
            </button>
          ))}
        </div>
      </section>

      {/* Games Grid */}
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {filteredGames.map((game) => {
          const isActive = activeSet.has(game.id);
          const cat = CATEGORY_META[game.category];
          return (
            <div
              key={game.id}
              className={`flex flex-col justify-between rounded-2xl border p-4 transition ${
                isActive
                  ? "border-emerald-500/35 bg-emerald-500/[0.05]"
                  : "border-white/8 bg-[#111622]"
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/[0.07] text-xl">
                      {game.icon}
                    </span>
                    <div>
                      <h3 className="text-sm font-semibold text-white">
                        {game.name}
                      </h3>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                        <span
                          className={`rounded-md border px-1.5 py-0.5 text-[10px] font-medium ${cat.badgeClass}`}
                        >
                          {cat.label}
                        </span>
                        {game.publisher === "Listdle Favorite" && (
                          <span className="rounded-md bg-violet-500/15 px-1.5 py-0.5 text-[10px] font-medium text-violet-300">
                            Listdle
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {game.isCustom && (
                      <button
                        type="button"
                        onClick={() => {
                          deleteCustomGame(game.id);
                          onToast(`Deleted custom game ${game.name}`);
                        }}
                        aria-label={`Delete ${game.name}`}
                        title={`Delete ${game.name}`}
                        className="rounded-xl border border-white/10 bg-white/5 p-1.5 text-slate-400 transition hover:border-rose-500/40 hover:bg-rose-500/15 hover:text-rose-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        toggleActiveGame(game.id);
                        onToast(
                          isActive
                            ? `Removed ${game.name} from Today's rotation`
                            : `Added ${game.name} to Today's rotation`
                        );
                      }}
                      className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                        isActive
                          ? "bg-emerald-500 text-slate-950 hover:bg-emerald-400"
                          : "border border-white/10 bg-white/5 text-slate-200 hover:bg-white/10"
                      }`}
                    >
                      {isActive ? (
                        <>
                          <Check className="h-3.5 w-3.5" />
                          Active
                        </>
                      ) : (
                        <>
                          <Plus className="h-3.5 w-3.5" />
                          Track
                        </>
                      )}
                    </button>
                  </div>
                </div>
                <p className="mt-2.5 text-xs text-slate-400">
                  {game.description}
                </p>
              </div>

              {game.url && (
                <a
                  href={game.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-3 inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-emerald-300"
                >
                  {game.url.replace(/^https?:\/\/(www\.)?/, "")}
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          );
        })}
      </section>

      {/* Bottom Row: Manual Custom Game Creator + Backend Status */}
      <div className="grid gap-6 lg:grid-cols-12">
        <form
          onSubmit={handleCreateCustom}
          className="space-y-4 rounded-2xl border border-white/8 bg-[#111622] p-5 lg:col-span-7"
        >
          <div>
            <h2 className="text-sm font-semibold text-white">
              Add a Custom Daily Game Manually
            </h2>
            <p className="text-xs text-slate-400">
              Prefer manual setup? Define any game, URL, scoring style, and icon directly.
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] text-slate-400">
                Game Name
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Chronophoto, Tradle, Spotle"
                className="w-full rounded-xl border border-white/10 bg-[#090b10] px-3 py-2 text-xs text-white placeholder:text-slate-500"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-slate-400">
                URL (optional)
              </label>
              <input
                type="url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://..."
                className="w-full rounded-xl border border-white/10 bg-[#090b10] px-3 py-2 text-xs text-white placeholder:text-slate-500"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-[11px] text-slate-400">
                Scoring Style
              </label>
              <select
                value={scoringKind}
                onChange={(e) => setScoringKind(e.target.value as ScoringKind)}
                className="w-full rounded-xl border border-white/10 bg-[#090b10] px-3 py-2 text-xs text-white"
              >
                <option value="points">Points</option>
                <option value="attempts">Attempts / Guesses</option>
                <option value="time">Solve Time</option>
                <option value="completion">Simple Check-in</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-slate-400">
                Unit label
              </label>
              <input
                type="text"
                value={scoreUnit}
                onChange={(e) => setScoreUnit(e.target.value)}
                placeholder="pts / guesses / sec"
                className="w-full rounded-xl border border-white/10 bg-[#090b10] px-3 py-2 text-xs text-white"
              />
            </div>
            <div className="flex items-end">
              <label className="flex w-full cursor-pointer items-center gap-2 rounded-xl border border-white/10 bg-[#090b10] px-3 py-2 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={lowerIsBetter}
                  onChange={(e) => setLowerIsBetter(e.target.checked)}
                  className="accent-emerald-500"
                />
                Lower score is better
              </label>
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-[11px] text-slate-400">
              Icon
            </label>
            <div className="flex flex-wrap gap-1.5">
              {ICON_CHOICES.map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => setIcon(em)}
                  className={`flex h-9 w-9 items-center justify-center rounded-xl text-lg transition ${
                    icon === em
                      ? "bg-emerald-500/25 ring-1 ring-emerald-400"
                      : "bg-white/5 hover:bg-white/10"
                  }`}
                >
                  {em}
                </button>
              ))}
            </div>
          </div>

          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400"
          >
            <Plus className="h-4 w-4" />
            Add Custom Game
          </button>
        </form>

        {/* Backend & Data Status */}
        <div className="flex flex-col justify-between rounded-2xl border border-white/8 bg-[#111622] p-5 lg:col-span-5">
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <Database className="h-4 w-4 text-emerald-400" />
              <h2 className="text-sm font-semibold text-white">
                Persistence &amp; Cloud Sync
              </h2>
            </div>
            <div
              className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-medium ${
                isLiveSupabaseSession
                  ? "bg-emerald-500/15 text-emerald-300"
                  : isSupabaseReady
                    ? "bg-sky-500/15 text-sky-300"
                    : "bg-amber-500/15 text-amber-300"
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  isLiveSupabaseSession
                    ? "bg-emerald-400"
                    : isSupabaseReady
                      ? "bg-sky-400"
                      : "bg-amber-400"
                }`}
              />
              {isLiveSupabaseSession
                ? "Supabase Cloud Sync Active"
                : isSupabaseReady
                  ? "Supabase Configured"
                  : "Local Storage Mode"}
            </div>
            <p className="text-xs leading-relaxed text-slate-400">
              When you&apos;re ready for cloud sync &amp; live multiplayer with friends, run{" "}
              <code className="rounded bg-white/8 px-1.5 py-0.5 font-mono text-[11px] text-slate-200">
                supabase/schema.sql
              </code>{" "}
              in your Supabase project and set{" "}
              <code className="rounded bg-white/8 px-1.5 py-0.5 font-mono text-[11px] text-slate-200">
                NEXT_PUBLIC_SUPABASE_URL
              </code>{" "}
              &amp;{" "}
              <code className="rounded bg-white/8 px-1.5 py-0.5 font-mono text-[11px] text-slate-200">
                NEXT_PUBLIC_SUPABASE_ANON_KEY
              </code>{" "}
              in <code className="font-mono text-slate-300">.env.local</code>.
            </p>
          </div>

          <div className="mt-5 border-t border-white/8 pt-4">
            <button
              type="button"
              onClick={() => {
                resetDemoData();
                onToast("Demo history & friends restored!");
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:bg-white/10"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Demo Data
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
