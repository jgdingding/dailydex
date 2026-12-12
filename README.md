# Dailydex

Your personal hub for tracking daily puzzle & trivia games—smart-paste results from any game, skip days or manage your rotation, track long-term streaks, compare scores with friends, and copy one unified daily recap in a single click.

## Tech Stack

- **Next.js 15 (App Router + TypeScript)**
- **Tailwind CSS v4**
- **Supabase (Postgres + Auth + RLS)** — complete schema, auto-profile trigger, system game seeds, remote repository (`src/lib/supabase/repository.ts`), and `/auth/callback` route included
- **Automatic Local Fallback** — works out of the box with `localStorage` until `.env.local` Supabase keys are added

## Features

- **Universal Smart Paste Parser** (`src/lib/parsers/index.ts`):
  - Specialized built-in parsers for **Routle — SF Muni**, **Routle — NYC Subway**, **MapTap**, **Perceptle**, **DailyOrbs** (6-orb win rule + bonus tracking), **More/Less**, **Krillion**, **Minute Cryptic**, **Redactle**, **Travle**, **NYT Games**, and **LinkedIn Games**.
  - **Universal heuristic parser** auto-discovers unseen formats (like **Seedle**, **Framed**, etc.), extracts icon/name/URL/date/grade/score/secondary stats, and matches repeat pastes automatically.
- **Today Hub**: Completion ring (skip-aware), inline Smart Paste, **Still To Play** cards with 1-click **Skip for Day** & **Stop Tracking** (both with Undo toasts and a Skipped restore tray), Quick Log, and inline **Edit Entry** on logged cards.
- **One-Click Daily Recap**: Copy all of today's results in **Compact**, **Full Grids**, or **Spoiler-Safe** format.
- **Friends Daily Board**: Head-to-head daily comparisons with shared `👑` crowns on ties, `@handle` friend connections, and a **Spoiler Shield** for unplayed games.
- **Long-Term Stats & Catalog**: 6-week activity heatmap with month markers, streaks, per-game SVG trend sparklines, instant catalog search, and custom game management.
- **Accounts & Auth**: `/me` profile & settings page, `/login` with Email/Password, Magic Link, and Google OAuth.

## Running Locally

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Connecting Supabase (Production Cloud Sync)

1. Create a Supabase project. Database migrations live in [`supabase/migrations/`](supabase/migrations/) and are applied automatically during `npm run build` via [`scripts/migrate.mjs`](scripts/migrate.mjs) whenever `DATABASE_URL` is set.
   - In **Vercel → Settings → Environment Variables**, add `DATABASE_URL` using your Supabase **Session pooler** URI (**Supabase Dashboard → Connect → Session pooler**, port `5432`, replacing `[YOUR-PASSWORD]`).
   - Locally (when `DATABASE_URL` isn't set), `scripts/migrate.mjs` skips cleanly.
2. In Supabase Auth → URL Configuration, add `http://localhost:3000/auth/callback` (and your Vercel domain `/auth/callback`) to **Redirect URLs**.
3. Copy `.env.example` to `.env.local` and set:
   ```env
   NEXT_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-public-key
   ```
4. Restart `npm run dev` — Dailydex automatically switches to live Supabase Auth & Postgres cloud sync.

## Tests & Verification

```bash
npm test
npm run typecheck
npm run build
```
