"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Check,
  CheckCircle2,
  Cloud,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  RefreshCw,
  Share2,
  Smartphone,
  Sparkles,
} from "lucide-react";
import { toLocalDateKey } from "@/lib/utils/date";
import { useDailydex } from "@/lib/store/DailydexProvider";
import { getSupabaseClient } from "@/lib/supabase/client";
import {
  fetchOrCreateShortcutToken,
  rotateShortcutToken,
} from "@/lib/supabase/repository";

type PlatformTab = "android" | "ios";
type IosMode = "silent" | "safari";

function buildTestScoreSample(dateKey: string): string {
  const [y, m, d] = dateKey.split("-");
  const usDate = y && m && d ? `${m}/${d}/${y}` : dateKey;
  return `Routle - New York Subway\n${usDate}\n🟥 🟩 ⬛ ⬛ ⬛\n\nhttps://www.routle.city/mta`;
}

export function MobileShareSetupCard() {
  const { isLiveSupabaseSession } = useDailydex();

  const [platform, setPlatform] = useState<PlatformTab>("ios");
  const [iosMode, setIosMode] = useState<IosMode>("silent");
  const [isStandalone, setIsStandalone] = useState(false);
  const [canInstallPrompt, setCanInstallPrompt] = useState(false);
  const [origin, setOrigin] = useState("https://dailydex-zeta.vercel.app");
  const [timeZone, setTimeZone] = useState("America/Los_Angeles");
  const [copiedKey, setCopiedKey] = useState<"silent" | "safari" | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Silent Background Shortcut token state (only for signed-in cloud users)
  const [shortcutToken, setShortcutToken] = useState<string | null>(null);
  const [tokenLoading, setTokenLoading] = useState(false);
  const [tokenRotating, setTokenRotating] = useState(false);
  const [tokenError, setTokenError] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;

    setOrigin(window.location.origin);
    try {
      const detectedTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (detectedTz) setTimeZone(detectedTz);
    } catch {
      // ignore
    }

    const ua = navigator.userAgent.toLowerCase();
    const isIpadDesktopUa =
      /macintosh/.test(ua) && (navigator.maxTouchPoints ?? 0) > 1;
    if (/android/.test(ua)) {
      setPlatform("android");
    } else if (/iphone|ipad|ipod/.test(ua) || isIpadDesktopUa) {
      setPlatform("ios");
    }

    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    setIsStandalone(standalone);
    setCanInstallPrompt(Boolean(window.__dailydexInstallPrompt));

    const onAvailable = () => setCanInstallPrompt(true);
    const onInstalled = () => {
      setCanInstallPrompt(false);
      setIsStandalone(true);
    };

    window.addEventListener("dailydex-install-available", onAvailable);
    window.addEventListener("dailydex-installed", onInstalled);
    return () => {
      window.removeEventListener("dailydex-install-available", onAvailable);
      window.removeEventListener("dailydex-installed", onInstalled);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  // Load personal shortcut token when signed in
  useEffect(() => {
    if (!isLiveSupabaseSession) {
      setShortcutToken(null);
      setTokenError(null);
      return;
    }
    const supabase = getSupabaseClient();
    if (!supabase) return;

    let active = true;
    setTokenLoading(true);
    setTokenError(null);
    void fetchOrCreateShortcutToken(supabase).then(({ token, error }) => {
      if (!active) return;
      setTokenLoading(false);
      if (error) setTokenError(error);
      else setShortcutToken(token);
    });

    return () => {
      active = false;
    };
  }, [isLiveSupabaseSession]);

  const handleInstallClick = async () => {
    const promptEvt = window.__dailydexInstallPrompt;
    if (!promptEvt) return;
    await promptEvt.prompt();
    const choice = await promptEvt.userChoice;
    if (choice.outcome === "accepted") {
      setCanInstallPrompt(false);
      setIsStandalone(true);
    }
  };

  const handleRotateToken = async () => {
    if (
      !window.confirm(
        "Generate a new Shortcut URL? Your old iPhone Shortcut will stop working until you paste the new URL into it."
      )
    ) {
      return;
    }
    const supabase = getSupabaseClient();
    if (!supabase) return;
    setTokenRotating(true);
    setTokenError(null);
    const { token, error } = await rotateShortcutToken(supabase);
    setTokenRotating(false);
    if (error) setTokenError(error);
    else setShortcutToken(token);
  };

  const safariTemplate = `${origin}/share?text=`;
  const silentShortcutUrl = shortcutToken
    ? `${origin}/api/shortcut-log?token=${encodeURIComponent(
        shortcutToken
      )}&plain=1&tz=${encodeURIComponent(timeZone)}`
    : "";

  const handleCopy = async (kind: "silent" | "safari", value: string) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(kind);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // ignore
    }
  };

  const testScoreHref = useMemo(
    () =>
      `/share?text=${encodeURIComponent(buildTestScoreSample(toLocalDateKey()))}`,
    []
  );
  const testListdleHref = `/share?url=${encodeURIComponent(
    "https://listdle.com/games/wonderhop/"
  )}`;

  return (
    <section className="mt-6 rounded-2xl border border-emerald-500/25 bg-gradient-to-br from-[#121c24] via-[#111622] to-[#111622] p-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-300">
            <Smartphone className="h-4.5 w-4.5" />
          </span>
          <div>
            <h2 className="text-sm font-bold text-white">
              Phone Web App (PWA) &amp; Direct Share Sheet
            </h2>
            <p className="text-xs text-slate-400">
              Install Dailydex on your home screen and share scores or Listdle links straight into it.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {isStandalone ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-300">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Installed as App
            </span>
          ) : canInstallPrompt ? (
            <button
              type="button"
              onClick={handleInstallClick}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-bold text-slate-950 transition hover:bg-emerald-400"
            >
              <Download className="h-3.5 w-3.5" />
              Install Dailydex App
            </button>
          ) : null}
        </div>
      </div>

      {/* Android vs iPhone Setup Tabs */}
      <div className="mt-4">
        <div className="mb-3 inline-grid grid-cols-2 gap-1 rounded-xl border border-white/8 bg-[#090b10] p-1">
          <button
            type="button"
            onClick={() => setPlatform("android")}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
              platform === "android"
                ? "bg-white/12 text-white"
                : "text-slate-400 hover:text-white"
            }`}
          >
            Android (Native Share Target)
          </button>
          <button
            type="button"
            onClick={() => setPlatform("ios")}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
              platform === "ios"
                ? "bg-white/12 text-white"
                : "text-slate-400 hover:text-white"
            }`}
          >
            iPhone / iOS (Apple Shortcut)
          </button>
        </div>

        {platform === "android" ? (
          <div className="space-y-2 rounded-xl border border-white/8 bg-[#0b0f18] p-4 text-xs leading-relaxed text-slate-300">
            <p className="font-semibold text-emerald-300">
              Native Android Share Sheet Support Included
            </p>
            <ol className="list-decimal space-y-1.5 pl-4 text-slate-300">
              <li>
                Open Dailydex in Chrome on Android and tap{" "}
                <strong className="text-white">Install app</strong> (or menu ⋮ →{" "}
                <strong className="text-white">Add to Home screen</strong>).
              </li>
              <li>
                Finish any daily game and press its{" "}
                <strong className="text-white">Share</strong> button.
              </li>
              <li>
                Select <strong className="text-white">Dailydex</strong> directly
                in Android&apos;s Share Sheet — it opens{" "}
                <code className="font-mono text-emerald-300">/share</code> and
                auto-imports your score (or adds the game if you share a Listdle
                link).
              </li>
            </ol>
          </div>
        ) : (
          <div className="space-y-4 rounded-xl border border-white/8 bg-[#0b0f18] p-4 text-xs leading-relaxed text-slate-300">
            {/* iOS Mode Toggle: Silent Background vs Open Safari */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="grid w-full grid-cols-2 gap-1 rounded-xl border border-white/10 bg-[#090b10] p-1 sm:inline-grid sm:w-auto">
                <button
                  type="button"
                  onClick={() => setIosMode("silent")}
                  className={`inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition sm:px-3 ${
                    iosMode === "silent"
                      ? "bg-emerald-500/20 text-emerald-200"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  <Sparkles className="h-3 w-3 shrink-0" />
                  <span>
                    Silent Background
                    <span className="hidden sm:inline"> (Recommended)</span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setIosMode("safari")}
                  className={`inline-flex items-center justify-center whitespace-nowrap rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition sm:px-3 ${
                    iosMode === "safari"
                      ? "bg-white/12 text-white"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  Open in Safari
                </button>
              </div>
              <span className="text-[11px] text-slate-400">
                {iosMode === "silent"
                  ? "Never leaves your game — logs & pops an iOS banner!"
                  : "Opens Safari to preview & confirm"}
              </span>
            </div>

            {iosMode === "silent" ? (
              <div className="space-y-4">
                {/* Personal Secret Shortcut Endpoint URL */}
                {!isLiveSupabaseSession ? (
                  <div className="flex flex-col justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/[0.08] p-3.5 sm:flex-row sm:items-center">
                    <div>
                      <p className="font-semibold text-amber-200">
                        Sign in to get your personal Silent Shortcut URL
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-300">
                        Background logging writes directly to your synced cloud
                        account so scores appear automatically in your Home
                        Screen web app.
                      </p>
                    </div>
                    <Link
                      href="/login"
                      className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400"
                    >
                      <Cloud className="h-3.5 w-3.5" />
                      Sign In
                    </Link>
                  </div>
                ) : (
                  <div className="space-y-2 rounded-xl border border-emerald-500/25 bg-[#090b10] p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-emerald-300">
                        1. Copy your personal Shortcut URL (keep private)
                      </span>
                      <button
                        type="button"
                        onClick={handleRotateToken}
                        disabled={tokenRotating || tokenLoading}
                        className="inline-flex items-center gap-1 text-[11px] text-slate-400 transition hover:text-white disabled:opacity-50"
                      >
                        <RefreshCw
                          className={`h-3 w-3 ${tokenRotating ? "animate-spin" : ""}`}
                        />
                        Rotate token
                      </button>
                    </div>

                    {tokenLoading ? (
                      <div className="flex items-center gap-2 py-1 text-[11px] text-slate-400">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Generating your personal Shortcut URL…
                      </div>
                    ) : tokenError ? (
                      <p className="text-[11px] text-rose-300">{tokenError}</p>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2">
                        <code className="flex-1 truncate rounded-lg border border-white/8 bg-[#111622] px-2.5 py-1.5 font-mono text-[11px] text-emerald-300">
                          {silentShortcutUrl}
                        </code>
                        <button
                          type="button"
                          onClick={() =>
                            handleCopy("silent", silentShortcutUrl)
                          }
                          className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-500 px-3 py-1.5 text-[11px] font-bold text-slate-950 transition hover:bg-emerald-400"
                        >
                          {copiedKey === "silent" ? (
                            <>
                              <Check className="h-3.5 w-3.5" />
                              Copied!
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" />
                              Copy Shortcut URL
                            </>
                          )}
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* Pre-Built iCloud Apple Shortcut Template */}
                <div className="space-y-3 rounded-2xl border border-violet-500/30 bg-gradient-to-br from-violet-500/[0.1] via-[#0b0f18] to-[#090b10] p-4">
                  <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                    <div>
                      <p className="text-xs font-bold text-white">
                        2. Install the Ready-Made Apple Shortcut
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-300">
                        Skip building blocks by hand — open our pre-built{" "}
                        <strong className="text-white">
                          Log to DailyDex
                        </strong>{" "}
                        template straight in Apple Shortcuts.
                      </p>
                    </div>
                    <a
                      href="https://www.icloud.com/shortcuts/76ab77be528b48928c572bcc7bc9aca0"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-violet-500 px-3.5 py-2 text-xs font-bold text-white shadow-lg shadow-violet-500/20 transition hover:bg-violet-400"
                    >
                      Add Shortcut Template
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>

                  <ol className="list-decimal space-y-1.5 pl-4 text-[11px] text-slate-300">
                    <li>
                      Tap <strong className="text-white">Add Shortcut Template</strong>{" "}
                      above to open iCloud Shortcuts, then tap{" "}
                      <strong className="text-white">Add Shortcut</strong>.
                    </li>
                    <li>
                      Tap the <strong className="text-white">•••</strong> icon
                      on <strong className="text-white">Log to DailyDex</strong>{" "}
                      to edit it, find{" "}
                      <code className="rounded bg-amber-500/20 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-amber-200">
                        InsertCustomURL
                      </code>
                      , and replace it with your personal Shortcut URL copied in
                      Step 1.
                    </li>
                    <li>
                      Tap <strong className="text-white">Done</strong> — you can
                      now share any daily game result from your iPhone and pick{" "}
                      <strong className="text-white">Log to DailyDex</strong>!
                    </li>
                  </ol>

                  <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] font-medium text-amber-200">
                    ⚠️ Important: Make sure to replace{" "}
                    <code className="font-mono font-bold text-amber-100">
                      InsertCustomURL
                    </code>{" "}
                    with your own personal Shortcut URL from Step 1 — otherwise
                    the Shortcut won&apos;t know which Dailydex account to log
                    scores to.
                  </div>
                </div>

                {/* Collapsible Manual 4-Block Blueprint */}
                <details className="rounded-2xl border border-white/10 bg-[#090b10] p-3.5">
                  <summary className="cursor-pointer select-none text-[11px] font-semibold text-slate-300 hover:text-white">
                    Or build / inspect the 4 blocks manually in Apple Shortcuts
                  </summary>
                  <div className="mt-3 space-y-2">
                    <div className="mb-1 flex flex-wrap items-center justify-between gap-1 text-[11px]">
                      <span className="font-semibold text-white">
                        4-Block Visual Blueprint
                      </span>
                      <span className="rounded-full bg-white/8 px-2 py-0.5 text-[10px] text-slate-400">
                        Tap ⓘ at bottom → Show in Share Sheet
                      </span>
                    </div>

                    {/* Block 1: Receive */}
                    <div className="rounded-xl border border-sky-500/25 bg-[#121826] px-3 py-2.5">
                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        <span className="inline-flex h-5 w-5 items-center justify-center rounded-md bg-sky-500/20 text-[11px]">
                          📥
                        </span>
                        <span className="text-slate-300">Receive</span>
                        <span className="rounded-md bg-sky-500/20 px-1.5 py-0.5 font-medium text-sky-200">
                          Text, Rich Text, and URLs
                        </span>
                        <span className="text-slate-300">input from</span>
                        <span className="rounded-md bg-sky-500/20 px-1.5 py-0.5 font-medium text-sky-200">
                          Share Sheet
                        </span>
                      </div>
                    </div>

                    <div className="pl-5 text-[10px] text-slate-600">↓</div>

                    {/* Block 2: Combine Text */}
                    <div className="rounded-xl border border-amber-500/25 bg-[#121826] px-3 py-2.5">
                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        <span className="inline-flex h-5 w-5 items-center justify-center rounded-md bg-amber-500/20 text-[11px]">
                          📝
                        </span>
                        <span className="font-medium text-white">Combine</span>
                        <span className="rounded-md bg-sky-500/20 px-1.5 py-0.5 font-medium text-sky-200">
                          Shortcut Input
                        </span>
                        <span className="text-slate-300">with</span>
                        <span className="rounded-md bg-amber-500/20 px-1.5 py-0.5 font-medium text-amber-200">
                          New Lines
                        </span>
                      </div>
                    </div>

                    <div className="pl-5 text-[10px] text-slate-600">↓</div>

                    {/* Block 3: Get Contents of URL */}
                    <div className="space-y-2 rounded-xl border border-emerald-500/35 bg-[#121826] px-3 py-2.5">
                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        <span className="inline-flex h-5 w-5 items-center justify-center rounded-md bg-emerald-500/20 text-[11px]">
                          ⚡
                        </span>
                        <span className="font-medium text-white">
                          Get Contents of
                        </span>
                        <span className="rounded-md bg-emerald-500/20 px-1.5 py-0.5 font-mono text-[11px] text-emerald-200">
                          [Paste your Shortcut URL from Step 1]
                        </span>
                      </div>
                      <div className="space-y-1 rounded-lg border border-white/8 bg-[#090b10] px-2.5 py-2 text-[11px]">
                        <div className="flex items-center justify-between">
                          <span className="text-slate-400">
                            Tap <strong>&gt;</strong> to expand options:
                          </span>
                        </div>
                        <div className="flex items-center justify-between border-t border-white/5 pt-1">
                          <span className="text-slate-400">Method</span>
                          <span className="font-mono font-semibold text-white">
                            POST
                          </span>
                        </div>
                        <div className="flex items-center justify-between border-t border-white/5 pt-1">
                          <span className="text-slate-400">Request Body</span>
                          <span className="font-mono font-semibold text-white">
                            JSON
                          </span>
                        </div>
                        <div className="flex items-center justify-between border-t border-white/5 pt-1">
                          <span className="text-slate-400">
                            Add new field (Text)
                          </span>
                          <span className="flex items-center gap-1.5">
                            <code className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-emerald-300">
                              text
                            </code>
                            <span className="text-slate-500">=</span>
                            <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-medium text-amber-200">
                              Combined Text
                            </span>
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="pl-5 text-[10px] text-slate-600">↓</div>

                    {/* Block 4: Show Notification */}
                    <div className="rounded-xl border border-violet-500/25 bg-[#121826] px-3 py-2.5">
                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        <span className="inline-flex h-5 w-5 items-center justify-center rounded-md bg-violet-500/20 text-[11px]">
                          🔔
                        </span>
                        <span className="font-medium text-white">
                          Show Notification
                        </span>
                        <span className="rounded-md bg-emerald-500/20 px-1.5 py-0.5 font-medium text-emerald-200">
                          Contents of URL
                        </span>
                      </div>
                      <p className="mt-1 text-[10px] text-slate-400">
                        Pops a clean banner like{" "}
                        <span className="text-emerald-300">
                          ✅ Logged Perceptle #147: D (52) • 52/100
                        </span>{" "}
                        and updates your Home Screen web app automatically.
                      </p>
                    </div>
                  </div>
                </details>
              </div>
            ) : (
              <div className="space-y-4">
                <p className="text-slate-300">
                  Prefer to preview each import in Safari before closing? Build
                  this 5-block Shortcut:
                </p>

                {/* Visual Apple Shortcuts Blueprint (Safari Mode) */}
                <div className="space-y-2 rounded-2xl border border-white/10 bg-[#090b10] p-3.5">
                  <div className="mb-1 flex flex-wrap items-center justify-between gap-1 text-[11px]">
                    <span className="font-semibold text-white">
                      Safari Preview Blueprint
                    </span>
                    <span className="rounded-full bg-white/8 px-2 py-0.5 text-[10px] text-slate-400">
                      Tap ⓘ at bottom → Show in Share Sheet
                    </span>
                  </div>

                  <div className="rounded-xl border border-sky-500/25 bg-[#121826] px-3 py-2.5">
                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      <span className="inline-flex h-5 w-5 items-center justify-center rounded-md bg-sky-500/20 text-[11px]">
                        📥
                      </span>
                      <span className="text-slate-300">Receive</span>
                      <span className="rounded-md bg-sky-500/20 px-1.5 py-0.5 font-medium text-sky-200">
                        Text, Rich Text, and URLs
                      </span>
                      <span className="text-slate-300">input from</span>
                      <span className="rounded-md bg-sky-500/20 px-1.5 py-0.5 font-medium text-sky-200">
                        Share Sheet
                      </span>
                    </div>
                  </div>

                  <div className="pl-5 text-[10px] text-slate-600">↓</div>

                  <div className="rounded-xl border border-amber-500/25 bg-[#121826] px-3 py-2.5">
                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      <span className="inline-flex h-5 w-5 items-center justify-center rounded-md bg-amber-500/20 text-[11px]">
                        📝
                      </span>
                      <span className="font-medium text-white">Combine</span>
                      <span className="rounded-md bg-sky-500/20 px-1.5 py-0.5 font-medium text-sky-200">
                        Shortcut Input
                      </span>
                      <span className="text-slate-300">with</span>
                      <span className="rounded-md bg-amber-500/20 px-1.5 py-0.5 font-medium text-amber-200">
                        New Lines
                      </span>
                    </div>
                  </div>

                  <div className="pl-5 text-[10px] text-slate-600">↓</div>

                  <div className="rounded-xl border border-indigo-500/25 bg-[#121826] px-3 py-2.5">
                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      <span className="inline-flex h-5 w-5 items-center justify-center rounded-md bg-indigo-500/20 text-[11px]">
                        🔗
                      </span>
                      <span className="font-medium text-white">URL</span>
                      <span className="rounded-md bg-indigo-500/20 px-1.5 py-0.5 font-medium text-indigo-200">
                        Encode
                      </span>
                      <span className="rounded-md bg-amber-500/20 px-1.5 py-0.5 font-medium text-amber-200">
                        Combined Text
                      </span>
                    </div>
                  </div>

                  <div className="pl-5 text-[10px] text-slate-600">↓</div>

                  <div className="rounded-xl border border-emerald-500/35 bg-[#121826] px-3 py-2.5">
                    <div className="flex flex-wrap items-center gap-1 text-xs">
                      <span className="mr-0.5 inline-flex h-5 w-5 items-center justify-center rounded-md bg-emerald-500/20 text-[11px]">
                        🌐
                      </span>
                      <span className="mr-1 font-medium text-white">URL</span>
                      <span className="inline-flex flex-wrap items-center rounded-md bg-[#090b10] px-2 py-1 font-mono text-[11px]">
                        <span className="text-emerald-300">
                          {safariTemplate}
                        </span>
                        <span className="rounded bg-indigo-500/30 px-1 py-0.5 font-sans text-[10px] font-semibold text-indigo-200">
                          URL Encoded Text
                        </span>
                      </span>
                    </div>
                    <p className="mt-1.5 text-[11px] font-medium text-amber-300">
                      ⚠️ Delete any auto-inserted space between{" "}
                      <code className="font-mono">text=</code> and the{" "}
                      <code className="font-mono">URL Encoded Text</code> pill!
                    </p>
                  </div>

                  <div className="pl-5 text-[10px] text-slate-600">↓</div>

                  <div className="rounded-xl border border-sky-500/25 bg-[#121826] px-3 py-2.5">
                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      <span className="inline-flex h-5 w-5 items-center justify-center rounded-md bg-sky-500/20 text-[11px]">
                        🧭
                      </span>
                      <span className="font-medium text-white">Open</span>
                      <span className="rounded-md bg-emerald-500/20 px-1.5 py-0.5 font-medium text-emerald-200">
                        URL
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-white/10 bg-[#090b10] px-3 py-2">
                  <code className="flex-1 truncate font-mono text-[11px] text-emerald-300">
                    {safariTemplate}
                  </code>
                  <button
                    type="button"
                    onClick={() => handleCopy("safari", safariTemplate)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-white/15"
                  >
                    {copiedKey === "safari" ? (
                      <>
                        <Check className="h-3 w-3 text-emerald-400" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        Copy URL Prefix
                      </>
                    )}
                  </button>
                </div>

                <div className="rounded-xl border border-sky-500/20 bg-sky-500/[0.06] px-3 py-2.5 text-[11px] leading-relaxed text-slate-300">
                  <strong className="text-sky-200">
                    Why does it open Safari?
                  </strong>{" "}
                  Apple iOS does not allow Shortcuts to launch Home Screen web
                  apps directly, so{" "}
                  <strong className="text-white">Open URLs</strong> always opens
                  Safari. Sign in once inside{" "}
                  <strong className="text-white">Safari</strong> too — scores
                  sync automatically to your Home Screen app.
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Live Test Buttons */}
      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-white/8 pt-4">
        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400">
          <Share2 className="h-3.5 w-3.5 text-emerald-400" />
          Test incoming share right now:
        </span>
        <Link
          href={testScoreHref}
          className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-xs font-medium text-emerald-200 transition hover:bg-emerald-500/20"
        >
          Simulate Score Share
          <ExternalLink className="h-3 w-3" />
        </Link>
        <Link
          href={testListdleHref}
          className="inline-flex items-center gap-1 rounded-lg border border-violet-500/30 bg-violet-500/10 px-2.5 py-1.5 text-xs font-medium text-violet-200 transition hover:bg-violet-500/20"
        >
          Simulate Listdle Link Share
          <ExternalLink className="h-3 w-3" />
        </Link>
      </div>
    </section>
  );
}
