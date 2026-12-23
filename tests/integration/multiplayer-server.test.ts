import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { createGameServerApp, type GameServerInstance } from '../../apps/game-server/src/server-app';

interface WsHarness {
  ws: WebSocket;
  messages: { type: string; payload: any }[];
  send: (type: string, payload?: Record<string, unknown>) => void;
  waitFor: (predicate: (msg: { type: string; payload: any }) => boolean, timeoutMs?: number) => Promise<any>;
  close: () => Promise<void>;
}

async function connectWsClient(port: number, sessionToken?: string): Promise<WsHarness> {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
  const messages: { type: string; payload: any }[] = [];
  const listeners = new Set<(msg: { type: string; payload: any }) => void>();

  ws.on('message', (raw) => {
    const parsed = JSON.parse(raw.toString('utf8'));
    messages.push(parsed);
    for (const fn of listeners) fn(parsed);
  });

  await new Promise<void>((resolve, reject) => {
    ws.once('open', () => resolve());
    ws.once('error', reject);
  });

  let seq = 1;
  const send = (type: string, payload: Record<string, unknown> = {}) => {
    ws.send(JSON.stringify({ type, seq: seq++, payload }));
  };

  const waitFor = (
    predicate: (msg: { type: string; payload: any }) => boolean,
    timeoutMs = 5000
  ) => {
    const existing = messages.find(predicate);
    if (existing) return Promise.resolve(existing);

    return new Promise<any>((resolve, reject) => {
      const timer = setTimeout(() => {
        listeners.delete(onMsg);
        reject(new Error(`Timed out waiting for WS message. Seen: ${messages.map((m) => m.type).join(', ')}`));
      }, timeoutMs);
      const onMsg = (msg: { type: string; payload: any }) => {
        if (predicate(msg)) {
          clearTimeout(timer);
          listeners.delete(onMsg);
          resolve(msg);
        }
      };
      listeners.add(onMsg);
    });
  };

  send('auth:hello', sessionToken ? { sessionToken } : {});
  await waitFor((m) => m.type === 'auth:welcome');

  return {
    ws,
    messages,
    send,
    waitFor,
    close: () =>
      new Promise<void>((resolve) => {
        if (ws.readyState === WebSocket.CLOSED) return resolve();
        ws.once('close', () => resolve());
        ws.close();
      }),
  };
}

describe('Full Multiplayer HTTP + WebSocket + SQLite Integration', () => {
  let app: GameServerInstance;
  let port = 0;
  let tmpDir = '';

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'playverse-int-'));
    app = createGameServerApp({
      sqliteDbPath: path.join(tmpDir, 'test.db'),
      sessionSecret: 'integration-secret-key-0123456789abcdef',
      adminPasscode: 'test-admin-passcode-999',
      maxRoomsPerIpPerMinute: 100,
    });
    port = await app.listen(0, '127.0.0.1');
  });

  afterAll(async () => {
    await app.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('handles guest auth, account upgrade, room codes, join errors, live match, reconnect, host migration & persistence', async () => {
    // 1. Create Host Guest & Upgrade to Persistent Account
    const g1Res = await fetch(`http://127.0.0.1:${port}/api/auth/guest`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ preferredName: 'HostAlpha' }),
    });
    expect(g1Res.status).toBe(201);
    const g1 = await g1Res.json();

    const regRes = await fetch(`http://127.0.0.1:${port}/api/auth/register`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${g1.sessionToken}`,
      },
      body: JSON.stringify({
        username: 'alpha_host',
        password: 'StrongPassword99!',
        displayName: 'AlphaHost',
      }),
    });
    expect(regRes.status).toBe(201);
    const hostAuth = await regRes.json();
    expect(hostAuth.identity.isGuest).toBe(false);

    // 2. Create Joiner Guest & Third Spectator Guest
    const g2Res = await fetch(`http://127.0.0.1:${port}/api/auth/guest`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ preferredName: 'JoinerBeta' }),
    });
    const joinerAuth = await g2Res.json();

    const g3Res = await fetch(`http://127.0.0.1:${port}/api/auth/guest`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ preferredName: 'ThirdGamma' }),
    });
    const thirdAuth = await g3Res.json();

    // 3. Host creates a private 2-player Tic-Tac-Toe room
    const createRoomRes = await fetch(`http://127.0.0.1:${port}/api/rooms`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${hostAuth.sessionToken}`,
      },
      body: JSON.stringify({ gameId: 'tic-tac-toe', isPrivate: true }),
    });
    expect(createRoomRes.status).toBe(201);
    const createdRoom = await createRoomRes.json();
    const roomCode: string = createdRoom.room.code;
    expect(roomCode).toHaveLength(6);

    // 4. Connect WS clients
    const hostWs = await connectWsClient(port, hostAuth.sessionToken);
    const joinerWs = await connectWsClient(port, joinerAuth.sessionToken);
    const thirdWs = await connectWsClient(port, thirdAuth.sessionToken);

    // Test INVALID_CODE and ROOM_NOT_FOUND
    joinerWs.send('room:join', { code: '11' });
    const badCodeErr = await joinerWs.waitFor((m) => m.type === 'error');
    expect(badCodeErr.payload.code).toBe('INVALID_CODE');
    joinerWs.messages.length = 0;

    joinerWs.send('room:join', { code: 'ZZZZZZ' });
    const notFoundErr = await joinerWs.waitFor((m) => m.type === 'error');
    expect(notFoundErr.payload.code).toBe('ROOM_NOT_FOUND');
    joinerWs.messages.length = 0;

    // 5. Host & Joiner join room (joiner uses lowercase + spaces to test human-friendly normalization)
    hostWs.send('room:join', { code: roomCode, reconnectToken: createdRoom.reconnectToken });
    await hostWs.waitFor((m) => m.type === 'room:state');

    const spacedLowerCode = ` ${roomCode.slice(0, 3).toLowerCase()} ${roomCode.slice(3).toLowerCase()} `;
    joinerWs.send('room:join', { code: spacedLowerCode });
    const joinerRoomMsg = await joinerWs.waitFor(
      (m) => m.type === 'room:state' && m.payload.room.players.length === 2
    );
    const joinerReconnectToken = joinerRoomMsg.payload.reconnectToken;
    expect(joinerReconnectToken).toBeTruthy();

    // 6. Third player tries to join full 2-player room -> ROOM_FULL
    thirdWs.send('room:join', { code: roomCode });
    const fullErr = await thirdWs.waitFor((m) => m.type === 'error');
    expect(fullErr.payload.code).toBe('ROOM_FULL');
    thirdWs.messages.length = 0;

    // 7. Host switches game to Connect Four and back to Tic-Tac-Toe inside same room
    hostWs.send('room:switch_game', { gameId: 'connect-four' });
    await joinerWs.waitFor(
      (m) => m.type === 'room:state' && m.payload.room.gameId === 'connect-four'
    );
    hostWs.send('room:switch_game', { gameId: 'tic-tac-toe' });
    await joinerWs.waitFor(
      (m) => m.type === 'room:state' && m.payload.room.gameId === 'tic-tac-toe'
    );

    // 8. Host starts match
    hostWs.messages.length = 0;
    joinerWs.messages.length = 0;
    hostWs.send('room:start');

    await hostWs.waitFor((m) => m.type === 'game:state');
    await joinerWs.waitFor((m) => m.type === 'game:state');

    // Third player joins as Spectator while match is in progress!
    thirdWs.send('room:join', { code: roomCode, asSpectator: true });
    await thirdWs.waitFor((m) => m.type === 'room:state' && m.payload.room.spectators.length === 1);

    // 9. Simulate mid-match disconnect & seamless reconnect for Joiner!
    await joinerWs.close();
    const reconnectedJoinerWs = await connectWsClient(port, joinerAuth.sessionToken);
    reconnectedJoinerWs.send('room:join', {
      code: roomCode,
      reconnectToken: joinerReconnectToken,
    });
    await reconnectedJoinerWs.waitFor((m) => m.type === 'game:state');

    // 10. Play full Tic-Tac-Toe match (Host X wins top row 0, 1, 2)
    hostWs.send('game:action', { gameId: 'tic-tac-toe', action: 'place_mark', data: { index: 0 } });
    await reconnectedJoinerWs.waitFor(
      (m) => m.type === 'game:state' && m.payload.state.board[0] === 'X'
    );

    reconnectedJoinerWs.send('game:action', {
      gameId: 'tic-tac-toe',
      action: 'place_mark',
      data: { index: 3 },
    });
    await hostWs.waitFor((m) => m.type === 'game:state' && m.payload.state.board[3] === 'O');

    hostWs.send('game:action', { gameId: 'tic-tac-toe', action: 'place_mark', data: { index: 1 } });
    await reconnectedJoinerWs.waitFor(
      (m) => m.type === 'game:state' && m.payload.state.board[1] === 'X'
    );

    reconnectedJoinerWs.send('game:action', {
      gameId: 'tic-tac-toe',
      action: 'place_mark',
      data: { index: 4 },
    });
    await hostWs.waitFor((m) => m.type === 'game:state' && m.payload.state.board[4] === 'O');

    hostWs.send('game:action', { gameId: 'tic-tac-toe', action: 'place_mark', data: { index: 2 } });

    const resultMsg = await hostWs.waitFor((m) => m.type === 'match:results');
    expect(resultMsg.payload.results.winnerIds).toContain(hostAuth.identity.id);
    expect(resultMsg.payload.results.isDraw).toBe(false);

    // 11. Verify SQLite persistence: Profile XP, Match History & Leaderboard updated
    const profRes = await fetch(`http://127.0.0.1:${port}/api/profile`, {
      headers: { Authorization: `Bearer ${hostAuth.sessionToken}` },
    });
    const profData = await profRes.json();
    expect(profData.profile.statsSummary.wins).toBe(1);
    expect(profData.profile.xp).toBeGreaterThan(0);
    expect(profData.profile.recentMatches.length).toBe(1);

    // 12. Host leaves room -> Joiner automatically promoted to Host!
    reconnectedJoinerWs.messages.length = 0;
    hostWs.send('room:leave');
    const migratedMsg = await reconnectedJoinerWs.waitFor(
      (m) => m.type === 'room:state' && m.payload.room.hostId === joinerAuth.identity.id
    );
    expect(migratedMsg.payload.room.hostId).toBe(joinerAuth.identity.id);

    // 13. Verify Protected Admin Console rejects unauthenticated requests & accepts constant-time passcode
    const unauthAdmin = await fetch(`http://127.0.0.1:${port}/api/admin/overview`);
    expect(unauthAdmin.status).toBe(403);

    const adminLogin = await fetch(`http://127.0.0.1:${port}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode: 'test-admin-passcode-999' }),
    });
    expect(adminLogin.status).toBe(200);
    const { adminToken } = await adminLogin.json();

    const adminOverview = await fetch(`http://127.0.0.1:${port}/api/admin/overview`, {
      headers: { 'X-Admin-Token': adminToken },
    });
    expect(adminOverview.status).toBe(200);
    const overviewJson = await adminOverview.json();
    expect(overviewJson.metrics.roomCreationsTotal).toBeGreaterThanOrEqual(1);

    await hostWs.close();
    await reconnectedJoinerWs.close();
    await thirdWs.close();
  });
});
