"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  Check,
  Cloud,
  Database,
  ExternalLink,
  Link2,
  Loader2,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { useDailydex } from "@/lib/store/DailydexProvider";
import { CATEGORY_META } from "@/lib/games/catalog";
import { sanitizeHttpUrl, urlsMatchSameGame } from "@/lib/utils/url";
import type {
  GameCategory,
  GameDefinition,
  ScoringKind,
} from "@/types/dailydex";
import type { ImportedGameMetadata } from "@/lib/import/scrape";

interface CatalogViewProps {
  onToast: (message: string) => void;
}

const ICON_CHOICES = [
  "🎮", "🧩", "🧠", "🗺️", "📍", "🚋", "🚇", "✈️", "🌍", "🧭",
  "🔤", "📝", "📚", "🔢", "🎯", "🎲", "🃏", "♟️", "🏆", "⚡",
  "🔥", "🌟", "💎", "🪐", "🎵", "🎬", "📸", "🎨", "🔬", "🔮",
  "🌱", "🌿", "🦐", "🐝", "🦊", "🦉", "🛒", "🍔", "☕", "⏱️",
];

export function CatalogView({ onToast }: CatalogViewProps) {
  const {
    allGames,
    activeGameIds,
    toggleActiveGame,
    addCustomGame,
    updateCustomGame,
    deleteCustomGame,
    isSupabaseReady,
    isLiveSupabaseSession,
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

  // Edit Custom Game modal state
  const [editingGame, setEditingGame] = useState<GameDefinition | null>(null);
  const [editName, setEditName] = useState("");
  const [editUrl, setEditUrl] = useState("");
  const [editCategory, setEditCategory] = useState<GameCategory>("custom");
  const [editDescription, setEditDescription] = useState("");
  const [editIcon, setEditIcon] = useState("🎮");
  const [editScoringKind, setEditScoringKind] = useState<ScoringKind>("points");
  const [editScoreUnit, setEditScoreUnit] = useState("pts");
  const [editLowerIsBetter, setEditLowerIsBetter] = useState(false);
  const [editHasWinLoss, setEditHasWinLoss] = useState(false);

  const openEditModal = (game: GameDefinition) => {
    setEditingGame(game);
    setEditName(game.name);
    setEditUrl(game.url);
    setEditCategory(game.category);
    setEditDescription(game.description);
    setEditIcon(game.icon);
    setEditScoringKind(game.scoringKind);
    setEditScoreUnit(game.scoreUnit);
    setEditLowerIsBetter(game.lowerIsBetter);
    setEditHasWinLoss(Boolean(game.hasWinLoss));
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingGame || !editName.trim()) return;
    const updated = updateCustomGame(editingGame.id, {
      name: editName.trim(),
      shortName: editName.trim().slice(0, 14),
      url: sanitizeHttpUrl(editUrl.trim()),
      category: editCategory,
      description: editDescription.trim(),
      icon: editIcon.trim() || "🎮",
      scoringKind: editScoringKind,
      scoreUnit: editScoreUnit.trim() || "pts",
      lowerIsBetter: editLowerIsBetter,
      hasWinLoss: editHasWinLoss,
    });
    if (updated) {
      onToast(`Updated ${updated.name}`);
    }
    setEditingGame(null);
  };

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

  // Check if scraped preview already exists in catalog (path-aware for multi-game hosts)
  const matchingExisting = useMemo(() => {
    if (!preview) return null;
    const previewName = preview.name.trim().toLowerCase();
    return (
      allGames.find((g) => {
        if (g.name.trim().toLowerCase() === previewName) return true;
        return urlsMatchSameGame(g.url, preview.url);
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
      url: sanitizeHttpUrl(preview.url),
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
      url: sanitizeHttpUrl(url.trim()),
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
                    {(() => {
                      const safePreviewHref = sanitizeHttpUrl(preview.url);
                      return safePreviewHref ? (
                        <a
                          href={safePreviewHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-mono text-emerald-300 hover:underline"
                        >
                          {safePreviewHref}
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      ) : null;
                    })()}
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
                      <>
                        <button
                          type="button"
                          onClick={() => openEditModal(game)}
                          aria-label={`Edit ${game.name}`}
                          title={`Edit ${game.name}`}
                          className="rounded-xl border border-white/10 bg-white/5 p-1.5 text-slate-400 transition hover:border-emerald-500/40 hover:bg-emerald-500/15 hover:text-emerald-200"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (
                              !window.confirm(
                                `Delete custom game "${game.name}" and its logged scores?`
                              )
                            ) {
                              return;
                            }
                            deleteCustomGame(game.id);
                            onToast(`Deleted custom game ${game.name}`);
                          }}
                          aria-label={`Delete ${game.name}`}
                          title={`Delete ${game.name}`}
                          className="rounded-xl border border-white/10 bg-white/5 p-1.5 text-slate-400 transition hover:border-rose-500/40 hover:bg-rose-500/15 hover:text-rose-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </>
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

              {(() => {
                const safeHref = sanitizeHttpUrl(game.url);
                return safeHref ? (
                  <a
                    href={safeHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-3 inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-emerald-300"
                  >
                    {safeHref.replace(/^https?:\/\/(www\.)?/, "")}
                    <ExternalLink className="h-3 w-3" />
                  </a>
                ) : null;
              })()}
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
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-[11px] text-slate-400">Icon</label>
              <input
                type="text"
                value={icon}
                onChange={(e) => setIcon(e.target.value.slice(0, 4))}
                aria-label="Custom emoji icon"
                placeholder="🎮"
                className="w-16 rounded-lg border border-white/10 bg-[#090b10] px-2 py-0.5 text-center text-xs text-white"
              />
            </div>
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
              {isLiveSupabaseSession
                ? "Your rotation, scores, and custom games are syncing automatically to Supabase."
                : "All games and scores are saved locally in this browser. Sign in whenever you want to sync across devices and share with friends."}
            </p>
          </div>

          {!isLiveSupabaseSession && (
            <div className="mt-5 border-t border-white/8 pt-4">
              <Link
                href="/login"
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400"
              >
                <Cloud className="h-3.5 w-3.5" />
                Sign In to Sync
              </Link>
            </div>
          )}
        </div>
      </div>

      {/* Edit Custom Game Modal */}
      {editingGame && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={() => setEditingGame(null)}
        >
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-custom-game-title"
            onSubmit={handleSaveEdit}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === "Escape") setEditingGame(null);
            }}
            className="w-full max-w-lg overflow-hidden rounded-2xl border border-white/10 bg-[#111622] shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-white/8 px-5 py-4">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 text-xl">
                  {editIcon || "🎮"}
                </span>
                <div>
                  <h2
                    id="edit-custom-game-title"
                    className="text-sm font-semibold text-white"
                  >
                    Edit Custom Game
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    Only visible to you (and friends you share scores with).
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditingGame(null)}
                aria-label="Close"
                className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white/8 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="max-h-[75vh] space-y-3.5 overflow-y-auto p-5">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] text-slate-400">
                    Game Name
                  </label>
                  <input
                    type="text"
                    required
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-[#090b10] px-3 py-2 text-xs text-white focus:border-emerald-500/60 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-slate-400">
                    Category
                  </label>
                  <select
                    value={editCategory}
                    onChange={(e) =>
                      setEditCategory(e.target.value as GameCategory)
                    }
                    className="w-full rounded-xl border border-white/10 bg-[#090b10] px-3 py-2 text-xs text-white"
                  >
                    {(Object.keys(CATEGORY_META) as GameCategory[]).map((c) => (
                      <option key={c} value={c}>
                        {CATEGORY_META[c].label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[11px] text-slate-400">
                  Playable URL (optional)
                </label>
                <input
                  type="url"
                  value={editUrl}
                  onChange={(e) => setEditUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full rounded-xl border border-white/10 bg-[#090b10] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-emerald-500/60 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] text-slate-400">
                  Description
                </label>
                <input
                  type="text"
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                  placeholder="Short description of the game"
                  className="w-full rounded-xl border border-white/10 bg-[#090b10] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-emerald-500/60 focus:outline-none"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] text-slate-400">
                    Scoring Style
                  </label>
                  <select
                    value={editScoringKind}
                    onChange={(e) =>
                      setEditScoringKind(e.target.value as ScoringKind)
                    }
                    className="w-full rounded-xl border border-white/10 bg-[#090b10] px-3 py-2 text-xs text-white"
                  >
                    <option value="points">Points</option>
                    <option value="attempts">Attempts / Guesses</option>
                    <option value="guesses">Guesses</option>
                    <option value="fraction">Fraction</option>
                    <option value="hints">Hints</option>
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
                    value={editScoreUnit}
                    onChange={(e) => setEditScoreUnit(e.target.value)}
                    placeholder="pts / guesses / sec"
                    className="w-full rounded-xl border border-white/10 bg-[#090b10] px-3 py-2 text-xs text-white"
                  />
                </div>
              </div>

              <div className="grid gap-2.5 sm:grid-cols-2">
                <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-white/10 bg-[#090b10] px-3 py-2 text-xs text-slate-300">
                  <input
                    type="checkbox"
                    checked={editLowerIsBetter}
                    onChange={(e) => setEditLowerIsBetter(e.target.checked)}
                    className="accent-emerald-500"
                  />
                  Lower score is better
                </label>
                <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-white/10 bg-[#090b10] px-3 py-2 text-xs text-slate-300">
                  <input
                    type="checkbox"
                    checked={editHasWinLoss}
                    onChange={(e) => setEditHasWinLoss(e.target.checked)}
                    className="accent-emerald-500"
                  />
                  Track Won / Lost outcome
                </label>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label className="text-[11px] text-slate-400">Icon</label>
                  <input
                    type="text"
                    value={editIcon}
                    onChange={(e) => setEditIcon(e.target.value.slice(0, 4))}
                    aria-label="Custom emoji icon"
                    className="w-16 rounded-lg border border-white/10 bg-[#090b10] px-2 py-0.5 text-center text-xs text-white"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {ICON_CHOICES.map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => setEditIcon(em)}
                      className={`flex h-9 w-9 items-center justify-center rounded-xl text-lg transition ${
                        editIcon === em
                          ? "bg-emerald-500/25 ring-1 ring-emerald-400"
                          : "bg-white/5 hover:bg-white/10"
                      }`}
                    >
                      {em}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-white/8 bg-[#0d111a] px-5 py-3.5">
              <button
                type="button"
                onClick={() => setEditingGame(null)}
                className="rounded-xl px-3.5 py-2 text-xs font-medium text-slate-300 transition hover:bg-white/8"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400"
              >
                <Check className="h-4 w-4" />
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
