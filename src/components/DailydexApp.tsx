"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  BarChart3,
  BookOpen,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardPaste,
  Cloud,
  Grid2X2,
  LayoutGrid,
  LogOut,
  RefreshCw,
  RotateCcw,
  Share2,
  ShieldCheck,
  Upload,
  User,
  Users,
  X,
} from "lucide-react";
import { useDailydex } from "@/lib/store/DailydexProvider";
import {
  addDays,
  formatReadableDate,
  formatShortDate,
  isValidDateKey,
} from "@/lib/utils/date";
import { TodayView } from "@/components/TodayView";
import { FriendsView } from "@/components/FriendsView";
import { StatsView } from "@/components/StatsView";
import { CatalogView } from "@/components/CatalogView";
import { SmartPasteModal } from "@/components/SmartPasteModal";
import { QuickLogModal } from "@/components/QuickLogModal";
import { DigestModal } from "@/components/DigestModal";
import type { DailyEntry, GameDefinition } from "@/types/dailydex";

type TabId = "today" | "friends" | "stats" | "catalog";

export interface ToastPayload {
  message: string;
  undoLabel?: string;
  onUndo?: () => void;
}

export function DailydexApp() {
  const {
    ready,
    isLiveSupabaseSession,
    isAdmin,
    isRefreshing,
    refreshCloudData,
    syncError,
    dismissSyncError,
    localMigrationCount,
    migrateLocalDataToCloud,
    todayKey,
    entries,
    myEntries,
    currentUser,
    signOut,
  } = useDailydex();
  const [activeTab, setActiveTab] = useState<TabId>("today");
  const [selectedDate, setSelectedDate] = useState<string>(todayKey);
  const [prevTodayKey, setPrevTodayKey] = useState<string>(todayKey);
  const [migratingLocal, setMigratingLocal] = useState(false);
  const [pasteModalOpen, setPasteModalOpen] = useState(false);
  const [pastePrefill, setPastePrefill] = useState("");
  const [quickLogTarget, setQuickLogTarget] = useState<{
    game: GameDefinition;
    existingEntry?: DailyEntry;
  } | null>(null);
  const [digestOpen, setDigestOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [toast, setToast] = useState<ToastPayload | null>(null);

  // H5 fix: when local clock crosses midnight, advance selectedDate if user was viewing Today
  useEffect(() => {
    if (todayKey !== prevTodayKey) {
      setSelectedDate((cur) => (cur === prevTodayKey ? todayKey : cur));
      setPrevTodayKey(todayKey);
    }
  }, [todayKey, prevTodayKey]);

  const tomorrowKey = addDays(todayKey, 1);

  // M9 fix: validate /?date=YYYY-MM-DD strictly and allow up to +1d (tomorrow) for early-timezone drops
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const d = params.get("date");
    if (d && isValidDateKey(d) && d <= tomorrowKey) {
      setSelectedDate(d);
    }
  }, [tomorrowKey]);

  const showToast = (input: string | ToastPayload) => {
    if (typeof input === "string") {
      setToast({ message: input });
    } else {
      setToast(input);
    }
  };

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.onUndo ? 5000 : 2800);
    return () => clearTimeout(t);
  }, [toast]);

  // Global Cmd/Ctrl + K shortcut to open Smart Paste Modal
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPastePrefill("");
        setPasteModalOpen(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const isToday = selectedDate === todayKey;
  const isTomorrow = selectedDate > todayKey;
  const hasTomorrowEntries =
    activeTab === "friends"
      ? entries.some((e) => e.date === tomorrowKey)
      : myEntries.some((e) => e.date === tomorrowKey);
  const maxNavDate = hasTomorrowEntries ? tomorrowKey : todayKey;
  const isAtMaxDate = selectedDate >= maxNavDate;

  const navItems: Array<{ id: TabId; label: string; icon: React.ElementType }> =
    [
      { id: "today", label: "Today", icon: CalendarDays },
      { id: "friends", label: "Friends", icon: Users },
      { id: "stats", label: "Stats", icon: BarChart3 },
      { id: "catalog", label: "Catalog", icon: LayoutGrid },
    ];

  return (
    <div className="min-h-screen bg-[#090b10] text-slate-100">
      {/* Subtle Ambient Top Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 h-72 bg-[radial-gradient(ellipse_at_top,rgba(16,185,129,0.12),transparent_65%)]"
      />

      {/* Sticky Top Header — Rigid 3-Column Grid so Navigation NEVER Shifts */}
      <header className="sticky top-0 z-30 border-b border-white/8 bg-[#090b10]/85 backdrop-blur-md">
        <div className="mx-auto grid max-w-7xl grid-cols-[minmax(0,1fr)_auto] items-center gap-2 px-3 py-2.5 sm:gap-3 sm:px-6 sm:py-3 md:grid-cols-[1fr_auto_1fr]">
          {/* Left: Static Brand */}
          <div className="flex min-w-0 items-center justify-self-start">
            <Link
              href="/"
              onClick={() => setActiveTab("today")}
              className="group flex min-w-0 items-center gap-2 rounded-xl pr-1 text-left transition sm:gap-2.5 sm:pr-2"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-400 to-teal-600 text-slate-950 shadow-lg shadow-emerald-500/20 transition group-hover:scale-105 group-hover:shadow-emerald-400/30 sm:h-9 sm:w-9">
                <Grid2X2 className="h-4.5 w-4.5 stroke-[2.4] sm:h-5 sm:w-5" />
              </span>
              <div className="min-w-0">
                <span className="block truncate text-sm font-extrabold tracking-tight text-white transition group-hover:text-emerald-300 sm:text-base">
                  Dailydex
                </span>
                <p className="hidden text-[11px] text-slate-400 lg:block">
                  Every daily game, one hub
                </p>
              </div>
            </Link>
          </div>

          {/* Center: Static Tab Bar (Pinned Center on Desktop, Full-Row on Mobile) */}
          <nav
            aria-label="Primary navigation"
            className="col-span-2 order-3 grid w-full min-w-0 grid-cols-4 gap-1 rounded-xl border border-white/8 bg-[#111622] p-1 md:col-span-1 md:order-2 md:flex md:w-auto md:items-center md:justify-center md:justify-self-center"
          >
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`inline-flex min-h-[36px] min-w-0 items-center justify-center gap-1 whitespace-nowrap rounded-lg px-1.5 py-1.5 text-[11px] font-semibold transition sm:px-2 sm:text-xs md:min-h-0 md:gap-1.5 md:px-3.5 ${
                    active
                      ? "bg-white/12 text-white shadow-sm"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Right: Static Actions & Account Menu */}
          <div className="order-2 flex shrink-0 items-center gap-1.5 justify-self-end sm:gap-2 md:order-3">
            <button
              type="button"
              onClick={() => setDigestOpen(true)}
              aria-label="Copy Recap"
              className="inline-flex min-h-[34px] items-center gap-1.5 whitespace-nowrap rounded-xl border border-violet-500/30 bg-violet-500/15 px-2 py-1.5 text-xs font-semibold text-violet-200 transition hover:bg-violet-500/25 sm:min-h-0 sm:px-3 sm:py-2"
            >
              <Share2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Copy Recap</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setPastePrefill("");
                setPasteModalOpen(true);
              }}
              className="inline-flex min-h-[34px] items-center gap-1.5 whitespace-nowrap rounded-xl bg-emerald-500 px-2.5 py-1.5 text-xs font-semibold text-slate-950 shadow-lg shadow-emerald-500/20 transition hover:bg-emerald-400 sm:min-h-0 sm:px-3.5 sm:py-2"
            >
              <ClipboardPaste className="h-3.5 w-3.5 shrink-0" />
              <span>
                Paste<span className="hidden sm:inline"> Result</span>
              </span>
              <kbd className="hidden rounded bg-slate-950/20 px-1 py-0.5 font-mono text-[10px] lg:inline">
                ⌘K
              </kbd>
            </button>

            <Link
              href="/guide"
              title="Guide & Phone Shortcuts"
              aria-label="Guide and Phone Shortcuts"
              className="inline-flex min-h-[34px] items-center gap-1.5 whitespace-nowrap rounded-xl border border-white/10 bg-[#111622] px-2 py-1.5 text-xs font-medium text-slate-300 transition hover:border-white/20 hover:bg-white/8 hover:text-white sm:min-h-0 sm:px-2.5 sm:py-2"
            >
              <BookOpen className="h-3.5 w-3.5 text-emerald-400" />
              <span className="hidden lg:inline">Guide</span>
            </Link>

            {/* Account Menu -> /me + Sign In / Sign Out */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setAccountMenuOpen((v) => !v)}
                aria-label={isLiveSupabaseSession ? "Account menu" : "Sign in or open account menu"}
                className={`inline-flex min-h-[34px] items-center gap-1 whitespace-nowrap rounded-xl border px-2 py-1.5 text-xs font-semibold transition sm:min-h-0 sm:gap-1.5 sm:px-2.5 ${
                  isLiveSupabaseSession
                    ? "border-white/10 bg-[#111622] text-slate-200 hover:border-white/20 hover:bg-white/8"
                    : "border-emerald-500/35 bg-emerald-500/12 text-emerald-200 hover:border-emerald-400/50 hover:bg-emerald-500/20"
                }`}
              >
                {isLiveSupabaseSession ? (
                  <>
                    <span className="text-base leading-none">
                      {currentUser.avatarEmoji}
                    </span>
                    <span className="hidden max-w-20 truncate sm:inline">
                      {currentUser.displayName.split(" ")[0]}
                    </span>
                  </>
                ) : (
                  <span>Sign in</span>
                )}
                <ChevronDown className="h-3.5 w-3.5 opacity-75" />
              </button>

              {accountMenuOpen && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    onClick={() => setAccountMenuOpen(false)}
                  />
                  <div className="absolute right-0 z-50 mt-2 w-52 overflow-hidden rounded-2xl border border-white/10 bg-[#111622] p-1.5 shadow-2xl">
                    <div className="border-b border-white/8 px-3 py-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-semibold text-white">
                          {currentUser.displayName}
                        </span>
                        <span
                          className={`shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-semibold ${
                            isLiveSupabaseSession
                              ? "bg-emerald-500/20 text-emerald-300"
                              : "bg-white/8 text-slate-400"
                          }`}
                        >
                          {isLiveSupabaseSession ? "Synced" : "Local"}
                        </span>
                      </div>
                      <div className="font-mono text-[11px] text-slate-400">
                        @{currentUser.username}
                      </div>
                    </div>
                    {!isLiveSupabaseSession && (
                      <Link
                        href="/login"
                        onClick={() => setAccountMenuOpen(false)}
                        className="mt-1 flex items-center gap-2 rounded-xl bg-emerald-500/15 px-3 py-2 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/25"
                      >
                        <Cloud className="h-3.5 w-3.5" />
                        Sign In to Sync
                      </Link>
                    )}
                    <Link
                      href="/me"
                      onClick={() => setAccountMenuOpen(false)}
                      className="mt-1 flex items-center gap-2 rounded-xl px-3 py-2 text-xs text-slate-200 transition hover:bg-white/8"
                    >
                      <User className="h-3.5 w-3.5 text-emerald-400" />
                      Profile &amp; Settings
                    </Link>
                    <Link
                      href="/guide"
                      onClick={() => setAccountMenuOpen(false)}
                      className="flex items-center gap-2 rounded-xl px-3 py-2 text-xs text-slate-200 transition hover:bg-white/8"
                    >
                      <BookOpen className="h-3.5 w-3.5 text-sky-400" />
                      Guide &amp; Shortcuts
                    </Link>
                    {isAdmin && (
                      <Link
                        href="/admin"
                        onClick={() => setAccountMenuOpen(false)}
                        className="flex items-center gap-2 rounded-xl px-3 py-2 text-xs text-violet-300 transition hover:bg-violet-500/15"
                      >
                        <ShieldCheck className="h-3.5 w-3.5" />
                        Admin Dashboard
                      </Link>
                    )}
                    {isLiveSupabaseSession && (
                      <button
                        type="button"
                        onClick={async () => {
                          setAccountMenuOpen(false);
                          await signOut();
                          showToast("Signed out — switched back to Local Mode");
                        }}
                        className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs text-rose-300 transition hover:bg-rose-500/15"
                      >
                        <LogOut className="h-3.5 w-3.5" />
                        Sign Out
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="relative mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {!ready ? (
          <div className="flex h-64 items-center justify-center text-sm text-slate-400">
            Loading Dailydex…
          </div>
        ) : (
          <>
            {/* M9 fix: Surface Supabase sync errors directly on main hub */}
            {syncError && (
              <div className="mb-4 flex items-start justify-between gap-3 rounded-2xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
                <div>
                  <strong className="font-semibold text-rose-100">
                    Cloud sync issue:
                  </strong>{" "}
                  {syncError}
                </div>
                <button
                  type="button"
                  onClick={dismissSyncError}
                  aria-label="Dismiss sync error"
                  className="rounded-lg p-1 text-rose-300 hover:bg-rose-500/20"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {/* H9 fix: 1-click migration of pre-signup local scores into cloud account */}
            {isLiveSupabaseSession && localMigrationCount > 0 && (
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-100">
                <span>
                  Found <strong>{localMigrationCount}</strong> locally saved{" "}
                  {localMigrationCount === 1 ? "score" : "scores"} from before
                  you signed in.
                </span>
                <button
                  type="button"
                  disabled={migratingLocal}
                  onClick={async () => {
                    setMigratingLocal(true);
                    const res = await migrateLocalDataToCloud();
                    setMigratingLocal(false);
                    showToast(res.message);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
                >
                  <Upload className="h-3.5 w-3.5" />
                  {migratingLocal ? "Importing…" : "Import to Cloud"}
                </button>
              </div>
            )}

            {/* Contextual Date Bar (Lives inside content so Top Nav stays 100% static!) */}
            {(activeTab === "today" || activeTab === "friends") && (
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                <div className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-[#111622] px-1.5 py-1">
                  <button
                    type="button"
                    onClick={() => setSelectedDate((d) => addDays(d, -1))}
                    className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 transition hover:bg-white/8 hover:text-white sm:h-7 sm:w-7"
                    aria-label="Previous day"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <span className="whitespace-nowrap px-2.5 text-xs font-semibold text-slate-100">
                    <span className="sm:hidden">
                      {formatShortDate(selectedDate)}
                    </span>
                    <span className="hidden sm:inline">
                      {formatReadableDate(selectedDate)}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedDate((d) => addDays(d, 1))}
                    disabled={isAtMaxDate}
                    title={
                      isToday && hasTomorrowEntries
                        ? `View tomorrow (${formatShortDate(tomorrowKey)}) — early scores logged`
                        : "Next day"
                    }
                    className="relative flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 transition hover:bg-white/8 hover:text-white disabled:cursor-not-allowed disabled:opacity-30 sm:h-7 sm:w-7"
                    aria-label="Next day"
                  >
                    <ChevronRight className="h-4 w-4" />
                    {isToday && hasTomorrowEntries && (
                      <span
                        aria-hidden="true"
                        className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-emerald-400 sm:right-1 sm:top-1"
                      />
                    )}
                  </button>
                  {!isToday && (
                    <button
                      type="button"
                      onClick={() => setSelectedDate(todayKey)}
                      className="ml-1 rounded-lg bg-emerald-500/20 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 transition hover:bg-emerald-500/30"
                    >
                      Back to Today
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2.5">
                  {!isToday && (
                    <span className="text-xs text-slate-400">
                      {isTomorrow ? (
                        <>
                          Viewing tomorrow —{" "}
                          <strong className="text-sky-300">
                            {formatShortDate(selectedDate)}
                          </strong>{" "}
                          <span className="hidden sm:inline text-slate-500">
                            (early release)
                          </span>
                        </>
                      ) : (
                        <>
                          Viewing archive for{" "}
                          <strong className="text-slate-200">
                            {formatShortDate(selectedDate)}
                          </strong>
                        </>
                      )}
                    </span>
                  )}
                  {isLiveSupabaseSession && (
                    <button
                      type="button"
                      disabled={isRefreshing}
                      onClick={async () => {
                        const ok = await refreshCloudData();
                        if (ok) showToast("Synced latest scores & friends");
                      }}
                      title="Sync latest scores & friend updates"
                      aria-label="Sync latest scores and friend updates"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-white/10 bg-[#111622] text-slate-400 transition hover:border-white/20 hover:bg-white/8 hover:text-white disabled:opacity-60"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin text-emerald-400" : ""}`}
                      />
                    </button>
                  )}
                </div>
              </div>
            )}

            {activeTab === "today" ? (
              <TodayView
                selectedDate={selectedDate}
                onSelectDate={setSelectedDate}
                onOpenPasteModal={(prefill = "") => {
                  setPastePrefill(prefill);
                  setPasteModalOpen(true);
                }}
                onOpenQuickLog={(game, existingEntry) =>
                  setQuickLogTarget({ game, existingEntry })
                }
                onOpenDigest={() => setDigestOpen(true)}
                onOpenCatalog={() => setActiveTab("catalog")}
                onToast={showToast}
              />
            ) : activeTab === "friends" ? (
              <FriendsView selectedDate={selectedDate} onToast={showToast} />
            ) : activeTab === "stats" ? (
              <StatsView />
            ) : (
              <CatalogView onToast={showToast} />
            )}
          </>
        )}
      </main>

      {/* Modals */}
      <SmartPasteModal
        open={pasteModalOpen}
        initialText={pastePrefill}
        selectedDate={selectedDate}
        onClose={() => setPasteModalOpen(false)}
        onSaved={(message, savedDate) => {
          if (savedDate && savedDate !== selectedDate) {
            setSelectedDate(savedDate);
          }
          showToast(message);
        }}
      />

      <QuickLogModal
        game={quickLogTarget?.game ?? null}
        existingEntry={quickLogTarget?.existingEntry}
        selectedDate={selectedDate}
        onClose={() => setQuickLogTarget(null)}
        onSaved={showToast}
      />

      <DigestModal
        open={digestOpen}
        selectedDate={selectedDate}
        onClose={() => setDigestOpen(false)}
        onCopied={showToast}
      />

      {/* Floating Toast with Optional Undo Action */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 flex items-center gap-3 rounded-xl border border-emerald-500/35 bg-[#111622]/95 px-4 py-2.5 text-xs font-medium text-emerald-200 shadow-2xl backdrop-blur-md"
        >
          <span>{toast.message}</span>
          {toast.onUndo && (
            <button
              type="button"
              onClick={() => {
                toast.onUndo?.();
                setToast(null);
              }}
              className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-white/20"
            >
              <RotateCcw className="h-3 w-3" />
              {toast.undoLabel ?? "Undo"}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
