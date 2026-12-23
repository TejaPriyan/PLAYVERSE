import { create } from 'zustand';
import type {
  AchievementDef,
  ChatMessage,
  MatchResultSummary,
  PlayerIdentity,
  RoomSnapshot,
} from '@playverse/shared-types';
import { soundEngine } from './audio';
import { RECENT_GAMES_KEY } from './api';

export type ConnectionState = 'connecting' | 'connected' | 'reconnecting' | 'offline';
export type GraphicsQuality = 'low' | 'medium' | 'high';

export interface ToastItem {
  id: string;
  kind: 'info' | 'success' | 'error' | 'invite' | 'achievement';
  title: string;
  message?: string;
  actionLabel?: string;
  actionHref?: string;
}

interface PlayverseState {
  identity: PlayerIdentity | null;
  sessionToken: string | null;
  connectionState: ConnectionState;
  reconnectAttempt: number;
  pingMs: number;

  activeRoom: RoomSnapshot | null;
  gameState: unknown;
  matchResults: MatchResultSummary | null;
  unlockedAchievements: AchievementDef[];
  chatMessages: ChatMessage[];
  roomError: { code: string; message: string } | null;

  mutedPlayerIds: string[];
  recentlyPlayedIds: string[];

  audio: {
    master: number;
    sfx: number;
    music: number;
    muted: boolean;
  };
  graphicsQuality: GraphicsQuality;

  joinModalOpen: boolean;
  createModalOpen: boolean;
  createModalDefaultGameId: string;
  toasts: ToastItem[];

  setSession: (identity: PlayerIdentity, sessionToken: string) => void;
  setConnectionState: (state: ConnectionState, attempt?: number) => void;
  setPingMs: (ms: number) => void;
  setActiveRoom: (room: RoomSnapshot | null, chatHistory?: ChatMessage[]) => void;
  setGameState: (state: unknown) => void;
  setMatchResults: (results: MatchResultSummary | null, achievements?: AchievementDef[]) => void;
  pushChatMessage: (msg: ChatMessage) => void;
  setRoomError: (err: { code: string; message: string } | null) => void;
  toggleMutePlayer: (playerId: string) => void;
  recordRecentlyPlayed: (gameId: string) => void;
  updateAudio: (patch: Partial<PlayverseState['audio']>) => void;
  setGraphicsQuality: (q: GraphicsQuality) => void;
  setJoinModalOpen: (open: boolean) => void;
  setCreateModalOpen: (open: boolean, defaultGameId?: string) => void;
  pushToast: (toast: Omit<ToastItem, 'id'>) => void;
  dismissToast: (id: string) => void;
  clearRoomSession: () => void;
}

function detectInitialGraphicsQuality(): GraphicsQuality {
  if (typeof navigator === 'undefined') return 'medium';
  const cores = navigator.hardwareConcurrency || 4;
  const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '');
  if (cores <= 2 || isMobile) return 'medium';
  return 'high';
}

function loadRecentGames(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(RECENT_GAMES_KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

export const usePlayverseStore = create<PlayverseState>((set, get) => ({
  identity: null,
  sessionToken: null,
  connectionState: 'connecting',
  reconnectAttempt: 0,
  pingMs: 12,

  activeRoom: null,
  gameState: null,
  matchResults: null,
  unlockedAchievements: [],
  chatMessages: [],
  roomError: null,

  mutedPlayerIds: [],
  recentlyPlayedIds: loadRecentGames(),

  audio: {
    master: 0.75,
    sfx: 0.85,
    music: 0.0,
    muted: false,
  },
  graphicsQuality: detectInitialGraphicsQuality(),

  joinModalOpen: false,
  createModalOpen: false,
  createModalDefaultGameId: 'tic-tac-toe',
  toasts: [],

  setSession: (identity, sessionToken) => set({ identity, sessionToken }),
  setConnectionState: (connectionState, reconnectAttempt = 0) =>
    set({ connectionState, reconnectAttempt }),
  setPingMs: (pingMs) => set({ pingMs }),

  setActiveRoom: (room, chatHistory) =>
    set((prev) => ({
      activeRoom: room,
      roomError: null,
      chatMessages: chatHistory ? chatHistory : room ? prev.chatMessages : [],
      ...(room && room.status === 'waiting' ? { gameState: null, matchResults: null } : {}),
    })),

  setGameState: (gameState) => set({ gameState }),

  setMatchResults: (matchResults, unlockedAchievements = []) =>
    set({ matchResults, unlockedAchievements }),

  pushChatMessage: (msg) =>
    set((prev) => {
      if (prev.mutedPlayerIds.includes(msg.senderId)) return prev;
      if (prev.chatMessages.some((m) => m.id === msg.id)) return prev;
      return { chatMessages: [...prev.chatMessages.slice(-59), msg] };
    }),

  setRoomError: (roomError) => set({ roomError }),

  toggleMutePlayer: (playerId) =>
    set((prev) => ({
      mutedPlayerIds: prev.mutedPlayerIds.includes(playerId)
        ? prev.mutedPlayerIds.filter((id) => id !== playerId)
        : [...prev.mutedPlayerIds, playerId],
    })),

  recordRecentlyPlayed: (gameId) => {
    const next = [gameId, ...get().recentlyPlayedIds.filter((g) => g !== gameId)].slice(0, 8);
    set({ recentlyPlayedIds: next });
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(RECENT_GAMES_KEY, JSON.stringify(next));
      } catch {
        // Ignore
      }
    }
  },

  updateAudio: (patch) =>
    set((prev) => {
      const next = { ...prev.audio, ...patch };
      soundEngine.setPreferences(next);
      return { audio: next };
    }),

  setGraphicsQuality: (graphicsQuality) => set({ graphicsQuality }),
  setJoinModalOpen: (joinModalOpen) => set({ joinModalOpen }),
  setCreateModalOpen: (createModalOpen, defaultGameId) =>
    set((prev) => ({
      createModalOpen,
      createModalDefaultGameId: defaultGameId || prev.createModalDefaultGameId,
    })),

  pushToast: (toast) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    set((prev) => ({ toasts: [...prev.toasts.slice(-4), { ...toast, id }] }));
    setTimeout(() => {
      get().dismissToast(id);
    }, 5500);
  },

  dismissToast: (id) =>
    set((prev) => ({ toasts: prev.toasts.filter((t) => t.id !== id) })),

  clearRoomSession: () =>
    set({
      activeRoom: null,
      gameState: null,
      matchResults: null,
      unlockedAchievements: [],
      chatMessages: [],
      roomError: null,
    }),
}));
