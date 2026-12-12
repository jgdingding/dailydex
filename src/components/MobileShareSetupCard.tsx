"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Share2,
  Smartphone,
} from "lucide-react";
import { toLocalDateKey } from "@/lib/utils/date";

type PlatformTab = "android" | "ios";

function buildTestScoreSample(dateKey: string): string {
  const [y, m, d] = dateKey.split("-");
  const usDate = y && m && d ? `${m}/${d}/${y}` : dateKey;
  return `Routle - New York Subway\n${usDate}\n🟥 🟩 ⬛ ⬛ ⬛\n\nhttps://www.routle.city/mta`;
}

export function MobileShareSetupCard() {
  const [platform, setPlatform] = useState<PlatformTab>("ios");
  const [isStandalone, setIsStandalone] = useState(false);
  const [canInstallPrompt, setCanInstallPrompt] = useState(false);
  const [origin, setOrigin] = useState("https://your-dailydex-domain.vercel.app");
  const [copiedUrl, setCopiedUrl] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;

    setOrigin(window.location.origin);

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

  const shortcutTemplate = `${origin}/share?text=`;

  const handleCopyTemplate = async () => {
    try {
      await navigator.clipboard.writeText(shortcutTemplate);
      setCopiedUrl(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      // ignore
    }
  };

  const testScoreHref = useMemo(
    () => `/share?text=${encodeURIComponent(buildTestScoreSample(toLocalDateKey()))}`,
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
          <div className="space-y-3 rounded-xl border border-white/8 bg-[#0b0f18] p-4 text-xs leading-relaxed text-slate-300">
            <p className="text-slate-400">
              First add Dailydex to your Home Screen via Safari{" "}
              <strong className="text-slate-200">Share → Add to Home Screen</strong>.
              Because iOS Safari doesn&apos;t support Web Share Target for PWAs yet,
              this 20-second Apple Shortcut adds{" "}
              <strong className="text-white">&ldquo;Log to Dailydex&rdquo;</strong>{" "}
              directly into your iPhone Share Sheet:
            </p>
            <ol className="list-decimal space-y-1.5 pl-4 text-slate-300">
              <li>
                Open the <strong className="text-white">Shortcuts</strong> app →
                tap <strong className="text-white">+</strong> → enable{" "}
                <strong className="text-white">Show in Share Sheet</strong>{" "}
                (accept Text &amp; URLs).
              </li>
              <li>
                Add action <strong className="text-white">URL Encode</strong>{" "}
                with <code className="font-mono text-emerald-300">Shortcut Input</code>.
              </li>
              <li>
                Add action <strong className="text-white">Open URLs</strong> set
                to your prefix below followed by{" "}
                <code className="font-mono text-emerald-300">URL Encoded Text</code>:
              </li>
            </ol>

            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-white/10 bg-[#090b10] px-3 py-2">
              <code className="flex-1 truncate font-mono text-[11px] text-emerald-300">
                {shortcutTemplate}[URL Encoded Text]
              </code>
              <button
                type="button"
                onClick={handleCopyTemplate}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-white/15"
              >
                {copiedUrl ? (
                  <>
                    <Check className="h-3 w-3 text-emerald-400" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" />
                    Copy Prefix
                  </>
                )}
              </button>
            </div>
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
