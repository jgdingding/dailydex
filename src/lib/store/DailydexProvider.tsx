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
import {
  CURRENT_USER_ID,
  SEED_USERS,
  createSeedEntries,
  createSeedFriendships,
} from "@/lib/store/seed";
import { toLocalDateKey } from "@/lib/utils/date";
import {
  getSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/supabase/client";
import {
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

const STORAGE_KEY = "dailydex_state_v3";

interface PersistedState {
  activeUserId: string | null;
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
  isAuthenticated: boolean;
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
  signInLocal: (userId?: string) => void;
  signInNewLocalUser: (input: {
    displayName: string;
    username: string;
    avatarEmoji: string;
  }) => void;
  signInWithSupabaseEmail: (
    email: string
  ) => Promise<{ ok: boolean; message: string }>;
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
  resetDemoData: () => void;
}

const DailydexContext = createContext<DailydexContextValue | null>(null);

function createInitialState(todayKey: string): PersistedState {
  return {
    activeUserId: CURRENT_USER_ID,
    customGames: [],
    activeGameIds: DEFAULT_ACTIVE_GAME_IDS,
    entries: createSeedEntries(todayKey),
    skippedGames: [],
    friendships: createSeedFriendships(todayKey),
    users: SEED_USERS,
    spoilerShield: true,
  };
}

export function DailydexProvider({ children }: { children: React.ReactNode }) {
  const todayKey = useMemo(() => toLocalDateKey(), []);
  const [ready, setReady] = useState(false);
  const [isLiveSupabaseSession, setIsLiveSupabaseSession] = useState(false);
  const [state, setState] = useState<PersistedState>(() =>
    createInitialState(todayKey)
  );
  const liveSessionRef = useRef(false);

  // Hydrate from localStorage on client mount (when not using live Supabase)
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<PersistedState>;
        if (
          parsed &&
          Array.isArray(parsed.entries) &&
          Array.isArray(parsed.activeGameIds)
        ) {
          setState({
            activeUserId:
              parsed.activeUserId === undefined
                ? CURRENT_USER_ID
                : parsed.activeUserId,
            customGames: parsed.customGames ?? [],
            activeGameIds: parsed.activeGameIds,
            entries: parsed.entries,
            skippedGames: parsed.skippedGames ?? [],
            friendships: parsed.friendships ?? createSeedFriendships(todayKey),
            users: parsed.users ?? SEED_USERS,
            spoilerShield: parsed.spoilerShield ?? true,
          });
        }
      }
    } catch {
      // Fall back gracefully to seed data
    } finally {
      if (!isSupabaseConfigured) {
        setReady(true);
      }
    }
  }, [todayKey]);

  // Persist to localStorage in local mode
  useEffect(() => {
    if (!ready || isLiveSupabaseSession) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors
    }
  }, [state, ready, isLiveSupabaseSession]);

  // Hydrate & sync live Supabase session when configured
  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) return;

    let mounted = true;

    const loadSession = async (userId: string) => {
      const snapshot = await fetchRemoteWorkspace(supabase, userId);
      if (!mounted) return;
      if (snapshot) {
        liveSessionRef.current = true;
        setIsLiveSupabaseSession(true);
        setState((prev) => ({
          ...prev,
          activeUserId: userId,
          users: snapshot.users,
          customGames: snapshot.customGames,
          activeGameIds: snapshot.activeGameIds,
          entries: snapshot.entries,
          friendships: snapshot.friendships,
          skippedGames: snapshot.skippedGames,
        }));
      }
      setReady(true);
    };

    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!mounted) return;
      if (session?.user) {
        loadSession(session.user.id);
      } else {
        setState((prev) => ({ ...prev, activeUserId: null }));
        setReady(true);
      }
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!mounted) return;
      if (session?.user) {
        loadSession(session.user.id);
      } else {
        liveSessionRef.current = false;
        setIsLiveSupabaseSession(false);
        setState((prev) => ({ ...prev, activeUserId: null }));
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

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

  const isAuthenticated = state.activeUserId !== null;

  const currentUser = useMemo(() => {
    const found = state.users.find((u) => u.id === state.activeUserId);
    const fallback = found ?? state.users[0] ?? SEED_USERS[0];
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
        (u) =>
          u.id !== currentUser.id &&
          (acceptedFriendIds.has(u.id) ||
            (!isLiveSupabaseSession && u.id === CURRENT_USER_ID))
      ),
    [state.users, acceptedFriendIds, currentUser.id, isLiveSupabaseSession]
  );

  const discoverableUsers = useMemo(
    () =>
      state.users.filter(
        (u) =>
          u.id !== currentUser.id &&
          !acceptedFriendIds.has(u.id) &&
          (isLiveSupabaseSession || u.id !== CURRENT_USER_ID)
      ),
    [state.users, acceptedFriendIds, currentUser.id, isLiveSupabaseSession]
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

        // Logging a game clears any skip for that same day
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
        message: `No user found with @${handle}. Try @alexr or connect from Suggested Friends.`,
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

  const signInLocal = useCallback((userId: string = CURRENT_USER_ID) => {
    setState((prev) => ({
      ...prev,
      activeUserId: userId,
    }));
  }, []);

  const signInNewLocalUser = useCallback(
    (input: { displayName: string; username: string; avatarEmoji: string }) => {
      const cleanHandle = input.username
        .trim()
        .replace(/^@/, "")
        .toLowerCase()
        .replace(/[^a-z0-9._-]/g, "");
      const id = `user-local-${Date.now()}`;
      const profile: UserProfile = {
        id,
        username: cleanHandle || "player",
        displayName: input.displayName.trim() || "Player",
        avatarEmoji: input.avatarEmoji || "🧩",
        accentColor: "#10b981",
        tagline: "Daily puzzle enthusiast",
      };
      setState((prev) => ({
        ...prev,
        activeUserId: id,
        users: [...prev.users, profile],
      }));
    },
    []
  );

  const signInWithSupabaseEmail = useCallback(
    async (email: string): Promise<{ ok: boolean; message: string }> => {
      const supabase = getSupabaseClient();
      if (!supabase) {
        return {
          ok: false,
          message:
            "Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to .env.local to enable Magic Link login.",
        };
      }
      const { error } = await supabase.auth.signInWithOtp({
        email,
        options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
      });
      if (error) return { ok: false, message: error.message };
      return {
        ok: true,
        message: `Magic link sent to ${email}! Check your inbox.`,
      };
    },
    []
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
            "Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to .env.local to enable email/password auth.",
        };
      }
      const { error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });
      if (error) return { ok: false, message: error.message };
      return { ok: true, message: "Signed in!" };
    },
    []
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
            "Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to .env.local to create a Supabase account.",
        };
      }
      const { error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: { full_name: displayName.trim() || email.split("@")[0] },
          emailRedirectTo: `${window.location.origin}/auth/callback`,
        },
      });
      if (error) return { ok: false, message: error.message };
      return {
        ok: true,
        message: "Account created! Check your email to confirm if required.",
      };
    },
    []
  );

  const signInWithSupabaseGoogle = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      return {
        ok: false,
        message:
          "Connect your Supabase project (.env.local) to enable Google OAuth.",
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
    setState((prev) => ({
      ...prev,
      activeUserId: null,
    }));
  }, []);

  const setSpoilerShield = useCallback((value: boolean) => {
    setState((prev) => ({ ...prev, spoilerShield: value }));
  }, []);

  const resetDemoData = useCallback(() => {
    const fresh = createInitialState(todayKey);
    setState(fresh);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(fresh));
    } catch {
      // ignore
    }
  }, [todayKey]);

  const value = useMemo<DailydexContextValue>(
    () => ({
      ready,
      todayKey,
      isSupabaseReady: isSupabaseConfigured,
      isLiveSupabaseSession,
      isAuthenticated,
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
      signInLocal,
      signInNewLocalUser,
      signInWithSupabaseEmail,
      signInWithSupabasePassword,
      signUpWithSupabasePassword,
      signInWithSupabaseGoogle,
      signOut,
      resetDemoData,
    }),
    [
      ready,
      todayKey,
      isLiveSupabaseSession,
      isAuthenticated,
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
      signInLocal,
      signInNewLocalUser,
      signInWithSupabaseEmail,
      signInWithSupabasePassword,
      signUpWithSupabasePassword,
      signInWithSupabaseGoogle,
      signOut,
      resetDemoData,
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
