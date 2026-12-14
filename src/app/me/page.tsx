"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  Cloud,
  Copy,
  Download,
  LogOut,
  Shield,
  Smartphone,
  Trash2,
} from "lucide-react";
import { useDailydex } from "@/lib/store/DailydexProvider";
import { computeOverallStreak } from "@/lib/analytics/stats";

const AVATAR_OPTIONS = ["🧩", "🦊", "🐙", "🐝", "🚀", "🦉", "🐼", "🌱", "🎯", "⚡"];

export default function MeProfilePage() {
  const {
    ready,
    isSupabaseReady,
    isLiveSupabaseSession,
    cloudUserEmail,
    syncError,
    currentUser,
    myEntries,
    friends,
    activeGames,
    customGames,
    todayKey,
    updateProfile,
    signOut,
    clearLocalData,
  } = useDailydex();

  const [displayName, setDisplayName] = useState(currentUser.displayName);
  const [username, setUsername] = useState(currentUser.username);
  const [avatarEmoji, setAvatarEmoji] = useState(currentUser.avatarEmoji);
  const [tagline, setTagline] = useState(currentUser.tagline ?? "");
  const [saving, setSaving] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  const [copiedHandle, setCopiedHandle] = useState(false);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  // Sync form fields once hydrated and whenever the underlying profile values change
  useEffect(() => {
    if (!ready) return;
    setDisplayName(currentUser.displayName);
    setUsername(currentUser.username);
    setAvatarEmoji(currentUser.avatarEmoji);
    setTagline(currentUser.tagline ?? "");
  }, [
    ready,
    currentUser.id,
    currentUser.displayName,
    currentUser.username,
    currentUser.avatarEmoji,
    currentUser.tagline,
  ]);

  if (!ready) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#090b10] text-sm text-slate-400">
        Loading profile…
      </div>
    );
  }

  const streak = computeOverallStreak(myEntries, todayKey);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveFeedback(null);
    try {
      const res = await updateProfile({
        displayName: displayName.trim(),
        username: username.trim(),
        avatarEmoji,
        tagline: tagline.trim(),
      });
      if (res.ok) {
        setSaveFeedback({ ok: true, text: "Saved!" });
        if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
        saveTimerRef.current = setTimeout(() => setSaveFeedback(null), 2200);
      } else {
        setSaveFeedback({
          ok: false,
          text: res.error ?? "Failed to save profile.",
        });
      }
    } finally {
      setSaving(false);
    }
  };

  const handleCopyHandle = async () => {
    try {
      await navigator.clipboard.writeText(`@${currentUser.username}`);
      setCopiedHandle(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopiedHandle(false), 1600);
    } catch {
      // ignore
    }
  };

  const handleExportJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      profile: currentUser,
      activeGames: activeGames.map((g) => g.id),
      customGames,
      entries: myEntries,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `dailydex-${currentUser.username}-${todayKey}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSignOut = async () => {
    await signOut();
  };

  return (
    <div className="min-h-screen bg-[#090b10] text-slate-100">
      <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
        {/* Top Back Nav */}
        <div className="mb-6 flex items-center justify-between">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:bg-white/10"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Dailydex
          </Link>

          {isLiveSupabaseSession ? (
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/15 px-3.5 py-2 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/25"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          ) : (
            <Link
              href="/login"
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400"
            >
              <Cloud className="h-3.5 w-3.5" />
              Sign In to Sync
            </Link>
          )}
        </div>

        {/* Profile Banner */}
        <section className="mb-6 flex flex-col justify-between gap-4 rounded-2xl border border-white/10 bg-gradient-to-br from-[#141c2c] to-[#0f1420] p-6 sm:flex-row sm:items-center">
          <div className="flex items-center gap-4">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-white/10 text-4xl">
              {currentUser.avatarEmoji}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-bold text-white">
                  {currentUser.displayName}
                </h1>
                <button
                  type="button"
                  onClick={handleCopyHandle}
                  className="inline-flex items-center gap-1 rounded-full bg-white/8 px-2.5 py-0.5 font-mono text-xs text-slate-300 transition hover:bg-white/15"
                >
                  @{currentUser.username}
                  {copiedHandle ? (
                    <Check className="h-3 w-3 text-emerald-400" />
                  ) : (
                    <Copy className="h-3 w-3 opacity-60" />
                  )}
                </button>
              </div>
              <p className="mt-1 text-xs text-slate-400">
                {currentUser.tagline || "Daily puzzle collector"}
              </p>
              <div className="mt-2 flex flex-wrap gap-3 text-xs text-slate-300">
                <span>
                  <strong className="font-mono text-white">
                    {myEntries.length}
                  </strong>{" "}
                  logs
                </span>
                <span>
                  <strong className="font-mono text-amber-300">
                    {streak.current}d
                  </strong>{" "}
                  streak
                </span>
                <span>
                  <strong className="font-mono text-violet-300">
                    {friends.length}
                  </strong>{" "}
                  friends
                </span>
                <span>
                  <strong className="font-mono text-emerald-300">
                    {customGames.length}
                  </strong>{" "}
                  custom games
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-col items-start gap-1.5 sm:items-end">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ${
                isLiveSupabaseSession
                  ? "bg-emerald-500/15 text-emerald-300"
                  : isSupabaseReady
                    ? "bg-sky-500/15 text-sky-300"
                    : "bg-amber-500/15 text-amber-300"
              }`}
            >
              <Shield className="h-3.5 w-3.5" />
              {isLiveSupabaseSession
                ? "Supabase Cloud Sync"
                : isSupabaseReady
                  ? "Supabase Ready"
                  : "Local Storage Mode"}
            </span>
            <span className="text-[11px] text-slate-500">
              {isLiveSupabaseSession
                ? cloudUserEmail &&
                  !cloudUserEmail.endsWith("@users.dailydex.app")
                  ? cloudUserEmail
                  : `Signed in as @${currentUser.username}`
                : "Saved locally on this device"}
            </span>
          </div>
        </section>

        {/* Real Supabase Sync Error Banner (never fail silently!) */}
        {syncError && (
          <div className="mb-6 rounded-2xl border border-rose-500/35 bg-rose-500/10 p-4 text-xs text-rose-200">
            <strong className="font-semibold text-rose-100">
              Supabase Sync Error:
            </strong>{" "}
            {syncError}
            <p className="mt-1 text-[11px] text-rose-200/80">
              Make sure the latest database migrations in{" "}
              <code className="font-mono">supabase/migrations/</code> have been
              applied to your Supabase project.
            </p>
          </div>
        )}

        {/* Edit Profile Form */}
        <form
          onSubmit={handleSaveProfile}
          className="space-y-4 rounded-2xl border border-white/8 bg-[#111622] p-5"
        >
          <h2 className="text-sm font-semibold text-white">Profile Details</h2>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="me-display-name"
                className="mb-1 block text-[11px] text-slate-400"
              >
                Display Name
              </label>
              <input
                id="me-display-name"
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-[#090b10] px-3 py-2 text-xs text-white focus:border-emerald-500/60 focus:outline-none"
              />
            </div>
            <div>
              <label
                htmlFor="me-username"
                className="mb-1 block text-[11px] text-slate-400"
              >
                Friend Handle
              </label>
              <input
                id="me-username"
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-[#090b10] px-3 py-2 font-mono text-xs text-white focus:border-emerald-500/60 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="me-tagline"
              className="mb-1 block text-[11px] text-slate-400"
            >
              Tagline
            </label>
            <input
              id="me-tagline"
              type="text"
              value={tagline}
              onChange={(e) => setTagline(e.target.value)}
              placeholder="e.g. MapTap sniper & cryptic fiend"
              className="w-full rounded-xl border border-white/10 bg-[#090b10] px-3 py-2 text-xs text-white focus:border-emerald-500/60 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-[11px] text-slate-400">
              Avatar Emoji
            </label>
            <div className="flex flex-wrap gap-1.5">
              {AVATAR_OPTIONS.map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => setAvatarEmoji(em)}
                  className={`flex h-9 w-9 items-center justify-center rounded-xl text-lg transition ${
                    avatarEmoji === em
                      ? "bg-emerald-500/25 ring-1 ring-emerald-400"
                      : "bg-white/5 hover:bg-white/10"
                  }`}
                >
                  {em}
                </button>
              ))}
            </div>
          </div>

          {saveFeedback && !saveFeedback.ok && (
            <p className="rounded-xl border border-rose-500/35 bg-rose-500/15 px-3 py-2 text-xs text-rose-200">
              {saveFeedback.text}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/8 pt-4">
            <div className="flex items-center gap-3">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
              >
                <Check className="h-4 w-4" />
                {saving ? "Saving…" : "Save Profile"}
              </button>
              {saveFeedback?.ok && (
                <span className="text-xs font-medium text-emerald-300">
                  {saveFeedback.text}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleExportJson}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-medium text-slate-300 transition hover:bg-white/10 hover:text-white"
              >
                <Download className="h-3.5 w-3.5" />
                Export JSON
              </button>
              {!isLiveSupabaseSession && (
                <button
                  type="button"
                  onClick={() => {
                    if (
                      window.confirm(
                        "Clear all locally saved scores and custom games on this device?"
                      )
                    ) {
                      clearLocalData();
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/25 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-200 transition hover:bg-rose-500/20"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Clear Local Data
                </button>
              )}
            </div>
          </div>
        </form>

        {/* Shortcut & Guide Link Card (factored out to /guide) */}
        <section className="mt-6 flex flex-col justify-between gap-3 rounded-2xl border border-emerald-500/25 bg-gradient-to-br from-[#121c24] via-[#111622] to-[#111622] p-5 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-300">
              <Smartphone className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-white">
                Phone Web App &amp; Apple Shortcut Setup
              </h2>
              <p className="text-xs text-slate-400">
                Moved to the Guide page—grab your personal Shortcut URL, install
                instructions, and tips in one place.
              </p>
            </div>
          </div>
          <Link
            href="/guide#shortcuts"
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 transition hover:bg-emerald-400"
          >
            <BookOpen className="h-3.5 w-3.5" />
            Open Guide &amp; Shortcuts
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </section>
      </main>
    </div>
  );
}
