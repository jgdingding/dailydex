"use client";

import React, { useMemo } from "react";
import { Award, BarChart3, Calendar, Flame, TrendingUp } from "lucide-react";
import { useDailydex } from "@/lib/store/DailydexProvider";
import {
  computeActivityHeatmap,
  computeGameStats,
  computeOverallStreak,
} from "@/lib/analytics/stats";
import { formatShortDate } from "@/lib/utils/date";
import { formatSeconds } from "@/lib/parsers";
import type { DailyEntry } from "@/types/dailydex";

function Sparkline({
  entries,
  accentColor,
}: {
  entries: DailyEntry[];
  accentColor: string;
}) {
  const points = entries
    .map((e) => e.normalizedScore)
    .filter((v): v is number => v !== null);

  if (points.length < 2) {
    return (
      <div className="flex h-12 items-center justify-center rounded-lg bg-[#090b10] text-[11px] text-slate-600">
        Play 2+ days for trend
      </div>
    );
  }

  const width = 220;
  const height = 46;
  const pad = 5;
  const minVal = Math.min(...points, 20);
  const maxVal = Math.max(...points, 100);
  const span = Math.max(10, maxVal - minVal);

  const coords = points.map((val, i) => {
    const x = pad + (i / (points.length - 1)) * (width - pad * 2);
    const y =
      height - pad - ((val - minVal) / span) * (height - pad * 2);
    return { x, y, val };
  });

  const polyline = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");
  const area = `${pad},${height - pad} ${polyline} ${width - pad},${height - pad}`;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-12 w-full overflow-visible rounded-lg bg-[#090b10] px-1"
    >
      <polygon points={area} fill={accentColor} fillOpacity="0.14" />
      <polyline
        fill="none"
        stroke={accentColor}
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={polyline}
      />
      {coords.map((c, idx) => (
        <circle
          key={idx}
          cx={c.x}
          cy={c.y}
          r={idx === coords.length - 1 ? 3.2 : 1.8}
          fill={idx === coords.length - 1 ? "#ffffff" : accentColor}
        />
      ))}
    </svg>
  );
}

export function StatsView() {
  const { myEntries, allGames, todayKey } = useDailydex();

  const overallStreak = useMemo(
    () => computeOverallStreak(myEntries, todayKey),
    [myEntries, todayKey]
  );

  const heatmap = useMemo(
    () => computeActivityHeatmap(myEntries, todayKey, 42),
    [myEntries, todayKey]
  );

  const avgPerformance = useMemo(() => {
    const vals = myEntries
      .map((e) => e.normalizedScore)
      .filter((v): v is number => v !== null);
    if (vals.length === 0) return 0;
    return Math.round(vals.reduce((a, b) => a + b, 0) / vals.length);
  }, [myEntries]);

  const activeDaysCount = useMemo(
    () => new Set(myEntries.map((e) => e.date)).size,
    [myEntries]
  );

  const gameStatsList = useMemo(() => {
    return allGames
      .map((game) => ({
        game,
        stats: computeGameStats(myEntries, game, todayKey),
      }))
      .filter((item) => item.stats.plays > 0)
      .sort((a, b) => b.stats.plays - a.stats.plays);
  }, [allGames, myEntries, todayKey]);

  const intensityClass = (count: number) => {
    if (count === 0) return "bg-white/[0.04] border-white/[0.05]";
    if (count <= 2) return "bg-emerald-900/70 border-emerald-700/40";
    if (count <= 4) return "bg-emerald-600/75 border-emerald-500/40";
    if (count <= 6) return "bg-emerald-500 border-emerald-400/50";
    return "bg-emerald-400 border-emerald-300";
  };

  return (
    <div className="space-y-6">
      {/* Page Heading */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-bold text-white">
            Long-Term Stats &amp; Trends
          </h1>
          <p className="text-xs text-slate-400">
            Track your streaks, daily consistency, and performance over time.
          </p>
        </div>
      </div>

      {/* KPI Summary Cards */}
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            label: "Total Games Logged",
            value: String(myEntries.length),
            sub: `across ${activeDaysCount} active days`,
            icon: BarChart3,
            accent: "text-emerald-400 bg-emerald-500/15",
          },
          {
            label: "Current Streak",
            value: `${overallStreak.current}d`,
            sub: `Best streak: ${overallStreak.best} days`,
            icon: Flame,
            accent: "text-amber-400 bg-amber-500/15",
          },
          {
            label: "Overall Avg Index",
            value: `${avgPerformance}/100`,
            sub: "Normalized across all games",
            icon: TrendingUp,
            accent: "text-violet-400 bg-violet-500/15",
          },
          {
            label: "Games Tracked",
            value: String(gameStatsList.length),
            sub: "With recorded history",
            icon: Award,
            accent: "text-sky-400 bg-sky-500/15",
          },
        ].map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div
              key={kpi.label}
              className="rounded-2xl border border-white/8 bg-[#111622] p-4"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-400">
                  {kpi.label}
                </span>
                <span className={`rounded-lg p-1.5 ${kpi.accent}`}>
                  <Icon className="h-4 w-4" />
                </span>
              </div>
              <div className="mt-2 font-mono text-2xl font-bold text-white">
                {kpi.value}
              </div>
              <p className="mt-0.5 text-[11px] text-slate-500">{kpi.sub}</p>
            </div>
          );
        })}
      </section>

      {/* 6-Week Activity Heatmap */}
      <section className="rounded-2xl border border-white/8 bg-[#111622] p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Calendar className="h-4 w-4 text-emerald-400" />
            <h2 className="text-sm font-semibold text-white">
              6-Week Daily Activity Heatmap
            </h2>
          </div>
          <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
            <span>Less</span>
            {[0, 2, 4, 6, 8].map((n) => (
              <span
                key={n}
                className={`h-3 w-3 rounded-[3px] border ${intensityClass(n)}`}
              />
            ))}
            <span>More</span>
          </div>
        </div>

        <div className="grid grid-cols-7 gap-2 sm:grid-cols-14">
          {heatmap.map((day, idx) => {
            const monthLabel =
              idx === 0 || day.date.endsWith("-01")
                ? formatShortDate(day.date).split(" ")[0]
                : null;
            return (
              <div
                key={day.date}
                title={`${formatShortDate(day.date)}: ${day.count} games${
                  day.avgNormalized !== null
                    ? ` • Avg ${day.avgNormalized}/100`
                    : ""
                }`}
                className={`group relative flex h-11 flex-col items-center justify-center rounded-lg border transition hover:scale-105 ${intensityClass(
                  day.count
                )}`}
              >
                {monthLabel && (
                  <span className="absolute -top-2 left-1 rounded bg-[#090b10] px-1 text-[8px] font-semibold uppercase tracking-wide text-emerald-300">
                    {monthLabel}
                  </span>
                )}
                <span className="font-mono text-[10px] font-semibold text-white/90">
                  {day.count > 0 ? day.count : ""}
                </span>
                <span className="text-[9px] text-white/55">
                  {day.date.slice(8)}
                </span>
              </div>
            );
          })}
        </div>
      </section>

      {/* Per-Game Long-Term Performance */}
      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-1.5">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-300">
            Per-Game Performance &amp; Trends
          </h2>
          <span className="shrink-0 text-xs text-slate-500">
            Last 14 sessions per game
          </span>
        </div>

        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {gameStatsList.map(({ game, stats }) => (
            <div
              key={game.id}
              className="rounded-2xl border border-white/8 bg-[#111622] p-4"
            >
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/[0.06] text-xl">
                    {game.icon}
                  </span>
                  <div>
                    <h3 className="text-sm font-semibold text-white">
                      {game.name}
                    </h3>
                    <p className="text-[11px] text-slate-400">
                      {stats.plays} {stats.plays === 1 ? "play" : "plays"}
                      {game.hasWinLoss ? ` • ${stats.winRate}% win rate` : " • Score tracked"}
                    </p>
                  </div>
                </div>
                <span className="rounded-full bg-white/[0.06] px-2 py-0.5 font-mono text-xs text-amber-300">
                  🔥 {stats.currentStreak}d
                </span>
              </div>

              <Sparkline
                entries={stats.recentEntries}
                accentColor={game.accentColor}
              />

              {game.id === "nyt-spelling-bee" && stats.rankBreakdown ? (
                <>
                  <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-xl bg-[#090b10] px-2 py-2">
                      <div className="font-mono text-xs font-bold text-amber-300">
                        🐝 {stats.rankBreakdown.geniusCount}
                      </div>
                      <div className="text-[10px] text-slate-500">Genius</div>
                    </div>
                    <div className="rounded-xl bg-[#090b10] px-2 py-2">
                      <div className="font-mono text-xs font-bold text-emerald-300">
                        👑 {stats.rankBreakdown.queenBeeCount}
                      </div>
                      <div className="text-[10px] text-slate-500">Queen Bee</div>
                    </div>
                    <div className="rounded-xl bg-[#090b10] px-2 py-2">
                      <div className="truncate font-mono text-xs font-bold text-violet-300">
                        {stats.rankBreakdown.bestRank ?? "—"}
                      </div>
                      <div className="text-[10px] text-slate-500">Best Rank</div>
                    </div>
                  </div>
                  {Object.keys(stats.rankBreakdown.counts).some(
                    (r) =>
                      r.toLowerCase() !== "genius" &&
                      r.toLowerCase() !== "queen bee"
                  ) && (
                    <div className="mt-2.5 flex flex-wrap gap-1.5 pb-0.5">
                      {Object.entries(stats.rankBreakdown.counts)
                        .filter(
                          ([r]) =>
                            r.toLowerCase() !== "genius" &&
                            r.toLowerCase() !== "queen bee"
                        )
                        .map(([rank, count]) => (
                          <span
                            key={rank}
                            className="rounded-md bg-white/[0.04] px-2 py-0.5 text-[10px] text-slate-400"
                          >
                            {rank}: <strong className="text-slate-200">{count}</strong>
                          </span>
                        ))}
                    </div>
                  )}
                </>
              ) : game.scoringKind === "rank" && stats.rankBreakdown ? (
                <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-xl bg-[#090b10] px-2 py-2">
                    <div className="truncate font-mono text-xs font-bold text-emerald-300">
                      {stats.rankBreakdown.bestRank ?? "—"}
                    </div>
                    <div className="text-[10px] text-slate-500">Best Rank</div>
                  </div>
                  <div className="rounded-xl bg-[#090b10] px-2 py-2">
                    <div className="font-mono text-xs font-bold text-white">
                      {stats.plays}
                    </div>
                    <div className="text-[10px] text-slate-500">Logged</div>
                  </div>
                  <div className="rounded-xl bg-[#090b10] px-2 py-2">
                    <div className="font-mono text-xs font-bold text-violet-300">
                      {stats.averageNormalized !== null
                        ? `${stats.averageNormalized}`
                        : "—"}
                    </div>
                    <div className="text-[10px] text-slate-500">Avg Index</div>
                  </div>
                </div>
              ) : (
                <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-xl bg-[#090b10] px-2 py-2">
                    <div className="font-mono text-xs font-bold text-white">
                      {stats.averageScore !== null
                        ? game.scoringKind === "time"
                          ? formatSeconds(Math.round(stats.averageScore))
                          : stats.averageScore
                        : "—"}
                    </div>
                    <div className="text-[10px] text-slate-500">
                      {game.scoringKind === "time"
                        ? "Avg time"
                        : `Avg (${game.scoreUnit})`}
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#090b10] px-2 py-2">
                    <div className="font-mono text-xs font-bold text-emerald-300">
                      {stats.bestScore !== null
                        ? game.scoringKind === "time"
                          ? formatSeconds(Math.round(stats.bestScore))
                          : stats.bestScore
                        : "—"}
                    </div>
                    <div className="text-[10px] text-slate-500">
                      {game.scoringKind === "time"
                        ? "Best (fast)"
                        : `Best ${game.lowerIsBetter ? "(low)" : "(high)"}`}
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#090b10] px-2 py-2">
                    <div className="font-mono text-xs font-bold text-violet-300">
                      {stats.averageNormalized !== null
                        ? `${stats.averageNormalized}`
                        : "—"}
                    </div>
                    <div className="text-[10px] text-slate-500">Avg Index</div>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
