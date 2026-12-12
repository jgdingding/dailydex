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
import {
  getSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/supabase/client";
import {
  ensureUserProfile,
  fetchRemoteWorkspace,
  syncAddFriendship,
  syncCreateCustomGame,
  syncDeleteCustomGame,
  syncDeleteEntry,
  syncRemoveFriendship,
  syncSkipGame,
  syncUpdateProfile,
  syncUpsertEntry,
  syncUserGame,
} from "@/lib/supabase/repository";

const STORAGE_KEY = "dailydex_state_v4";
const LOCAL_USER_ID = "local-player";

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

interface DailydexContextValue {
  ready: boolean;
  todayKey: string;
  isSupabaseReady: boolean;
  isLiveSupabaseSession: boolean;
  cloudUserEmail: string | null;
  currentUser: UserProfile;
  allUsers: UserProfile[];
  customGames: GameDefinition[];
  allGames: GameDefinition[];
  gamesById: Record<string, GameDefinition>;
  activeGameIds: string[];
  activeGames: GameDefinition[];
  entries: DailyEntry[];
  myEntries: DailyEntry[];
  skippedGames: SkippedGame[];
  friends: UserProfile[];
  discoverableUsers: UserProfile[];
  spoilerShield: boolean;
  setSpoilerShield: (value: boolean) => void;
  upsertEntry: (input: UpsertEntryInput) => DailyEntry;
  deleteEntry: (entryId: string) => void;
  toggleActiveGame: (gameId: string, restoreIndex?: number) => void;
  skipGameForDate: (gameId: string, date: string) => void;
  unskipGameForDate: (gameId: string, date: string) => void;
  addCustomGame: (
    game: Omit<GameDefinition, "id" | "isCustom">
  ) => GameDefinition;
  deleteCustomGame: (gameId: string) => void;
  addFriend: (userId: string) => void;
  removeFriend: (userId: string) => void;
  addFriendByHandle: (handle: string) => { ok: boolean; message: string };
  updateProfile: (
    patch: Partial<
      Pick<UserProfile, "displayName" | "username" | "avatarEmoji" | "tagline">
    >
  ) => void;
  signInWithSupabasePassword: (
    email: string,
    password: string
  ) => Promise<{ ok: boolean; message: string }>;
  signUpWithSupabasePassword: (
    email: string,
    password: string,
    displayName: string
  ) => Promise<{ ok: boolean; message: string }>;
  signInWithSupabaseGoogle: () => Promise<{ ok: boolean; message: string }>;
  signOut: () => Promise<void>;
  clearLocalData: () => void;
}

const DailydexContext = createContext<DailydexContextValue | null>(null);

function createCleanState(): PersistedState {
  return {
    activeUserId: LOCAL_USER_ID,
    customGames: [],
    activeGameIds: DEFAULT_ACTIVE_GAME_IDS,
    entries: [],
    skippedGames: [],
    friendships: [],
    users: [DEFAULT_LOCAL_USER],
    spoilerShield: true,
  };
}

function loadLocalState(): PersistedState {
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
          customGames: parsed.customGames ?? [],
          activeGameIds: parsed.activeGameIds,
          entries: parsed.entries,
          skippedGames: parsed.skippedGames ?? [],
          friendships: parsed.friendships ?? [],
          users:
            Array.isArray(parsed.users) && parsed.users.length > 0
              ? parsed.users
              : [DEFAULT_LOCAL_USER],
          spoilerShield: parsed.spoilerShield ?? true,
        };
      }
    }
  } catch {
    // Fall back to clean local state
  }
  return createCleanState();
}

export function DailydexProvider({ children }: { children: React.ReactNode }) {
  const todayKey = useMemo(() => toLocalDateKey(), []);
  const [ready, setReady] = useState(false);
  const [isLiveSupabaseSession, setIsLiveSupabaseSession] = useState(false);
  const [cloudUserEmail, setCloudUserEmail] = useState<string | null>(null);
  const [state, setState] = useState<PersistedState>(() => createCleanState());
  const liveSessionRef = useRef(false);

  const hydrateCloudSession = useCallback(
    async (user: {
      id: string;
      email?: string | null;
      user_metadata?: Record<string, unknown>;
    }) => {
      const supabase = getSupabaseClient();
      if (!supabase) return;

      const fullName =
        typeof user.user_metadata?.full_name === "string"
          ? user.user_metadata.full_name
          : null;

      await ensureUserProfile(supabase, {
        id: user.id,
        email: user.email,
        fullName,
      });

      const snapshot = await fetchRemoteWorkspace(supabase, user.id);
      liveSessionRef.current = true;
      setIsLiveSupabaseSession(true);
      setCloudUserEmail(user.email ?? null);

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
        const users = snapshot.users.some((u) => u.id === user.id)
          ? snapshot.users
          : [fallbackProfile, ...snapshot.users];

        setState((prev) => ({
          ...prev,
          activeUserId: user.id,
          users,
          customGames: snapshot.customGames,
          activeGameIds: snapshot.activeGameIds,
          entries: snapshot.entries,
          friendships: snapshot.friendships,
          skippedGames: snapshot.skippedGames,
        }));
      } else {
        setState((prev) => ({
          ...prev,
          activeUserId: user.id,
          users: [fallbackProfile],
        }));
      }
    },
    []
  );

  // Hydrate local-first immediately, then upgrade to Supabase cloud if signed in
  useEffect(() => {
    setState(loadLocalState());
    setReady(true);

    const supabase = getSupabaseClient();
    if (!supabase) return;

    let mounted = true;

    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!mounted) return;
      if (session?.user) {
        void hydrateCloudSession(session.user);
      }
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!mounted) return;
      if (session?.user) {
        void hydrateCloudSession(session.user);
      } else {
        liveSessionRef.current = false;
        setIsLiveSupabaseSession(false);
        setCloudUserEmail(null);
        setState(loadLocalState());
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [hydrateCloudSession]);

  // Persist to localStorage in local mode
  useEffect(() => {
    if (!ready || isLiveSupabaseSession) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors
    }
  }, [state, ready, isLiveSupabaseSession]);

  const allGames = useMemo(
    () => [...BUILT_IN_GAMES, ...state.customGames],
    [state.customGames]
  );

  const gamesById = useMemo(() => {
    const map: Record<string, GameDefinition> = {};
    for (const g of allGames) map[g.id] = g;
    return map;
  }, [allGames]);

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

  const discoverableUsers = useMemo(
    () =>
      state.users.filter(
        (u) => u.id !== currentUser.id && !acceptedFriendIds.has(u.id)
      ),
    [state.users, acceptedFriendIds, currentUser.id]
  );

  const upsertEntry = useCallback(
    (input: UpsertEntryInput): DailyEntry => {
      const now = new Date().toISOString();
      const uid = currentUser.id;
      let saved: DailyEntry = {
        id: `entry-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        userId: uid,
        ...input,
        createdAt: now,
        updatedAt: now,
      };

      setState((prev) => {
        const existingIdx = prev.entries.findIndex(
          (e) =>
            e.userId === uid &&
            e.gameId === input.gameId &&
            e.date === input.date
        );
        const nextEntries = [...prev.entries];
        if (existingIdx !== -1) {
          const existing = nextEntries[existingIdx];
          saved = {
            ...existing,
            ...input,
            updatedAt: now,
          };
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
        void syncUpsertEntry(supabase, saved);
        void syncUserGame(supabase, uid, input.gameId, true);
        void syncSkipGame(supabase, uid, input.gameId, input.date, false);
      }

      return saved;
    },
    [currentUser.id]
  );

  const deleteEntry = useCallback(
    (entryId: string) => {
      const target = state.entries.find((e) => e.id === entryId);
      setState((prev) => ({
        ...prev,
        entries: prev.entries.filter((e) => e.id !== entryId),
      }));
      const supabase = getSupabaseClient();
      if (supabase && liveSessionRef.current && target) {
        void syncDeleteEntry(
          supabase,
          currentUser.id,
          target.gameId,
          target.date
        );
      }
    },
    [state.entries, currentUser.id]
  );

  const toggleActiveGame = useCallback(
    (gameId: string, restoreIndex?: number) => {
      const willBeActive = !state.activeGameIds.includes(gameId);
      setState((prev) => {
        const exists = prev.activeGameIds.includes(gameId);
        if (exists) {
          return {
            ...prev,
            activeGameIds: prev.activeGameIds.filter((id) => id !== gameId),
          };
        }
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
        void syncUserGame(supabase, currentUser.id, gameId, willBeActive);
      }
    },
    [state.activeGameIds, currentUser.id]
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
        void syncSkipGame(supabase, uid, gameId, date, true);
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
        void syncSkipGame(supabase, uid, gameId, date, false);
      }
    },
    [currentUser.id]
  );

  const addCustomGame = useCallback(
    (game: Omit<GameDefinition, "id" | "isCustom">): GameDefinition => {
      const slug = game.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
      const id = `custom-${slug || "game"}-${Date.now().toString(36).slice(-4)}`;
      const created: GameDefinition = {
        ...game,
        id,
        isCustom: true,
      };
      setState((prev) => ({
        ...prev,
        customGames: [...prev.customGames, created],
        activeGameIds: [...prev.activeGameIds, created.id],
      }));
      const supabase = getSupabaseClient();
      if (supabase && liveSessionRef.current) {
        void syncCreateCustomGame(supabase, currentUser.id, created);
      }
      return created;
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
        void syncDeleteCustomGame(supabase, currentUser.id, gameId);
      }
    },
    [currentUser.id]
  );

  const addFriend = useCallback(
    (userId: string) => {
      setState((prev) => {
        if (prev.friendships.some((f) => f.friendId === userId)) return prev;
        return {
          ...prev,
          friendships: [
            ...prev.friendships,
            {
              id: `fr-${Date.now()}`,
              friendId: userId,
              status: "accepted",
              addedAt: new Date().toISOString(),
            },
          ],
        };
      });
      const supabase = getSupabaseClient();
      if (supabase && liveSessionRef.current) {
        void syncAddFriendship(supabase, currentUser.id, userId);
      }
    },
    [currentUser.id]
  );

  const removeFriend = useCallback(
    (userId: string) => {
      setState((prev) => ({
        ...prev,
        friendships: prev.friendships.filter((f) => f.friendId !== userId),
      }));
      const supabase = getSupabaseClient();
      if (supabase && liveSessionRef.current) {
        void syncRemoveFriendship(supabase, currentUser.id, userId);
      }
    },
    [currentUser.id]
  );

  const addFriendByHandle = useCallback(
    (rawHandle: string): { ok: boolean; message: string } => {
      const handle = rawHandle.trim().replace(/^@/, "").toLowerCase();
      if (!handle) {
        return { ok: false, message: "Enter a username handle." };
      }
      if (!liveSessionRef.current) {
        return {
          ok: false,
          message: "Sign in to sync your account before adding friends.",
        };
      }
      if (handle === currentUser.username.toLowerCase()) {
        return { ok: false, message: "That's your own handle!" };
      }

      const existingUser = state.users.find(
        (u) => u.username.toLowerCase() === handle
      );

      if (existingUser) {
        if (acceptedFriendIds.has(existingUser.id)) {
          return {
            ok: false,
            message: `You're already friends with @${existingUser.username}.`,
          };
        }
        addFriend(existingUser.id);
        return {
          ok: true,
          message: `Added ${existingUser.displayName} (@${existingUser.username})!`,
        };
      }

      return {
        ok: false,
        message: `No Dailydex user found with @${handle}.`,
      };
    },
    [acceptedFriendIds, addFriend, currentUser.username, state.users]
  );

  const updateProfile = useCallback(
    (
      patch: Partial<
        Pick<
          UserProfile,
          "displayName" | "username" | "avatarEmoji" | "tagline"
        >
      >
    ) => {
      const cleanPatch = {
        ...patch,
        ...(patch.username !== undefined
          ? {
              username: patch.username.trim().replace(/^@/, "").toLowerCase(),
            }
          : {}),
      };
      setState((prev) => ({
        ...prev,
        users: prev.users.map((u) =>
          u.id === currentUser.id ? { ...u, ...cleanPatch } : u
        ),
      }));
      const supabase = getSupabaseClient();
      if (supabase && liveSessionRef.current) {
        void syncUpdateProfile(supabase, currentUser.id, cleanPatch);
      }
    },
    [currentUser.id]
  );

  const signInWithSupabasePassword = useCallback(
    async (
      email: string,
      password: string
    ): Promise<{ ok: boolean; message: string }> => {
      const supabase = getSupabaseClient();
      if (!supabase) {
        return {
          ok: false,
          message:
            "Cloud sync isn't configured on this deployment yet. You can keep using Dailydex locally without signing in!",
        };
      }
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });
      if (error) return { ok: false, message: error.message };
      if (data.user) {
        await hydrateCloudSession(data.user);
      }
      return { ok: true, message: "Signed in and synced!" };
    },
    [hydrateCloudSession]
  );

  const signUpWithSupabasePassword = useCallback(
    async (
      email: string,
      password: string,
      displayName: string
    ): Promise<{ ok: boolean; message: string }> => {
      const supabase = getSupabaseClient();
      if (!supabase) {
        return {
          ok: false,
          message:
            "Cloud sync isn't configured on this deployment yet. You can keep using Dailydex locally without signing in!",
        };
      }
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: { full_name: displayName.trim() || email.split("@")[0] },
          emailRedirectTo: `${window.location.origin}/auth/callback`,
        },
      });
      if (error) return { ok: false, message: error.message };
      if (data.session && data.user) {
        await hydrateCloudSession(data.user);
        return { ok: true, message: "Account created & signed in!" };
      }
      return {
        ok: true,
        message:
          "Account created! Check your email for a confirmation link (or disable Confirm Email in Supabase Auth for instant signup).",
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
    const supabase = getSupabaseClient();
    if (supabase) {
      await supabase.auth.signOut();
    }
    liveSessionRef.current = false;
    setIsLiveSupabaseSession(false);
    setCloudUserEmail(null);
    setState(loadLocalState());
  }, []);

  const setSpoilerShield = useCallback((value: boolean) => {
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

  const value = useMemo<DailydexContextValue>(
    () => ({
      ready,
      todayKey,
      isSupabaseReady: isSupabaseConfigured,
      isLiveSupabaseSession,
      cloudUserEmail,
      currentUser,
      allUsers: state.users,
      customGames: state.customGames,
      allGames,
      gamesById,
      activeGameIds: state.activeGameIds,
      activeGames,
      entries: state.entries,
      myEntries,
      skippedGames: mySkippedGames,
      friends,
      discoverableUsers,
      spoilerShield: state.spoilerShield,
      setSpoilerShield,
      upsertEntry,
      deleteEntry,
      toggleActiveGame,
      skipGameForDate,
      unskipGameForDate,
      addCustomGame,
      deleteCustomGame,
      addFriend,
      removeFriend,
      addFriendByHandle,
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
      cloudUserEmail,
      currentUser,
      state.users,
      state.customGames,
      allGames,
      gamesById,
      state.activeGameIds,
      activeGames,
      state.entries,
      myEntries,
      mySkippedGames,
      friends,
      discoverableUsers,
      state.spoilerShield,
      setSpoilerShield,
      upsertEntry,
      deleteEntry,
      toggleActiveGame,
      skipGameForDate,
      unskipGameForDate,
      addCustomGame,
      deleteCustomGame,
      addFriend,
      removeFriend,
      addFriendByHandle,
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
