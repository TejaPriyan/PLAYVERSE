import http from 'node:http';
import crypto from 'node:crypto';
import { URL } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';
import {
  isValidRoomCode,
  MAX_WS_PAYLOAD_BYTES,
  normalizeRoomCode,
  parseAndValidateClientEnvelope,
  PROTOCOL_VERSION,
  type ProtocolErrorCode,
  type ServerEnvelope,
} from '@playverse/game-protocol';
import {
  ALL_UNIVERSE_GAMES,
  getGameById,
  PLAYABLE_GAMES,
} from '@playverse/game-registry';
import type { PlatformHomeSummary, PlayerIdentity } from '@playverse/shared-types';
import { loadServerConfig, type ServerConfig } from './config/env.js';
import { PlayverseDatabase } from './db/database.js';
import { MetricsCollector } from './monitoring/metrics.js';
import { RoomManager } from './rooms/room-manager.js';
import {
  logger,
  signToken,
  SlidingWindowRateLimiter,
  verifyToken,
} from './security/crypto.js';

interface ConnectedClient {
  ws: WebSocket;
  ip: string;
  identity: PlayerIdentity | null;
  isAlive: boolean;
  msgLimiter: SlidingWindowRateLimiter;
  chatLimiter: SlidingWindowRateLimiter;
}

export interface GameServerInstance {
  httpServer: http.Server;
  wss: WebSocketServer;
  db: PlayverseDatabase;
  rooms: RoomManager;
  metrics: MetricsCollector;
  config: ServerConfig;
  listen: (port?: number, host?: string) => Promise<number>;
  close: () => Promise<void>;
}

export function createGameServerApp(configOverrides: Partial<ServerConfig> = {}): GameServerInstance {
  const config = loadServerConfig(configOverrides);
  const db = new PlayverseDatabase(config.sqliteDbPath, config.sessionSecret);
  const metrics = new MetricsCollector();

  const socketsByPlayerId = new Map<string, Set<WebSocket>>();
  const clients = new Set<ConnectedClient>();

  const roomCreateIpLimiter = new SlidingWindowRateLimiter(config.maxRoomsPerIpPerMinute, 60_000);
  const joinIpLimiter = new SlidingWindowRateLimiter(35, 60_000);
  const authIpLimiter = new SlidingWindowRateLimiter(30, 60_000);

  function sendEnvelope(ws: WebSocket, type: ServerEnvelope['type'], payload: unknown, ackSeq?: number): void {
    if (ws.readyState !== WebSocket.OPEN) return;
    const env: ServerEnvelope = {
      type,
      serverTs: Date.now(),
      ...(ackSeq !== undefined ? { ackSeq } : {}),
      payload,
    };
    ws.send(JSON.stringify(env));
    metrics.recordMessageSent(1);
  }

  function sendError(ws: WebSocket, code: ProtocolErrorCode, message: string, ackSeq?: number): void {
    sendEnvelope(ws, 'error', { code, message }, ackSeq);
  }

  function sendToPlayer(playerId: string, type: string, payload: unknown): void {
    const set = socketsByPlayerId.get(playerId);
    if (!set) return;
    for (const sock of set) {
      sendEnvelope(sock, type as ServerEnvelope['type'], payload);
    }
  }

  function isPlayerOnline(playerId: string): boolean {
    const set = socketsByPlayerId.get(playerId);
    return Boolean(set && set.size > 0);
  }

  const rooms = new RoomManager(
    db,
    metrics,
    { sendToPlayer },
    config.sessionSecret,
    {
      roomIdleTtlMs: config.roomIdleTtlMs,
      reconnectGraceMs: config.reconnectGraceMs,
    }
  );

  // ===================== HTTP HELPERS =====================

  class HttpStatusError extends Error {
    constructor(public readonly statusCode: number, message: string) {
      super(message);
    }
  }

  function isOriginAllowed(origin: string | undefined, hostHeader: string | undefined): boolean {
    if (!origin) return true;
    if (config.allowedOrigins.includes('*') || config.allowedOrigins.includes(origin)) {
      return true;
    }
    try {
      const parsed = new URL(origin);
      if (hostHeader && parsed.host === hostHeader) return true;
      if (
        config.nodeEnv !== 'production' &&
        (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
      ) {
        return true;
      }
    } catch {
      return false;
    }
    return false;
  }

  function setCorsHeaders(req: http.IncomingMessage, res: http.ServerResponse): void {
    const origin = req.headers.origin;
    res.setHeader('Vary', 'Origin');
    if (origin && isOriginAllowed(origin, req.headers.host)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,DELETE,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Admin-Token');
  }

  function sendJson(res: http.ServerResponse, status: number, body: unknown): void {
    if (status >= 500) metrics.apiErrorsTotal += 1;
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify(body));
  }

  async function readJsonBody(req: http.IncomingMessage, maxBytes = 16384): Promise<Record<string, unknown>> {
    return new Promise((resolve, reject) => {
      const chunks: Buffer[] = [];
      let total = 0;
      let rejected = false;
      req.on('data', (chunk: Buffer) => {
        if (rejected) return;
        total += chunk.length;
        if (total > maxBytes) {
          rejected = true;
          reject(new HttpStatusError(413, 'Request body too large.'));
          req.destroy();
          return;
        }
        chunks.push(chunk);
      });
      req.on('end', () => {
        if (rejected) return;
        if (chunks.length === 0) {
          resolve({});
          return;
        }
        try {
          const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            resolve(parsed as Record<string, unknown>);
          } else {
            resolve({});
          }
        } catch {
          reject(new HttpStatusError(400, 'Invalid JSON payload.'));
        }
      });
      req.on('error', (err) => {
        if (!rejected) reject(err);
      });
    });
  }

  function getClientIp(req: http.IncomingMessage): string {
    const remote = req.socket.remoteAddress || '127.0.0.1';
    const isLoopback = remote === '127.0.0.1' || remote === '::1' || remote === '::ffff:127.0.0.1';
    const xff = req.headers['x-forwarded-for'];
    if ((config.trustProxy || isLoopback) && typeof xff === 'string' && xff.trim()) {
      return xff.split(',')[0].trim();
    }
    return remote;
  }

  function canInvitePlayer(inviterId: string, targetId: string, roomCode: string): { ok: true } | { ok: false; status: number; error: string } {
    const managed = rooms.getRoomByCode(roomCode);
    if (!managed) return { ok: false, status: 404, error: 'Room is no longer active.' };
    const inRoom =
      managed.players.some((p) => p.id === inviterId) ||
      managed.spectators.some((s) => s.id === inviterId);
    if (!inRoom) return { ok: false, status: 403, error: 'You must be inside the room to send invites.' };
    if (!targetId || targetId === inviterId || db.isBlocked(inviterId, targetId)) {
      return { ok: false, status: 403, error: 'Cannot invite this player.' };
    }
    const targetProf = db.getPlayerProfile(targetId);
    if (targetProf?.privacy.allowInvitesFrom === 'nobody') {
      return { ok: false, status: 403, error: 'Player has disabled game invitations.' };
    }
    if (targetProf?.privacy.allowInvitesFrom === 'friends') {
      const targetFriends = db.listFriends(targetId, () => ({ online: false, allowJoin: false }));
      if (!targetFriends.some((f) => f.playerId === inviterId)) {
        return { ok: false, status: 403, error: 'Player only accepts invites from friends.' };
      }
    }
    return { ok: true };
  }

  function extractBearerToken(req: http.IncomingMessage): string | undefined {
    const auth = req.headers.authorization;
    if (typeof auth === 'string' && auth.startsWith('Bearer ')) {
      return auth.slice(7).trim();
    }
    return undefined;
  }

  function verifyAdminAuth(req: http.IncomingMessage): string | null {
    const adminHeader = req.headers['x-admin-token'];
    const token = typeof adminHeader === 'string' ? adminHeader : extractBearerToken(req);
    if (!token) return null;
    const claims = verifyToken(token, config.sessionSecret);
    if (claims && claims.kind === 'admin') return claims.sub;
    const iden = db.getIdentityByToken(token);
    if (iden && iden.role === 'admin') return iden.id;
    return null;
  }

  // ===================== HTTP REQUEST ROUTER =====================

  const httpServer = http.createServer(async (req, res) => {
    setCorsHeaders(req, res);
    if (req.method === 'OPTIONS') {
      res.statusCode = 204;
      res.end();
      return;
    }

    const parsedUrl = new URL(req.url || '/', 'http://playverse.internal');
    const pathname = parsedUrl.pathname;
    const method = req.method || 'GET';
    const ip = getClientIp(req);

    try {
      // Health Check
      if (method === 'GET' && pathname === '/api/health') {
        return sendJson(res, 200, {
          status: 'ok',
          version: PROTOCOL_VERSION,
          uptimeSeconds: Math.floor(process.uptime()),
          onlinePlayers: socketsByPlayerId.size,
        });
      }

      // Auth: Create Guest
      if (method === 'POST' && pathname === '/api/auth/guest') {
        if (!authIpLimiter.allow(ip)) {
          return sendJson(res, 429, { error: 'Too many session requests. Please wait a moment.' });
        }
        const body = await readJsonBody(req);
        const preferredName = typeof body.preferredName === 'string' ? body.preferredName : undefined;
        const created = db.createGuestSession(preferredName);
        return sendJson(res, 201, created);
      }

      // Auth: Current Identity (with optional zero-friction autoGuest)
      if (method === 'GET' && pathname === '/api/auth/me') {
        const token = extractBearerToken(req);
        const identity = db.getIdentityByToken(token);
        if (identity) {
          return sendJson(res, 200, { identity, sessionToken: token });
        }
        if (parsedUrl.searchParams.get('autoGuest') === '1') {
          const created = db.createGuestSession();
          return sendJson(res, 200, created);
        }
        return sendJson(res, 401, { error: 'Not authenticated.' });
      }

      // Auth: Register Persistent Account (preserves guest progress if authenticated as guest!)
      if (method === 'POST' && pathname === '/api/auth/register') {
        if (!authIpLimiter.allow(ip)) {
          return sendJson(res, 429, { error: 'Too many attempts. Try again shortly.' });
        }
        const body = await readJsonBody(req);
        const currentGuest = db.getIdentityByToken(extractBearerToken(req));
        const result = db.registerAccount({
          username: typeof body.username === 'string' ? body.username : '',
          password: typeof body.password === 'string' ? body.password : '',
          displayName: typeof body.displayName === 'string' ? body.displayName : undefined,
          existingGuestId: currentGuest?.isGuest ? currentGuest.id : undefined,
        });
        if (!result.ok) return sendJson(res, 400, { error: result.error });
        return sendJson(res, 201, {
          identity: result.identity,
          sessionToken: result.sessionToken,
        });
      }

      // Auth: Login Persistent Account
      if (method === 'POST' && pathname === '/api/auth/login') {
        if (!authIpLimiter.allow(ip)) {
          return sendJson(res, 429, { error: 'Too many login attempts.' });
        }
        const body = await readJsonBody(req);
        const result = db.loginAccount({
          username: typeof body.username === 'string' ? body.username : '',
          password: typeof body.password === 'string' ? body.password : '',
        });
        if (!result.ok) return sendJson(res, 401, { error: result.error });
        return sendJson(res, 200, {
          identity: result.identity,
          sessionToken: result.sessionToken,
        });
      }

      // Home Summary (100% genuine live platform state — zero fake counts!)
      if (method === 'GET' && pathname === '/api/home') {
        const viewer = db.getIdentityByToken(extractBearerToken(req));
        const roomCounts = rooms.getRoomsByStatusCount();
        const activeRoomsCount = Object.values(roomCounts).reduce((a, b) => a + b, 0);
        const summary: PlatformHomeSummary = {
          onlinePlayers: socketsByPlayerId.size,
          activeRoomsCount,
          publicRooms: rooms.listPublicRooms(),
          recentMatches: db.getRecentMatches(8),
          globalLeaderboard: db.getLeaderboard({ gameId: 'global', limit: 10 }),
          playCountsByGame: db.getPlayCountsByGame(),
          dailyChallenges: db.getDailyChallenges(viewer?.id),
          announcements: [
            {
              id: 'ann-1',
              title: 'PLAYVERSE 1.0 Universe Live',
              body: '10 server-authoritative multiplayer games across Board, Reaction, Word, 2D Arena Shooter, 3D WebGL Kart Racing, and Original Chaos are live with 6-character instant room codes!',
              tag: 'RELEASE',
              publishedAt: '2026-10-29T00:00:00Z',
            },
            {
              id: 'ann-2',
              title: 'Seamless Room Game-Switching',
              body: 'Hosts can switch between any playable 2D or 3D game directly inside the lobby without needing friends to enter a new code.',
              tag: 'FEATURE',
              publishedAt: '2026-10-28T00:00:00Z',
            },
          ],
        };
        return sendJson(res, 200, summary);
      }

      // Games Catalog
      if (method === 'GET' && pathname === '/api/games') {
        return sendJson(res, 200, {
          playable: PLAYABLE_GAMES,
          allUniverse: ALL_UNIVERSE_GAMES,
          playCounts: db.getPlayCountsByGame(),
        });
      }

      const gameDetailMatch = pathname.match(/^\/api\/games\/([a-z0-9\-]+)$/);
      if (method === 'GET' && gameDetailMatch) {
        const slug = gameDetailMatch[1];
        const game = getGameById(slug);
        if (!game) return sendJson(res, 404, { error: 'Game not found.' });
        return sendJson(res, 200, {
          game,
          publicRooms: rooms.listPublicRooms(slug),
          leaderboard: db.getLeaderboard({ gameId: slug, limit: 10 }),
          playsCount: db.getPlayCountsByGame()[slug] || 0,
        });
      }

      // Rooms: Create Room
      if (method === 'POST' && pathname === '/api/rooms') {
        if (!roomCreateIpLimiter.allow(ip)) {
          metrics.roomCreationFailures += 1;
          return sendJson(res, 429, {
            code: 'RATE_LIMITED',
            error: 'Room creation rate limit reached. Please wait a few seconds.',
          });
        }
        let identity = db.getIdentityByToken(extractBearerToken(req));
        let issuedToken: string | undefined;
        if (!identity) {
          const guest = db.createGuestSession();
          identity = guest.identity;
          issuedToken = guest.sessionToken;
        }
        const body = await readJsonBody(req);
        const created = rooms.createRoom({
          host: identity,
          gameId: typeof body.gameId === 'string' ? body.gameId : '',
          isPrivate: typeof body.isPrivate === 'boolean' ? body.isPrivate : true,
          modeId: typeof body.modeId === 'string' ? body.modeId : undefined,
          mapId: typeof body.mapId === 'string' ? body.mapId : undefined,
          maxPlayers: typeof body.maxPlayers === 'number' ? body.maxPlayers : undefined,
          withPracticeBot: Boolean(body.withPracticeBot),
        });
        if (!created.ok) {
          return sendJson(res, 400, { code: created.code, error: created.message });
        }
        return sendJson(res, 201, {
          room: created.room,
          reconnectToken: created.reconnectToken,
          ...(issuedToken ? { sessionToken: issuedToken, identity } : {}),
        });
      }

      // Rooms: Quick Match
      if (method === 'POST' && pathname === '/api/rooms/quick-match') {
        if (!joinIpLimiter.allow(ip)) {
          return sendJson(res, 429, { error: 'Rate limit exceeded.' });
        }
        let identity = db.getIdentityByToken(extractBearerToken(req));
        let issuedToken: string | undefined;
        if (!identity) {
          const guest = db.createGuestSession();
          identity = guest.identity;
          issuedToken = guest.sessionToken;
        }
        const body = await readJsonBody(req);
        const resMatch = rooms.quickMatch({
          player: identity,
          gameId: typeof body.gameId === 'string' ? body.gameId : '',
        });
        if (!resMatch.ok) {
          return sendJson(res, 400, { code: resMatch.code, error: resMatch.message });
        }
        return sendJson(res, 200, {
          room: resMatch.room,
          reconnectToken: resMatch.reconnectToken,
          ...(issuedToken ? { sessionToken: issuedToken, identity } : {}),
        });
      }

      // Rooms: Lookup Room Preview by Code
      const roomCodeMatch = pathname.match(/^\/api\/rooms\/([^/]+)$/);
      if (method === 'GET' && roomCodeMatch) {
        const normalized = normalizeRoomCode(decodeURIComponent(roomCodeMatch[1]));
        if (!isValidRoomCode(normalized)) {
          return sendJson(res, 400, {
            code: 'INVALID_CODE',
            error: 'Invalid 6-character room code format.',
          });
        }
        const managed = rooms.getRoomByCode(normalized);
        if (!managed) {
          return sendJson(res, 404, {
            code: 'ROOM_NOT_FOUND',
            error: `Room ${normalized} was not found or has closed.`,
          });
        }
        return sendJson(res, 200, {
          code: managed.code,
          gameId: managed.gameMeta.id,
          gameTitle: managed.gameMeta.title,
          status: managed.status,
          playerCount: managed.players.length,
          maxPlayers: managed.settings.maxPlayers,
          allowSpectators: managed.settings.allowSpectators,
        });
      }

      // Leaderboards
      if (method === 'GET' && pathname === '/api/leaderboards') {
        const gameId = parsedUrl.searchParams.get('gameId') || 'global';
        const scope = parsedUrl.searchParams.get('scope') || 'all';
        const viewer = db.getIdentityByToken(extractBearerToken(req));
        const entries = db.getLeaderboard({
          gameId,
          friendsOnlyForPlayerId: scope === 'friends' && viewer ? viewer.id : undefined,
          limit: 50,
        });
        return sendJson(res, 200, {
          gameId,
          scope,
          entries,
          dailyChallenges: db.getDailyChallenges(viewer?.id),
        });
      }

      // Profile (Self or Public)
      if (method === 'GET' && pathname === '/api/profile') {
        const viewer = db.getIdentityByToken(extractBearerToken(req));
        if (!viewer) return sendJson(res, 401, { error: 'Authentication required.' });
        const profile = db.getPlayerProfile(viewer.id);
        return sendJson(res, 200, { profile });
      }

      if (method === 'PATCH' && pathname === '/api/profile') {
        const viewer = db.getIdentityByToken(extractBearerToken(req));
        if (!viewer) return sendJson(res, 401, { error: 'Authentication required.' });
        const body = await readJsonBody(req);
        const updated = db.updatePlayerAppearanceAndPrivacy(viewer.id, body as never);
        return sendJson(res, 200, { profile: updated });
      }

      const otherProfileMatch = pathname.match(/^\/api\/profile\/([^/]+)$/);
      if (method === 'GET' && otherProfileMatch) {
        const targetId = decodeURIComponent(otherProfileMatch[1]);
        const profile = db.getPlayerProfile(targetId);
        if (!profile) return sendJson(res, 404, { error: 'Player not found.' });
        const viewer = db.getIdentityByToken(extractBearerToken(req));
        if (viewer?.id !== targetId && !profile.privacy.showMatchHistory) {
          profile.recentMatches = [];
        }
        return sendJson(res, 200, { profile });
      }

      // Social: Friends & Requests
      if (method === 'GET' && pathname === '/api/social/friends') {
        const viewer = db.getIdentityByToken(extractBearerToken(req));
        if (!viewer) return sendJson(res, 401, { error: 'Authentication required.' });
        const friends = db.listFriends(viewer.id, (fid) => ({
          online: isPlayerOnline(fid),
          ...rooms.getPlayerRoomPresence(fid),
        }));
        const requests = db.listFriendRequests(viewer.id);
        const blocked = db.listBlockedIds(viewer.id);
        return sendJson(res, 200, { friends, requests, blocked });
      }

      if (method === 'POST' && pathname === '/api/social/friend-request') {
        const viewer = db.getIdentityByToken(extractBearerToken(req));
        if (!viewer) return sendJson(res, 401, { error: 'Authentication required.' });
        const body = await readJsonBody(req);
        const target = typeof body.target === 'string' ? body.target : '';
        const resReq = db.sendFriendRequest(viewer.id, target);
        if (!resReq.ok) return sendJson(res, 400, { error: resReq.error });
        sendToPlayer(resReq.request.receiverId, 'social:notification', {
          kind: 'friend_request',
          fromName: viewer.displayName,
          requestId: resReq.request.id,
        });
        return sendJson(res, 201, { request: resReq.request });
      }

      if (method === 'POST' && pathname === '/api/social/friend-response') {
        const viewer = db.getIdentityByToken(extractBearerToken(req));
        if (!viewer) return sendJson(res, 401, { error: 'Authentication required.' });
        const body = await readJsonBody(req);
        const requestId = typeof body.requestId === 'string' ? body.requestId : '';
        const accept = Boolean(body.accept);
        const resp = db.respondFriendRequest(viewer.id, requestId, accept);
        if (!resp.ok) return sendJson(res, 400, { error: resp.error });
        if (accept && resp.senderId) {
          sendToPlayer(resp.senderId, 'social:notification', {
            kind: 'friend_accepted',
            fromName: viewer.displayName,
          });
        }
        return sendJson(res, 200, { ok: true });
      }

      if (method === 'POST' && pathname === '/api/social/invite') {
        const viewer = db.getIdentityByToken(extractBearerToken(req));
        if (!viewer) return sendJson(res, 401, { error: 'Authentication required.' });
        const body = await readJsonBody(req);
        const friendId = typeof body.friendId === 'string' ? body.friendId : '';
        const roomCode = normalizeRoomCode(body.roomCode);
        const allowed = canInvitePlayer(viewer.id, friendId, roomCode);
        if (!allowed.ok) return sendJson(res, allowed.status, { error: allowed.error });
        const managed = rooms.getRoomByCode(roomCode)!;
        sendToPlayer(friendId, 'social:notification', {
          kind: 'game_invite',
          fromName: viewer.displayName,
          roomCode: managed.code,
          gameTitle: managed.gameMeta.title,
        });
        return sendJson(res, 200, { ok: true });
      }

      if (method === 'POST' && pathname === '/api/social/block') {
        const viewer = db.getIdentityByToken(extractBearerToken(req));
        if (!viewer) return sendJson(res, 401, { error: 'Authentication required.' });
        const body = await readJsonBody(req);
        if (typeof body.targetPlayerId === 'string') {
          db.blockPlayer(viewer.id, body.targetPlayerId);
        }
        return sendJson(res, 200, { ok: true });
      }

      if (method === 'POST' && pathname === '/api/social/unblock') {
        const viewer = db.getIdentityByToken(extractBearerToken(req));
        if (!viewer) return sendJson(res, 401, { error: 'Authentication required.' });
        const body = await readJsonBody(req);
        if (typeof body.targetPlayerId === 'string') {
          db.unblockPlayer(viewer.id, body.targetPlayerId);
        }
        return sendJson(res, 200, { ok: true });
      }

      if (method === 'POST' && pathname === '/api/social/report') {
        const viewer = db.getIdentityByToken(extractBearerToken(req));
        if (!viewer) return sendJson(res, 401, { error: 'Authentication required.' });
        const body = await readJsonBody(req);
        if (typeof body.reportedPlayerId !== 'string' || !body.reportedPlayerId) {
          return sendJson(res, 400, { error: 'Target player is required.' });
        }
        const report = db.createAbuseReport({
          reporterId: viewer.id,
          reportedPlayerId: body.reportedPlayerId,
          roomCode: typeof body.roomCode === 'string' ? body.roomCode : '',
          reason: typeof body.reason === 'string' ? body.reason : 'harassment',
          details: typeof body.details === 'string' ? body.details : '',
        });
        return sendJson(res, 201, { report });
      }

      // Admin Authorization & Observability
      if (method === 'POST' && pathname === '/api/admin/login') {
        if (!authIpLimiter.allow(ip)) {
          return sendJson(res, 429, { error: 'Too many admin login attempts.' });
        }
        const body = await readJsonBody(req);
        const passcode = typeof body.passcode === 'string' ? body.passcode : '';
        const a = crypto.createHash('sha256').update(passcode).digest();
        const b = crypto.createHash('sha256').update(config.adminPasscode).digest();
        if (!crypto.timingSafeEqual(a, b)) {
          return sendJson(res, 403, { error: 'Invalid administrator credentials.' });
        }
        const adminToken = signToken(
          { sub: 'admin_console', kind: 'admin', exp: Date.now() + 8 * 60 * 60 * 1000 },
          config.sessionSecret
        );
        return sendJson(res, 200, { adminToken });
      }

      if (method === 'GET' && pathname === '/api/admin/overview') {
        const adminId = verifyAdminAuth(req);
        if (!adminId) {
          return sendJson(res, 403, { error: 'Administrator authorization required.' });
        }
        return sendJson(res, 200, {
          metrics: metrics.snapshot(rooms.getRoomsByStatusCount()),
          publicRooms: rooms.listPublicRooms(),
          reports: db.listAbuseReports(),
          playCounts: db.getPlayCountsByGame(),
        });
      }

      const modMatch = pathname.match(/^\/api\/admin\/reports\/([^/]+)\/moderate$/);
      if (method === 'POST' && modMatch) {
        const adminId = verifyAdminAuth(req);
        if (!adminId) {
          return sendJson(res, 403, { error: 'Administrator authorization required.' });
        }
        const body = await readJsonBody(req);
        const status = body.status === 'dismissed' ? 'dismissed' : 'resolved';
        const ok = db.moderateReport({
          reportId: modMatch[1],
          adminId,
          status,
          actionType: typeof body.actionType === 'string' ? body.actionType : status,
          notes: typeof body.notes === 'string' ? body.notes : '',
        });
        if (!ok) return sendJson(res, 404, { error: 'Report not found.' });
        return sendJson(res, 200, { ok: true });
      }

      return sendJson(res, 404, { error: 'API endpoint not found.' });
    } catch (err) {
      if (err instanceof HttpStatusError) {
        return sendJson(res, err.statusCode, { error: err.message });
      }
      metrics.apiErrorsTotal += 1;
      logger.error('HTTP request error', {
        pathname,
        message: err instanceof Error ? err.message : 'Unknown error',
      });
      return sendJson(res, 500, { error: 'Internal server error.' });
    }
  });

  // ===================== WEBSOCKET REAL-TIME SERVER =====================

  const wss = new WebSocketServer({
    server: httpServer,
    path: '/ws',
    maxPayload: MAX_WS_PAYLOAD_BYTES,
    verifyClient: (info, cb) => {
      if (isOriginAllowed(info.origin, info.req.headers.host)) {
        cb(true);
      } else {
        cb(false, 403, 'Origin not allowed');
      }
    },
  });

  wss.on('connection', (ws, req) => {
    const ip = getClientIp(req);
    const client: ConnectedClient = {
      ws,
      ip,
      identity: null,
      isAlive: true,
      msgLimiter: new SlidingWindowRateLimiter(75, 1000),
      chatLimiter: new SlidingWindowRateLimiter(6, 10_000),
    };

    clients.add(client);
    metrics.activeConnections = clients.size;

    ws.on('pong', () => {
      client.isAlive = true;
    });

    ws.on('message', (rawData) => {
      metrics.recordMessageReceived();
      if (!client.msgLimiter.allow('msg')) {
        sendError(ws, 'RATE_LIMITED', 'Sending messages too rapidly.');
        return;
      }

      const buf = Buffer.isBuffer(rawData)
        ? rawData
        : Array.isArray(rawData)
          ? Buffer.concat(rawData)
          : Buffer.from(rawData as ArrayBuffer);

      const validated = parseAndValidateClientEnvelope(buf);
      if (!validated.ok) {
        sendError(ws, validated.error.code, validated.error.message);
        return;
      }

      const { type, seq, clientTs, payload } = validated.envelope;

      if (type === 'ping') {
        const now = Date.now();
        if (client.identity && clientTs > 0 && now >= clientTs) {
          rooms.updatePlayerPing(client.identity.id, now - clientTs);
        }
        sendEnvelope(ws, 'pong', { clientTs, serverTs: now }, seq);
        return;
      }

      if (type === 'auth:hello') {
        const token = typeof payload.sessionToken === 'string' ? payload.sessionToken : undefined;
        const clientVersion =
          typeof payload.protocolVersion === 'string' ? payload.protocolVersion : PROTOCOL_VERSION;

        if (clientVersion.split('.')[0] !== PROTOCOL_VERSION.split('.')[0]) {
          sendError(
            ws,
            'VERSION_MISMATCH',
            'Client version is out of date. Please refresh the page.',
            seq
          );
          return;
        }

        let identity = db.getIdentityByToken(token);
        let issuedToken = token;
        if (!identity) {
          const guest = db.createGuestSession();
          identity = guest.identity;
          issuedToken = guest.sessionToken;
        }

        // Detach previous identity if switching accounts on same socket
        if (client.identity && client.identity.id !== identity.id) {
          const prevSet = socketsByPlayerId.get(client.identity.id);
          prevSet?.delete(ws);
          if (prevSet && prevSet.size === 0) socketsByPlayerId.delete(client.identity.id);
        }

        client.identity = identity;
        let sockSet = socketsByPlayerId.get(identity.id);
        if (!sockSet) {
          sockSet = new Set();
          socketsByPlayerId.set(identity.id, sockSet);
        }
        sockSet.add(ws);
        metrics.authenticatedSessions = socketsByPlayerId.size;

        sendEnvelope(
          ws,
          'auth:welcome',
          {
            player: identity,
            sessionToken: issuedToken,
            protocolVersion: PROTOCOL_VERSION,
          },
          seq
        );
        return;
      }

      // Require authenticated identity for all room/game/social messages
      if (!client.identity) {
        sendError(ws, 'UNAUTHORIZED', 'Authenticate session before sending room commands.', seq);
        return;
      }

      let player = client.identity;

      switch (type) {
        case 'room:join': {
          // Refresh latest displayName/avatar from DB strictly on room join (not every 20Hz frame!)
          player = db.getIdentityById(client.identity.id) || client.identity;
          client.identity = player;
          if (!joinIpLimiter.allow(ip)) {
            sendError(ws, 'RATE_LIMITED', 'Too many join attempts. Please wait a moment.', seq);
            return;
          }
          const resJoin = rooms.joinRoom({
            player,
            rawCode: typeof payload.code === 'string' ? payload.code : '',
            reconnectToken:
              typeof payload.reconnectToken === 'string' ? payload.reconnectToken : undefined,
            asSpectator: Boolean(payload.asSpectator),
          });
          if (!resJoin.ok) {
            sendError(ws, resJoin.code, resJoin.message, seq);
            return;
          }
          sendEnvelope(
            ws,
            'room:state',
            {
              room: resJoin.room,
              reconnectToken: resJoin.reconnectToken,
              chatHistory: rooms.getRoomByCode(resJoin.room.code)?.chatHistory || [],
            },
            seq
          );
          return;
        }

        case 'room:leave': {
          rooms.leaveCurrentRoom(player.id);
          return;
        }

        case 'room:ready': {
          const r = rooms.setPlayerReady(player.id, Boolean(payload.ready));
          if (!r.ok) sendError(ws, 'INVALID_ACTION', r.error || 'Unable to set ready.', seq);
          return;
        }

        case 'room:team': {
          const team = payload.team === 'A' || payload.team === 'B' ? payload.team : null;
          rooms.setPlayerTeam(player.id, team);
          return;
        }

        case 'room:settings': {
          const r = rooms.updateRoomSettings(player.id, payload);
          if (!r.ok) sendError(ws, r.code || 'INVALID_ACTION', r.error || 'Settings error.', seq);
          return;
        }

        case 'room:add_bot': {
          const r = rooms.addPracticeBot(player.id);
          if (!r.ok) sendError(ws, r.code || 'INVALID_ACTION', r.error || 'Cannot add bot.', seq);
          return;
        }

        case 'room:remove_bot': {
          const r = rooms.removePracticeBot(player.id);
          if (!r.ok) sendError(ws, r.code || 'INVALID_ACTION', r.error || 'Cannot remove bot.', seq);
          return;
        }

        case 'room:kick': {
          const targetId = typeof payload.targetPlayerId === 'string' ? payload.targetPlayerId : '';
          const r = rooms.kickPlayer(player.id, targetId);
          if (!r.ok) sendError(ws, r.code || 'UNAUTHORIZED', r.error || 'Kick failed.', seq);
          return;
        }

        case 'room:switch_game': {
          const newGameId = typeof payload.gameId === 'string' ? payload.gameId : '';
          const r = rooms.switchGame(player.id, newGameId);
          if (!r.ok) sendError(ws, r.code || 'INVALID_ACTION', r.error || 'Switch failed.', seq);
          return;
        }

        case 'room:start': {
          const r = rooms.startMatch(player.id);
          if (!r.ok) sendError(ws, r.code || 'INVALID_ACTION', r.error || 'Cannot start match.', seq);
          return;
        }

        case 'room:rematch': {
          const r = rooms.startRematch(player.id);
          if (!r.ok) sendError(ws, r.code || 'INVALID_ACTION', r.error || 'Cannot start rematch.', seq);
          return;
        }

        case 'room:return_lobby': {
          const r = rooms.returnRoomToLobby(player.id);
          if (!r.ok) sendError(ws, r.code || 'INVALID_ACTION', r.error || 'Cannot return to lobby.', seq);
          return;
        }

        case 'chat:send': {
          if (!client.chatLimiter.allow('chat')) {
            sendError(ws, 'RATE_LIMITED', 'Slow down! Chat rate limit active.', seq);
            return;
          }
          const r = rooms.sendChat(
            player.id,
            typeof payload.text === 'string' ? payload.text : '',
            typeof payload.emote === 'string' ? payload.emote : undefined
          );
          if (!r.ok) sendError(ws, r.code || 'INVALID_ACTION', r.error || 'Chat failed.', seq);
          return;
        }

        case 'game:action': {
          const gameId = typeof payload.gameId === 'string' ? payload.gameId : '';
          const action = typeof payload.action === 'string' ? payload.action : '';
          const data =
            payload.data && typeof payload.data === 'object' && !Array.isArray(payload.data)
              ? (payload.data as Record<string, unknown>)
              : {};
          const r = rooms.handleGameAction(player.id, gameId, action, data);
          if (!r.ok) {
            sendError(ws, r.code || 'INVALID_ACTION', r.error || 'Illegal game move.', seq);
          }
          return;
        }

        case 'social:invite': {
          if (!client.chatLimiter.allow('invite')) {
            sendError(ws, 'RATE_LIMITED', 'Too many invitations sent. Please wait.', seq);
            return;
          }
          const friendId = typeof payload.friendId === 'string' ? payload.friendId : '';
          const roomCode = normalizeRoomCode(payload.roomCode);
          const allowed = canInvitePlayer(player.id, friendId, roomCode);
          if (!allowed.ok) {
            sendError(ws, 'UNAUTHORIZED', allowed.error, seq);
            return;
          }
          const managed = rooms.getRoomByCode(roomCode)!;
          sendToPlayer(friendId, 'social:notification', {
            kind: 'game_invite',
            fromName: player.displayName,
            roomCode: managed.code,
            gameTitle: managed.gameMeta.title,
          });
          return;
        }
      }
    });

    ws.on('close', () => {
      clients.delete(client);
      metrics.activeConnections = clients.size;
      metrics.disconnectionsTotal += 1;

      if (client.identity) {
        const pid = client.identity.id;
        const set = socketsByPlayerId.get(pid);
        if (set) {
          set.delete(ws);
          if (set.size === 0) {
            socketsByPlayerId.delete(pid);
            rooms.handleSocketDisconnect(pid);
          }
        }
        metrics.authenticatedSessions = socketsByPlayerId.size;
      }
    });

    ws.on('error', () => {
      // Handled cleanly via close event
    });
  });

  // WebSocket liveness heartbeat
  const heartbeatInterval = setInterval(() => {
    roomCreateIpLimiter.prune();
    joinIpLimiter.prune();
    authIpLimiter.prune();
    for (const c of clients) {
      if (!c.isAlive) {
        c.ws.terminate();
        continue;
      }
      c.isAlive = false;
      try {
        c.ws.ping();
      } catch {
        // Ignore closed socket
      }
    }
  }, 25000);

  return {
    httpServer,
    wss,
    db,
    rooms,
    metrics,
    config,
    listen(port = config.port, host = config.host) {
      return new Promise<number>((resolve, reject) => {
        httpServer.once('error', reject);
        httpServer.listen(port, host, () => {
          const addr = httpServer.address();
          const boundPort = typeof addr === 'object' && addr ? addr.port : port;
          logger.info('PLAYVERSE authoritative game server listening', {
            host,
            port: boundPort,
          });
          resolve(boundPort);
        });
      });
    },
    async close() {
      clearInterval(heartbeatInterval);
      rooms.shutdownAll();
      for (const c of clients) {
        try {
          c.ws.close(1001, 'Server shutting down');
        } catch {
          // ignore
        }
      }
      await new Promise<void>((resolve) => wss.close(() => resolve()));
      await new Promise<void>((resolve) => {
        if (!httpServer.listening) return resolve();
        httpServer.close(() => resolve());
      });
      db.close();
    },
  };
}
