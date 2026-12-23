import crypto from 'node:crypto';
import {
  clampSettingsUpdate,
  isValidRoomCode,
  normalizeRoomCode,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  sanitizeChatText,
  type ProtocolErrorCode,
} from '@playverse/game-protocol';
import { getPlayableGameById } from '@playverse/game-registry';
import type {
  AchievementDef,
  ChatMessage,
  GamePluginMetadata,
  MatchResultSummary,
  PlayerIdentity,
  PublicRoomListing,
  RoomPlayer,
  RoomSettings,
  RoomSnapshot,
  RoomStatus,
} from '@playverse/shared-types';
import { PlayverseDatabase } from '../db/database.js';
import { createServerGameEngine, type ServerGameInstance } from '../games/index.js';
import { MetricsCollector } from '../monitoring/metrics.js';
import { signToken, verifyToken } from '../security/crypto.js';

export interface ManagedRoom {
  roomId: string;
  code: string;
  gameMeta: GamePluginMetadata;
  status: RoomStatus;
  hostId: string;
  players: RoomPlayer[];
  spectators: RoomPlayer[];
  settings: RoomSettings;
  createdAt: number;
  lastActivityAt: number;
  startedAt?: number;
  countdownEndsAt?: number;
  matchNumber: number;
  kickedPlayerIds: Set<string>;
  chatHistory: ChatMessage[];
  engine: ServerGameInstance | null;
  lastMatchResults: MatchResultSummary | null;
  countdownTimer: NodeJS.Timeout | null;
  disconnectTimers: Map<string, NodeJS.Timeout>;
}

export interface RoomBroadcaster {
  sendToPlayer: (playerId: string, type: string, payload: unknown) => void;
}

const BOT_NAMES = ['Nova [BOT]', 'Vortex [BOT]', 'Cipher [BOT]', 'Apex [BOT]', 'Echo [BOT]'];
const BOT_COLORS = ['#06b6d4', '#f97316', '#10b981', '#eab308', '#ec4899'];

export class RoomManager {
  private roomsByCode = new Map<string, ManagedRoom>();
  private roomCodeByPlayer = new Map<string, string>();
  private expiredCodes = new Map<string, number>();
  private gcInterval: NodeJS.Timeout | null = null;

  constructor(
    private readonly db: PlayverseDatabase,
    private readonly metrics: MetricsCollector,
    private readonly broadcaster: RoomBroadcaster,
    private readonly sessionSecret: string,
    private readonly options: {
      roomIdleTtlMs: number;
      reconnectGraceMs: number;
    }
  ) {
    this.gcInterval = setInterval(() => this.collectGarbage(), 15000);
  }

  public generateUniqueCode(): string {
    for (let attempt = 0; attempt < 50; attempt++) {
      let code = '';
      for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
        code += ROOM_CODE_ALPHABET[crypto.randomInt(0, ROOM_CODE_ALPHABET.length)];
      }
      if (!this.roomsByCode.has(code)) {
        this.expiredCodes.delete(code);
        return code;
      }
    }
    throw new Error('Unable to allocate unique room code.');
  }

  public createRoom(params: {
    host: PlayerIdentity;
    gameId: string;
    isPrivate?: boolean;
    modeId?: string;
    mapId?: string;
    maxPlayers?: number;
    withPracticeBot?: boolean;
  }): { ok: true; room: RoomSnapshot; reconnectToken: string } | { ok: false; code: ProtocolErrorCode; message: string } {
    const gameMeta = getPlayableGameById(params.gameId);
    if (!gameMeta) {
      this.metrics.roomCreationFailures += 1;
      return {
        ok: false,
        code: 'INVALID_ACTION',
        message: 'Selected game is not an active playable module.',
      };
    }

    // Leave any previous room cleanly first
    this.leaveCurrentRoom(params.host.id);

    const roomId = crypto.randomUUID();
    const code = this.generateUniqueCode();
    const now = Date.now();

    const defaultCustom: Record<string, string | number | boolean> = {};
    for (const s of gameMeta.configurableSettings) {
      defaultCustom[s.key] = s.defaultValue;
    }

    const validMap =
      gameMeta.maps.find((m) => m.id === params.mapId)?.id || gameMeta.maps[0]?.id || 'default';
    const validMode =
      gameMeta.modes.find((m) => m.id === params.modeId)?.id || gameMeta.modes[0]?.id || 'standard';
    const clampedMax = params.maxPlayers
      ? Math.max(gameMeta.minPlayers, Math.min(gameMeta.maxPlayers, params.maxPlayers))
      : gameMeta.maxPlayers;

    const settings: RoomSettings = {
      maxPlayers: clampedMax,
      isPrivate: params.isPrivate ?? true,
      chatEnabled: true,
      mapId: validMap,
      modeId: validMode,
      durationSeconds: gameMeta.estimatedDurationMinutes * 60,
      difficulty: gameMeta.difficulty,
      allowSpectators: true,
      customOptions: defaultCustom,
    };

    const hostRoomPlayer: RoomPlayer = {
      id: params.host.id,
      displayName: params.host.displayName,
      avatarColor: params.host.avatarColor,
      avatarIcon: params.host.avatarIcon,
      isGuest: params.host.isGuest,
      isBot: false,
      isHost: true,
      isReady: true,
      connected: true,
      team: gameMeta.supportsTeams ? 'A' : null,
      slotIndex: 0,
      pingMs: 12,
    };

    const room: ManagedRoom = {
      roomId,
      code,
      gameMeta,
      status: 'waiting',
      hostId: params.host.id,
      players: [hostRoomPlayer],
      spectators: [],
      settings,
      createdAt: now,
      lastActivityAt: now,
      matchNumber: 1,
      kickedPlayerIds: new Set(),
      chatHistory: [],
      engine: null,
      lastMatchResults: null,
      countdownTimer: null,
      disconnectTimers: new Map(),
    };

    if (params.withPracticeBot && room.players.length < room.settings.maxPlayers) {
      this.appendBotToRoom(room);
    }

    this.roomsByCode.set(code, room);
    this.roomCodeByPlayer.set(params.host.id, code);
    this.metrics.roomCreationsTotal += 1;

    try {
      this.db.recordRoomCreated({
        roomId,
        code,
        gameId: gameMeta.id,
        hostId: params.host.id,
        isPrivate: settings.isPrivate,
        maxPlayers: settings.maxPlayers,
        settingsJson: JSON.stringify(settings),
      });
    } catch {
      this.metrics.dbErrorsTotal += 1;
    }

    this.pushSystemChat(room, `${params.host.displayName} created room ${code}.`);
    const snapshot = this.toSnapshot(room);
    const reconnectToken = this.issueReconnectToken(params.host.id, code);
    return { ok: true, room: snapshot, reconnectToken };
  }

  public quickMatch(params: {
    player: PlayerIdentity;
    gameId: string;
  }): { ok: true; room: RoomSnapshot; reconnectToken: string } | { ok: false; code: ProtocolErrorCode; message: string } {
    const gameMeta = getPlayableGameById(params.gameId);
    if (!gameMeta) {
      return { ok: false, code: 'INVALID_ACTION', message: 'Unsupported game for Quick Match.' };
    }

    // Find an existing open public waiting room for this game where player is not blocked/kicked
    for (const room of this.roomsByCode.values()) {
      if (
        room.gameMeta.id === params.gameId &&
        !room.settings.isPrivate &&
        room.status === 'waiting' &&
        room.players.length < room.settings.maxPlayers &&
        !room.kickedPlayerIds.has(params.player.id) &&
        !this.db.isBlocked(room.hostId, params.player.id)
      ) {
        return this.joinRoom({
          player: params.player,
          rawCode: room.code,
        });
      }
    }

    // Otherwise create a public room ready for matchmaking
    return this.createRoom({
      host: params.player,
      gameId: params.gameId,
      isPrivate: false,
    });
  }

  public joinRoom(params: {
    player: PlayerIdentity;
    rawCode: string;
    reconnectToken?: string;
    asSpectator?: boolean;
  }): { ok: true; room: RoomSnapshot; reconnectToken: string } | { ok: false; code: ProtocolErrorCode; message: string } {
    this.metrics.joinAttemptsTotal += 1;
    const code = normalizeRoomCode(params.rawCode);

    if (!isValidRoomCode(code)) {
      this.metrics.joinFailures += 1;
      return {
        ok: false,
        code: 'INVALID_CODE',
        message: 'Enter a valid 6-character room code (for example, K7M2PX).',
      };
    }

    const room = this.roomsByCode.get(code);
    if (!room || room.status === 'closing') {
      this.metrics.joinFailures += 1;
      if (this.expiredCodes.has(code)) {
        return {
          ok: false,
          code: 'ROOM_EXPIRED',
          message: `Room ${code} has expired or closed.`,
        };
      }
      return {
        ok: false,
        code: 'ROOM_NOT_FOUND',
        message: `Room ${code} was not found. Double-check the code with your host.`,
      };
    }

    if (room.kickedPlayerIds.has(params.player.id)) {
      this.metrics.joinFailures += 1;
      return {
        ok: false,
        code: 'KICKED',
        message: 'You were removed from this room by the host.',
      };
    }

    if (this.db.isBlocked(room.hostId, params.player.id)) {
      this.metrics.joinFailures += 1;
      return {
        ok: false,
        code: 'BLOCKED',
        message: 'Unable to join this room due to player privacy settings.',
      };
    }

    // Check if player is reconnecting to an existing seat!
    const existingSeat = room.players.find((p) => p.id === params.player.id);
    if (existingSeat) {
      const timer = room.disconnectTimers.get(params.player.id);
      if (timer) {
        clearTimeout(timer);
        room.disconnectTimers.delete(params.player.id);
      }
      const wasDisconnected = !existingSeat.connected;
      existingSeat.connected = true;
      existingSeat.disconnectedAt = undefined;
      existingSeat.displayName = params.player.displayName;
      existingSeat.avatarColor = params.player.avatarColor;
      existingSeat.avatarIcon = params.player.avatarIcon;
      room.lastActivityAt = Date.now();
      this.roomCodeByPlayer.set(params.player.id, code);

      if (wasDisconnected) {
        this.metrics.reconnectionsSucceeded += 1;
        room.engine?.onPlayerReconnect(params.player.id);
        this.pushSystemChat(room, `${params.player.displayName} reconnected.`);
      }

      this.broadcastRoomState(room);
      this.syncActiveGameStateToPlayer(room, params.player.id);
      return {
        ok: true,
        room: this.toSnapshot(room),
        reconnectToken: this.issueReconnectToken(params.player.id, code),
      };
    }

    // Also check reconnectToken if a browser reloaded with a valid reconnect token
    if (params.reconnectToken) {
      const claims = verifyToken(params.reconnectToken, this.sessionSecret);
      if (
        claims &&
        claims.kind === 'reconnect' &&
        claims.roomCode === code &&
        claims.sub === params.player.id
      ) {
        const tokenSeat = room.players.find((p) => p.id === claims.sub);
        if (tokenSeat) {
          tokenSeat.connected = true;
          tokenSeat.disconnectedAt = undefined;
          const t = room.disconnectTimers.get(tokenSeat.id);
          if (t) {
            clearTimeout(t);
            room.disconnectTimers.delete(tokenSeat.id);
          }
          this.roomCodeByPlayer.set(tokenSeat.id, code);
          this.metrics.reconnectionsSucceeded += 1;
          this.broadcastRoomState(room);
          this.syncActiveGameStateToPlayer(room, tokenSeat.id);
          return {
            ok: true,
            room: this.toSnapshot(room),
            reconnectToken: params.reconnectToken,
          };
        }
      }
    }

    // Leave any OTHER room before joining a new one
    const prevCode = this.roomCodeByPlayer.get(params.player.id);
    if (prevCode && prevCode !== code) {
      this.leaveCurrentRoom(params.player.id);
    }

    if (room.status === 'in_progress' || room.status === 'starting') {
      if (params.asSpectator && room.settings.allowSpectators) {
        if (!room.spectators.some((s) => s.id === params.player.id)) {
          room.spectators.push({
            id: params.player.id,
            displayName: params.player.displayName,
            avatarColor: params.player.avatarColor,
            avatarIcon: params.player.avatarIcon,
            isGuest: params.player.isGuest,
            isBot: false,
            isHost: false,
            isReady: true,
            connected: true,
            team: null,
            slotIndex: room.spectators.length,
            pingMs: 15,
          });
        }
        this.roomCodeByPlayer.set(params.player.id, code);
        this.broadcastRoomState(room);
        this.syncActiveGameStateToPlayer(room, params.player.id);
        return {
          ok: true,
          room: this.toSnapshot(room),
          reconnectToken: this.issueReconnectToken(params.player.id, code),
        };
      }

      this.metrics.joinFailures += 1;
      return {
        ok: false,
        code: 'MATCH_ALREADY_STARTED',
        message: 'That match is already in progress. Wait for the lobby or join as spectator.',
      };
    }

    if (room.players.length >= room.settings.maxPlayers) {
      this.metrics.joinFailures += 1;
      return {
        ok: false,
        code: 'ROOM_FULL',
        message: `Room ${code} is full (${room.players.length}/${room.settings.maxPlayers} players).`,
      };
    }

    const nextSlot = room.players.length;
    const defaultTeam: 'A' | 'B' | null = room.gameMeta.supportsTeams
      ? nextSlot % 2 === 0
        ? 'A'
        : 'B'
      : null;

    const newPlayer: RoomPlayer = {
      id: params.player.id,
      displayName: params.player.displayName,
      avatarColor: params.player.avatarColor,
      avatarIcon: params.player.avatarIcon,
      isGuest: params.player.isGuest,
      isBot: false,
      isHost: false,
      isReady: true,
      connected: true,
      team: defaultTeam,
      slotIndex: nextSlot,
      pingMs: 14,
    };

    room.players.push(newPlayer);
    room.lastActivityAt = Date.now();
    this.roomCodeByPlayer.set(params.player.id, code);

    this.pushSystemChat(room, `${params.player.displayName} joined the lobby.`);
    this.broadcastRoomState(room);

    return {
      ok: true,
      room: this.toSnapshot(room),
      reconnectToken: this.issueReconnectToken(params.player.id, code),
    };
  }

  public setPlayerReady(playerId: string, ready: boolean): { ok: boolean; error?: string } {
    const room = this.getRoomForPlayer(playerId);
    if (!room) return { ok: false, error: 'Not in a room.' };
    const p = room.players.find((pl) => pl.id === playerId);
    if (!p) return { ok: false, error: 'Spectators cannot ready up.' };
    p.isReady = Boolean(ready);
    room.lastActivityAt = Date.now();
    this.broadcastRoomState(room);
    return { ok: true };
  }

  public setPlayerTeam(playerId: string, team: 'A' | 'B' | null): { ok: boolean; error?: string } {
    const room = this.getRoomForPlayer(playerId);
    if (!room) return { ok: false, error: 'Not in a room.' };
    const p = room.players.find((pl) => pl.id === playerId);
    if (!p) return { ok: false, error: 'Not a seated player.' };
    p.team = team === 'A' || team === 'B' ? team : null;
    this.broadcastRoomState(room);
    return { ok: true };
  }

  public updateRoomSettings(
    actorId: string,
    patch: Record<string, unknown>
  ): { ok: boolean; code?: ProtocolErrorCode; error?: string } {
    const room = this.getRoomForPlayer(actorId);
    if (!room) return { ok: false, code: 'ROOM_NOT_FOUND', error: 'Not in a room.' };
    if (room.hostId !== actorId) {
      return { ok: false, code: 'UNAUTHORIZED', error: 'Only the host can modify room settings.' };
    }
    if (room.status === 'in_progress' || room.status === 'starting') {
      return { ok: false, code: 'INVALID_ACTION', error: 'Cannot change settings during an active match.' };
    }

    room.settings = clampSettingsUpdate(
      room.settings,
      patch,
      Math.max(room.gameMeta.minPlayers, room.players.length),
      room.gameMeta.maxPlayers
    );

    // Ensure mapId and modeId exist on the game
    if (!room.gameMeta.maps.some((m) => m.id === room.settings.mapId)) {
      room.settings.mapId = room.gameMeta.maps[0]?.id || 'default';
    }
    if (!room.gameMeta.modes.some((m) => m.id === room.settings.modeId)) {
      room.settings.modeId = room.gameMeta.modes[0]?.id || 'standard';
    }

    room.lastActivityAt = Date.now();
    this.broadcastRoomState(room);
    return { ok: true };
  }

  public addPracticeBot(actorId: string): { ok: boolean; code?: ProtocolErrorCode; error?: string } {
    const room = this.getRoomForPlayer(actorId);
    if (!room) return { ok: false, code: 'ROOM_NOT_FOUND', error: 'Not in a room.' };
    if (room.hostId !== actorId) {
      return { ok: false, code: 'UNAUTHORIZED', error: 'Only the host can add a practice bot.' };
    }
    if (room.status !== 'waiting' && room.status !== 'completed') {
      return { ok: false, code: 'INVALID_ACTION', error: 'Bots can only be added in the lobby.' };
    }
    if (room.players.length >= room.settings.maxPlayers) {
      return { ok: false, code: 'ROOM_FULL', error: 'Room is already at max capacity.' };
    }

    const bot = this.appendBotToRoom(room);
    this.pushSystemChat(room, `${bot.displayName} added to lobby.`);
    this.broadcastRoomState(room);
    return { ok: true };
  }

  public removePracticeBot(actorId: string): { ok: boolean; code?: ProtocolErrorCode; error?: string } {
    const room = this.getRoomForPlayer(actorId);
    if (!room) return { ok: false, code: 'ROOM_NOT_FOUND', error: 'Not in a room.' };
    if (room.hostId !== actorId) {
      return { ok: false, code: 'UNAUTHORIZED', error: 'Only the host can remove bots.' };
    }
    const idx = room.players.findLastIndex((p) => p.isBot);
    if (idx < 0) return { ok: false, code: 'INVALID_ACTION', error: 'No practice bots in lobby.' };
    const [removed] = room.players.splice(idx, 1);
    room.players.forEach((p, i) => (p.slotIndex = i));
    this.pushSystemChat(room, `${removed.displayName} removed.`);
    this.broadcastRoomState(room);
    return { ok: true };
  }

  private appendBotToRoom(room: ManagedRoom): RoomPlayer {
    const botIndex = room.players.filter((p) => p.isBot).length;
    const bot: RoomPlayer = {
      id: `bot_${crypto.randomUUID().slice(0, 8)}`,
      displayName: BOT_NAMES[botIndex % BOT_NAMES.length],
      avatarColor: BOT_COLORS[botIndex % BOT_COLORS.length],
      avatarIcon: 'Cpu',
      isGuest: false,
      isBot: true,
      isHost: false,
      isReady: true,
      connected: true,
      team: room.gameMeta.supportsTeams ? (room.players.length % 2 === 0 ? 'A' : 'B') : null,
      slotIndex: room.players.length,
      pingMs: 1,
    };
    room.players.push(bot);
    return bot;
  }

  public kickPlayer(
    actorId: string,
    targetPlayerId: string
  ): { ok: boolean; code?: ProtocolErrorCode; error?: string } {
    const room = this.getRoomForPlayer(actorId);
    if (!room) return { ok: false, code: 'ROOM_NOT_FOUND', error: 'Not in a room.' };
    if (room.hostId !== actorId) {
      return { ok: false, code: 'UNAUTHORIZED', error: 'Only the host can remove players.' };
    }
    if (targetPlayerId === actorId) {
      return { ok: false, code: 'INVALID_ACTION', error: 'Host cannot kick themselves.' };
    }

    const idx = room.players.findIndex((p) => p.id === targetPlayerId);
    if (idx < 0) return { ok: false, code: 'INVALID_ACTION', error: 'Player not in room.' };

    const [removed] = room.players.splice(idx, 1);
    room.players.forEach((p, i) => (p.slotIndex = i));
    if (!removed.isBot) {
      room.kickedPlayerIds.add(targetPlayerId);
      this.roomCodeByPlayer.delete(targetPlayerId);
      const t = room.disconnectTimers.get(targetPlayerId);
      if (t) {
        clearTimeout(t);
        room.disconnectTimers.delete(targetPlayerId);
      }
      this.broadcaster.sendToPlayer(targetPlayerId, 'room:kicked', {
        roomCode: room.code,
        reason: 'Removed from lobby by the room host.',
      });
    }
    this.pushSystemChat(room, `${removed.displayName} was removed from the room.`);
    this.broadcastRoomState(room);
    return { ok: true };
  }

  public switchGame(
    actorId: string,
    newGameId: string
  ): { ok: boolean; code?: ProtocolErrorCode; error?: string } {
    const room = this.getRoomForPlayer(actorId);
    if (!room) return { ok: false, code: 'ROOM_NOT_FOUND', error: 'Not in a room.' };
    if (room.hostId !== actorId) {
      return { ok: false, code: 'UNAUTHORIZED', error: 'Only the host can switch the game.' };
    }
    if (room.status === 'in_progress' || room.status === 'starting') {
      return { ok: false, code: 'INVALID_ACTION', error: 'Finish the active match before switching games.' };
    }

    const nextMeta = getPlayableGameById(newGameId);
    if (!nextMeta) {
      return { ok: false, code: 'INVALID_ACTION', error: 'Selected game is not playable.' };
    }
    if (room.players.filter((p) => !p.isBot).length > nextMeta.maxPlayers) {
      return {
        ok: false,
        code: 'ROOM_FULL',
        error: `${nextMeta.title} supports at most ${nextMeta.maxPlayers} players.`,
      };
    }

    // Trim extra bots if new game has smaller maxPlayers
    while (room.players.length > nextMeta.maxPlayers && room.players.some((p) => p.isBot)) {
      const bIdx = room.players.findLastIndex((p) => p.isBot);
      if (bIdx >= 0) room.players.splice(bIdx, 1);
    }
    room.players.forEach((p, idx) => (p.slotIndex = idx));

    room.engine?.dispose();
    room.engine = null;
    room.lastMatchResults = null;
    room.gameMeta = nextMeta;
    room.status = 'waiting';

    const customOptions: Record<string, string | number | boolean> = {};
    for (const s of nextMeta.configurableSettings) {
      customOptions[s.key] = s.defaultValue;
    }
    room.settings.maxPlayers = Math.max(room.players.length, nextMeta.maxPlayers);
    room.settings.mapId = nextMeta.maps[0]?.id || 'default';
    room.settings.modeId = nextMeta.modes[0]?.id || 'standard';
    room.settings.customOptions = customOptions;

    this.pushSystemChat(room, `Host switched the game to ${nextMeta.title}!`);
    this.broadcastRoomState(room);
    return { ok: true };
  }

  public startMatch(actorId: string): { ok: boolean; code?: ProtocolErrorCode; error?: string } {
    const room = this.getRoomForPlayer(actorId);
    if (!room) return { ok: false, code: 'ROOM_NOT_FOUND', error: 'Not in a room.' };
    if (room.hostId !== actorId) {
      return { ok: false, code: 'UNAUTHORIZED', error: 'Only the room host can start the match.' };
    }
    if (room.status === 'in_progress' || room.status === 'starting') {
      return { ok: false, code: 'INVALID_ACTION', error: 'Match is already running.' };
    }
    if (room.players.length < room.gameMeta.minPlayers) {
      return {
        ok: false,
        code: 'INVALID_ACTION',
        error: `${room.gameMeta.title} requires at least ${room.gameMeta.minPlayers} players (invite a friend or click Add Practice Bot).`,
      };
    }

    this.launchEngineNow(room);
    return { ok: true };
  }

  public startRematch(actorId: string): { ok: boolean; code?: ProtocolErrorCode; error?: string } {
    const room = this.getRoomForPlayer(actorId);
    if (!room) return { ok: false, code: 'ROOM_NOT_FOUND', error: 'Not in a room.' };
    if (room.hostId !== actorId) {
      return { ok: false, code: 'UNAUTHORIZED', error: 'Only the host can launch a rematch.' };
    }
    if (room.status !== 'completed') {
      return { ok: false, code: 'INVALID_ACTION', error: 'Match must complete before rematching.' };
    }
    if (room.players.length < room.gameMeta.minPlayers) {
      room.status = 'waiting';
      this.broadcastRoomState(room);
      return { ok: false, code: 'INVALID_ACTION', error: 'Not enough players remaining for rematch.' };
    }

    room.matchNumber += 1;
    this.launchEngineNow(room);
    return { ok: true };
  }

  public returnRoomToLobby(actorId: string): { ok: boolean; code?: ProtocolErrorCode; error?: string } {
    const room = this.getRoomForPlayer(actorId);
    if (!room) return { ok: false, code: 'ROOM_NOT_FOUND', error: 'Not in a room.' };
    if (room.hostId !== actorId) {
      return { ok: false, code: 'UNAUTHORIZED', error: 'Only the host can return the room to lobby.' };
    }
    room.engine?.dispose();
    room.engine = null;
    room.status = 'waiting';
    room.startedAt = undefined;
    this.broadcastRoomState(room);
    return { ok: true };
  }

  private launchEngineNow(room: ManagedRoom): void {
    room.engine?.dispose();
    room.lastMatchResults = null;
    room.status = 'in_progress';
    room.startedAt = Date.now();
    room.lastActivityAt = room.startedAt;
    this.db.updateRoomStatus(room.roomId, 'in_progress');

    room.engine = createServerGameEngine({
      roomId: room.roomId,
      roomCode: room.code,
      gameId: room.gameMeta.id,
      players: room.players,
      settings: room.settings,
      matchNumber: room.matchNumber,
      emitState: () => this.broadcastGameState(room),
      emitEvent: (event, data) => this.broadcastToAllMembers(room, 'game:event', { gameId: room.gameMeta.id, event, data }),
      onFinish: () => this.finalizeMatch(room),
      recordTickDuration: (ms) => this.metrics.recordTickDuration(ms),
    });

    this.broadcastRoomState(room);
    room.engine.start();
  }

  public handleGameAction(
    playerId: string,
    gameId: string,
    action: string,
    data: Record<string, unknown>
  ): { ok: boolean; code?: ProtocolErrorCode; error?: string } {
    const room = this.getRoomForPlayer(playerId);
    if (!room || !room.engine || room.status !== 'in_progress') {
      return { ok: false, code: 'INVALID_ACTION', error: 'No active match in progress.' };
    }
    if (room.gameMeta.id !== gameId) {
      return { ok: false, code: 'INVALID_ACTION', error: 'Game ID mismatch.' };
    }
    if (!room.players.some((p) => p.id === playerId)) {
      return { ok: false, code: 'UNAUTHORIZED', error: 'Only active match participants can submit moves.' };
    }

    room.lastActivityAt = Date.now();
    const res = room.engine.handleAction(playerId, action, data);
    if (!res.ok) {
      return { ok: false, code: 'INVALID_ACTION', error: res.error || 'Illegal game action.' };
    }
    return { ok: true };
  }

  private finalizeMatch(room: ManagedRoom): void {
    if (!room.engine || room.status === 'completed') return;
    const outcome = room.engine.getOutcome();
    if (!outcome) return;

    const endedAtMs = Date.now();
    room.status = 'completed';
    room.lastActivityAt = endedAtMs;
    this.db.updateRoomStatus(room.roomId, 'completed');

    const rawRankings = outcome.rankings.map((rk) => {
      const rp = room.players.find((p) => p.id === rk.playerId);
      return {
        playerId: rk.playerId,
        displayName: rp?.displayName || 'Player',
        avatarColor: rp?.avatarColor || '#8b5cf6',
        avatarIcon: rp?.avatarIcon || 'Gamepad2',
        isBot: rp?.isBot ?? false,
        rank: rk.rank,
        score: rk.score,
        isWinner: rk.isWinner,
        stats: rk.stats,
      };
    });

    let summary: MatchResultSummary;
    let unlockedByPlayer: Record<string, AchievementDef[]> = {};

    try {
      const persisted = this.db.persistMatchOutcome({
        matchId: crypto.randomUUID(),
        roomId: room.roomId,
        roomCode: room.code,
        gameId: room.gameMeta.id,
        gameTitle: room.gameMeta.title,
        modeId: room.settings.modeId,
        mapId: room.settings.mapId,
        startedAtMs: room.startedAt || endedAtMs - 5000,
        endedAtMs,
        isDraw: outcome.isDraw,
        rawRankings,
      });
      summary = persisted.summary;
      unlockedByPlayer = persisted.unlockedByPlayer;
    } catch {
      this.metrics.dbErrorsTotal += 1;
      summary = {
        matchId: crypto.randomUUID(),
        roomId: room.roomId,
        roomCode: room.code,
        gameId: room.gameMeta.id,
        gameTitle: room.gameMeta.title,
        modeId: room.settings.modeId,
        winnerIds: rawRankings.filter((r) => r.isWinner).map((r) => r.playerId),
        winnerNames: rawRankings.filter((r) => r.isWinner).map((r) => r.displayName),
        isDraw: outcome.isDraw,
        durationMs: Math.max(500, endedAtMs - (room.startedAt || endedAtMs)),
        finishedAt: new Date(endedAtMs).toISOString(),
        rankings: rawRankings.map((r) => ({ ...r, xpEarned: 50, eloDelta: 0 })),
      };
    }

    room.lastMatchResults = summary;
    room.engine.dispose();

    this.broadcastRoomState(room);
    for (const member of [...room.players, ...room.spectators]) {
      if (member.isBot || !member.connected) continue;
      this.broadcaster.sendToPlayer(member.id, 'match:results', {
        results: summary,
        unlockedAchievements: unlockedByPlayer[member.id] || [],
      });
    }
  }

  public sendChat(
    playerId: string,
    rawText: string,
    emote?: string
  ): { ok: boolean; code?: ProtocolErrorCode; error?: string } {
    const room = this.getRoomForPlayer(playerId);
    if (!room) return { ok: false, code: 'ROOM_NOT_FOUND', error: 'Not in a room.' };
    if (!room.settings.chatEnabled) {
      return { ok: false, code: 'CHAT_DISABLED', error: 'Chat has been disabled by the room host.' };
    }

    const member =
      room.players.find((p) => p.id === playerId) ||
      room.spectators.find((s) => s.id === playerId);
    if (!member) return { ok: false, code: 'UNAUTHORIZED', error: 'Not a room member.' };

    const cleanText = sanitizeChatText(rawText);
    const cleanEmote = typeof emote === 'string' ? emote.slice(0, 16) : undefined;
    if (!cleanText && !cleanEmote) {
      return { ok: false, code: 'INVALID_ACTION', error: 'Empty chat message.' };
    }

    const msg: ChatMessage = {
      id: crypto.randomUUID(),
      roomCode: room.code,
      senderId: member.id,
      senderName: member.displayName,
      senderColor: member.avatarColor,
      text: cleanText,
      emote: cleanEmote,
      scope: room.status === 'in_progress' ? 'match' : 'lobby',
      createdAt: Date.now(),
    };

    room.chatHistory.push(msg);
    if (room.chatHistory.length > 60) room.chatHistory.shift();
    this.broadcastToAllMembers(room, 'chat:message', msg);
    return { ok: true };
  }

  public handleSocketDisconnect(playerId: string): void {
    const code = this.roomCodeByPlayer.get(playerId);
    if (!code) return;
    const room = this.roomsByCode.get(code);
    if (!room) {
      this.roomCodeByPlayer.delete(playerId);
      return;
    }

    // Spectators leave immediately on disconnect
    const specIdx = room.spectators.findIndex((s) => s.id === playerId);
    if (specIdx >= 0) {
      room.spectators.splice(specIdx, 1);
      this.roomCodeByPlayer.delete(playerId);
      this.broadcastRoomState(room);
      return;
    }

    const player = room.players.find((p) => p.id === playerId);
    if (!player) return;

    player.connected = false;
    player.disconnectedAt = Date.now();
    room.engine?.onPlayerDisconnect(playerId);

    // If host disconnected while in lobby and another connected human is present, migrate host promptly
    if (room.hostId === playerId && room.status !== 'in_progress') {
      this.migrateHostIfPossible(room);
    }

    this.broadcastRoomState(room);

    const existingTimer = room.disconnectTimers.get(playerId);
    if (existingTimer) clearTimeout(existingTimer);

    const timer = setTimeout(() => {
      room.disconnectTimers.delete(playerId);
      const stillSeat = room.players.find((p) => p.id === playerId);
      if (stillSeat && !stillSeat.connected) {
        this.removePlayerPermanently(room, playerId, 'disconnected');
      }
    }, this.options.reconnectGraceMs);

    room.disconnectTimers.set(playerId, timer);
  }

  public leaveCurrentRoom(playerId: string): void {
    const code = this.roomCodeByPlayer.get(playerId);
    if (!code) return;
    const room = this.roomsByCode.get(code);
    this.roomCodeByPlayer.delete(playerId);
    if (!room) return;

    const specIdx = room.spectators.findIndex((s) => s.id === playerId);
    if (specIdx >= 0) {
      room.spectators.splice(specIdx, 1);
      this.broadcastRoomState(room);
      return;
    }

    this.removePlayerPermanently(room, playerId, 'left');
  }

  private removePlayerPermanently(room: ManagedRoom, playerId: string, reason: 'left' | 'disconnected'): void {
    const t = room.disconnectTimers.get(playerId);
    if (t) {
      clearTimeout(t);
      room.disconnectTimers.delete(playerId);
    }
    this.roomCodeByPlayer.delete(playerId);

    const idx = room.players.findIndex((p) => p.id === playerId);
    if (idx < 0) return;
    const [removed] = room.players.splice(idx, 1);
    room.players.forEach((p, i) => (p.slotIndex = i));

    const remainingHumans = room.players.filter((p) => !p.isBot);
    if (remainingHumans.length === 0) {
      this.closeRoom(room);
      return;
    }

    if (room.hostId === playerId) {
      this.migrateHostIfPossible(room);
    }

    // If match was in progress and now fewer than 2 total competitors remain in a >=2P game, finish/return to lobby cleanly
    if (room.status === 'in_progress' && room.players.length < room.gameMeta.minPlayers) {
      room.engine?.dispose();
      room.engine = null;
      room.status = 'waiting';
      this.pushSystemChat(
        room,
        `${removed.displayName} ${reason} — match ended due to insufficient players.`
      );
    } else {
      this.pushSystemChat(room, `${removed.displayName} ${reason} the room.`);
    }

    this.broadcastRoomState(room);
  }

  private migrateHostIfPossible(room: ManagedRoom): void {
    const nextHost =
      room.players.find((p) => !p.isBot && p.connected) ||
      room.players.find((p) => !p.isBot);
    if (!nextHost) return;
    for (const p of room.players) p.isHost = p.id === nextHost.id;
    room.hostId = nextHost.id;
    this.pushSystemChat(room, `${nextHost.displayName} is now the room host.`);
  }

  public closeRoom(room: ManagedRoom): void {
    room.status = 'closing';
    room.engine?.dispose();
    room.engine = null;
    if (room.countdownTimer) clearTimeout(room.countdownTimer);
    for (const timer of room.disconnectTimers.values()) clearTimeout(timer);
    room.disconnectTimers.clear();

    for (const m of [...room.players, ...room.spectators]) {
      if (!m.isBot) {
        this.roomCodeByPlayer.delete(m.id);
        this.broadcaster.sendToPlayer(m.id, 'room:closed', { roomCode: room.code });
      }
    }

    this.roomsByCode.delete(room.code);
    this.expiredCodes.set(room.code, Date.now());
    try {
      this.db.updateRoomStatus(room.roomId, 'closing', true);
    } catch {
      this.metrics.dbErrorsTotal += 1;
    }
  }

  private collectGarbage(): void {
    const now = Date.now();
    for (const [code, ts] of this.expiredCodes.entries()) {
      if (now - ts > 30 * 60 * 1000) this.expiredCodes.delete(code);
    }

    for (const room of this.roomsByCode.values()) {
      const anyConnectedHuman = room.players.some((p) => !p.isBot && p.connected);
      if (!anyConnectedHuman && now - room.lastActivityAt > this.options.reconnectGraceMs + 5000) {
        this.closeRoom(room);
      } else if (now - room.lastActivityAt > this.options.roomIdleTtlMs) {
        this.closeRoom(room);
      }
    }
  }

  public updatePlayerPing(playerId: string, pingMs: number): void {
    const room = this.getRoomForPlayer(playerId);
    if (!room) return;
    const p = room.players.find((pl) => pl.id === playerId);
    if (p) p.pingMs = Math.max(1, Math.min(999, Math.round(pingMs)));
  }

  public getRoomByCode(rawCode: string): ManagedRoom | undefined {
    return this.roomsByCode.get(normalizeRoomCode(rawCode));
  }

  public getRoomForPlayer(playerId: string): ManagedRoom | undefined {
    const code = this.roomCodeByPlayer.get(playerId);
    return code ? this.roomsByCode.get(code) : undefined;
  }

  public listPublicRooms(gameIdFilter?: string): PublicRoomListing[] {
    const list: PublicRoomListing[] = [];
    for (const room of this.roomsByCode.values()) {
      if (room.settings.isPrivate || room.status === 'closing') continue;
      if (gameIdFilter && room.gameMeta.id !== gameIdFilter) continue;
      const host = room.players.find((p) => p.id === room.hostId);
      list.push({
        roomId: room.roomId,
        code: room.code,
        gameId: room.gameMeta.id,
        gameTitle: room.gameMeta.title,
        hostName: host?.displayName || 'Host',
        playerCount: room.players.length,
        maxPlayers: room.settings.maxPlayers,
        status: room.status,
        modeId: room.settings.modeId,
        mapId: room.settings.mapId,
      });
    }
    return list;
  }

  public getRoomsByStatusCount(): Record<RoomStatus, number> {
    const counts: Record<RoomStatus, number> = {
      waiting: 0,
      starting: 0,
      in_progress: 0,
      completed: 0,
      closing: 0,
    };
    for (const r of this.roomsByCode.values()) {
      counts[r.status] += 1;
    }
    return counts;
  }

  public getPlayerRoomPresence(playerId: string): {
    roomCode?: string;
    gameTitle?: string;
    allowJoin: boolean;
  } {
    const room = this.getRoomForPlayer(playerId);
    if (!room) return { allowJoin: false };
    return {
      roomCode: room.code,
      gameTitle: room.gameMeta.title,
      allowJoin: room.status === 'waiting' && room.players.length < room.settings.maxPlayers,
    };
  }

  public toSnapshot(room: ManagedRoom): RoomSnapshot {
    return {
      roomId: room.roomId,
      code: room.code,
      gameId: room.gameMeta.id,
      gameTitle: room.gameMeta.title,
      status: room.status,
      hostId: room.hostId,
      players: room.players.map((p) => ({ ...p })),
      spectators: room.spectators.map((s) => ({ ...s })),
      settings: {
        ...room.settings,
        customOptions: { ...room.settings.customOptions },
      },
      createdAt: room.createdAt,
      startedAt: room.startedAt,
      countdownEndsAt: room.countdownEndsAt,
      invitePath: `/join/${room.code}`,
      matchNumber: room.matchNumber,
    };
  }

  private issueReconnectToken(playerId: string, roomCode: string): string {
    return signToken(
      {
        sub: playerId,
        kind: 'reconnect',
        roomCode,
        exp: Date.now() + 2 * 60 * 60 * 1000,
      },
      this.sessionSecret
    );
  }

  private pushSystemChat(room: ManagedRoom, text: string): void {
    const msg: ChatMessage = {
      id: crypto.randomUUID(),
      roomCode: room.code,
      senderId: 'system',
      senderName: 'PLAYVERSE',
      senderColor: '#06b6d4',
      text,
      scope: 'system',
      createdAt: Date.now(),
    };
    room.chatHistory.push(msg);
    if (room.chatHistory.length > 60) room.chatHistory.shift();
    this.broadcastToAllMembers(room, 'chat:message', msg);
  }

  public broadcastRoomState(room: ManagedRoom): void {
    const snapshot = this.toSnapshot(room);
    for (const member of [...room.players, ...room.spectators]) {
      if (member.isBot || !member.connected) continue;
      this.broadcaster.sendToPlayer(member.id, 'room:state', {
        room: snapshot,
        reconnectToken: this.issueReconnectToken(member.id, room.code),
        chatHistory: room.chatHistory,
      });
    }
  }

  public broadcastGameState(room: ManagedRoom): void {
    if (!room.engine) return;
    for (const member of [...room.players, ...room.spectators]) {
      if (member.isBot || !member.connected) continue;
      const state = room.engine.getStateForPlayer(member.id);
      this.broadcaster.sendToPlayer(member.id, 'game:state', {
        roomCode: room.code,
        gameId: room.gameMeta.id,
        state,
      });
    }
  }

  private syncActiveGameStateToPlayer(room: ManagedRoom, playerId: string): void {
    if (room.engine && room.status === 'in_progress') {
      const state = room.engine.getStateForPlayer(playerId);
      this.broadcaster.sendToPlayer(playerId, 'game:state', {
        roomCode: room.code,
        gameId: room.gameMeta.id,
        state,
      });
    } else if (room.status === 'completed' && room.lastMatchResults) {
      this.broadcaster.sendToPlayer(playerId, 'match:results', {
        results: room.lastMatchResults,
        unlockedAchievements: [],
      });
    }
  }

  private broadcastToAllMembers(room: ManagedRoom, type: string, payload: unknown): void {
    for (const member of [...room.players, ...room.spectators]) {
      if (member.isBot || !member.connected) continue;
      this.broadcaster.sendToPlayer(member.id, type, payload);
    }
  }

  public shutdownAll(): void {
    if (this.gcInterval) {
      clearInterval(this.gcInterval);
      this.gcInterval = null;
    }
    for (const room of Array.from(this.roomsByCode.values())) {
      this.closeRoom(room);
    }
  }
}
