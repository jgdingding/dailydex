"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Cloud,
  Grid2X2,
  KeyRound,
  Loader2,
  Mail,
} from "lucide-react";
import { useDailydex } from "@/lib/store/DailydexProvider";

export default function LoginPage() {
  const router = useRouter();
  const {
    isSupabaseReady,
    isLiveSupabaseSession,
    cloudUserEmail,
    signInWithSupabasePassword,
    signUpWithSupabasePassword,
    signInWithSupabaseMagicLink,
    signInWithSupabaseGoogle,
  } = useDailydex();

  const [authMode, setAuthMode] = useState<"magic" | "password">("magic");
  const [isSignUp, setIsSignUp] = useState(false);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  const handleGoogleSignIn = async () => {
    setGoogleLoading(true);
    setStatusMsg(null);
    try {
      const res = await signInWithSupabaseGoogle();
      if (!res.ok) {
        setStatusMsg({ ok: false, text: res.message });
      }
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    if (authMode === "password" && !password) return;
    setSubmitting(true);
    setStatusMsg(null);
    try {
      if (authMode === "magic") {
        const res = await signInWithSupabaseMagicLink(email.trim());
        setStatusMsg({ ok: res.ok, text: res.message });
        return;
      }
      const res = isSignUp
        ? await signUpWithSupabasePassword(email.trim(), password, fullName)
        : await signInWithSupabasePassword(email.trim(), password);
      setStatusMsg({ ok: res.ok, text: res.message });
      if (res.ok && res.signedIn) {
        router.push("/");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#090b10] px-4 py-12 text-slate-100">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 h-80 bg-[radial-gradient(ellipse_at_top,rgba(16,185,129,0.16),transparent_65%)]"
      />

      <div className="relative w-full max-w-md space-y-5 rounded-3xl border border-white/10 bg-[#111622] p-6 shadow-2xl sm:p-8">
        {/* Top Back Link */}
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 transition hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Continue without an account
        </Link>

        {/* Brand */}
        <div className="text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-400 to-teal-600 text-slate-950 shadow-lg shadow-emerald-500/20">
            <Grid2X2 className="h-6 w-6 stroke-[2.4]" />
          </div>
          <h1 className="text-xl font-extrabold tracking-tight text-white">
            {isSignUp ? "Create a Sync Account" : "Sign in to Sync"}
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            Optional—sync your Dailydex across devices and share scores with friends.
          </p>
        </div>

        {isLiveSupabaseSession ? (
          <div className="space-y-4 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-center">
            <p className="text-xs font-semibold text-emerald-200">
              You&apos;re already signed in
              {cloudUserEmail ? ` as ${cloudUserEmail}` : ""}!
            </p>
            <Link
              href="/"
              className="inline-flex items-center justify-center rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 transition hover:bg-emerald-400"
            >
              Open Dailydex
            </Link>
          </div>
        ) : (
          <div className="space-y-4">
            {!isSupabaseReady && (
              <div className="flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
                <Cloud className="h-4 w-4 shrink-0" />
                <span>
                  Cloud sync keys aren&apos;t set yet—you can use Dailydex locally without signing in.
                </span>
              </div>
            )}

            {/* One-tap Google OAuth */}
            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={googleLoading || submitting}
              className="inline-flex min-h-[42px] w-full items-center justify-center gap-2.5 rounded-xl border border-white/15 bg-white text-xs font-semibold text-slate-900 shadow-sm transition hover:bg-slate-100 disabled:opacity-50"
            >
              {googleLoading ? (
                <Loader2 className="h-4 w-4 animate-spin text-slate-700" />
              ) : (
                <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.49 12.27c0-.79-.07-1.55-.2-2.27H12v4.3h6.44a5.5 5.5 0 0 1-2.39 3.61v3h3.87c2.26-2.08 3.57-5.15 3.57-8.64Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.96-1.07 7.95-2.91l-3.87-3a7.17 7.17 0 0 1-10.67-3.77H1.41v3.09A12 12 0 0 0 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.41 14.32a7.21 7.21 0 0 1 0-4.64V6.59H1.41a12 12 0 0 0 0 10.82l4-3.09Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.77c1.76 0 3.35.61 4.59 1.8l3.44-3.44C17.95 1.19 15.23 0 12 0A12 12 0 0 0 1.41 6.59l4 3.09A7.16 7.16 0 0 1 12 4.77Z"
                  />
                </svg>
              )}
              Continue with Google
            </button>

            <div className="flex items-center gap-3 text-[11px] text-slate-500">
              <div className="h-px flex-1 bg-white/10" />
              <span>or sign in with email</span>
              <div className="h-px flex-1 bg-white/10" />
            </div>

            {/* Magic Link vs Password Toggle */}
            <div className="grid grid-cols-2 gap-1 rounded-xl border border-white/8 bg-[#090b10] p-1">
              <button
                type="button"
                onClick={() => {
                  setAuthMode("magic");
                  setStatusMsg(null);
                }}
                className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                  authMode === "magic"
                    ? "bg-white/12 text-white"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                Magic Link
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthMode("password");
                  setStatusMsg(null);
                }}
                className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                  authMode === "password"
                    ? "bg-white/12 text-white"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                Password
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3">

            {authMode === "password" && isSignUp && (
              <div>
                <label
                  htmlFor="login-name"
                  className="mb-1 block text-[11px] text-slate-400"
                >
                  Display Name
                </label>
                <input
                  id="login-name"
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Justin"
                  className="w-full rounded-xl border border-white/10 bg-[#090b10] px-3.5 py-2.5 text-xs text-white placeholder:text-slate-500 focus:border-emerald-500/60 focus:outline-none"
                />
              </div>
            )}

            <div>
              <label
                htmlFor="login-email"
                className="mb-1 block text-[11px] text-slate-400"
              >
                Email
              </label>
              <input
                id="login-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-xl border border-white/10 bg-[#090b10] px-3.5 py-2.5 text-xs text-white placeholder:text-slate-500 focus:border-emerald-500/60 focus:outline-none"
              />
            </div>

            {authMode === "password" && (
              <div>
                <label
                  htmlFor="login-password"
                  className="mb-1 block text-[11px] text-slate-400"
                >
                  Password
                </label>
                <input
                  id="login-password"
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 6 characters"
                  className="w-full rounded-xl border border-white/10 bg-[#090b10] px-3.5 py-2.5 text-xs text-white placeholder:text-slate-500 focus:border-emerald-500/60 focus:outline-none"
                />
              </div>
            )}

            {statusMsg && (
              <p
                className={`rounded-xl px-3 py-2 text-xs ${
                  statusMsg.ok
                    ? "border border-emerald-500/30 bg-emerald-500/15 text-emerald-200"
                    : "border border-rose-500/30 bg-rose-500/15 text-rose-200"
                }`}
              >
                {statusMsg.text}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-bold text-slate-950 shadow-lg shadow-emerald-500/20 transition hover:bg-emerald-400 disabled:opacity-50"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : authMode === "magic" ? (
                <Mail className="h-3.5 w-3.5" />
              ) : (
                <KeyRound className="h-3.5 w-3.5" />
              )}
              {authMode === "magic"
                ? "Send Magic Sign-In Link"
                : isSignUp
                  ? "Create Account"
                  : "Sign In"}
            </button>

            {authMode === "password" && (
              <button
                type="button"
                onClick={() => {
                  setIsSignUp((v) => !v);
                  setStatusMsg(null);
                }}
                className="w-full py-1 text-center text-xs text-slate-400 transition hover:text-emerald-300"
              >
                {isSignUp
                  ? "Already have an account? Sign in"
                  : "Need an account? Create one"}
              </button>
            )}
            </form>
          </div>
        )}
      </div>
    </main>
  );
}
