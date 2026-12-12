"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowLeft,
  ArrowUpRight,
  BarChart3,
  Check,
  Database,
  ExternalLink,
  GitMerge,
  Globe,
  Link2,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { useDailydex } from "@/lib/store/DailydexProvider";
import { getSupabaseClient } from "@/lib/supabase/client";
import { CATEGORY_META } from "@/lib/games/catalog";
import { gamesRepresentSameGame, sanitizeHttpUrl } from "@/lib/utils/url";
import type { GameCategory, ScoringKind } from "@/types/dailydex";
import type { ImportedGameMetadata } from "@/lib/import/scrape";
import type {
  MergeGamePreview,
  MergeGameResult,
} from "@/lib/admin/merge-game";

const ICON_CHOICES = [
  "🎮", "🧩", "🧠", "🗺️", "📍", "🚋", "🚇", "✈️", "🌍", "🧭",
  "🔤", "📝", "📚", "🔢", "🎯", "🎲", "🃏", "♟️", "🏆", "⚡",
  "🔥", "🌟", "💎", "🪐", "🎵", "🎬", "📸", "🎨", "🔬", "🔮",
  "🌱", "🌿", "🦐", "🐝", "🦊", "🦉", "🛒", "🍔", "☕", "⏱️",
];

interface AdminOverviewData {
  admin: { userId: string; email: string | null; username: string | null };
  kpis: {
    totalUsers: number;
    totalEntries: number;
    activeToday: number;
    active7d: number;
    active30d: number;
    globalGames: number;
    customGames: number;
  };
  topGames: Array<{
    id: string;
    name: string;
    icon: string;
    category: string;
    isSystem: boolean;
    playCount: number;
    uniquePlayers: number;
    trackedBy: number;
  }>;
  customGames: Array<{
    id: string;
    name: string;
    shortName: string;
    category: GameCategory;
    url: string;
    icon: string;
    accentColor: string;
    scoringKind: ScoringKind;
    scoreUnit: string;
    lowerIsBetter: boolean;
    hasWinLoss: boolean;
    description: string;
    creatorUsername: string | null;
    playCount: number;
    createdAt: string;
  }>;
  users: Array<{
    id: string;
    username: string;
    displayName: string;
    avatarEmoji: string;
    createdAt: string;
    entryCount: number;
    trackedCount: number;
    lastPlayDate: string | null;
  }>;
  globalGames: Array<{
    id: string;
    name: string;
    shortName: string;
    variant?: string;
    publisher?: string;
    category: GameCategory;
    url: string;
    icon: string;
    accentColor: string;
    scoringKind: ScoringKind;
    scoreUnit: string;
    lowerIsBetter: boolean;
    hasWinLoss: boolean;
    description: string;
  }>;
}

type AdminTab = "analytics" | "catalog" | "users";

function makeSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 48);
}

export default function AdminDashboardPage() {
  const { ready, isLiveSupabaseSession } = useDailydex();

  const [tab, setTab] = useState<AdminTab>("analytics");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [data, setData] = useState<AdminOverviewData | null>(null);

  // Global Catalog Editor state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [gameId, setGameId] = useState("");
  const [gameName, setGameName] = useState("");
  const [publisher, setPublisher] = useState("");
  const [category, setCategory] = useState<GameCategory>("trivia");
  const [url, setUrl] = useState("");
  const [description, setDescription] = useState("");
  const [icon, setIcon] = useState("🎮");
  const [scoringKind, setScoringKind] = useState<ScoringKind>("points");
  const [scoreUnit, setScoreUnit] = useState("pts");
  const [lowerIsBetter, setLowerIsBetter] = useState(false);
  const [hasWinLoss, setHasWinLoss] = useState(false);
  const [savingGame, setSavingGame] = useState(false);

  // Listdle / URL Scraper helper for Global Catalog
  const [scrapeUrl, setScrapeUrl] = useState("");
  const [scraping, setScraping] = useState(false);
  const [catalogSearch, setCatalogSearch] = useState("");

  // Merge Custom Game -> Global Game modal state
  const [mergeSource, setMergeSource] = useState<
    AdminOverviewData["customGames"][number] | null
  >(null);
  const [mergeTargetId, setMergeTargetId] = useState("");
  const [mergePreview, setMergePreview] = useState<MergeGamePreview | null>(
    null
  );
  const [mergePreviewLoading, setMergePreviewLoading] = useState(false);
  const [mergeError, setMergeError] = useState<string | null>(null);
  const [merging, setMerging] = useState(false);

  const getToken = async (): Promise<string | null> => {
    const supabase = getSupabaseClient();
    if (!supabase) return null;
    const {
      data: { session },
    } = await supabase.auth.getSession();
    return session?.access_token ?? null;
  };

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getToken();
      if (!token) {
        setError("Sign in required to access the Admin Dashboard.");
        setData(null);
        return;
      }
      const res = await fetch("/api/admin/overview", {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = (await res.json()) as AdminOverviewData & { error?: string };
      if (!res.ok) {
        setError(json.error ?? `Access denied (${res.status}).`);
        setData(null);
        return;
      }
      setData(json);
    } catch {
      setError("Could not reach the admin endpoint.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!ready) return;
    if (!isLiveSupabaseSession) {
      setLoading(false);
      return;
    }
    void loadOverview();
  }, [ready, isLiveSupabaseSession, loadOverview]);

  const resetForm = () => {
    setEditingId(null);
    setGameId("");
    setGameName("");
    setPublisher("");
    setCategory("trivia");
    setUrl("");
    setDescription("");
    setIcon("🎮");
    setScoringKind("points");
    setScoreUnit("pts");
    setLowerIsBetter(false);
    setHasWinLoss(false);
  };

  const loadIntoEditor = (g: {
    id?: string;
    name: string;
    publisher?: string;
    category: GameCategory;
    url: string;
    description: string;
    icon: string;
    scoringKind: ScoringKind;
    scoreUnit: string;
    lowerIsBetter: boolean;
    hasWinLoss: boolean;
    isEdit?: boolean;
  }) => {
    setEditingId(g.isEdit && g.id ? g.id : null);
    setGameId(g.isEdit && g.id ? g.id : makeSlug(g.name));
    setGameName(g.name);
    setPublisher(g.publisher ?? "");
    setCategory(g.category in CATEGORY_META ? g.category : "trivia");
    setUrl(g.url);
    setDescription(g.description);
    setIcon(g.icon || "🎮");
    setScoringKind(g.scoringKind);
    setScoreUnit(g.scoreUnit || "pts");
    setLowerIsBetter(g.lowerIsBetter);
    setHasWinLoss(g.hasWinLoss);
    setTab("catalog");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleScrapeUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scrapeUrl.trim()) return;
    setScraping(true);
    setStatusBanner(null);
    try {
      const res = await fetch("/api/import-game", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: scrapeUrl.trim() }),
      });
      const json = (await res.json()) as {
        game?: ImportedGameMetadata;
        error?: string;
      };
      if (!res.ok || !json.game) {
        setStatusBanner(`⚠️ ${json.error ?? "Failed to scrape link."}`);
        return;
      }
      loadIntoEditor({
        name: json.game.name,
        publisher: json.game.publisher,
        category: json.game.category,
        url: json.game.url,
        description: json.game.description,
        icon: json.game.icon,
        scoringKind: json.game.scoringKind,
        scoreUnit: json.game.scoreUnit,
        lowerIsBetter: json.game.lowerIsBetter,
        hasWinLoss: json.game.hasWinLoss,
      });
      setScrapeUrl("");
      setStatusBanner(`Scraped "${json.game.name}" — review below and click Publish Global Game.`);
    } finally {
      setScraping(false);
    }
  };

  const handleSaveGlobalGame = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!gameName.trim()) return;
    setSavingGame(true);
    setStatusBanner(null);
    try {
      const token = await getToken();
      if (!token) return;
      const res = await fetch("/api/admin/games", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          id: (editingId || gameId || makeSlug(gameName)).trim(),
          name: gameName.trim(),
          shortName: gameName.trim().slice(0, 14),
          publisher: publisher.trim() || null,
          category,
          url: sanitizeHttpUrl(url.trim()),
          icon: icon.trim() || "🎮",
          scoringKind,
          scoreUnit: scoreUnit.trim() || "pts",
          lowerIsBetter,
          hasWinLoss,
          description: description.trim(),
        }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        setStatusBanner(`⚠️ ${json.error ?? "Failed to save global game."}`);
        return;
      }
      setStatusBanner(
        editingId
          ? `✅ Updated global game "${gameName.trim()}"!`
          : `✅ Published "${gameName.trim()}" to the global catalog for all users!`
      );
      resetForm();
      await loadOverview();
    } finally {
      setSavingGame(false);
    }
  };

  const handleDeleteGlobalGame = async (id: string, name: string) => {
    if (
      !window.confirm(
        `Delete global game "${name}" (${id})? Any logged entries for this game will also be removed.`
      )
    ) {
      return;
    }
    const token = await getToken();
    if (!token) return;
    const res = await fetch(`/api/admin/games?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    });
    const json = (await res.json()) as { ok?: boolean; error?: string };
    if (!res.ok || !json.ok) {
      setStatusBanner(`⚠️ ${json.error ?? "Failed to delete global game."}`);
      return;
    }
    setStatusBanner(`Deleted global game "${name}".`);
    if (editingId === id) resetForm();
    await loadOverview();
  };

  const fetchMergePreview = useCallback(
    async (sourceId: string, targetId: string) => {
      if (!sourceId || !targetId) {
        setMergePreview(null);
        return;
      }
      setMergePreviewLoading(true);
      setMergeError(null);
      try {
        const token = await getToken();
        if (!token) return;
        const res = await fetch("/api/admin/games/merge", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            sourceGameId: sourceId,
            targetGameId: targetId,
            preview: true,
          }),
        });
        const json = (await res.json()) as {
          ok?: boolean;
          preview?: MergeGamePreview;
          error?: string;
        };
        if (!res.ok || !json.preview) {
          setMergePreview(null);
          setMergeError(json.error ?? "Could not preview merge.");
          return;
        }
        setMergePreview(json.preview);
      } catch {
        setMergePreview(null);
        setMergeError("Network error while previewing merge.");
      } finally {
        setMergePreviewLoading(false);
      }
    },
    []
  );

  const openMergeModal = (
    customGame: AdminOverviewData["customGames"][number]
  ) => {
    const globals = data?.globalGames ?? [];
    const suggested =
      globals.find((g) =>
        gamesRepresentSameGame(
          { ...customGame, isCustom: true },
          { ...g, isCustom: false }
        )
      ) ?? globals[0];
    const initialTargetId = suggested?.id ?? "";
    setMergeSource(customGame);
    setMergeTargetId(initialTargetId);
    setMergePreview(null);
    setMergeError(null);
    if (initialTargetId) {
      void fetchMergePreview(customGame.id, initialTargetId);
    }
  };

  const handleConfirmMerge = async () => {
    if (!mergeSource || !mergeTargetId || merging) return;
    setMerging(true);
    setMergeError(null);
    try {
      const token = await getToken();
      if (!token) return;
      const res = await fetch("/api/admin/games/merge", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          sourceGameId: mergeSource.id,
          targetGameId: mergeTargetId,
          preview: false,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        result?: MergeGameResult;
        error?: string;
      };
      if (!res.ok || !json.result) {
        setMergeError(json.error ?? "Merge failed.");
        return;
      }
      const r = json.result;
      setStatusBanner(
        `✅ Merged "${r.sourceGame.name}" into "${r.targetGame.name}" — ${r.movedEntries} score${r.movedEntries === 1 ? "" : "s"} moved, ${r.resolvedCollisions} same-day collision${r.resolvedCollisions === 1 ? "" : "s"} resolved, ${r.migratedTrackers} tracker${r.migratedTrackers === 1 ? "" : "s"} migrated.`
      );
      setMergeSource(null);
      setMergePreview(null);
      await loadOverview();
    } catch {
      setMergeError("Network error while executing merge.");
    } finally {
      setMerging(false);
    }
  };

  const filteredGlobalGames = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    const list = data?.globalGames ?? [];
    if (!q) return list;
    return list.filter(
      (g) =>
        g.name.toLowerCase().includes(q) ||
        g.id.toLowerCase().includes(q) ||
        g.category.toLowerCase().includes(q)
    );
  }, [data?.globalGames, catalogSearch]);

  if (!ready || loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#090b10] text-sm text-slate-400">
        <Loader2 className="mr-2 h-4 w-4 animate-spin text-emerald-400" />
        Loading Admin Dashboard…
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#090b10] text-slate-100">
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        {/* Top Bar */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:bg-white/10"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Dailydex
            </Link>
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-300">
                <ShieldCheck className="h-4 w-4" />
              </span>
              <div>
                <h1 className="text-base font-bold text-white">
                  Dailydex Admin
                </h1>
                {data?.admin && (
                  <p className="text-[11px] text-slate-400">
                    Signed in as{" "}
                    {data.admin.username
                      ? `@${data.admin.username}`
                      : data.admin.email}
                  </p>
                )}
              </div>
            </div>
          </div>

          {data && (
            <button
              type="button"
              onClick={() => void loadOverview()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-medium text-slate-200 transition hover:bg-white/10"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
          )}
        </div>

        {/* Auth / Access Error State */}
        {!isLiveSupabaseSession ? (
          <div className="rounded-2xl border border-white/10 bg-[#111622] p-8 text-center">
            <ShieldCheck className="mx-auto h-8 w-8 text-slate-400" />
            <h2 className="mt-3 text-base font-semibold text-white">
              Admin Sign-In Required
            </h2>
            <p className="mx-auto mt-1 max-w-md text-xs text-slate-400">
              Sign in with an account listed in your{" "}
              <code className="font-mono text-emerald-300">ADMIN_USERS</code> or{" "}
              <code className="font-mono text-emerald-300">ADMIN_EMAILS</code>{" "}
              environment variable.
            </p>
            <Link
              href="/login"
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 transition hover:bg-emerald-400"
            >
              Sign In
            </Link>
          </div>
        ) : error || !data ? (
          <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 text-center">
            <p className="text-sm font-semibold text-rose-200">
              {error ?? "Unable to load admin data."}
            </p>
            <p className="mx-auto mt-2 max-w-lg text-xs text-rose-200/80">
              Add your username or email to{" "}
              <code className="font-mono">ADMIN_USERS</code> (e.g.{" "}
              <code className="font-mono">justin</code> or{" "}
              <code className="font-mono">you@example.com</code>) in Vercel
              Project Settings → Environment Variables and redeploy.
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            {/* KPI Strip */}
            <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              <div className="rounded-2xl border border-white/8 bg-[#111622] p-4">
                <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                  <Users className="h-3.5 w-3.5 text-sky-400" />
                  Total Users
                </div>
                <div className="mt-1.5 font-mono text-2xl font-bold text-white">
                  {data.kpis.totalUsers}
                </div>
              </div>
              <div className="rounded-2xl border border-white/8 bg-[#111622] p-4">
                <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                  <Activity className="h-3.5 w-3.5 text-emerald-400" />
                  Active (24h)
                </div>
                <div className="mt-1.5 font-mono text-2xl font-bold text-emerald-300">
                  {data.kpis.activeToday}
                </div>
              </div>
              <div className="rounded-2xl border border-white/8 bg-[#111622] p-4">
                <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                  <BarChart3 className="h-3.5 w-3.5 text-violet-400" />
                  Active (7d / 30d)
                </div>
                <div className="mt-1.5 font-mono text-2xl font-bold text-white">
                  {data.kpis.active7d}
                  <span className="text-sm font-normal text-slate-400">
                    {" "}
                    / {data.kpis.active30d}
                  </span>
                </div>
              </div>
              <div className="rounded-2xl border border-white/8 bg-[#111622] p-4">
                <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                  <Database className="h-3.5 w-3.5 text-amber-400" />
                  Scores Logged
                </div>
                <div className="mt-1.5 font-mono text-2xl font-bold text-white">
                  {data.kpis.totalEntries}
                </div>
              </div>
              <div className="col-span-2 rounded-2xl border border-white/8 bg-[#111622] p-4 sm:col-span-1">
                <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                  <Globe className="h-3.5 w-3.5 text-teal-400" />
                  Global / Custom
                </div>
                <div className="mt-1.5 font-mono text-2xl font-bold text-white">
                  {data.kpis.globalGames}
                  <span className="text-sm font-normal text-slate-400">
                    {" "}
                    / {data.kpis.customGames}
                  </span>
                </div>
              </div>
            </section>

            {/* Sub-Nav Tabs */}
            <div className="inline-flex gap-1 rounded-xl border border-white/8 bg-[#111622] p-1">
              {(
                [
                  { id: "analytics", label: "Game Analytics" },
                  {
                    id: "catalog",
                    label: `Global Catalog (${data.globalGames.length})`,
                  },
                  { id: "users", label: `Users (${data.users.length})` },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                    tab === t.id
                      ? "bg-white/12 text-white"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {statusBanner && (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-200">
                {statusBanner}
              </div>
            )}

            {/* TAB 1: ANALYTICS & PROMOTE CUSTOM GAMES */}
            {tab === "analytics" && (
              <div className="grid gap-6 lg:grid-cols-12">
                {/* Most Played Games */}
                <section className="rounded-2xl border border-white/8 bg-[#111622] p-5 lg:col-span-6">
                  <h2 className="mb-3 text-sm font-semibold text-white">
                    Most Played Games
                  </h2>
                  {data.topGames.length === 0 ? (
                    <p className="text-xs text-slate-400">
                      No games played or tracked yet.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {data.topGames.map((g, idx) => (
                        <div
                          key={g.id}
                          className="flex items-center justify-between gap-2 rounded-xl border border-white/6 bg-[#0b0f18] px-3 py-2"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span className="w-5 font-mono text-[11px] text-slate-500">
                              {idx + 1}
                            </span>
                            <span className="text-lg">{g.icon}</span>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="truncate text-xs font-semibold text-white">
                                  {g.name}
                                </span>
                                {!g.isSystem && (
                                  <span className="rounded bg-pink-500/20 px-1.5 py-0.5 text-[9px] font-semibold text-pink-300">
                                    Custom
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-slate-400">
                                {g.uniquePlayers} players • {g.trackedBy}{" "}
                                tracking
                              </div>
                            </div>
                          </div>
                          <span className="shrink-0 rounded-lg bg-emerald-500/15 px-2.5 py-1 font-mono text-xs font-semibold text-emerald-300">
                            {g.playCount} plays
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                {/* User-Created Custom Games -> Promote to Global */}
                <section className="rounded-2xl border border-white/8 bg-[#111622] p-5 lg:col-span-6">
                  <div className="mb-3">
                    <h2 className="text-sm font-semibold text-white">
                      User-Created Custom Games
                    </h2>
                    <p className="text-[11px] text-slate-400">
                      Spot popular games users added manually and promote them
                      into the global catalog in one click.
                    </p>
                  </div>
                  {data.customGames.length === 0 ? (
                    <p className="text-xs text-slate-400">
                      No custom games created by users yet.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {data.customGames.map((g) => {
                        const safeHref = sanitizeHttpUrl(g.url);
                        return (
                          <div
                            key={g.id}
                            className="flex items-center justify-between gap-2 rounded-xl border border-white/6 bg-[#0b0f18] px-3 py-2.5"
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              <span className="text-lg">{g.icon}</span>
                              <div className="min-w-0">
                                <div className="truncate text-xs font-semibold text-white">
                                  {g.name}
                                </div>
                                <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                                  <span>
                                    by @{g.creatorUsername ?? "unknown"}
                                  </span>
                                  <span>• {g.playCount} plays</span>
                                  {safeHref && (
                                    <a
                                      href={safeHref}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-0.5 text-emerald-300 hover:underline"
                                    >
                                      link
                                      <ExternalLink className="h-2.5 w-2.5" />
                                    </a>
                                  )}
                                </div>
                              </div>
                            </div>
                            <div className="flex shrink-0 items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openMergeModal(g)}
                                title="Merge this custom game & all its scores into an existing global game"
                                className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-300 transition hover:bg-emerald-500/25"
                              >
                                <GitMerge className="h-3 w-3" />
                                Merge
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  loadIntoEditor({
                                    name: g.name,
                                    category:
                                      g.category === "custom"
                                        ? "trivia"
                                        : g.category,
                                    url: g.url,
                                    description: g.description,
                                    icon: g.icon,
                                    scoringKind: g.scoringKind,
                                    scoreUnit: g.scoreUnit,
                                    lowerIsBetter: g.lowerIsBetter,
                                    hasWinLoss: g.hasWinLoss,
                                  })
                                }
                                className="inline-flex items-center gap-1 rounded-lg bg-violet-500/20 px-2.5 py-1.5 text-[11px] font-semibold text-violet-200 transition hover:bg-violet-500/30"
                              >
                                Promote
                                <ArrowUpRight className="h-3 w-3" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              </div>
            )}

            {/* TAB 2: GLOBAL CATALOG MANAGER */}
            {tab === "catalog" && (
              <div className="space-y-6">
                {/* Quick Listdle / URL Scraper */}
                <form
                  onSubmit={handleScrapeUrl}
                  className="flex flex-col gap-2 rounded-2xl border border-violet-500/25 bg-[#111622] p-4 sm:flex-row sm:items-center"
                >
                  <div className="flex items-center gap-2 text-xs font-semibold text-violet-200">
                    <Link2 className="h-4 w-4 text-violet-400" />
                    Auto-fill from URL:
                  </div>
                  <input
                    type="text"
                    value={scrapeUrl}
                    onChange={(e) => setScrapeUrl(e.target.value)}
                    placeholder="https://listdle.com/games/... or https://..."
                    className="flex-1 rounded-xl border border-white/10 bg-[#090b10] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-violet-500/60 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={scraping || !scrapeUrl.trim()}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-violet-500 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-violet-400 disabled:opacity-50"
                  >
                    {scraping ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" />
                    )}
                    Fetch Details
                  </button>
                </form>

                {/* Add / Edit Global Game Form */}
                <form
                  onSubmit={handleSaveGlobalGame}
                  className="space-y-4 rounded-2xl border border-white/8 bg-[#111622] p-5"
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className="text-sm font-semibold text-white">
                        {editingId
                          ? `Editing Global Game: ${editingId}`
                          : "Add New Global Catalog Game"}
                      </h2>
                      <p className="text-[11px] text-slate-400">
                        Published games appear immediately in the Catalog for
                        every Dailydex user.
                      </p>
                    </div>
                    {editingId && (
                      <button
                        type="button"
                        onClick={resetForm}
                        className="rounded-lg bg-white/8 px-2.5 py-1 text-xs text-slate-300 hover:bg-white/15"
                      >
                        Cancel Edit
                      </button>
                    )}
                  </div>

                  <div className="grid gap-3 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-[11px] text-slate-400">
                        Game Name
                      </label>
                      <input
                        type="text"
                        required
                        value={gameName}
                        onChange={(e) => {
                          setGameName(e.target.value);
                          if (!editingId) setGameId(makeSlug(e.target.value));
                        }}
                        placeholder="e.g. Pinpoint SF"
                        className="w-full rounded-xl border border-white/10 bg-[#090b10] px-3 py-2 text-xs text-white"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] text-slate-400">
                        Slug ID
                      </label>
                      <input
                        type="text"
                        required
                        disabled={Boolean(editingId)}
                        value={gameId}
                        onChange={(e) => setGameId(makeSlug(e.target.value))}
                        placeholder="pinpoint-sf"
                        className="w-full rounded-xl border border-white/10 bg-[#090b10] px-3 py-2 font-mono text-xs text-white disabled:opacity-50"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] text-slate-400">
                        Category
                      </label>
                      <select
                        value={category}
                        onChange={(e) =>
                          setCategory(e.target.value as GameCategory)
                        }
                        className="w-full rounded-xl border border-white/10 bg-[#090b10] px-3 py-2 text-xs text-white"
                      >
                        {(Object.keys(CATEGORY_META) as GameCategory[])
                          .filter((c) => c !== "custom")
                          .map((c) => (
                            <option key={c} value={c}>
                              {CATEGORY_META[c].label}
                            </option>
                          ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-[11px] text-slate-400">
                        Playable URL
                      </label>
                      <input
                        type="url"
                        value={url}
                        onChange={(e) => setUrl(e.target.value)}
                        placeholder="https://..."
                        className="w-full rounded-xl border border-white/10 bg-[#090b10] px-3 py-2 text-xs text-white"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] text-slate-400">
                        Publisher (optional)
                      </label>
                      <input
                        type="text"
                        value={publisher}
                        onChange={(e) => setPublisher(e.target.value)}
                        placeholder="e.g. Listdle Favorite, NYT Games"
                        className="w-full rounded-xl border border-white/10 bg-[#090b10] px-3 py-2 text-xs text-white"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] text-slate-400">
                      Description
                    </label>
                    <input
                      type="text"
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Short one-line description of how to play"
                      className="w-full rounded-xl border border-white/10 bg-[#090b10] px-3 py-2 text-xs text-white"
                    />
                  </div>

                  <div className="grid gap-3 sm:grid-cols-4">
                    <div>
                      <label className="mb-1 block text-[11px] text-slate-400">
                        Scoring Style
                      </label>
                      <select
                        value={scoringKind}
                        onChange={(e) =>
                          setScoringKind(e.target.value as ScoringKind)
                        }
                        className="w-full rounded-xl border border-white/10 bg-[#090b10] px-3 py-2 text-xs text-white"
                      >
                        <option value="points">Points</option>
                        <option value="attempts">Attempts / Guesses</option>
                        <option value="guesses">Guesses</option>
                        <option value="fraction">Fraction</option>
                        <option value="hints">Hints</option>
                        <option value="time">Solve Time</option>
                        <option value="rank">Rank</option>
                        <option value="completion">Simple Check-in</option>
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] text-slate-400">
                        Unit Label
                      </label>
                      <input
                        type="text"
                        value={scoreUnit}
                        onChange={(e) => setScoreUnit(e.target.value)}
                        placeholder="pts / guesses / sec"
                        className="w-full rounded-xl border border-white/10 bg-[#090b10] px-3 py-2 text-xs text-white"
                      />
                    </div>
                    <label className="flex cursor-pointer items-center gap-2 self-end rounded-xl border border-white/10 bg-[#090b10] px-3 py-2 text-xs text-slate-300">
                      <input
                        type="checkbox"
                        checked={lowerIsBetter}
                        onChange={(e) => setLowerIsBetter(e.target.checked)}
                        className="accent-emerald-500"
                      />
                      Lower is better
                    </label>
                    <label className="flex cursor-pointer items-center gap-2 self-end rounded-xl border border-white/10 bg-[#090b10] px-3 py-2 text-xs text-slate-300">
                      <input
                        type="checkbox"
                        checked={hasWinLoss}
                        onChange={(e) => setHasWinLoss(e.target.checked)}
                        className="accent-emerald-500"
                      />
                      Won / Lost
                    </label>
                  </div>

                  <div>
                    <div className="mb-1.5 flex items-center justify-between">
                      <label className="text-[11px] text-slate-400">Icon</label>
                      <input
                        type="text"
                        value={icon}
                        onChange={(e) => setIcon(e.target.value.slice(0, 4))}
                        aria-label="Custom emoji"
                        className="w-16 rounded-lg border border-white/10 bg-[#090b10] px-2 py-0.5 text-center text-xs text-white"
                      />
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {ICON_CHOICES.map((em) => (
                        <button
                          key={em}
                          type="button"
                          onClick={() => setIcon(em)}
                          className={`flex h-8 w-8 items-center justify-center rounded-lg text-base transition ${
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
                    disabled={savingGame}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
                  >
                    {savingGame ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : editingId ? (
                      <Check className="h-4 w-4" />
                    ) : (
                      <Plus className="h-4 w-4" />
                    )}
                    {editingId ? "Save Global Game" : "Publish Global Game"}
                  </button>
                </form>

                {/* Existing Global Games List */}
                <section className="rounded-2xl border border-white/8 bg-[#111622] p-5">
                  <div className="mb-3 flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                    <h2 className="text-sm font-semibold text-white">
                      All Global Catalog Games ({filteredGlobalGames.length})
                    </h2>
                    <div className="relative w-full sm:w-64">
                      <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                      <input
                        type="search"
                        value={catalogSearch}
                        onChange={(e) => setCatalogSearch(e.target.value)}
                        placeholder="Filter global games…"
                        className="w-full rounded-xl border border-white/10 bg-[#090b10] py-1.5 pl-8 pr-3 text-xs text-white placeholder:text-slate-500"
                      />
                    </div>
                  </div>

                  <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                    {filteredGlobalGames.map((g) => (
                      <div
                        key={g.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-white/6 bg-[#0b0f18] px-3 py-2.5"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className="text-xl">{g.icon}</span>
                          <div className="min-w-0">
                            <div className="truncate text-xs font-semibold text-white">
                              {g.name}
                            </div>
                            <div className="truncate font-mono text-[10px] text-slate-500">
                              {g.id} • {g.category}
                            </div>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              loadIntoEditor({ ...g, isEdit: true })
                            }
                            aria-label={`Edit ${g.name}`}
                            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-white"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void handleDeleteGlobalGame(g.id, g.name)
                            }
                            aria-label={`Delete ${g.name}`}
                            className="rounded-lg p-1.5 text-slate-500 transition hover:bg-rose-500/15 hover:text-rose-300"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            )}

            {/* TAB 3: USERS */}
            {tab === "users" && (
              <section className="overflow-hidden rounded-2xl border border-white/8 bg-[#111622]">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-white/8 bg-[#0d111a] text-[11px] uppercase tracking-wider text-slate-400">
                      <tr>
                        <th className="px-4 py-3">User</th>
                        <th className="px-4 py-3">Handle</th>
                        <th className="px-4 py-3">Tracked</th>
                        <th className="px-4 py-3">Scores</th>
                        <th className="px-4 py-3">Last Active</th>
                        <th className="px-4 py-3">Joined</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/6">
                      {data.users.map((u) => (
                        <tr key={u.id} className="hover:bg-white/[0.02]">
                          <td className="px-4 py-3 font-medium text-white">
                            <span className="mr-2">{u.avatarEmoji}</span>
                            {u.displayName}
                          </td>
                          <td className="px-4 py-3 font-mono text-slate-300">
                            @{u.username}
                          </td>
                          <td className="px-4 py-3 font-mono text-slate-300">
                            {u.trackedCount}
                          </td>
                          <td className="px-4 py-3 font-mono font-semibold text-emerald-300">
                            {u.entryCount}
                          </td>
                          <td className="px-4 py-3 font-mono text-slate-400">
                            {u.lastPlayDate ?? "—"}
                          </td>
                          <td className="px-4 py-3 font-mono text-slate-500">
                            {u.createdAt.slice(0, 10)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
          </div>
        )}
      </main>

      {/* Merge Custom Game -> Global Game Modal */}
      {mergeSource && data && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => !merging && setMergeSource(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="merge-game-title"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg overflow-hidden rounded-2xl border border-white/10 bg-[#111622] shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-white/8 px-5 py-4">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-300">
                  <GitMerge className="h-4.5 w-4.5" />
                </span>
                <div>
                  <h2
                    id="merge-game-title"
                    className="text-sm font-semibold text-white"
                  >
                    Merge Custom Game into Global Catalog
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    Atomically migrates all scores, rotation tracking, and skips
                    without losing user data.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={merging}
                onClick={() => setMergeSource(null)}
                aria-label="Close"
                className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white/8 hover:text-white disabled:opacity-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 p-5">
              {/* Source custom game */}
              <div className="rounded-xl border border-white/8 bg-[#090b10] p-3">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  Source Custom Game (will be removed after migrating data)
                </div>
                <div className="mt-1.5 flex items-center gap-2">
                  <span className="text-lg">{mergeSource.icon}</span>
                  <div>
                    <div className="text-xs font-semibold text-white">
                      {mergeSource.name}
                    </div>
                    <div className="font-mono text-[10px] text-slate-400">
                      {mergeSource.id} • by @
                      {mergeSource.creatorUsername ?? "unknown"}
                    </div>
                  </div>
                </div>
              </div>

              {/* Target global game selector */}
              <div>
                <label
                  htmlFor="merge-target-select"
                  className="mb-1 block text-[11px] font-medium text-slate-300"
                >
                  Target Global Catalog Game
                </label>
                <select
                  id="merge-target-select"
                  value={mergeTargetId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setMergeTargetId(nextId);
                    void fetchMergePreview(mergeSource.id, nextId);
                  }}
                  className="w-full rounded-xl border border-white/12 bg-[#090b10] px-3 py-2.5 text-xs text-white focus:border-emerald-500/60 focus:outline-none"
                >
                  {data.globalGames.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.icon} {g.name} ({g.id})
                    </option>
                  ))}
                </select>
              </div>

              {/* Live Dry-Run Impact Summary */}
              {mergePreviewLoading ? (
                <div className="flex items-center gap-2 rounded-xl border border-white/8 bg-[#090b10] px-3.5 py-3 text-xs text-slate-400">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-400" />
                  Calculating migration impact…
                </div>
              ) : mergePreview ? (
                <div className="space-y-2 rounded-xl border border-emerald-500/25 bg-emerald-500/[0.06] p-3.5 text-xs">
                  <div className="font-semibold text-emerald-200">
                    Dry-Run Migration Preview
                  </div>
                  <ul className="space-y-1 text-[11px] text-slate-300">
                    <li>
                      •{" "}
                      <strong className="font-mono text-white">
                        {mergePreview.movableEntries}
                      </strong>{" "}
                      logged{" "}
                      {mergePreview.movableEntries === 1 ? "score" : "scores"}{" "}
                      will move cleanly to{" "}
                      <strong className="text-white">
                        {mergePreview.targetGame.name}
                      </strong>
                      .
                    </li>
                    <li>
                      •{" "}
                      <strong className="font-mono text-white">
                        {mergePreview.collidingEntries}
                      </strong>{" "}
                      same-day{" "}
                      {mergePreview.collidingEntries === 1
                        ? "collision"
                        : "collisions"}{" "}
                      (existing global score preserved &amp; missing details
                      backfilled).
                    </li>
                    <li>
                      •{" "}
                      <strong className="font-mono text-white">
                        {mergePreview.trackedUsers}
                      </strong>{" "}
                      rotation{" "}
                      {mergePreview.trackedUsers === 1 ? "tracker" : "trackers"}{" "}
                      and{" "}
                      <strong className="font-mono text-white">
                        {mergePreview.skippedDays}
                      </strong>{" "}
                      skipped{" "}
                      {mergePreview.skippedDays === 1 ? "day" : "days"} will
                      transfer.
                    </li>
                  </ul>
                </div>
              ) : null}

              {mergeError && (
                <p className="rounded-xl border border-rose-500/35 bg-rose-500/15 px-3 py-2 text-xs text-rose-200">
                  {mergeError}
                </p>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-white/8 bg-[#0d111a] px-5 py-3.5">
              <button
                type="button"
                disabled={merging}
                onClick={() => setMergeSource(null)}
                className="rounded-xl px-3.5 py-2 text-xs font-medium text-slate-300 transition hover:bg-white/8 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={merging || mergePreviewLoading || !mergeTargetId}
                onClick={() => void handleConfirmMerge()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
              >
                {merging ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <GitMerge className="h-3.5 w-3.5" />
                )}
                {merging ? "Merging…" : "Confirm Merge"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
