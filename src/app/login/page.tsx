"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Grid2X2,
  KeyRound,
  Mail,
  ShieldCheck,
  Sparkles,
  UserPlus,
} from "lucide-react";
import { useDailydex } from "@/lib/store/DailydexProvider";

type AuthTab = "password" | "magic-link";

export default function LoginPage() {
  const router = useRouter();
  const {
    isSupabaseReady,
    allUsers,
    signInLocal,
    signInNewLocalUser,
    signInWithSupabaseEmail,
    signInWithSupabasePassword,
    signUpWithSupabasePassword,
    signInWithSupabaseGoogle,
  } = useDailydex();

  const [authTab, setAuthTab] = useState<AuthTab>("password");
  const [isSignUp, setIsSignUp] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  const [creatingLocal, setCreatingLocal] = useState(false);
  const [newName, setNewName] = useState("");
  const [newHandle, setNewHandle] = useState("");
  const [newEmoji, setNewEmoji] = useState("🌱");

  const handleSupabaseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setSubmitting(true);
    setStatusMsg(null);
    try {
      if (authTab === "magic-link") {
        const res = await signInWithSupabaseEmail(email.trim());
        setStatusMsg({ ok: res.ok, text: res.message });
      } else if (isSignUp) {
        const res = await signUpWithSupabasePassword(
          email.trim(),
          password,
          fullName
        );
        setStatusMsg({ ok: res.ok, text: res.message });
      } else {
        const res = await signInWithSupabasePassword(email.trim(), password);
        setStatusMsg({ ok: res.ok, text: res.message });
        if (res.ok) router.push("/");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogle = async () => {
    const res = await signInWithSupabaseGoogle();
    setStatusMsg({ ok: res.ok, text: res.message });
  };

  const handleDemoLogin = (userId?: string) => {
    signInLocal(userId);
    router.push("/");
  };

  const handleCreateLocal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    signInNewLocalUser({
      displayName: newName.trim(),
      username:
        newHandle.trim() ||
        newName.trim().toLowerCase().replace(/[^a-z0-9]+/g, ""),
      avatarEmoji: newEmoji,
    });
    router.push("/");
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#090b10] px-4 py-12 text-slate-100">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 h-80 bg-[radial-gradient(ellipse_at_top,rgba(16,185,129,0.16),transparent_65%)]"
      />

      <div className="relative w-full max-w-md space-y-5 rounded-3xl border border-white/10 bg-[#111622] p-6 shadow-2xl sm:p-8">
        {/* Brand */}
        <div className="text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-400 to-teal-600 text-slate-950 shadow-lg shadow-emerald-500/20">
            <Grid2X2 className="h-6 w-6 stroke-[2.4]" />
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight text-white">
            Sign in to Dailydex
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            Track your daily game rotation, streaks &amp; friends board.
          </p>
        </div>

        {/* Account Auth Card (Supabase Email+Password, Magic Link, Google OAuth) */}
        <div className="space-y-3 rounded-2xl border border-white/8 bg-[#0b0f18] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-200">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
              Cloud Account (Supabase)
            </span>
            <span
              className={`shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-medium ${
                isSupabaseReady
                  ? "bg-emerald-500/15 text-emerald-300"
                  : "bg-amber-500/15 text-amber-300"
              }`}
            >
              {isSupabaseReady ? "Live" : "Configure .env.local"}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-1 rounded-xl bg-white/[0.04] p-1">
            <button
              type="button"
              onClick={() => setAuthTab("password")}
              className={`rounded-lg py-1.5 text-xs font-medium transition ${
                authTab === "password"
                  ? "bg-white/12 text-white"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              Password
            </button>
            <button
              type="button"
              onClick={() => setAuthTab("magic-link")}
              className={`rounded-lg py-1.5 text-xs font-medium transition ${
                authTab === "magic-link"
                  ? "bg-white/12 text-white"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              Magic Link
            </button>
          </div>

          <form onSubmit={handleSupabaseSubmit} className="space-y-2">
            {authTab === "password" && isSignUp && (
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Display name"
                className="w-full rounded-xl border border-white/10 bg-[#090b10] px-3.5 py-2.5 text-xs text-white placeholder:text-slate-500 focus:border-emerald-500/60 focus:outline-none"
              />
            )}
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full rounded-xl border border-white/10 bg-[#090b10] px-3.5 py-2.5 text-xs text-white placeholder:text-slate-500 focus:border-emerald-500/60 focus:outline-none"
            />
            {authTab === "password" && (
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password (min 6 chars)"
                className="w-full rounded-xl border border-white/10 bg-[#090b10] px-3.5 py-2.5 text-xs text-white placeholder:text-slate-500 focus:border-emerald-500/60 focus:outline-none"
              />
            )}
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-white/12 bg-white/8 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-white/12 disabled:opacity-50"
            >
              {authTab === "magic-link" ? (
                <>
                  <Mail className="h-3.5 w-3.5" />
                  Send Magic Link
                </>
              ) : (
                <>
                  <KeyRound className="h-3.5 w-3.5" />
                  {isSignUp ? "Create Account" : "Sign In"}
                </>
              )}
            </button>
          </form>

          {authTab === "password" && (
            <button
              type="button"
              onClick={() => setIsSignUp((v) => !v)}
              className="w-full text-center text-[11px] text-slate-400 hover:text-emerald-300"
            >
              {isSignUp
                ? "Already have an account? Sign in"
                : "New to Dailydex? Create a cloud account"}
            </button>
          )}

          <button
            type="button"
            onClick={handleGoogle}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-2 text-xs font-medium text-slate-300 transition hover:bg-white/8"
          >
            Continue with Google
          </button>

          {statusMsg && (
            <p
              className={`rounded-lg px-3 py-2 text-[11px] ${
                statusMsg.ok
                  ? "bg-emerald-500/15 text-emerald-200"
                  : "bg-amber-500/10 text-amber-200"
              }`}
            >
              {statusMsg.text}
            </p>
          )}
        </div>

        {/* Local Mode Quick Entry (only prominent when Supabase isn't connected yet) */}
        {!isSupabaseReady && (
          <>
            <div className="flex items-center gap-3 text-[11px] text-slate-500">
              <div className="h-px flex-1 bg-white/10" />
              <span>or continue locally right now</span>
              <div className="h-px flex-1 bg-white/10" />
            </div>

            {!creatingLocal ? (
              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={() => handleDemoLogin()}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-bold text-slate-950 shadow-lg shadow-emerald-500/20 transition hover:bg-emerald-400"
                >
                  <Sparkles className="h-4 w-4" />
                  Continue as Justin (@justin)
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>

                <div className="grid grid-cols-3 gap-1.5">
                  {allUsers.slice(1, 4).map((u) => (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => handleDemoLogin(u.id)}
                      className="rounded-xl border border-white/8 bg-white/[0.03] px-2 py-2 text-center text-[11px] text-slate-300 transition hover:bg-white/[0.08]"
                    >
                      <div className="text-base">{u.avatarEmoji}</div>
                      <div className="mt-0.5 truncate font-medium">
                        {u.displayName.split(" ")[0]}
                      </div>
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setCreatingLocal(true)}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl py-1.5 text-xs text-slate-400 hover:text-white"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  Create a fresh local profile
                </button>
              </div>
            ) : (
              <form onSubmit={handleCreateLocal} className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    required
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="Display Name"
                    className="rounded-xl border border-white/10 bg-[#090b10] px-3 py-2 text-xs text-white"
                  />
                  <input
                    type="text"
                    value={newHandle}
                    onChange={(e) => setNewHandle(e.target.value)}
                    placeholder="@handle"
                    className="rounded-xl border border-white/10 bg-[#090b10] px-3 py-2 font-mono text-xs text-white"
                  />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex gap-1">
                    {["🌱", "🧩", "🦊", "🚀", "🎯"].map((em) => (
                      <button
                        key={em}
                        type="button"
                        onClick={() => setNewEmoji(em)}
                        className={`flex h-8 w-8 items-center justify-center rounded-lg text-base ${
                          newEmoji === em
                            ? "bg-emerald-500/25 ring-1 ring-emerald-400"
                            : "bg-white/5"
                        }`}
                      >
                        {em}
                      </button>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setCreatingLocal(false)}
                      className="rounded-xl px-3 py-1.5 text-xs text-slate-400 hover:text-white"
                    >
                      Back
                    </button>
                    <button
                      type="submit"
                      className="rounded-xl bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
                    >
                      Create &amp; Enter
                    </button>
                  </div>
                </div>
              </form>
            )}
          </>
        )}
      </div>
    </main>
  );
}
