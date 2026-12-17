import { create } from 'zustand';
import type { Mode } from '@qa/engine';
import type { LeaderboardRow, Room, RoomSummary, ServerMessage } from '@qa/protocol';
import { authToken } from './auth-token';
import { studyCode } from './study-code';

type Of<T extends ServerMessage['type']> = Extract<ServerMessage, { type: T }>;
export type GameViewData = Of<'GAME_VIEW'>['view'];
export type ClocksData = Of<'GAME_VIEW'>['clocks'];
export type GameEventData = Of<'EVENT'>['events'][number];
export type ChatLine = Of<'CHAT'>;
/** A received emote; `id` tells two identical emotes in a row apart. */
export type EmoteLine = Of<'EMOTE'> & { id: number };
export type You = Of<'ROOM_STATE'>['you'];
export type ConnectionStatus = 'idle' | 'connecting' | 'open' | 'reconnecting';
export type Toast = { id: number; text: string; tone: 'error' | 'info' };
export type Profile = Of<'PROFILE'>;
export type RatingChange = Of<'RATING_CHANGE'>;
export type StudyState = Of<'STUDY_STATE'>;

/** Errors the account screen shows next to its form instead of as a toast. */
const AUTH_ERRORS = new Set(['NAME_TAKEN', 'BAD_LOGIN']);

const MAX_EVENTS = 300;
const MAX_CHAT = 100;
const MAX_EMOTES = 20;

type GameState = {
  status: ConnectionStatus;
  token: string | null;
  room: Room | null;
  you: You | null;
  view: GameViewData | null;
  /** Clock readings of the latest GAME_VIEW and when they arrived (performance.now()). */
  clocks: ClocksData | null;
  clocksAt: number;
  events: GameEventData[];
  chat: ChatLine[];
  emotes: EmoteLine[];
  roomList: RoomSummary[] | null;
  /** Highest stateVersion seen in this room; older messages are ignored (architecture.md §5). */
  stateVersion: number;
  toasts: Toast[];
  /** Signed-in account (P-6.1); null for a guest. */
  account: { name: string } | null;
  /** Last sign-in problem, for the account form. */
  authError: string | null;
  leaderboard: Record<Mode, LeaderboardRow[] | null>;
  profile: Profile | null;
  /** Your rating change from the game just finished in this room. */
  ratingChange: RatingChange | null;
  /** The user study this tab is doing (P-7.3, ui-spec §18), as the server last sent it. */
  study: StudyState | null;
  setStatus: (status: ConnectionStatus) => void;
  receive: (msg: ServerMessage) => void;
  /** We sent LEAVE: the server stops sending this room, so forget it here. */
  leftRoom: () => void;
  pushToast: (text: string, tone?: Toast['tone']) => void;
  dismissToast: (id: number) => void;
};

const emptyRoom = {
  room: null,
  you: null,
  view: null,
  clocks: null,
  clocksAt: 0,
  events: [],
  chat: [],
  emotes: [],
  stateVersion: -1,
  ratingChange: null,
} satisfies Partial<GameState>;

let nextToastId = 1;
let nextEmoteId = 1;

/**
 * Fed only by server messages. It never holds the deck, the seed or an opponent's cards,
 * because the server never sends them (rules.md §9).
 */
export const useGame = create<GameState>()((set, get) => ({
  status: 'idle',
  token: null,
  roomList: null,
  toasts: [],
  account: null,
  authError: null,
  leaderboard: { SOLO: null, TEAM: null },
  profile: null,
  study: null,
  ...emptyRoom,

  setStatus: (status) => set({ status }),

  receive: (msg) => {
    const s = get();
    switch (msg.type) {
      case 'WELCOME':
        // A new token means a new server session: whatever room we had is gone.
        if (s.token && s.token !== msg.token) set({ ...emptyRoom });
        set({ token: msg.token });
        return;
      case 'ROOM_STATE': {
        const sameRoom = s.room?.code === msg.room.code;
        if (sameRoom && msg.stateVersion < s.stateVersion) return;
        set({
          ...(sameRoom ? {} : emptyRoom),
          room: msg.room,
          you: msg.you,
          stateVersion: msg.stateVersion,
          // Play Again: the last game's rating change no longer applies.
          ...(msg.room.status === 'WAITING' ? { ratingChange: null } : {}),
        });
        return;
      }
      case 'GAME_VIEW':
        if (msg.stateVersion < s.stateVersion) return;
        set({
          view: msg.view,
          clocks: msg.clocks,
          clocksAt: performance.now(),
          stateVersion: msg.stateVersion,
        });
        return;
      case 'EVENT':
        if (msg.stateVersion < s.stateVersion) return;
        set({
          events: [...s.events, ...msg.events].slice(-MAX_EVENTS),
          stateVersion: msg.stateVersion,
        });
        return;
      case 'CHAT':
        set({ chat: [...s.chat, msg].slice(-MAX_CHAT) });
        return;
      case 'EMOTE':
        set({ emotes: [...s.emotes, { ...msg, id: nextEmoteId++ }].slice(-MAX_EMOTES) });
        return;
      case 'ROOM_LIST':
        set({ roomList: msg.rooms });
        return;
      case 'ERROR':
        if (msg.code === 'BAD_LOGIN') authToken.clear();
        if (AUTH_ERRORS.has(msg.code)) {
          set({ authError: msg.message });
          return;
        }
        get().pushToast(msg.message, 'error');
        return;
      case 'SIGNED_IN':
        authToken.set(msg.authToken);
        set({ account: msg.account, authError: null });
        return;
      case 'SIGNED_OUT':
        authToken.clear();
        set({ account: null, profile: null });
        return;
      case 'LEADERBOARD':
        set({ leaderboard: { ...s.leaderboard, [msg.mode]: msg.rows } });
        return;
      case 'PROFILE':
        set({ profile: msg });
        return;
      case 'RATING_CHANGE':
        set({ ratingChange: msg });
        return;
      case 'STUDY_STATE':
        studyCode.set(msg.code);
        set({ study: msg });
        return;
      case 'PONG':
        return;
    }
  },

  leftRoom: () => set({ ...emptyRoom }),

  pushToast: (text, tone = 'info') =>
    set((s) => ({ toasts: [...s.toasts, { id: nextToastId++, text, tone }].slice(-4) })),

  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));
