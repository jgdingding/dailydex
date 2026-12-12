"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  Check,
  Clock,
  Cloud,
  Crown,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  Plus,
  ShieldCheck,
  UserMinus,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { useDailydex } from "@/lib/store/DailydexProvider";
import { formatShortDate } from "@/lib/utils/date";
import {
  gamesRepresentSameGame,
  getGameIdentityTokens,
  sanitizeHttpUrl,
} from "@/lib/utils/url";
import type { DailyEntry, GameDefinition, UserProfile } from "@/types/dailydex";

interface FriendsViewProps {
  selectedDate: string;
  onToast: (message: string) => void;
}

export function FriendsView({ selectedDate, onToast }: FriendsViewProps) {
  const {
    todayKey,
    isLiveSupabaseSession,
    currentUser,
    friends,
    incomingRequests,
    outgoingRequests,
    entries,
    allGames,
    gamesById,
    allDisplayGamesById,
    activeGameIds,
    spoilerShield,
    setSpoilerShield,
    setGameActive,
    addCustomGame,
    sendFriendRequestByHandle,
    acceptFriendRequest,
    removeFriend,
  } = useDailydex();

  const isToday = selectedDate === todayKey;
  const dateLabel = formatShortDate(selectedDate);
  const activeSet = useMemo(() => new Set(activeGameIds), [activeGameIds]);

  const [handleInput, setHandleInput] = useState("");
  const [sendingRequest, setSendingRequest] = useState(false);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [revealedKeys, setRevealedKeys] = useState<Record<string, boolean>>({});

  const circle: UserProfile[] = useMemo(
    () => [currentUser, ...friends],
    [currentUser, friends]
  );

  const circleIds = useMemo(() => new Set(circle.map((u) => u.id)), [circle]);

  const dayEntries = useMemo(
    () =>
      entries.filter((e) => e.date === selectedDate && circleIds.has(e.userId)),
    [entries, selectedDate, circleIds]
  );

  const myLoggedGameIdsToday = useMemo(
    () =>
      new Set(
        dayEntries
          .filter((e) => e.userId === currentUser.id)
          .map((e) => e.gameId)
      ),
    [dayEntries, currentUser.id]
  );

  // Daily leaderboard across circle
  const leaderboard = useMemo(() => {
    return circle
      .map((user) => {
        const userEntries = dayEntries.filter((e) => e.userId === user.id);
        const norms = userEntries
          .map((e) => e.normalizedScore)
          .filter((v): v is number => v !== null);
        const avgIndex =
          norms.length > 0
            ? Math.round(norms.reduce((a, b) => a + b, 0) / norms.length)
            : 0;
        return {
          user,
          count: userEntries.length,
          avgIndex,
          entries: userEntries,
        };
      })
      .sort((a, b) => b.count - a.count || b.avgIndex - a.avgIndex);
  }, [circle, dayEntries]);

  // Group entries by canonical game identity so two friends' independent custom copies
  // (e.g. "Pinpoint SF" & "pinpointsf" with different custom IDs) merge onto one Head-to-Head card!
  const gamesComparison = useMemo(() => {
    const distinctIds = Array.from(new Set(dayEntries.map((e) => e.gameId)));
    const parent = new Map<string, string>(distinctIds.map((id) => [id, id]));
    const find = (x: string): string => {
      let curr = x;
      while (parent.get(curr) !== curr) {
        curr = parent.get(curr)!;
      }
      return curr;
    };
    const union = (a: string, b: string) => {
      const ra = find(a);
      const rb = find(b);
      if (ra !== rb) parent.set(rb, ra);
    };

    // Map canonical URL/name tokens -> first seen gameId to link matching custom copies
    const tokenOwner = new Map<string, string>();
    for (const id of distinctIds) {
      const g = allDisplayGamesById[id];
      if (!g) continue;
      for (const tok of getGameIdentityTokens(g)) {
        const existing = tokenOwner.get(tok);
        if (existing) {
          const gExisting = allDisplayGamesById[existing];
          // Never merge two distinct built-in catalog games
          if (g.isCustom || gExisting?.isCustom) {
            union(existing, id);
          }
        } else {
          tokenOwner.set(tok, id);
        }
      }
    }

    const groups = new Map<string, { gameIds: Set<string>; entries: DailyEntry[] }>();
    for (const entry of dayEntries) {
      const root = find(entry.gameId);
      const bucket = groups.get(root);
      if (bucket) {
        bucket.gameIds.add(entry.gameId);
        bucket.entries.push(entry);
      } else {
        groups.set(root, {
          gameIds: new Set([entry.gameId]),
          entries: [entry],
        });
      }
    }

    return Array.from(groups.entries())
      .map(([groupKey, { gameIds, entries: list }]) => {
        const memberIds = Array.from(gameIds);
        // Prefer built-in game -> user's own custom game -> friend's custom game
        const builtInDef = memberIds
          .map((id) => allDisplayGamesById[id])
          .find((g) => g && !g.isCustom);
        const ownDef = memberIds
          .map((id) => gamesById[id])
          .find((g) => Boolean(g));
        const fallbackDef = memberIds
          .map((id) => allDisplayGamesById[id])
          .find((g) => Boolean(g));
        const game: GameDefinition | undefined =
          builtInDef ?? ownDef ?? fallbackDef;

        const sorted = [...list].sort((a, b) => {
          if (a.outcome === "lost" && b.outcome !== "lost") return 1;
          if (b.outcome === "lost" && a.outcome !== "lost") return -1;
          const aHasScore = a.scoreValue !== null;
          const bHasScore = b.scoreValue !== null;
          if (aHasScore && bHasScore) {
            const diff = game?.lowerIsBetter
              ? (a.scoreValue as number) - (b.scoreValue as number)
              : (b.scoreValue as number) - (a.scoreValue as number);
            if (diff !== 0) return diff;
          } else if (aHasScore !== bHasScore) {
            return aHasScore ? -1 : 1;
          }
          return (b.normalizedScore ?? 0) - (a.normalizedScore ?? 0);
        });

        // Award crown to ALL players tied for the best score (same metric parity)
        const winnerEntryIds = new Set<string>();
        if (sorted.length > 1 && sorted[0].outcome !== "lost") {
          const top = sorted[0];
          const topHasScore = top.scoreValue !== null;
          for (const entry of sorted) {
            if (entry.outcome === "lost") continue;
            const entryHasScore = entry.scoreValue !== null;
            if (topHasScore !== entryHasScore) continue;
            const tied = topHasScore
              ? entry.scoreValue === top.scoreValue
              : (entry.normalizedScore ?? 0) === (top.normalizedScore ?? 0);
            if (tied) winnerEntryIds.add(entry.id);
          }
        }

        const iPlayed = sorted.some((e) => e.userId === currentUser.id);

        return {
          groupKey,
          game,
          entries: sorted,
          winnerEntryIds,
          iPlayed,
        };
      })
      .sort((a, b) => b.entries.length - a.entries.length);
  }, [dayEntries, allDisplayGamesById, gamesById, currentUser.id]);

  const handleTrackFriendGame = (game: GameDefinition) => {
    const existingOwn = allGames.find((g) => gamesRepresentSameGame(g, game));
    if (existingOwn) {
      if (!activeSet.has(existingOwn.id)) {
        setGameActive(existingOwn.id, true);
        onToast(`Added ${existingOwn.name} to your daily rotation!`);
      } else {
        onToast(`${existingOwn.name} is already in your rotation!`);
      }
      return;
    }

    // Clone a personal independent copy of the friend's custom game so edits/deletes never break each other
    const cloned = addCustomGame({
      name: game.name,
      shortName: game.shortName,
      variant: game.variant,
      publisher: game.publisher,
      category: game.category,
      url: sanitizeHttpUrl(game.url),
      icon: game.icon,
      accentColor: game.accentColor,
      scoringKind: game.scoringKind,
      scoreUnit: game.scoreUnit,
      lowerIsBetter: game.lowerIsBetter,
      hasWinLoss: game.hasWinLoss,
      supportsPaste: game.supportsPaste,
      description: game.description,
    });
    onToast(`Added ${cloned.name} to your daily rotation!`);
  };

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!handleInput.trim() || sendingRequest) return;
    setSendingRequest(true);
    try {
      const res = await sendFriendRequestByHandle(handleInput);
      onToast(res.message);
      if (res.ok) setHandleInput("");
    } finally {
      setSendingRequest(false);
    }
  };

  const handleAcceptRequest = async (
    friendshipId: string,
    userId: string
  ) => {
    setBusyUserId(userId);
    try {
      const res = await acceptFriendRequest(friendshipId, userId);
      onToast(res.message);
    } finally {
      setBusyUserId(null);
    }
  };

  const handleRemoveOrDecline = async (userId: string, label?: string) => {
    setBusyUserId(userId);
    try {
      const res = await removeFriend(userId);
      onToast(label && res.ok ? label : res.message);
    } finally {
      setBusyUserId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Spoiler Shield */}
      <section className="flex flex-col justify-between gap-4 rounded-2xl border border-white/8 bg-[#111622] p-5 md:flex-row md:items-center">
        <div>
          <div className="flex items-center gap-2">
            <Users className="h-5 w-5 text-violet-400" />
            <h1 className="text-lg font-bold text-white">
              Friends Daily Board
            </h1>
            <span className="rounded-full bg-violet-500/15 px-2.5 py-0.5 text-xs font-medium text-violet-300">
              {friends.length} {friends.length === 1 ? "friend" : "friends"}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Compare scores head-to-head across every daily game played{" "}
            {isToday ? "today" : `on ${dateLabel}`}.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setSpoilerShield(!spoilerShield)}
          className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-medium transition ${
            spoilerShield
              ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-200"
              : "border-white/10 bg-white/5 text-slate-300 hover:bg-white/10"
          }`}
        >
          <ShieldCheck className="h-4 w-4" />
          Spoiler Shield: {spoilerShield ? "ON" : "OFF"}
        </button>
      </section>

      {/* Sign-in Prompt when in Local Mode */}
      {!isLiveSupabaseSession && (
        <section className="flex flex-col justify-between gap-3 rounded-2xl border border-violet-500/30 bg-violet-500/[0.08] p-4 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-violet-500/20 text-violet-300">
              <Cloud className="h-4.5 w-4.5" />
            </span>
            <div>
              <p className="text-xs font-semibold text-white">
                Sign in to connect with real friends
              </p>
              <p className="text-xs text-slate-300">
                Create a free sync account to add friends by @handle and compare daily scores.
              </p>
            </div>
          </div>
          <Link
            href="/login"
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-violet-500 px-4 py-2 text-xs font-semibold text-white transition hover:bg-violet-400"
          >
            Sign In to Sync
          </Link>
        </section>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Leaderboard + Add Friends */}
        <div className="space-y-4 lg:col-span-4">
          <div className="rounded-2xl border border-white/8 bg-[#111622] p-4">
            <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-400">
              {isToday ? "Today's Standings" : `Standings — ${dateLabel}`}
            </h2>
            <div className="space-y-2.5">
              {leaderboard.map((row, idx) => (
                <div
                  key={row.user.id}
                  className={`flex items-center justify-between rounded-xl border p-3 ${
                    row.user.isCurrentUser
                      ? "border-emerald-500/35 bg-emerald-500/[0.08]"
                      : "border-white/8 bg-white/[0.02]"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span className="w-4 font-mono text-xs text-slate-500">
                      {idx + 1}
                    </span>
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/8 text-lg">
                      {row.user.avatarEmoji}
                    </span>
                    <div>
                      <div className="flex items-center gap-1.5 text-sm font-semibold text-white">
                        {row.user.displayName}
                        {row.user.isCurrentUser && (
                          <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300">
                            You
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        @{row.user.username} • {row.count} played
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="text-right">
                      <div className="font-mono text-sm font-bold text-white">
                        {row.avgIndex || "—"}
                      </div>
                      <div className="text-[10px] text-slate-500">avg idx</div>
                    </div>
                    {!row.user.isCurrentUser && (
                      <button
                        type="button"
                        disabled={busyUserId === row.user.id}
                        onClick={() =>
                          void handleRemoveOrDecline(
                            row.user.id,
                            `Removed ${row.user.displayName}`
                          )
                        }
                        title="Remove friend"
                        aria-label={`Remove ${row.user.displayName}`}
                        className="rounded-lg p-1.5 text-slate-500 transition hover:bg-rose-500/15 hover:text-rose-300 disabled:opacity-50"
                      >
                        <UserMinus className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Add Friend Card + Pending Requests */}
          <div className="rounded-2xl border border-white/8 bg-[#111622] p-4">
            <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
              Add Friends
            </h2>
            <form onSubmit={handleAddSubmit} className="flex gap-2">
              <input
                type="text"
                value={handleInput}
                onChange={(e) => setHandleInput(e.target.value)}
                placeholder="@username"
                aria-label="Friend handle"
                className="flex-1 rounded-xl border border-white/10 bg-[#090b10] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-violet-500/60 focus:outline-none"
              />
              <button
                type="submit"
                disabled={sendingRequest || !handleInput.trim()}
                className="inline-flex items-center gap-1 rounded-xl bg-violet-500 px-3 py-2 text-xs font-semibold text-white transition hover:bg-violet-400 disabled:opacity-50"
              >
                {sendingRequest ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <UserPlus className="h-3.5 w-3.5" />
                )}
                Send
              </button>
            </form>

            {incomingRequests.length > 0 && (
              <div className="mt-4 space-y-2 border-t border-white/8 pt-3">
                <p className="text-[11px] font-medium text-emerald-300">
                  Incoming Requests ({incomingRequests.length})
                </p>
                {incomingRequests.map(({ friendship, user }) => (
                  <div
                    key={friendship.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/[0.06] px-3 py-2"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="text-lg">{user.avatarEmoji}</span>
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-white">
                          {user.displayName}
                        </div>
                        <div className="truncate text-[11px] text-slate-400">
                          @{user.username}
                        </div>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        disabled={busyUserId === user.id}
                        onClick={() =>
                          void handleAcceptRequest(friendship.id, user.id)
                        }
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-2.5 py-1 text-[11px] font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
                      >
                        <Check className="h-3 w-3" />
                        Accept
                      </button>
                      <button
                        type="button"
                        disabled={busyUserId === user.id}
                        onClick={() =>
                          void handleRemoveOrDecline(
                            user.id,
                            `Declined request from ${user.displayName}`
                          )
                        }
                        aria-label={`Decline ${user.displayName}`}
                        title="Decline request"
                        className="rounded-lg border border-white/10 bg-white/5 p-1 text-slate-400 transition hover:bg-rose-500/15 hover:text-rose-300 disabled:opacity-50"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {outgoingRequests.length > 0 && (
              <div className="mt-4 space-y-2 border-t border-white/8 pt-3">
                <p className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400">
                  <Clock className="h-3 w-3" />
                  Pending Sent ({outgoingRequests.length})
                </p>
                {outgoingRequests.map(({ friendship, user }) => (
                  <div
                    key={friendship.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-white/8 bg-white/[0.02] px-3 py-2"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="text-lg">{user.avatarEmoji}</span>
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-white">
                          {user.displayName}
                        </div>
                        <div className="truncate text-[11px] text-slate-400">
                          @{user.username}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={busyUserId === user.id}
                      onClick={() =>
                        void handleRemoveOrDecline(
                          user.id,
                          `Canceled request to ${user.displayName}`
                        )
                      }
                      className="shrink-0 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] font-medium text-slate-300 transition hover:bg-rose-500/15 hover:text-rose-200 disabled:opacity-50"
                    >
                      Cancel
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right: Head-to-Head Game Feed */}
        <div className="space-y-4 lg:col-span-8">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              {isToday ? "Head-to-Head Today" : `Head-to-Head — ${dateLabel}`} (
              {gamesComparison.length}{" "}
              {gamesComparison.length === 1 ? "game" : "games"})
            </h2>
            <span className="text-[11px] text-slate-500">
              👑 marks {isToday ? "today's" : "the"} best score per game
            </span>
          </div>

          {gamesComparison.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/12 bg-[#111622]/50 p-10 text-center text-sm text-slate-400">
              No scores logged by you or your friends for this date yet.
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {gamesComparison.map(
                ({ groupKey, game, entries: gEntries, winnerEntryIds, iPlayed }) => {
                  const ownMatch = game
                    ? allGames.find((g) => gamesRepresentSameGame(g, game))
                    : undefined;
                  const alreadyTracking = Boolean(
                    ownMatch && activeSet.has(ownMatch.id)
                  );
                  const safeHref = sanitizeHttpUrl(game?.url);

                  return (
                    <div
                      key={groupKey}
                      className="rounded-2xl border border-white/8 bg-[#111622] p-4"
                    >
                      <div className="mb-3 flex items-start justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="shrink-0 text-xl">
                            {game?.icon ?? "🎮"}
                          </span>
                          <div className="min-w-0">
                            <h3 className="truncate text-sm font-semibold text-white">
                              {game?.name ?? groupKey}
                            </h3>
                            <p className="text-[11px] text-slate-500">
                              {gEntries.length}{" "}
                              {gEntries.length === 1 ? "player" : "players"}{" "}
                              {isToday ? "today" : `on ${dateLabel}`}
                            </p>
                          </div>
                        </div>

                        <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
                          {safeHref && (
                            <a
                              href={safeHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              title={`Play ${game?.name ?? "game"}`}
                              className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-[10px] font-medium text-slate-300 transition hover:bg-white/10 hover:text-white"
                            >
                              Play
                              <ExternalLink className="h-2.5 w-2.5" />
                            </a>
                          )}
                          {game && !alreadyTracking && (
                            <button
                              type="button"
                              onClick={() => handleTrackFriendGame(game)}
                              title={`Add ${game.name} to your daily rotation`}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/15 px-2 py-1 text-[10px] font-semibold text-emerald-300 transition hover:bg-emerald-500/25"
                            >
                              <Plus className="h-2.5 w-2.5" />
                              Track
                            </button>
                          )}
                          {!iPlayed && (
                            <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-medium text-amber-300">
                              {isToday ? "Not played yet" : "Not played"}
                            </span>
                          )}
                        </div>
                      </div>

                    <div className="space-y-2.5">
                      {gEntries.map((entry) => {
                        const player = circle.find((u) => u.id === entry.userId);
                        const isWinner = winnerEntryIds.has(entry.id);
                        const hideGrid =
                          spoilerShield &&
                          !iPlayed &&
                          entry.userId !== currentUser.id &&
                          Boolean(entry.emojiGrid) &&
                          !revealedKeys[entry.id];

                        return (
                          <div
                            key={entry.id}
                            className={`rounded-xl border p-2.5 ${
                              entry.userId === currentUser.id
                                ? "border-emerald-500/30 bg-emerald-500/[0.06]"
                                : "border-white/6 bg-[#0b0f18]"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <span className="text-base">
                                  {player?.avatarEmoji ?? "👤"}
                                </span>
                                <span className="text-xs font-semibold text-white">
                                  {player?.displayName ?? "Player"}
                                </span>
                                {isWinner && (
                                  <Crown className="h-3.5 w-3.5 text-amber-400" />
                                )}
                              </div>
                              <span className="rounded-md bg-white/8 px-2 py-0.5 font-mono text-xs font-semibold text-emerald-300">
                                {entry.scoreDisplay}
                              </span>
                            </div>

                            {entry.emojiGrid && (
                              <div className="relative mt-2">
                                <pre
                                  className={`overflow-x-auto whitespace-pre-wrap rounded-lg bg-[#090b10] px-2.5 py-1.5 font-mono text-[11px] text-slate-300 transition ${
                                    hideGrid ? "select-none blur-sm" : ""
                                  }`}
                                >
                                  {entry.emojiGrid}
                                </pre>
                                {hideGrid && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setRevealedKeys((prev) => ({
                                        ...prev,
                                        [entry.id]: true,
                                      }))
                                    }
                                    className="absolute inset-0 flex items-center justify-center gap-1.5 rounded-lg bg-slate-950/60 text-[11px] font-medium text-slate-200 hover:bg-slate-950/45"
                                  >
                                    <Eye className="h-3.5 w-3.5" />
                                    Reveal grid
                                  </button>
                                )}
                                {!hideGrid &&
                                  spoilerShield &&
                                  !iPlayed &&
                                  entry.userId !== currentUser.id && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setRevealedKeys((prev) => ({
                                          ...prev,
                                          [entry.id]: false,
                                        }))
                                      }
                                      className="mt-1 inline-flex items-center gap-1 text-[10px] text-slate-500 hover:text-slate-300"
                                    >
                                      <EyeOff className="h-3 w-3" />
                                      Hide grid
                                    </button>
                                  )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
