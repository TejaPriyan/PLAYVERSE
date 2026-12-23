import {
  PROTOCOL_VERSION,
  type ClientMessageType,
  type ServerEnvelope,
} from '@playverse/game-protocol';
import type {
  AchievementDef,
  ChatMessage,
  MatchResultSummary,
  PlayerIdentity,
  RoomSnapshot,
} from '@playverse/shared-types';
import {
  apiFetch,
  getReconnectTokenForRoom,
  getStoredSessionToken,
  saveReconnectTokenForRoom,
  setStoredSessionToken,
} from './api';
import { soundEngine } from './audio';
import { usePlayverseStore } from './store';

class PlayverseRealtimeClient {
  private ws: WebSocket | null = null;
  private seq = 1;
  private authenticated = false;
  private desiredRoomCode: string | null = null;
  private desiredSpectator = false;
  private pendingQueue: { type: ClientMessageType; payload: Record<string, unknown> }[] = [];
  private reconnectAttempts = 0;
  private readonly maxReconnectAttempts = 8;
  private reconnectTimer: number | null = null;
  private pingInterval: number | null = null;
  private initialized = false;
  private bootstrapPromise: Promise<void> | null = null;
  private pendingLeaveTimer: number | null = null;

  public async bootstrap(): Promise<void> {
    if (typeof window === 'undefined') return;
    if (this.bootstrapPromise) return this.bootstrapPromise;
    if (this.initialized) return;
    this.initialized = true;

    this.bootstrapPromise = (async () => {
      try {
        const me = await apiFetch<{ identity: PlayerIdentity; sessionToken: string }>(
          '/api/auth/me?autoGuest=1'
        );
        setStoredSessionToken(me.sessionToken);
        usePlayverseStore.getState().setSession(me.identity, me.sessionToken);
      } catch {
        // Will retry via WebSocket auth:hello fallback
      }
      this.connect();
    })();
    return this.bootstrapPromise;
  }

  private resolveWsUrl(): string {
    const envUrl = process.env.NEXT_PUBLIC_WS_URL;
    if (envUrl && envUrl.trim().length > 0) return envUrl.trim();
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}/ws`;
  }

  public connect(): void {
    if (typeof window === 'undefined') return;
    if (this.bootstrapPromise && !getStoredSessionToken()) {
      void this.bootstrapPromise;
      return;
    }
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    const store = usePlayverseStore.getState();
    store.setConnectionState(
      this.reconnectAttempts > 0 ? 'reconnecting' : 'connecting',
      this.reconnectAttempts
    );

    const ws = new WebSocket(this.resolveWsUrl());
    this.ws = ws;
    this.authenticated = false;

    ws.onopen = () => {
      this.reconnectAttempts = 0;
      const token = getStoredSessionToken() || undefined;
      this.sendRaw('auth:hello', {
        sessionToken: token,
        protocolVersion: PROTOCOL_VERSION,
      });

      if (this.pingInterval !== null) window.clearInterval(this.pingInterval);
      this.pingInterval = window.setInterval(() => {
        if (this.ws?.readyState === WebSocket.OPEN) {
          this.sendRaw('ping', {});
        }
      }, 7500);
    };

    ws.onmessage = (ev) => {
      let env: ServerEnvelope;
      try {
        env = JSON.parse(String(ev.data)) as ServerEnvelope;
      } catch {
        return;
      }
      this.handleEnvelope(env);
    };

    ws.onclose = () => {
      this.authenticated = false;
      if (this.pingInterval !== null) {
        window.clearInterval(this.pingInterval);
        this.pingInterval = null;
      }
      this.scheduleReconnect();
    };

    ws.onerror = () => {
      // Handled by onclose
    };
  }

  private scheduleReconnect(): void {
    if (typeof window === 'undefined') return;
    if (this.reconnectTimer !== null) window.clearTimeout(this.reconnectTimer);

    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      usePlayverseStore.getState().setConnectionState('offline', this.reconnectAttempts);
      return;
    }

    this.reconnectAttempts += 1;
    usePlayverseStore.getState().setConnectionState('reconnecting', this.reconnectAttempts);

    // Bounded exponential backoff + jitter
    const expDelay = Math.min(8000, 420 * Math.pow(1.85, this.reconnectAttempts - 1));
    const jitter = Math.floor(Math.random() * 260);
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, expDelay + jitter);
  }

  public manualReconnect(): void {
    this.reconnectAttempts = 0;
    this.connect();
  }

  public reauthenticateWithNewToken(token: string, identity: PlayerIdentity): void {
    setStoredSessionToken(token);
    usePlayverseStore.getState().setSession(identity, token);
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.sendRaw('auth:hello', {
        sessionToken: token,
        protocolVersion: PROTOCOL_VERSION,
      });
    } else {
      this.connect();
    }
  }

  public joinRoom(code: string, asSpectator = false): void {
    const clean = code.trim().toUpperCase();
    this.desiredRoomCode = clean;
    this.desiredSpectator = asSpectator;
    usePlayverseStore.getState().setRoomError(null);

    const reconnectToken = getReconnectTokenForRoom(clean);
    this.send('room:join', {
      code: clean,
      ...(reconnectToken ? { reconnectToken } : {}),
      asSpectator,
    });
  }

  public leaveRoom(): void {
    this.desiredRoomCode = null;
    this.desiredSpectator = false;
    this.send('room:leave', {});
    usePlayverseStore.getState().clearRoomSession();
  }

  public sendGameAction(gameId: string, action: string, data: Record<string, unknown> = {}): void {
    this.send('game:action', { gameId, action, data });
  }

  public send(type: ClientMessageType, payload: Record<string, unknown> = {}): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.authenticated) {
      this.pendingQueue.push({ type, payload });
      if (this.pendingQueue.length > 40) this.pendingQueue.shift();
      this.connect();
      return;
    }
    this.sendRaw(type, payload);
  }

  private sendRaw(type: ClientMessageType, payload: Record<string, unknown>): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const envelope = {
      type,
      seq: this.seq++,
      clientTs: Date.now(),
      payload,
    };
    this.ws.send(JSON.stringify(envelope));
  }

  private handleEnvelope(env: ServerEnvelope): void {
    const store = usePlayverseStore.getState();

    switch (env.type) {
      case 'auth:welcome': {
        const p = env.payload as { player: PlayerIdentity; sessionToken?: string };
        if (p.sessionToken) setStoredSessionToken(p.sessionToken);
        store.setSession(p.player, p.sessionToken || getStoredSessionToken() || '');
        store.setConnectionState('connected', 0);
        this.authenticated = true;

        // Rejoin desired room automatically on connect / reconnect!
        if (this.desiredRoomCode) {
          const reconnectToken = getReconnectTokenForRoom(this.desiredRoomCode);
          this.sendRaw('room:join', {
            code: this.desiredRoomCode,
            ...(reconnectToken ? { reconnectToken } : {}),
            asSpectator: this.desiredSpectator,
          });
        }

        // Flush queued commands (skipping duplicate room:join if already sent above)
        const queued = [...this.pendingQueue];
        this.pendingQueue = [];
        for (const item of queued) {
          if (item.type === 'room:join' && item.payload.code === this.desiredRoomCode) continue;
          this.sendRaw(item.type, item.payload);
        }
        return;
      }

      case 'pong': {
        const p = env.payload as { clientTs: number };
        if (p.clientTs) {
          const rtt = Math.max(1, Date.now() - p.clientTs);
          store.setPingMs(rtt);
        }
        return;
      }

      case 'room:state': {
        const p = env.payload as {
          room: RoomSnapshot;
          reconnectToken?: string;
          chatHistory?: ChatMessage[];
        };
        const prevStatus = store.activeRoom?.status;
        if (p.reconnectToken) {
          saveReconnectTokenForRoom(p.room.code, p.reconnectToken);
        }
        store.setActiveRoom(p.room, p.chatHistory);
        store.recordRecentlyPlayed(p.room.gameId);
        if (prevStatus !== 'in_progress' && p.room.status === 'in_progress') {
          store.setMatchResults(null, []);
          soundEngine.play('matchStart');
        }
        return;
      }

      case 'game:state': {
        const p = env.payload as { gameId: string; state: unknown };
        store.setGameState(p.state);
        return;
      }

      case 'game:event': {
        const p = env.payload as { event: string };
        if (['mark_placed', 'disc_dropped', 'chess_move', 'ludo_dice'].includes(p.event)) {
          soundEngine.play('move');
        } else if (['ludo_capture', 'word_solved', 'kart_lap', 'pickup', 'orb_pickup'].includes(p.event)) {
          soundEngine.play('capture');
        } else if (['elimination', 'reflex_hit', 'false_start', 'ring_out'].includes(p.event)) {
          soundEngine.play('hit');
        } else if (['bomb_explode'].includes(p.event)) {
          soundEngine.play('explosion');
        } else if (['drift_boost', 'pad_boost', 'chaos_dash', 'reflex_signal', 'race_go', 'kart_go'].includes(p.event)) {
          soundEngine.play('boost');
        }
        return;
      }

      case 'match:results': {
        const p = env.payload as {
          results: MatchResultSummary;
          unlockedAchievements: AchievementDef[];
        };
        store.setMatchResults(p.results, p.unlockedAchievements || []);
        const myId = store.identity?.id;
        const won = myId ? p.results.winnerIds.includes(myId) : false;
        soundEngine.play(won || p.results.isDraw ? 'victory' : 'defeat');

        if (p.unlockedAchievements && p.unlockedAchievements.length > 0) {
          setTimeout(() => soundEngine.play('achievement'), 450);
          for (const ach of p.unlockedAchievements) {
            store.pushToast({
              kind: 'achievement',
              title: `Achievement Unlocked: ${ach.title}`,
              message: `+${ach.xpReward} XP — ${ach.description}`,
            });
          }
        }
        return;
      }

      case 'chat:message': {
        const msg = env.payload as ChatMessage;
        store.pushChatMessage(msg);
        return;
      }

      case 'room:kicked': {
        const p = env.payload as { reason: string };
        this.desiredRoomCode = null;
        store.clearRoomSession();
        store.pushToast({
          kind: 'error',
          title: 'Removed from Room',
          message: p.reason,
        });
        return;
      }

      case 'room:closed': {
        this.desiredRoomCode = null;
        store.clearRoomSession();
        return;
      }

      case 'social:notification': {
        const p = env.payload as {
          kind: string;
          fromName: string;
          roomCode?: string;
          gameTitle?: string;
        };
        soundEngine.play('notification');
        if (p.kind === 'game_invite' && p.roomCode) {
          store.pushToast({
            kind: 'invite',
            title: `${p.fromName} invited you!`,
            message: `Join ${p.gameTitle || 'their match'} (Code: ${p.roomCode})`,
            actionLabel: 'Join Room',
            actionHref: `/join/${p.roomCode}`,
          });
        } else if (p.kind === 'friend_request') {
          store.pushToast({
            kind: 'info',
            title: 'New Friend Request',
            message: `${p.fromName} sent you a friend request.`,
            actionLabel: 'View Social',
            actionHref: '/social',
          });
        } else if (p.kind === 'friend_accepted') {
          store.pushToast({
            kind: 'success',
            title: 'Friend Connected',
            message: `${p.fromName} accepted your friend request!`,
          });
        }
        return;
      }

      case 'error': {
        const p = env.payload as { code: string; message: string };
        soundEngine.play('error');
        if (
          [
            'INVALID_CODE',
            'ROOM_NOT_FOUND',
            'ROOM_FULL',
            'MATCH_ALREADY_STARTED',
            'ROOM_EXPIRED',
            'KICKED',
            'BLOCKED',
          ].includes(p.code)
        ) {
          this.desiredRoomCode = null;
          store.setRoomError(p);
        } else {
          store.pushToast({
            kind: 'error',
            title: p.code.replace(/_/g, ' '),
            message: p.message,
          });
        }
        return;
      }
    }
  }
}

export const realtimeClient = new PlayverseRealtimeClient();
