"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Check,
  Cloud,
  Copy,
  Database,
  Download,
  LogOut,
  RotateCcw,
  Shield,
  UserCheck,
} from "lucide-react";
import { useDailydex } from "@/lib/store/DailydexProvider";
import { computeOverallStreak } from "@/lib/analytics/stats";
import { MobileShareSetupCard } from "@/components/MobileShareSetupCard";

const AVATAR_OPTIONS = ["🧩", "🦊", "🐙", "🐝", "🚀", "🦉", "🐼", "🌱", "🎯", "⚡"];

export default function MeProfilePage() {
  const {
    ready,
    isSupabaseReady,
    isLiveSupabaseSession,
    cloudUserEmail,
    currentUser,
    allUsers,
    myEntries,
    friends,
    activeGames,
    customGames,
    todayKey,
    updateProfile,
    signInLocal,
    signOut,
    resetDemoData,
  } = useDailydex();

  const [displayName, setDisplayName] = useState(currentUser.displayName);
  const [username, setUsername] = useState(currentUser.username);
  const [avatarEmoji, setAvatarEmoji] = useState(currentUser.avatarEmoji);
  const [tagline, setTagline] = useState(currentUser.tagline ?? "");
  const [savedNotice, setSavedNotice] = useState(false);
  const [copiedHandle, setCopiedHandle] = useState(false);

  useEffect(() => {
    setDisplayName(currentUser.displayName);
    setUsername(currentUser.username);
    setAvatarEmoji(currentUser.avatarEmoji);
    setTagline(currentUser.tagline ?? "");
  }, [currentUser]);

  if (!ready) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#090b10] text-sm text-slate-400">
        Loading profile…
      </div>
    );
  }

  const streak = computeOverallStreak(myEntries, todayKey);

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    updateProfile({
      displayName: displayName.trim() || currentUser.displayName,
      username: username.trim() || currentUser.username,
      avatarEmoji,
      tagline: tagline.trim(),
    });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 1800);
  };

  const handleCopyHandle = async () => {
    try {
      await navigator.clipboard.writeText(`@${currentUser.username}`);
      setCopiedHandle(true);
      setTimeout(() => setCopiedHandle(false), 1600);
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
              {isLiveSupabaseSession && cloudUserEmail
                ? cloudUserEmail
                : "Saved locally on this device"}
            </span>
          </div>
        </section>

        <div className="grid gap-6 md:grid-cols-12">
          {/* Edit Profile Form */}
          <form
            onSubmit={handleSaveProfile}
            className="space-y-4 rounded-2xl border border-white/8 bg-[#111622] p-5 md:col-span-7"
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

            <div className="flex items-center gap-3 pt-1">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400"
              >
                <Check className="h-4 w-4" />
                Save Profile
              </button>
              {savedNotice && (
                <span className="text-xs text-emerald-300">Saved!</span>
              )}
            </div>
          </form>

          {/* Auth Architecture + Demo Switcher + Data Controls */}
          <div className="space-y-4 md:col-span-5">
            {/* Switch Demo Persona (super handy for testing friend view!) */}
            <div className="rounded-2xl border border-white/8 bg-[#111622] p-5">
              <div className="mb-2 flex items-center gap-2">
                <UserCheck className="h-4 w-4 text-violet-400" />
                <h2 className="text-sm font-semibold text-white">
                  Switch Demo Account
                </h2>
              </div>
              <p className="mb-3 text-xs text-slate-400">
                Preview Dailydex as any seeded friend to test multiplayer views.
              </p>
              <div className="space-y-1.5">
                {allUsers.slice(0, 4).map((u) => {
                  const isMe = u.id === currentUser.id;
                  return (
                    <button
                      key={u.id}
                      type="button"
                      disabled={isMe}
                      onClick={() => signInLocal(u.id)}
                      className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left text-xs transition disabled:cursor-not-allowed ${
                        isMe
                          ? "border-emerald-500/40 bg-emerald-500/10 text-white"
                          : "border-white/8 bg-white/[0.02] text-slate-300 hover:bg-white/[0.06]"
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        <span>{u.avatarEmoji}</span>
                        <span className="font-medium">{u.displayName}</span>
                        <span className="font-mono text-[11px] text-slate-500">
                          @{u.username}
                        </span>
                      </span>
                      {isMe && (
                        <span className="text-[10px] font-semibold text-emerald-300">
                          Active
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Auth Provider Info & Data Export */}
            <div className="rounded-2xl border border-white/8 bg-[#111622] p-5">
              <div className="mb-2 flex items-center gap-2">
                <Database className="h-4 w-4 text-emerald-400" />
                <h2 className="text-sm font-semibold text-white">
                  Auth &amp; Data
                </h2>
              </div>
              <p className="text-xs leading-relaxed text-slate-400">
                Production auth runs on{" "}
                <strong className="text-slate-200">Supabase Auth</strong> (Email
                Magic Link + Google OAuth) with Postgres RLS protecting your
                friends&apos; daily scores.
              </p>

              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleExportJson}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-medium text-slate-200 transition hover:bg-white/10"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export JSON
                </button>
                <button
                  type="button"
                  onClick={() => resetDemoData()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-medium text-slate-200 transition hover:bg-white/10"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset Demo
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Mobile PWA Install & Share Sheet Setup */}
        <MobileShareSetupCard />
      </main>
    </div>
  );
}
