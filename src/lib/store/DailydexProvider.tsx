"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type {
  DailyEntry,
  Friendship,
  GameDefinition,
  SkippedGame,
  UserProfile,
} from "@/types/dailydex";
import { BUILT_IN_GAMES, DEFAULT_ACTIVE_GAME_IDS } from "@/lib/games/catalog";
import { toLocalDateKey } from "@/lib/utils/date";
import { sanitizeHttpUrl } from "@/lib/utils/url";
import {
  getSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/supabase/client";
import {
  ensureUserProfile,
  fetchFriendEntriesAndGames,
  fetchRemoteWorkspace,
  findProfileByHandle,
  searchProfilesByQuery,
  syncAcceptFriendRequest,
  syncCreateCustomGame,
  syncUpdateCustomGame,
  syncDeleteCustomGame,
  syncDeleteEntry,
  syncRemoveFriendship,
  syncSendFriendRequest,
  syncSkipGame,
  syncUpdateProfile,
  syncUpsertEntry,
  syncUserGame,
} from "@/lib/supabase/repository";

const STORAGE_KEY = "dailydex_state_v5";
const SPOILER_SHIELD_KEY = "dailydex_spoiler_shield_v1";
const LOCAL_USER_ID = "local-player";

function loadSpoilerShieldPref(): boolean {
  try {
    const raw = window.localStorage.getItem(SPOILER_SHIELD_KEY);
    if (raw === "true") return true;
    if (raw === "false") return false;
  } catch {
    // ignore
  }
  return false;
}

const DEFAULT_LOCAL_USER: UserProfile = {
  id: LOCAL_USER_ID,
  username: "player",
  displayName: "You",
  avatarEmoji: "🧩",
  accentColor: "#10b981",
  tagline: "",
  isCurrentUser: true,
};

interface PersistedState {
  activeUserId: string;
  customGames: GameDefinition[];
  friendCustomGames: GameDefinition[];
  activeGameIds: string[];
  entries: DailyEntry[];
  skippedGames: SkippedGame[];
  friendships: Friendship[];
  users: UserProfile[];
  spoilerShield: boolean;
}

export interface UpsertEntryInput {
  gameId: string;
  date: string;
  /** If editing an existing entry and moving it to a different date */
  previousDate?: string;
  puzzleNumber?: string;
  outcome: DailyEntry["outcome"];
  scoreValue: number | null;
  scoreMax?: number | null;
  scoreDisplay: string;
  normalizedScore: number | null;
  emojiGrid?: string;
  rawText?: string;
  metadata?: DailyEntry["metadata"];
  source: "paste" | "manual";
}

interface FriendRequestItem {
  friendship: Friendship;
  user: UserProfile;
}

interface DailydexContextValue {
  ready: boolean;
  todayKey: string;
  isSupabaseReady: boolean;
  isLiveSupabaseSession: boolean;
  isAdmin: boolean;
  cloudUserEmail: string | null;
  syncError: string | null;
  dismissSyncError: () => void;
  isRefreshing: boolean;
  refreshCloudData: () => Promise<boolean>;
  localMigrationCount: number;
  migrateLocalDataToCloud: () => Promise<{ ok: boolean; message: string }>;
  currentUser: UserProfile;
  customGames: GameDefinition[];
  allGames: GameDefinition[];
  gamesById: Record<string, GameDefinition>;
  /** Includes friends' custom games for rendering FriendsView cards without polluting Catalog */
  allDisplayGamesById: Record<string, GameDefinition>;
  activeGameIds: string[];
  activeGames: GameDefinition[];
  entries: DailyEntry[];
  myEntries: DailyEntry[];
  skippedGames: SkippedGame[];
  friends: UserProfile[];
  incomingRequests: FriendRequestItem[];
  outgoingRequests: FriendRequestItem[];
  spoilerShield: boolean;
  setSpoilerShield: (value: boolean) => void;
  upsertEntry: (input: UpsertEntryInput) => DailyEntry;
  deleteEntry: (entryId: string) => void;
  toggleActiveGame: (gameId: string, restoreIndex?: number) => void;
  setGameActive: (
    gameId: string,
    isActive: boolean,
    restoreIndex?: number
  ) => void;
  skipGameForDate: (gameId: string, date: string) => void;
  unskipGameForDate: (gameId: string, date: string) => void;
  addCustomGame: (
    game: Omit<GameDefinition, "id" | "isCustom" | "createdBy">
  ) => GameDefinition;
  updateCustomGame: (
    gameId: string,
    patch: Partial<Omit<GameDefinition, "id" | "isCustom" | "createdBy">>
  ) => GameDefinition | null;
  deleteCustomGame: (gameId: string) => void;
  searchUsers: (
    query: string
  ) => Promise<{ profiles: UserProfile[]; error?: string }>;
  sendFriendRequestByHandle: (
    handle: string
  ) => Promise<{ ok: boolean; message: string }>;
  acceptFriendRequest: (
    friendshipId: string,
    friendId: string
  ) => Promise<{ ok: boolean; message: string }>;
  removeFriend: (userId: string) => Promise<{ ok: boolean; message: string }>;
  updateProfile: (
    patch: Partial<
      Pick<UserProfile, "displayName" | "username" | "avatarEmoji" | "tagline">
    >
  ) => Promise<{ ok: boolean; error?: string }>;
  signInWithSupabasePassword: (
    usernameOrEmail: string,
    password: string
  ) => Promise<{ ok: boolean; signedIn?: boolean; message: string }>;
  signUpWithSupabasePassword: (
    usernameOrEmail: string,
    password: string,
    displayName: string
  ) => Promise<{ ok: boolean; signedIn?: boolean; message: string }>;
  signInWithSupabaseGoogle: () => Promise<{ ok: boolean; message: string }>;
  signOut: () => Promise<void>;
  clearLocalData: () => void;
}

const DailydexContext = createContext<DailydexContextValue | null>(null);

function createCleanState(): PersistedState {
  return {
    activeUserId: LOCAL_USER_ID,
    customGames: [],
    friendCustomGames: [],
    activeGameIds: DEFAULT_ACTIVE_GAME_IDS,
    entries: [],
    skippedGames: [],
    friendships: [],
    users: [DEFAULT_LOCAL_USER],
    spoilerShield: false,
  };
}

function loadLocalState(): PersistedState {
  const spoilerPref = loadSpoilerShieldPref();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedState>;
      if (
        parsed &&
        Array.isArray(parsed.entries) &&
        Array.isArray(parsed.activeGameIds)
      ) {
        return {
          activeUserId: parsed.activeUserId || LOCAL_USER_ID,
          customGames: (parsed.customGames ?? []).map((g) => ({
            ...g,
            url: sanitizeHttpUrl(g.url),
          })),
          friendCustomGames: [],
          activeGameIds: parsed.activeGameIds,
          entries: parsed.entries,
          skippedGames: parsed.skippedGames ?? [],
          friendships: parsed.friendships ?? [],
          users:
            Array.isArray(parsed.users) && parsed.users.length > 0
              ? parsed.users
              : [DEFAULT_LOCAL_USER],
          spoilerShield: spoilerPref,
        };
      }
    }
  } catch {
    // Fall back to clean local state
  }
  return { ...createCleanState(), spoilerShield: spoilerPref };
}

export function DailydexProvider({ children }: { children: React.ReactNode }) {
  // H5: Live todayKey that rolls over at local midnight + window focus
  const [todayKey, setTodayKey] = useState<string>(() => toLocalDateKey());
  const [ready, setReady] = useState(false);
  const [isLiveSupabaseSession, setIsLiveSupabaseSession] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [remoteSystemGames, setRemoteSystemGames] = useState<GameDefinition[]>([]);
  const [cloudUserEmail, setCloudUserEmail] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [localMigrationCount, setLocalMigrationCount] = useState(0);
  const [state, setState] = useState<PersistedState>(() => createCleanState());

  // Refs for deterministic updates (H1, H2, C4, H9)
  const stateRef = useRef<PersistedState>(state);
  stateRef.current = state;
  const liveSessionRef = useRef(false);
  const hydratedUserIdRef = useRef<string | null>(null);
  const hydrationSeqRef = useRef(0);
  const inFlightHydrationRef = useRef<{
    userId: string;
    promise: Promise<void>;
  } | null>(null);
  const pendingGameCreationsRef = useRef<Map<string, Promise<boolean>>>(
    new Map()
  );
  const lastForegroundSyncRef = useRef(0);

  // Schedule midnight rollover & refresh on tab focus (H5)
  useEffect(() => {
    const refreshToday = () => {
      const nowKey = toLocalDateKey();
      setTodayKey((prev) => (prev === nowKey ? prev : nowKey));
    };

    refreshToday();

    const now = new Date();
    const nextMidnight = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + 1,
      0,
      0,
      2
    );
    const msUntilMidnight = Math.max(1000, nextMidnight.getTime() - now.getTime());
    const midnightTimer = window.setTimeout(refreshToday, msUntilMidnight);

    const onVisible = () => {
      if (document.visibilityState === "visible") refreshToday();
    };
    window.addEventListener("focus", refreshToday);
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      window.clearTimeout(midnightTimer);
      window.removeEventListener("focus", refreshToday);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [todayKey]);

  const hydrateCloudSession = useCallback(
    async (
      user: {
        id: string;
        email?: string | null;
        user_metadata?: Record<string, unknown>;
      },
      force = false
    ) => {
      const supabase = getSupabaseClient();
      if (!supabase) return;
      if (!force && hydratedUserIdRef.current === user.id) return;
      if (!force && inFlightHydrationRef.current?.userId === user.id) {
        return inFlightHydrationRef.current.promise;
      }

      const seq = ++hydrationSeqRef.current;

      const run = (async () => {
        const fullName =
          typeof user.user_metadata?.full_name === "string"
            ? user.user_metadata.full_name
            : null;

        const ensured = await ensureUserProfile(supabase, {
          id: user.id,
          email: user.email,
          fullName,
        });
        if (hydrationSeqRef.current !== seq) return;

        const { snapshot, error } = await fetchRemoteWorkspace(supabase, user.id);
        if (hydrationSeqRef.current !== seq) return;

        liveSessionRef.current = true;
        setIsLiveSupabaseSession(true);
        setCloudUserEmail(user.email ?? null);
        setSyncError(error ?? (ensured.ok ? null : ensured.error ?? null));

        // Check if user had local entries before signing in (H9)
        const localBackup = loadLocalState();
        const localCount = localBackup.entries.filter(
          (e) => e.userId === LOCAL_USER_ID
        ).length;
        setLocalMigrationCount(localCount);

        const fallbackProfile: UserProfile = {
          id: user.id,
          username: (user.email ?? "player").split("@")[0].toLowerCase(),
          displayName: fullName || (user.email ?? "Player").split("@")[0],
          avatarEmoji: "🧩",
          accentColor: "#10b981",
          tagline: "",
          isCurrentUser: true,
        };

        if (snapshot) {
          hydratedUserIdRef.current = user.id;
          setRemoteSystemGames(snapshot.systemGames);
          const users = snapshot.users.some((u) => u.id === user.id)
            ? snapshot.users
            : [fallbackProfile, ...snapshot.users];

          setState((prev) => ({
            ...prev,
            activeUserId: user.id,
            users,
            customGames: snapshot.customGames,
            friendCustomGames: snapshot.friendCustomGames,
            activeGameIds: snapshot.activeGameIds,
            entries: snapshot.entries,
            friendships: snapshot.friendships,
            skippedGames: snapshot.skippedGames,
            spoilerShield: loadSpoilerShieldPref(),
          }));
        } else {
          // Keep hydratedUserIdRef null so subsequent retries aren't blocked (H9)
          hydratedUserIdRef.current = null;
          setState((prev) => ({
            ...prev,
            activeUserId: user.id,
            users: prev.users.some((u) => u.id === user.id)
              ? prev.users
              : [fallbackProfile, ...prev.users],
          }));
        }
      })().finally(() => {
        if (inFlightHydrationRef.current?.promise === run) {
          inFlightHydrationRef.current = null;
        }
      });

      inFlightHydrationRef.current = { userId: user.id, promise: run };
      return run;
    },
    []
  );

  // C1 fix: Hold `ready` until Supabase session check + cloud hydration resolve
  useEffect(() => {
    const supabase = getSupabaseClient();
    const localSnapshot = loadLocalState();

    if (!supabase) {
      setState(localSnapshot);
      setReady(true);
      return;
    }

    let mounted = true;

    const init = async () => {
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (!mounted) return;
        if (session?.user) {
          await hydrateCloudSession(session.user);
        } else {
          setState(localSnapshot);
        }
      } catch {
        if (!mounted) return;
        setState(localSnapshot);
      } finally {
        if (mounted) setReady(true);
      }
    };

    void init();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!mounted) return;
      if (session?.user) {
        if (event === "TOKEN_REFRESHED" || event === "INITIAL_SESSION") return;
        void hydrateCloudSession(session.user);
      } else if (event === "SIGNED_OUT") {
        hydrationSeqRef.current += 1;
        inFlightHydrationRef.current = null;
        hydratedUserIdRef.current = null;
        liveSessionRef.current = false;
        setIsLiveSupabaseSession(false);
        setIsAdmin(false);
        setRemoteSystemGames([]);
        setCloudUserEmail(null);
        setSyncError(null);
        setLocalMigrationCount(0);
        setState(loadLocalState());
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [hydrateCloudSession]);

  // Manual / programmatic cloud refresh (used by tab switches, foreground resume, and Refresh button)
  const refreshCloudData = useCallback(async (): Promise<boolean> => {
    const supabase = getSupabaseClient();
    if (!supabase || !liveSessionRef.current) return false;
    if (pendingGameCreationsRef.current.size > 0) return false;

    setIsRefreshing(true);
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session?.user || !liveSessionRef.current) return false;
      lastForegroundSyncRef.current = Date.now();
      await hydrateCloudSession(session.user, true);
      return true;
    } catch {
      return false;
    } finally {
      setIsRefreshing(false);
    }
  }, [hydrateCloudSession]);

  // Auto-refresh cloud state when returning to the PWA/tab (picks up silent iOS Shortcut, friend logs & requests)
  // Also polls gently every 45s while visible so mobile PWAs stay fresh without closing & reopening.
  useEffect(() => {
    if (!isLiveSupabaseSession) return;

    const triggerSoftRefresh = (minGapMs = 3_000) => {
      if (document.visibilityState === "hidden") return;
      if (pendingGameCreationsRef.current.size > 0) return;
      const now = Date.now();
      if (now - lastForegroundSyncRef.current < minGapMs) return;
      lastForegroundSyncRef.current = now;

      const supabase = getSupabaseClient();
      if (!supabase) return;
      void supabase.auth.getSession().then(({ data: { session } }) => {
        if (session?.user && liveSessionRef.current) {
          void hydrateCloudSession(session.user, true);
        }
      });
    };

    const onForeground = () => triggerSoftRefresh(3_000);
    const onPageShow = () => triggerSoftRefresh(1_500);

    const pollTimer = window.setInterval(() => {
      triggerSoftRefresh(40_000);
    }, 45_000);

    window.addEventListener("focus", onForeground);
    window.addEventListener("pageshow", onPageShow);
    window.addEventListener("online", onPageShow);
    document.addEventListener("visibilitychange", onForeground);
    return () => {
      window.clearInterval(pollTimer);
      window.removeEventListener("focus", onForeground);
      window.removeEventListener("pageshow", onPageShow);
      window.removeEventListener("online", onPageShow);
      document.removeEventListener("visibilitychange", onForeground);
    };
  }, [isLiveSupabaseSession, hydrateCloudSession]);

  // Check server-verified admin status once per signed-in session (for conditional /admin nav link)
  useEffect(() => {
    if (!isLiveSupabaseSession) {
      setIsAdmin(false);
      return;
    }
    const supabase = getSupabaseClient();
    if (!supabase) return;
    let active = true;
    void supabase.auth.getSession().then(async ({ data: { session } }) => {
      if (!active || !session?.access_token) return;
      try {
        const res = await fetch("/api/admin/me", {
          headers: { Authorization: `Bearer ${session.access_token}` },
        });
        if (!active || !res.ok) return;
        const data = (await res.json()) as { isAdmin?: boolean };
        if (active) setIsAdmin(Boolean(data.isAdmin));
      } catch {
        // ignore
      }
    });
    return () => {
      active = false;
    };
  }, [isLiveSupabaseSession]);

  // Persist to localStorage in local mode
  useEffect(() => {
    if (!ready || isLiveSupabaseSession) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors
    }
  }, [state, ready, isLiveSupabaseSession]);

  const allGames = useMemo(() => {
    if (remoteSystemGames.length === 0) {
      return [...BUILT_IN_GAMES, ...state.customGames];
    }
    const remoteById = new Map(remoteSystemGames.map((g) => [g.id, g]));
    const builtInIds = new Set(BUILT_IN_GAMES.map((g) => g.id));
    // Merge remote admin updates over static built-ins (preserving client rankOptions), then append admin-added global games
    const mergedBuiltIns = BUILT_IN_GAMES.map((g) => {
      const remote = remoteById.get(g.id);
      return remote
        ? { ...remote, rankOptions: g.rankOptions ?? remote.rankOptions }
        : g;
    });
    const extraGlobalGames = remoteSystemGames.filter(
      (g) => !builtInIds.has(g.id)
    );
    return [...mergedBuiltIns, ...extraGlobalGames, ...state.customGames];
  }, [remoteSystemGames, state.customGames]);

  const gamesById = useMemo(() => {
    const map: Record<string, GameDefinition> = {};
    for (const g of allGames) map[g.id] = g;
    return map;
  }, [allGames]);

  // C6 fix: Friends' custom games only used for display lookup on FriendsView
  const allDisplayGamesById = useMemo(() => {
    const map: Record<string, GameDefinition> = { ...gamesById };
    for (const g of state.friendCustomGames) {
      if (!map[g.id]) map[g.id] = g;
    }
    return map;
  }, [gamesById, state.friendCustomGames]);

  const activeGames = useMemo(
    () =>
      state.activeGameIds
        .map((id) => gamesById[id])
        .filter((g): g is GameDefinition => Boolean(g)),
    [state.activeGameIds, gamesById]
  );

  const currentUser = useMemo(() => {
    const found = state.users.find((u) => u.id === state.activeUserId);
    const fallback = found ?? state.users[0] ?? DEFAULT_LOCAL_USER;
    return { ...fallback, isCurrentUser: true };
  }, [state.users, state.activeUserId]);

  const myEntries = useMemo(
    () => state.entries.filter((e) => e.userId === currentUser.id),
    [state.entries, currentUser.id]
  );

  const mySkippedGames = useMemo(
    () => state.skippedGames.filter((s) => s.userId === currentUser.id),
    [state.skippedGames, currentUser.id]
  );

  const usersById = useMemo(() => {
    const map: Record<string, UserProfile> = {};
    for (const u of state.users) map[u.id] = u;
    return map;
  }, [state.users]);

  const acceptedFriendIds = useMemo(
    () =>
      new Set(
        state.friendships
          .filter((f) => f.status === "accepted")
          .map((f) => f.friendId)
      ),
    [state.friendships]
  );

  const friends = useMemo(
    () =>
      state.users.filter(
        (u) => u.id !== currentUser.id && acceptedFriendIds.has(u.id)
      ),
    [state.users, acceptedFriendIds, currentUser.id]
  );

  const incomingRequests = useMemo<FriendRequestItem[]>(
    () =>
      state.friendships
        .filter((f) => f.status === "pending" && f.direction === "incoming")
        .map((f) => ({ friendship: f, user: usersById[f.friendId] }))
        .filter((item): item is FriendRequestItem => Boolean(item.user)),
    [state.friendships, usersById]
  );

  const outgoingRequests = useMemo<FriendRequestItem[]>(
    () =>
      state.friendships
        .filter((f) => f.status === "pending" && f.direction === "outgoing")
        .map((f) => ({ friendship: f, user: usersById[f.friendId] }))
        .filter((item): item is FriendRequestItem => Boolean(item.user)),
    [state.friendships, usersById]
  );

  // H1, H3, C4 fix: deterministic IDs computed outside setState + awaited FK dependency + error reporting
  const upsertEntry = useCallback(
    (input: UpsertEntryInput): DailyEntry => {
      const now = new Date().toISOString();
      const uid = currentUser.id;
      const snapshot = stateRef.current;

      const existing = snapshot.entries.find(
        (e) =>
          e.userId === uid &&
          e.gameId === input.gameId &&
          e.date === input.date
      );

      const { previousDate, ...entryFields } = input;
      const saved: DailyEntry = existing
        ? {
            ...existing,
            ...entryFields,
            updatedAt: now,
          }
        : {
            id: `entry-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            userId: uid,
            ...entryFields,
            createdAt: now,
            updatedAt: now,
          };

      const sortOrder = snapshot.activeGameIds.includes(input.gameId)
        ? snapshot.activeGameIds.indexOf(input.gameId)
        : snapshot.activeGameIds.length;

      setState((prev) => {
        // If moving an entry from previousDate -> date, remove the old date row first (H3)
        const filtered =
          previousDate && previousDate !== input.date
            ? prev.entries.filter(
                (e) =>
                  !(
                    e.userId === uid &&
                    e.gameId === input.gameId &&
                    e.date === previousDate
                  )
              )
            : prev.entries;

        const existingIdx = filtered.findIndex(
          (e) =>
            e.userId === uid &&
            e.gameId === input.gameId &&
            e.date === input.date
        );
        const nextEntries = [...filtered];
        if (existingIdx !== -1) {
          nextEntries[existingIdx] = saved;
        } else {
          nextEntries.push(saved);
        }

        const nextActive = prev.activeGameIds.includes(input.gameId)
          ? prev.activeGameIds
          : [...prev.activeGameIds, input.gameId];

        const nextSkipped = prev.skippedGames.filter(
          (s) =>
            !(
              s.userId === uid &&
              s.gameId === input.gameId &&
              s.date === input.date
            )
        );

        return {
          ...prev,
          entries: nextEntries,
          activeGameIds: nextActive,
          skippedGames: nextSkipped,
        };
      });

      const supabase = getSupabaseClient();
      if (supabase && liveSessionRef.current) {
        void (async () => {
          // C4 fix: wait for newly created custom game to commit before inserting FK-dependent entry
          const pendingGame = pendingGameCreationsRef.current.get(input.gameId);
          if (pendingGame) {
            const ok = await pendingGame;
            if (!ok) return;
          }

          const [entryRes, gameRes, skipRes, delPrevRes] = await Promise.all([
            syncUpsertEntry(supabase, saved),
            syncUserGame(supabase, uid, input.gameId, true, sortOrder),
            syncSkipGame(supabase, uid, input.gameId, input.date, false),
            previousDate && previousDate !== input.date
              ? syncDeleteEntry(supabase, uid, input.gameId, previousDate)
              : Promise.resolve({ ok: true as const }),
          ]);

          const err =
            (!entryRes.ok && entryRes.error) ||
            (!gameRes.ok && gameRes.error) ||
            (!skipRes.ok && skipRes.error) ||
            (!delPrevRes.ok && "error" in delPrevRes && delPrevRes.error);
          if (err) setSyncError(err);
        })();
      }

      return saved;
    },
    [currentUser.id]
  );

  // H2 fix: read latest entry from stateRef instead of stale render closure
  const deleteEntry = useCallback(
    (entryId: string) => {
      const target = stateRef.current.entries.find((e) => e.id === entryId);
      setState((prev) => ({
        ...prev,
        entries: prev.entries.filter((e) => e.id !== entryId),
      }));
      const supabase = getSupabaseClient();
      if (supabase && liveSessionRef.current && target) {
        const pendingCreate = pendingGameCreationsRef.current.get(target.gameId);
        void (async () => {
          if (pendingCreate) {
            await pendingCreate;
          }
          const res = await syncDeleteEntry(
            supabase,
            currentUser.id,
            target.gameId,
            target.date
          );
          if (!res.ok && res.error) setSyncError(res.error);
        })();
      }
    },
    [currentUser.id]
  );

  // H2 & L1 fix: explicit setGameActive avoids stale closures on Undo and writes sort_order
  const setGameActive = useCallback(
    (gameId: string, isActive: boolean, restoreIndex?: number) => {
      const snapshot = stateRef.current;
      let nextOrder = snapshot.activeGameIds.length;
      if (isActive && typeof restoreIndex === "number") {
        nextOrder = Math.max(
          0,
          Math.min(restoreIndex, snapshot.activeGameIds.length)
        );
      } else if (isActive && snapshot.activeGameIds.includes(gameId)) {
        nextOrder = snapshot.activeGameIds.indexOf(gameId);
      }

      setState((prev) => {
        const exists = prev.activeGameIds.includes(gameId);
        if (!isActive) {
          if (!exists) return prev;
          return {
            ...prev,
            activeGameIds: prev.activeGameIds.filter((id) => id !== gameId),
          };
        }
        if (exists) return prev;
        const next = [...prev.activeGameIds];
        if (
          typeof restoreIndex === "number" &&
          restoreIndex >= 0 &&
          restoreIndex <= next.length
        ) {
          next.splice(restoreIndex, 0, gameId);
        } else {
          next.push(gameId);
        }
        return {
          ...prev,
          activeGameIds: next,
        };
      });

      const supabase = getSupabaseClient();
      if (supabase && liveSessionRef.current) {
        void (async () => {
          const pendingGame = pendingGameCreationsRef.current.get(gameId);
          if (pendingGame) await pendingGame;
          const res = await syncUserGame(
            supabase,
            currentUser.id,
            gameId,
            isActive,
            nextOrder
          );
          if (!res.ok && res.error) setSyncError(res.error);
        })();
      }
    },
    [currentUser.id]
  );

  const toggleActiveGame = useCallback(
    (gameId: string, restoreIndex?: number) => {
      const currentlyActive = stateRef.current.activeGameIds.includes(gameId);
      setGameActive(gameId, !currentlyActive, restoreIndex);
    },
    [setGameActive]
  );

  const skipGameForDate = useCallback(
    (gameId: string, date: string) => {
      const uid = currentUser.id;
      setState((prev) => {
        const exists = prev.skippedGames.some(
          (s) => s.userId === uid && s.gameId === gameId && s.date === date
        );
        if (exists) return prev;
        return {
          ...prev,
          skippedGames: [...prev.skippedGames, { userId: uid, gameId, date }],
        };
      });
      const supabase = getSupabaseClient();
      if (supabase && liveSessionRef.current) {
        void syncSkipGame(supabase, uid, gameId, date, true).then((res) => {
          if (!res.ok && res.error) setSyncError(res.error);
        });
      }
    },
    [currentUser.id]
  );

  const unskipGameForDate = useCallback(
    (gameId: string, date: string) => {
      const uid = currentUser.id;
      setState((prev) => ({
        ...prev,
        skippedGames: prev.skippedGames.filter(
          (s) => !(s.userId === uid && s.gameId === gameId && s.date === date)
        ),
      }));
      const supabase = getSupabaseClient();
      if (supabase && liveSessionRef.current) {
        void syncSkipGame(supabase, uid, gameId, date, false).then((res) => {
          if (!res.ok && res.error) setSyncError(res.error);
        });
      }
    },
    [currentUser.id]
  );

  // C4 & H4 fix: sanitize URL, register creation promise so upsertEntry awaits it
  const addCustomGame = useCallback(
    (
      game: Omit<GameDefinition, "id" | "isCustom" | "createdBy">
    ): GameDefinition => {
      const slug = game.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
      const id = `custom-${slug || "game"}-${Date.now().toString(36).slice(-4)}`;
      const uid = currentUser.id;
      const sortOrder = stateRef.current.activeGameIds.length;
      const created: GameDefinition = {
        ...game,
        url: sanitizeHttpUrl(game.url),
        id,
        isCustom: true,
        createdBy: uid,
      };
      setState((prev) => ({
        ...prev,
        customGames: [...prev.customGames, created],
        activeGameIds: [...prev.activeGameIds, created.id],
      }));

      const supabase = getSupabaseClient();
      if (supabase && liveSessionRef.current) {
        const promise = syncCreateCustomGame(
          supabase,
          uid,
          created,
          sortOrder
        ).then((res) => {
          pendingGameCreationsRef.current.delete(created.id);
          if (!res.ok && res.error) {
            setSyncError(res.error);
            return false;
          }
          return true;
        });
        pendingGameCreationsRef.current.set(created.id, promise);
      }

      return created;
    },
    [currentUser.id]
  );

  const updateCustomGame = useCallback(
    (
      gameId: string,
      patch: Partial<Omit<GameDefinition, "id" | "isCustom" | "createdBy">>
    ): GameDefinition | null => {
      const existing = stateRef.current.customGames.find(
        (g) => g.id === gameId
      );
      if (!existing) return null;

      const nextName =
        patch.name !== undefined
          ? patch.name.trim() || existing.name
          : existing.name;
      const nextShortName =
        patch.shortName !== undefined
          ? patch.shortName.trim() || nextName.slice(0, 14)
          : patch.name !== undefined
            ? nextName.slice(0, 14)
            : existing.shortName;

      const updated: GameDefinition = {
        ...existing,
        ...patch,
        name: nextName,
        shortName: nextShortName,
        url:
          patch.url !== undefined
            ? sanitizeHttpUrl(patch.url)
            : existing.url,
        icon:
          patch.icon !== undefined
            ? patch.icon.trim() || existing.icon
            : existing.icon,
        scoreUnit:
          patch.scoreUnit !== undefined
            ? patch.scoreUnit.trim() || existing.scoreUnit
            : existing.scoreUnit,
        description:
          patch.description !== undefined
            ? patch.description.trim()
            : existing.description,
      };

      setState((prev) => ({
        ...prev,
        customGames: prev.customGames.map((g) =>
          g.id === gameId ? updated : g
        ),
      }));

      const supabase = getSupabaseClient();
      if (supabase && liveSessionRef.current) {
        const pendingCreate = pendingGameCreationsRef.current.get(gameId);
        void (async () => {
          if (pendingCreate) {
            await pendingCreate;
          }
          const res = await syncUpdateCustomGame(
            supabase,
            currentUser.id,
            updated
          );
          if (!res.ok && res.error) setSyncError(res.error);
        })();
      }

      return updated;
    },
    [currentUser.id]
  );

  const deleteCustomGame = useCallback(
    (gameId: string) => {
      setState((prev) => ({
        ...prev,
        customGames: prev.customGames.filter((g) => g.id !== gameId),
        activeGameIds: prev.activeGameIds.filter((id) => id !== gameId),
        entries: prev.entries.filter((e) => e.gameId !== gameId),
        skippedGames: prev.skippedGames.filter((s) => s.gameId !== gameId),
      }));
      const supabase = getSupabaseClient();
      if (supabase && liveSessionRef.current) {
        const pendingCreate = pendingGameCreationsRef.current.get(gameId);
        void (async () => {
          if (pendingCreate) {
            await pendingCreate;
          }
          const res = await syncDeleteCustomGame(
            supabase,
            currentUser.id,
            gameId
          );
          if (!res.ok && res.error) setSyncError(res.error);
        })();
      }
    },
    [currentUser.id]
  );

  const searchUsers = useCallback(
    async (
      query: string
    ): Promise<{ profiles: UserProfile[]; error?: string }> => {
      const supabase = getSupabaseClient();
      if (!supabase || !liveSessionRef.current) {
        return { profiles: [] };
      }
      return searchProfilesByQuery(supabase, query, currentUser.id, 6);
    },
    [currentUser.id]
  );

  // C3, C5 & H8 fix: query Supabase directly by handle & send a proper pending friend request
  const sendFriendRequestByHandle = useCallback(
    async (rawHandle: string): Promise<{ ok: boolean; message: string }> => {
      const handle = rawHandle.trim().replace(/^@/, "").toLowerCase();
      if (!handle) {
        return { ok: false, message: "Enter a username handle." };
      }
      const supabase = getSupabaseClient();
      if (!supabase || !liveSessionRef.current) {
        return {
          ok: false,
          message: "Sign in to sync your account before adding friends.",
        };
      }
      if (handle === currentUser.username.toLowerCase()) {
        return { ok: false, message: "That's your own handle!" };
      }

      const { profile, error } = await findProfileByHandle(
        supabase,
        handle,
        currentUser.id
      );
      if (error) {
        return { ok: false, message: error };
      }
      if (!profile) {
        return {
          ok: false,
          message: `No Dailydex user found with @${handle}.`,
        };
      }

      const existing = stateRef.current.friendships.find(
        (f) => f.friendId === profile.id
      );
      if (existing) {
        if (existing.status === "accepted") {
          return {
            ok: false,
            message: `You're already friends with @${profile.username}.`,
          };
        }
        return {
          ok: false,
          message:
            existing.direction === "incoming"
              ? `@${profile.username} already sent you a request—accept it below!`
              : `Friend request to @${profile.username} is already pending.`,
        };
      }

      const res = await syncSendFriendRequest(
        supabase,
        currentUser.id,
        profile.id
      );
      if (!res.ok) {
        return {
          ok: false,
          message: res.error || "Could not send friend request.",
        };
      }

      const newFriendship: Friendship = {
        id: res.friendshipId ?? `fr-${Date.now()}`,
        requesterId: currentUser.id,
        addresseeId: profile.id,
        friendId: profile.id,
        direction: "outgoing",
        status: "pending",
        addedAt: new Date().toISOString(),
      };

      setState((prev) => ({
        ...prev,
        users: prev.users.some((u) => u.id === profile.id)
          ? prev.users
          : [...prev.users, profile],
        friendships: [...prev.friendships, newFriendship],
      }));

      return {
        ok: true,
        message: `Friend request sent to ${profile.displayName} (@${profile.username})!`,
      };
    },
    [currentUser.id, currentUser.username]
  );

  // C3 & H8 fix: accept incoming friend request AND immediately load their entries/custom games
  const acceptFriendRequest = useCallback(
    async (
      friendshipId: string,
      friendId: string
    ): Promise<{ ok: boolean; message: string }> => {
      const supabase = getSupabaseClient();
      if (!supabase || !liveSessionRef.current) {
        return { ok: false, message: "Not connected to cloud sync." };
      }

      const res = await syncAcceptFriendRequest(
        supabase,
        friendshipId,
        currentUser.id
      );
      if (!res.ok) {
        return {
          ok: false,
          message: res.error || "Could not accept friend request.",
        };
      }

      const friendData = await fetchFriendEntriesAndGames(supabase, friendId);

      setState((prev) => ({
        ...prev,
        friendships: prev.friendships.map((f) =>
          f.id === friendshipId ? { ...f, status: "accepted" } : f
        ),
        entries: [
          ...prev.entries.filter((e) => e.userId !== friendId),
          ...friendData.entries,
        ],
        friendCustomGames: [
          ...prev.friendCustomGames.filter((g) => g.createdBy !== friendId),
          ...friendData.games,
        ],
      }));

      return { ok: true, message: "Friend request accepted!" };
    },
    [currentUser.id]
  );

  // H8 fix: remove friendship AND prune that friend's entries & custom games from state
  const removeFriend = useCallback(
    async (userId: string): Promise<{ ok: boolean; message: string }> => {
      const supabase = getSupabaseClient();
      if (supabase && liveSessionRef.current) {
        const res = await syncRemoveFriendship(
          supabase,
          currentUser.id,
          userId
        );
        if (!res.ok) {
          return {
            ok: false,
            message: res.error || "Could not remove friend.",
          };
        }
      }

      setState((prev) => ({
        ...prev,
        friendships: prev.friendships.filter((f) => f.friendId !== userId),
        entries: prev.entries.filter((e) => e.userId !== userId),
        friendCustomGames: prev.friendCustomGames.filter(
          (g) => g.createdBy !== userId
        ),
      }));

      return { ok: true, message: "Removed connection." };
    },
    [currentUser.id]
  );

  // H9 fix: explicit 1-click migration of pre-signup local entries & custom games into Supabase cloud
  const migrateLocalDataToCloud = useCallback(async (): Promise<{
    ok: boolean;
    message: string;
  }> => {
    const supabase = getSupabaseClient();
    if (!supabase || !liveSessionRef.current) {
      return { ok: false, message: "Sign in first to migrate local data." };
    }

    const uid = currentUser.id;
    const localData = loadLocalState();
    const localEntries = localData.entries.filter(
      (e) => e.userId === LOCAL_USER_ID
    );
    const localCustomGames = localData.customGames;

    for (let i = 0; i < localCustomGames.length; i++) {
      const g: GameDefinition = {
        ...localCustomGames[i],
        createdBy: uid,
      };
      const res = await syncCreateCustomGame(supabase, uid, g, i);
      if (!res.ok) {
        return {
          ok: false,
          message: res.error || `Failed to migrate custom game ${g.name}.`,
        };
      }
    }

    for (const entry of localEntries) {
      const migrated: DailyEntry = { ...entry, userId: uid };
      const res = await syncUpsertEntry(supabase, migrated);
      if (!res.ok) {
        return {
          ok: false,
          message: res.error || "Failed to migrate some local entries.",
        };
      }
      await syncUserGame(supabase, uid, entry.gameId, true);
    }

    // Clear migrated local bucket and refresh cloud workspace
    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify(createCleanState())
      );
    } catch {
      // ignore
    }
    setLocalMigrationCount(0);

    const { snapshot } = await fetchRemoteWorkspace(supabase, uid);
    if (snapshot) {
      setState((prev) => ({
        ...prev,
        users: snapshot.users.length ? snapshot.users : prev.users,
        customGames: snapshot.customGames,
        friendCustomGames: snapshot.friendCustomGames,
        activeGameIds: snapshot.activeGameIds,
        entries: snapshot.entries,
        friendships: snapshot.friendships,
        skippedGames: snapshot.skippedGames,
      }));
    }

    return {
      ok: true,
      message: `Imported ${localEntries.length} local ${localEntries.length === 1 ? "score" : "scores"} to your cloud account!`,
    };
  }, [currentUser.id]);

  const updateProfile = useCallback(
    async (
      patch: Partial<
        Pick<
          UserProfile,
          "displayName" | "username" | "avatarEmoji" | "tagline"
        >
      >
    ): Promise<{ ok: boolean; error?: string }> => {
      const nextDisplayName = (
        patch.displayName ?? currentUser.displayName
      ).trim();
      const nextUsername = (patch.username ?? currentUser.username)
        .trim()
        .replace(/^@/, "")
        .toLowerCase();
      const nextEmoji = patch.avatarEmoji ?? currentUser.avatarEmoji;
      const nextTagline = (patch.tagline ?? currentUser.tagline ?? "").trim();

      if (!nextDisplayName) {
        return { ok: false, error: "Display name cannot be empty." };
      }
      if (!nextUsername || !/^[a-z0-9._-]{2,30}$/.test(nextUsername)) {
        return {
          ok: false,
          error:
            "Handle must be 2–30 characters (letters, numbers, ., _, or -).",
        };
      }

      const supabase = getSupabaseClient();
      if (supabase && liveSessionRef.current) {
        const res = await syncUpdateProfile(supabase, currentUser.id, {
          displayName: nextDisplayName,
          username: nextUsername,
          avatarEmoji: nextEmoji,
          tagline: nextTagline,
        });
        if (!res.ok) {
          const msg = res.error || "Failed to save profile to Supabase.";
          setSyncError(msg);
          return { ok: false, error: msg };
        }
        setSyncError(null);
      }

      setState((prev) => ({
        ...prev,
        users: prev.users.map((u) =>
          u.id === currentUser.id
            ? {
                ...u,
                displayName: nextDisplayName,
                username: nextUsername,
                avatarEmoji: nextEmoji,
                tagline: nextTagline,
              }
            : u
        ),
      }));

      return { ok: true };
    },
    [currentUser]
  );

  const resolveAuthIdentifier = (
    raw: string
  ): { ok: true; authEmail: string; chosenUsername?: string } | { ok: false; message: string } => {
    const cleaned = raw.trim().replace(/^@/, "").toLowerCase();
    if (!cleaned) {
      return { ok: false, message: "Enter a username or email." };
    }
    if (cleaned.includes("@")) {
      return { ok: true, authEmail: cleaned };
    }
    if (!/^[a-z0-9._-]{2,30}$/.test(cleaned)) {
      return {
        ok: false,
        message:
          "Username must be 2–30 characters using only letters, numbers, dots, underscores, or hyphens.",
      };
    }
    return {
      ok: true,
      authEmail: `${cleaned}@users.dailydex.app`,
      chosenUsername: cleaned,
    };
  };

  const signInWithSupabasePassword = useCallback(
    async (
      usernameOrEmail: string,
      password: string
    ): Promise<{ ok: boolean; signedIn?: boolean; message: string }> => {
      const supabase = getSupabaseClient();
      if (!supabase) {
        return {
          ok: false,
          message:
            "Cloud sync isn't configured on this deployment yet. You can keep using Dailydex locally without signing in!",
        };
      }
      const resolved = resolveAuthIdentifier(usernameOrEmail);
      if (!resolved.ok) return { ok: false, message: resolved.message };

      const { data, error } = await supabase.auth.signInWithPassword({
        email: resolved.authEmail,
        password,
      });
      if (error) {
        if (/invalid login credentials/i.test(error.message)) {
          return {
            ok: false,
            message: "Incorrect username or password.",
          };
        }
        return { ok: false, message: error.message };
      }
      if (data.user) {
        await hydrateCloudSession(data.user, true);
      }
      return { ok: true, signedIn: true, message: "Signed in and synced!" };
    },
    [hydrateCloudSession]
  );

  const signUpWithSupabasePassword = useCallback(
    async (
      usernameOrEmail: string,
      password: string,
      displayName: string
    ): Promise<{ ok: boolean; signedIn?: boolean; message: string }> => {
      const supabase = getSupabaseClient();
      if (!supabase) {
        return {
          ok: false,
          message:
            "Cloud sync isn't configured on this deployment yet. You can keep using Dailydex locally without signing in!",
        };
      }
      const resolved = resolveAuthIdentifier(usernameOrEmail);
      if (!resolved.ok) return { ok: false, message: resolved.message };

      const fallbackName =
        resolved.chosenUsername ?? resolved.authEmail.split("@")[0];
      const { data, error } = await supabase.auth.signUp({
        email: resolved.authEmail,
        password,
        options: {
          data: {
            full_name: displayName.trim() || fallbackName,
            ...(resolved.chosenUsername
              ? { username: resolved.chosenUsername }
              : {}),
          },
        },
      });
      if (error) {
        if (/already registered/i.test(error.message)) {
          return {
            ok: false,
            message: "That username is already taken — try signing in instead.",
          };
        }
        return { ok: false, message: error.message };
      }
      if (data.session && data.user) {
        await hydrateCloudSession(data.user, true);
        return {
          ok: true,
          signedIn: true,
          message: "Account created & signed in!",
        };
      }
      return {
        ok: false,
        signedIn: false,
        message:
          "Supabase still has 'Confirm email' enabled. Turn it off in Supabase -> Authentication -> Providers -> Email so username signups work instantly.",
      };
    },
    [hydrateCloudSession]
  );

  const signInWithSupabaseGoogle = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      return {
        ok: false,
        message:
          "Cloud sync isn't configured on this deployment yet. You can keep using Dailydex locally without signing in!",
      };
    }
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    });
    if (error) return { ok: false, message: error.message };
    return { ok: true, message: "Redirecting to Google…" };
  }, []);

  const signOut = useCallback(async () => {
    // Invalidate any in-flight hydrateCloudSession immediately (H9)
    hydrationSeqRef.current += 1;
    hydratedUserIdRef.current = null;
    liveSessionRef.current = false;
    setIsLiveSupabaseSession(false);
    setIsAdmin(false);
    setRemoteSystemGames([]);
    setCloudUserEmail(null);
    setSyncError(null);
    setLocalMigrationCount(0);
    const supabase = getSupabaseClient();
    if (supabase) {
      await supabase.auth.signOut();
    }
    setState(loadLocalState());
  }, []);

  const setSpoilerShield = useCallback((value: boolean) => {
    try {
      window.localStorage.setItem(SPOILER_SHIELD_KEY, String(value));
    } catch {
      // ignore
    }
    setState((prev) => ({ ...prev, spoilerShield: value }));
  }, []);

  const clearLocalData = useCallback(() => {
    const fresh = createCleanState();
    setState(fresh);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(fresh));
    } catch {
      // ignore
    }
  }, []);

  const dismissSyncError = useCallback(() => setSyncError(null), []);

  const value = useMemo<DailydexContextValue>(
    () => ({
      ready,
      todayKey,
      isSupabaseReady: isSupabaseConfigured,
      isLiveSupabaseSession,
      isAdmin,
      cloudUserEmail,
      syncError,
      dismissSyncError,
      isRefreshing,
      refreshCloudData,
      localMigrationCount,
      migrateLocalDataToCloud,
      currentUser,
      customGames: state.customGames,
      allGames,
      gamesById,
      allDisplayGamesById,
      activeGameIds: state.activeGameIds,
      activeGames,
      entries: state.entries,
      myEntries,
      skippedGames: mySkippedGames,
      friends,
      incomingRequests,
      outgoingRequests,
      spoilerShield: state.spoilerShield,
      setSpoilerShield,
      upsertEntry,
      deleteEntry,
      toggleActiveGame,
      setGameActive,
      skipGameForDate,
      unskipGameForDate,
      addCustomGame,
      updateCustomGame,
      deleteCustomGame,
      searchUsers,
      sendFriendRequestByHandle,
      acceptFriendRequest,
      removeFriend,
      updateProfile,
      signInWithSupabasePassword,
      signUpWithSupabasePassword,
      signInWithSupabaseGoogle,
      signOut,
      clearLocalData,
    }),
    [
      ready,
      todayKey,
      isLiveSupabaseSession,
      isAdmin,
      cloudUserEmail,
      syncError,
      dismissSyncError,
      isRefreshing,
      refreshCloudData,
      localMigrationCount,
      migrateLocalDataToCloud,
      currentUser,
      state.customGames,
      allGames,
      gamesById,
      allDisplayGamesById,
      state.activeGameIds,
      activeGames,
      state.entries,
      myEntries,
      mySkippedGames,
      friends,
      incomingRequests,
      outgoingRequests,
      state.spoilerShield,
      setSpoilerShield,
      upsertEntry,
      deleteEntry,
      toggleActiveGame,
      setGameActive,
      skipGameForDate,
      unskipGameForDate,
      addCustomGame,
      updateCustomGame,
      deleteCustomGame,
      searchUsers,
      sendFriendRequestByHandle,
      acceptFriendRequest,
      removeFriend,
      updateProfile,
      signInWithSupabasePassword,
      signUpWithSupabasePassword,
      signInWithSupabaseGoogle,
      signOut,
      clearLocalData,
    ]
  );

  return (
    <DailydexContext.Provider value={value}>
      {children}
    </DailydexContext.Provider>
  );
}

export function useDailydex(): DailydexContextValue {
  const ctx = useContext(DailydexContext);
  if (!ctx) {
    throw new Error("useDailydex must be used inside <DailydexProvider>");
  }
  return ctx;
}
