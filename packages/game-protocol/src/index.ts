import type {
  AchievementDef,
  ChatMessage,
  MatchResultSummary,
  PlayerIdentity,
  RoomSettings,
  RoomSnapshot,
} from '@playverse/shared-types';

export const PROTOCOL_VERSION = '1.0.0';
export const MAX_WS_PAYLOAD_BYTES = 8192;
export const MAX_CHAT_LENGTH = 240;
export const ROOM_CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export const ROOM_CODE_LENGTH = 6;

export type ProtocolErrorCode =
  | 'INVALID_CODE'
  | 'ROOM_NOT_FOUND'
  | 'ROOM_FULL'
  | 'MATCH_ALREADY_STARTED'
  | 'ROOM_EXPIRED'
  | 'UNAUTHORIZED'
  | 'INVALID_ACTION'
  | 'RATE_LIMITED'
  | 'CHAT_DISABLED'
  | 'KICKED'
  | 'BLOCKED'
  | 'VERSION_MISMATCH'
  | 'BAD_PAYLOAD';

export type ClientMessageType =
  | 'auth:hello'
  | 'ping'
  | 'room:join'
  | 'room:leave'
  | 'room:ready'
  | 'room:team'
  | 'room:settings'
  | 'room:add_bot'
  | 'room:remove_bot'
  | 'room:kick'
  | 'room:start'
  | 'room:rematch'
  | 'room:return_lobby'
  | 'room:switch_game'
  | 'chat:send'
  | 'game:action'
  | 'social:invite';

export interface ClientEnvelope {
  type: ClientMessageType;
  seq: number;
  clientTs: number;
  payload: Record<string, unknown>;
}

export type ServerMessageType =
  | 'auth:welcome'
  | 'pong'
  | 'error'
  | 'room:state'
  | 'room:kicked'
  | 'room:closed'
  | 'chat:message'
  | 'game:state'
  | 'game:event'
  | 'match:results'
  | 'social:notification'
  | 'presence:summary';

export interface ServerEnvelope<T = unknown> {
  type: ServerMessageType;
  serverTs: number;
  ackSeq?: number;
  payload: T;
}

export interface AuthWelcomePayload {
  player: PlayerIdentity;
  protocolVersion: string;
}

export interface RoomStatePayload {
  room: RoomSnapshot;
  reconnectToken?: string;
  chatHistory?: ChatMessage[];
}

export interface GameStatePayload<T = unknown> {
  roomCode: string;
  gameId: string;
  state: T;
  tick?: number;
}

export interface MatchResultsPayload {
  results: MatchResultSummary;
  unlockedAchievements: AchievementDef[];
}

export interface ErrorPayload {
  code: ProtocolErrorCode;
  message: string;
}

export function normalizeRoomCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .trim()
    .replace(/[\s\-_]/g, '')
    .toUpperCase();
}

const VALID_CODE_REGEX = new RegExp(`^[${ROOM_CODE_ALPHABET}]{${ROOM_CODE_LENGTH}}$`);

export function isValidRoomCode(code: string): boolean {
  return VALID_CODE_REGEX.test(code);
}

export function sanitizeChatText(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.slice(0, MAX_CHAT_LENGTH);
}

export function sanitizeDisplayName(raw: unknown, fallback = 'Player'): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw
    .replace(/[\u0000-\u001F\u007F<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 24);
  return cleaned.length >= 2 ? cleaned : fallback;
}

const ALLOWED_CLIENT_TYPES = new Set<string>([
  'auth:hello',
  'ping',
  'room:join',
  'room:leave',
  'room:ready',
  'room:team',
  'room:settings',
  'room:add_bot',
  'room:remove_bot',
  'room:kick',
  'room:start',
  'room:rematch',
  'room:return_lobby',
  'room:switch_game',
  'chat:send',
  'game:action',
  'social:invite',
]);

export function parseAndValidateClientEnvelope(
  rawBufferOrString: string | Buffer
): { ok: true; envelope: ClientEnvelope } | { ok: false; error: ErrorPayload } {
  const byteLength =
    typeof rawBufferOrString === 'string'
      ? Buffer.byteLength(rawBufferOrString, 'utf8')
      : rawBufferOrString.byteLength;

  if (byteLength > MAX_WS_PAYLOAD_BYTES) {
    return {
      ok: false,
      error: {
        code: 'BAD_PAYLOAD',
        message: `Payload exceeds ${MAX_WS_PAYLOAD_BYTES} byte limit.`,
      },
    };
  }

  let parsed: unknown;
  try {
    const str =
      typeof rawBufferOrString === 'string'
        ? rawBufferOrString
        : rawBufferOrString.toString('utf8');
    parsed = JSON.parse(str);
  } catch {
    return {
      ok: false,
      error: { code: 'BAD_PAYLOAD', message: 'Malformed JSON message.' },
    };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {
      ok: false,
      error: { code: 'BAD_PAYLOAD', message: 'Envelope must be a JSON object.' },
    };
  }

  const obj = parsed as Record<string, unknown>;
  if (typeof obj.type !== 'string' || !ALLOWED_CLIENT_TYPES.has(obj.type)) {
    return {
      ok: false,
      error: { code: 'BAD_PAYLOAD', message: 'Unsupported message type.' },
    };
  }

  const seq = typeof obj.seq === 'number' && Number.isFinite(obj.seq) ? Math.floor(obj.seq) : 0;
  const clientTs =
    typeof obj.clientTs === 'number' && Number.isFinite(obj.clientTs) ? obj.clientTs : Date.now();
  const payload =
    obj.payload && typeof obj.payload === 'object' && !Array.isArray(obj.payload)
      ? (obj.payload as Record<string, unknown>)
      : {};

  return {
    ok: true,
    envelope: {
      type: obj.type as ClientMessageType,
      seq,
      clientTs,
      payload,
    },
  };
}

export function clampSettingsUpdate(
  current: RoomSettings,
  patch: Record<string, unknown>,
  minPlayers: number,
  maxAllowedPlayers: number
): RoomSettings {
  const next: RoomSettings = { ...current, customOptions: { ...current.customOptions } };

  if (typeof patch.maxPlayers === 'number' && Number.isFinite(patch.maxPlayers)) {
    next.maxPlayers = Math.max(minPlayers, Math.min(maxAllowedPlayers, Math.floor(patch.maxPlayers)));
  }
  if (typeof patch.isPrivate === 'boolean') {
    next.isPrivate = patch.isPrivate;
  }
  if (typeof patch.chatEnabled === 'boolean') {
    next.chatEnabled = patch.chatEnabled;
  }
  if (typeof patch.allowSpectators === 'boolean') {
    next.allowSpectators = patch.allowSpectators;
  }
  if (typeof patch.mapId === 'string' && patch.mapId.length <= 40) {
    next.mapId = patch.mapId;
  }
  if (typeof patch.modeId === 'string' && patch.modeId.length <= 40) {
    next.modeId = patch.modeId;
  }
  if (typeof patch.durationSeconds === 'number' && Number.isFinite(patch.durationSeconds)) {
    next.durationSeconds = Math.max(15, Math.min(1800, Math.floor(patch.durationSeconds)));
  }
  if (patch.difficulty === 'Easy' || patch.difficulty === 'Medium' || patch.difficulty === 'Hard') {
    next.difficulty = patch.difficulty;
  }
  if (patch.customOptions && typeof patch.customOptions === 'object' && !Array.isArray(patch.customOptions)) {
    for (const [k, v] of Object.entries(patch.customOptions as Record<string, unknown>)) {
      if (k.length <= 32 && (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean')) {
        next.customOptions[k] = typeof v === 'string' ? v.slice(0, 32) : v;
      }
    }
  }
  return next;
}
