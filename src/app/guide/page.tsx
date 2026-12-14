"use client";

import React from "react";
import Link from "next/link";
import {
  ArrowLeft,
  BookOpen,
  CalendarClock,
  ClipboardPaste,
  Grid2X2,
  LayoutGrid,
  RefreshCw,
  Share2,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Users,
} from "lucide-react";
import { MobileShareSetupCard } from "@/components/MobileShareSetupCard";

export default function GuidePage() {
  return (
    <div className="min-h-screen bg-[#090b10] text-slate-100">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 h-72 bg-[radial-gradient(ellipse_at_top,rgba(16,185,129,0.12),transparent_65%)]"
      />

      <main className="relative mx-auto max-w-4xl px-4 py-8 sm:px-6">
        {/* Top Navigation */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:bg-white/10"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Dailydex
          </Link>

          <nav
            aria-label="Guide sections"
            className="flex flex-wrap items-center gap-1.5 text-xs"
          >
            <a
              href="#quick-start"
              className="rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-slate-300 transition hover:bg-white/10 hover:text-white"
            >
              Quick Start
            </a>
            <a
              href="#shortcuts"
              className="rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-slate-300 transition hover:bg-white/10 hover:text-white"
            >
              Phone &amp; Shortcuts
            </a>
            <a
              href="#tips"
              className="rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-slate-300 transition hover:bg-white/10 hover:text-white"
            >
              Power Tips
            </a>
          </nav>
        </div>

        {/* Hero Banner */}
        <section className="rounded-2xl border border-white/10 bg-gradient-to-br from-[#141c2c] to-[#0f1420] p-6">
          <div className="flex items-start gap-3.5">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-400 to-teal-600 text-slate-950 shadow-lg shadow-emerald-500/20">
              <Grid2X2 className="h-5.5 w-5.5 stroke-[2.4]" />
            </span>
            <div>
              <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                <BookOpen className="h-3 w-3" />
                Guide &amp; Shortcuts
              </div>
              <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-white">
                How to Get the Most Out of Dailydex
              </h1>
              <p className="mt-1.5 max-w-2xl text-xs leading-relaxed text-slate-300 sm:text-sm">
                Dailydex keeps every daily game you play in one hub—paste any
                game&apos;s share text or send it straight from your phone&apos;s
                Share Sheet, track streaks and head-to-head scores with friends,
                and copy one clean recap message when you&apos;re done.
              </p>
            </div>
          </div>
        </section>

        {/* Quick Start: 3 Steps */}
        <section id="quick-start" className="mt-8 scroll-mt-8">
          <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-400">
            Quick Start — 3 Steps
          </h2>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-white/8 bg-[#111622] p-4">
              <div className="mb-3 flex items-center justify-between">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-300">
                  <LayoutGrid className="h-4.5 w-4.5" />
                </span>
                <span className="font-mono text-[11px] font-bold text-slate-500">
                  01
                </span>
              </div>
              <h3 className="text-sm font-bold text-white">
                Pick Your Daily Rotation
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                Open the <strong className="text-slate-200">Catalog</strong> tab
                to toggle on games you play—NYT, LinkedIn, MapTap, Pinpoint SF,
                FactMap, Routle, Krillion, Redactle, and more—or paste any{" "}
                <strong className="text-slate-200">Listdle</strong> link to
                import a new game in one click.
              </p>
            </div>

            <div className="rounded-2xl border border-white/8 bg-[#111622] p-4">
              <div className="mb-3 flex items-center justify-between">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500/15 text-sky-300">
                  <ClipboardPaste className="h-4.5 w-4.5" />
                </span>
                <span className="font-mono text-[11px] font-bold text-slate-500">
                  02
                </span>
              </div>
              <h3 className="text-sm font-bold text-white">
                Log Scores Effortlessly
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                Copy any game&apos;s Share text and hit{" "}
                <strong className="text-slate-200">Paste Result</strong> (or{" "}
                <kbd className="rounded bg-white/10 px-1 py-0.5 font-mono text-[10px] text-slate-200">
                  ⌘K
                </kbd>
                ). On your phone, install the{" "}
                <a
                  href="#shortcuts"
                  className="font-medium text-emerald-300 underline decoration-emerald-500/40 underline-offset-2 hover:text-emerald-200"
                >
                  Share Sheet shortcut below
                </a>{" "}
                to log without ever leaving your game.
              </p>
            </div>

            <div className="rounded-2xl border border-white/8 bg-[#111622] p-4">
              <div className="mb-3 flex items-center justify-between">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-500/15 text-violet-300">
                  <Share2 className="h-4.5 w-4.5" />
                </span>
                <span className="font-mono text-[11px] font-bold text-slate-500">
                  03
                </span>
              </div>
              <h3 className="text-sm font-bold text-white">
                Compare &amp; Copy One Recap
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                Search for friends by name or handle in{" "}
                <strong className="text-slate-200">Friends</strong> to compare
                scores head-to-head. When you finish your lineup, tap{" "}
                <strong className="text-slate-200">Copy Recap</strong> to paste
                every score into your group chat in a single message.
              </p>
            </div>
          </div>
        </section>

        {/* Phone Web App (PWA) & Shortcut Setup */}
        <div id="shortcuts" className="scroll-mt-8">
          <MobileShareSetupCard />
        </div>

        {/* Power Tips */}
        <section id="tips" className="mt-8 scroll-mt-8">
          <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-400">
            Power Tips &amp; Hidden Tricks
          </h2>
          <div className="grid gap-3.5 sm:grid-cols-2">
            <div className="flex gap-3 rounded-2xl border border-white/8 bg-[#111622] p-4">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-300">
                <CalendarClock className="h-4 w-4" />
              </span>
              <div>
                <h3 className="text-xs font-bold text-white">
                  Smart Backfilling &amp; Moving Dates
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-400">
                  Pasting a result from an earlier day automatically detects the
                  calendar date—or infers it from puzzle numbers (Wordle,
                  Perceptle, Krillion, Redactle, More/Less). Landed on the wrong
                  day? Tap <strong className="text-slate-200">Edit</strong> on
                  any entry to move it to the right date in one tap.
                </p>
              </div>
            </div>

            <div className="flex gap-3 rounded-2xl border border-white/8 bg-[#111622] p-4">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-300">
                <Sparkles className="h-4 w-4" />
              </span>
              <div>
                <h3 className="text-xs font-bold text-white">
                  Universal Auto-Parser for Any Game
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-400">
                  Play a niche daily game that isn&apos;t in the catalog yet?
                  Just paste its share text! Dailydex extracts the game name,
                  link, icon, and score automatically and creates a custom entry
                  you can edit anytime in{" "}
                  <strong className="text-slate-200">Catalog</strong>.
                </p>
              </div>
            </div>

            <div className="flex gap-3 rounded-2xl border border-white/8 bg-[#111622] p-4">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-violet-500/15 text-violet-300">
                <ShieldCheck className="h-4 w-4" />
              </span>
              <div>
                <h3 className="text-xs font-bold text-white">
                  Opt-In Spoiler Shield
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-400">
                  Grids are visible by default so browsing friends&apos; scores
                  is effortless. Want to hide unplayed emoji grids (like Wordle
                  starting-word patterns) until you finish? Toggle{" "}
                  <strong className="text-slate-200">Spoiler Shield</strong> ON
                  in the Friends tab.
                </p>
              </div>
            </div>

            <div className="flex gap-3 rounded-2xl border border-white/8 bg-[#111622] p-4">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-500/15 text-sky-300">
                <RefreshCw className="h-4 w-4" />
              </span>
              <div>
                <h3 className="text-xs font-bold text-white">
                  Automatic Sync Across Devices
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-400">
                  Sign in with Google or a username &amp; password so scores
                  from your phone&apos;s Share Sheet appear automatically in the
                  web app. Dailydex refreshes in the background whenever you
                  return to the app or switch tabs—plus there&apos;s a quick
                  sync button next to the date bar whenever you want an instant
                  pull.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Bottom CTA */}
        <div className="mt-8 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/8 bg-[#111622] px-5 py-4 text-xs text-slate-400">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-violet-400" />
            <span>
              Want to update your handle, display name, or avatar emoji?
            </span>
          </div>
          <Link
            href="/me"
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.05] px-3.5 py-2 font-semibold text-white transition hover:bg-white/10"
          >
            <Smartphone className="h-3.5 w-3.5 text-emerald-400" />
            Go to Profile &amp; Settings
          </Link>
        </div>
      </main>
    </div>
  );
}
