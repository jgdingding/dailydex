"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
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
  Lock,
  Plus,
  Search,
  ShieldCheck,
  UserMinus,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { useDailydex } from "@/lib/store/DailydexProvider";
import { rankHeadToHeadEntries } from "@/lib/analytics/stats";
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
    refreshCloudData,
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
    searchUsers,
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
  const [searchResults, setSearchResults] = useState<UserProfile[]>([]);
  const [searchingUsers, setSearchingUsers] = useState(false);
  const searchSeqRef = useRef(0);

  // Silently fetch fresh friend scores & requests whenever the user opens the Friends tab
  useEffect(() => {
    if (!isLiveSupabaseSession) return;
    void refreshCloudData();
  }, [isLiveSupabaseSession, refreshCloudData]);

  // Debounced live user search preview for Add Friends
  useEffect(() => {
    const cleaned = handleInput.trim().replace(/^@+/, "");
    if (!isLiveSupabaseSession || !cleaned) {
      searchSeqRef.current += 1;
      setSearchResults([]);
      setSearchingUsers(false);
      return;
    }

    const seq = ++searchSeqRef.current;
    setSearchingUsers(true);
    const timer = window.setTimeout(async () => {
      const { profiles } = await searchUsers(cleaned);
      if (searchSeqRef.current !== seq) return;
      setSearchResults(profiles);
      setSearchingUsers(false);
    }, 200);

    return () => window.clearTimeout(timer);
  }, [handleInput, isLiveSupabaseSession, searchUsers]);

  const friendIdSet = useMemo(
    () => new Set(friends.map((f) => f.id)),
    [friends]
  );
  const incomingByUserId = useMemo(
    () => new Map(incomingRequests.map((r) => [r.user.id, r])),
    [incomingRequests]
  );
  const outgoingIdSet = useMemo(
    () => new Set(outgoingRequests.map((r) => r.user.id)),
    [outgoingRequests]
  );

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

        const { sorted, winnerEntryIds } = rankHeadToHeadEntries(list, game);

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
      if (res.ok) {
        setHandleInput("");
        setSearchResults([]);
      }
    } finally {
      setSendingRequest(false);
    }
  };

  const handleQuickAddUser = async (user: UserProfile) => {
    setBusyUserId(user.id);
    try {
      const res = await sendFriendRequestByHandle(user.username);
      onToast(res.message);
      if (res.ok) {
        setHandleInput("");
        setSearchResults([]);
      }
    } finally {
      setBusyUserId(null);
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
          title="When ON, hides friends' emoji grids (including Wordle) until you play or tap to reveal"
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

          {/* Add Friend Card + Live Search Preview + Pending Requests */}
          <div className="rounded-2xl border border-white/8 bg-[#111622] p-4">
            <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
              Add Friends
            </h2>
            <form onSubmit={handleAddSubmit} className="flex gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                <input
                  type="text"
                  value={handleInput}
                  onChange={(e) => setHandleInput(e.target.value)}
                  placeholder="Search by name or @handle"
                  aria-label="Search friends by name or handle"
                  className="w-full rounded-xl border border-white/10 bg-[#090b10] py-2 pl-8 pr-7 text-xs text-white placeholder:text-slate-500 focus:border-violet-500/60 focus:outline-none"
                />
                {handleInput && (
                  <button
                    type="button"
                    onClick={() => {
                      setHandleInput("");
                      setSearchResults([]);
                    }}
                    aria-label="Clear search"
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-500 hover:text-slate-200"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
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

            {/* Live Search Preview Matches */}
            {isLiveSupabaseSession && handleInput.trim().replace(/^@+/, "") !== "" && (
              <div className="mt-2.5 space-y-1.5 rounded-xl border border-white/8 bg-[#090b10] p-2">
                {searchingUsers ? (
                  <div className="flex items-center gap-2 px-2 py-1.5 text-[11px] text-slate-400">
                    <Loader2 className="h-3 w-3 animate-spin" />
                    Searching players…
                  </div>
                ) : searchResults.length === 0 ? (
                  <p className="px-2 py-1.5 text-[11px] text-slate-500">
                    No players found matching &ldquo;
                    {handleInput.trim().replace(/^@+/, "")}&rdquo;.
                  </p>
                ) : (
                  searchResults.map((candidate) => {
                    const isAlreadyFriend = friendIdSet.has(candidate.id);
                    const isOutgoing = outgoingIdSet.has(candidate.id);
                    const incoming = incomingByUserId.get(candidate.id);
                    const isBusy = busyUserId === candidate.id;

                    return (
                      <div
                        key={candidate.id}
                        className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 transition hover:bg-white/[0.04]"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/8 text-sm">
                            {candidate.avatarEmoji}
                          </span>
                          <div className="min-w-0">
                            <div className="truncate text-xs font-semibold text-white">
                              {candidate.displayName}
                            </div>
                            <div className="truncate font-mono text-[11px] text-slate-400">
                              @{candidate.username}
                            </div>
                          </div>
                        </div>

                        {isAlreadyFriend ? (
                          <span className="shrink-0 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                            Friends
                          </span>
                        ) : isOutgoing ? (
                          <span className="shrink-0 rounded-full bg-white/8 px-2 py-0.5 text-[10px] font-medium text-slate-400">
                            Pending
                          </span>
                        ) : incoming ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void handleAcceptRequest(
                                incoming.friendship.id,
                                candidate.id
                              )
                            }
                            className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-500 px-2.5 py-1 text-[11px] font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
                          >
                            <Check className="h-3 w-3" />
                            Accept
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleQuickAddUser(candidate)}
                            className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-violet-500/20 px-2.5 py-1 text-[11px] font-semibold text-violet-200 transition hover:bg-violet-500/35 disabled:opacity-50"
                          >
                            {isBusy ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <UserPlus className="h-3 w-3" />
                            )}
                            Add
                          </button>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            )}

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
                              {game?.scoringKind === "time"
                                ? " • fastest wins"
                                : ""}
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
                                {hideGrid ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setRevealedKeys((prev) => ({
                                        ...prev,
                                        [entry.id]: true,
                                      }))
                                    }
                                    className="flex w-full items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#0d1220] px-3 py-2.5 text-left text-[11px] font-medium text-slate-300 transition hover:border-emerald-500/35 hover:bg-[#12192b] hover:text-white"
                                  >
                                    <span className="inline-flex items-center gap-1.5">
                                      <Lock className="h-3.5 w-3.5 text-emerald-400" />
                                      <span>Grid redacted until you play</span>
                                    </span>
                                    <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-white/8 px-2 py-0.5 text-[10px] text-slate-200">
                                      <Eye className="h-3 w-3" />
                                      Reveal
                                    </span>
                                  </button>
                                ) : (
                                  <>
                                    <pre className="overflow-x-auto whitespace-pre-wrap rounded-lg bg-[#090b10] px-2.5 py-1.5 font-mono text-[11px] text-slate-300">
                                      {entry.emojiGrid}
                                    </pre>
                                    {spoilerShield &&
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
                                  </>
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
