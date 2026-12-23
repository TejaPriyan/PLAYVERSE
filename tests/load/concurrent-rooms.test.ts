import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PlayverseDatabase } from '../../apps/game-server/src/db/database';
import { MetricsCollector } from '../../apps/game-server/src/monitoring/metrics';
import { RoomManager } from '../../apps/game-server/src/rooms/room-manager';

describe('Load & Real-Time 20Hz Server Tick Benchmark (30 Concurrent Rooms / 120 Players)', () => {
  let tmpDir = '';
  let db: PlayverseDatabase;
  let metrics: MetricsCollector;
  let rooms: RoomManager;
  let deliveredEnvelopes = 0;

  beforeAll(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'playverse-load-'));
    const secret = 'load-test-secret-0123456789abcdef';
    db = new PlayverseDatabase(path.join(tmpDir, 'load.db'), secret);
    metrics = new MetricsCollector();
    rooms = new RoomManager(
      db,
      metrics,
      {
        sendToPlayer: () => {
          deliveredEnvelopes += 1;
        },
      },
      secret,
      { roomIdleTtlMs: 300_000, reconnectGraceMs: 45_000 }
    );
  });

  afterAll(() => {
    rooms.shutdownAll();
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('maintains sub-15ms p95 tick duration across 30 concurrent 4-player real-time rooms', async () => {
    const gameRotation = ['pixel-shooter', 'neon-kart-3d', 'chaos-survival'];
    const roomCodes: string[] = [];
    const hostIds: string[] = [];

    // Spin up 30 concurrent rooms x 4 players = 120 active players
    for (let r = 0; r < 30; r++) {
      const gameId = gameRotation[r % gameRotation.length];
      const host = db.createGuestSession(`LoadHost_${r}`).identity;
      const created = rooms.createRoom({
        host,
        gameId,
        isPrivate: true,
        maxPlayers: 4,
      });
      expect(created.ok).toBe(true);
      if (!created.ok) continue;

      roomCodes.push(created.room.code);
      hostIds.push(host.id);

      for (let p = 1; p < 4; p++) {
        const guest = db.createGuestSession(`LoadPlayer_${r}_${p}`).identity;
        const joined = rooms.joinRoom({
          player: guest,
          rawCode: created.room.code,
        });
        expect(joined.ok).toBe(true);
      }

      const startRes = rooms.startMatch(host.id);
      expect(startRes.ok).toBe(true);
    }

    expect(new Set(roomCodes).size).toBe(30);
    expect(rooms.getRoomsByStatusCount().in_progress).toBe(30);

    for (let burst = 0; burst < 8; burst++) {
      for (let i = 0; i < hostIds.length; i++) {
        const gid = gameRotation[i % gameRotation.length];
        if (gid === 'pixel-shooter') {
          rooms.handleGameAction(hostIds[i], gid, 'input', {
            mx: Math.cos(burst),
            my: Math.sin(burst),
            aim: burst * 0.4,
            shooting: burst % 2 === 0,
          });
        } else if (gid === 'neon-kart-3d') {
          rooms.handleGameAction(hostIds[i], gid, 'input', {
            throttle: 1,
            steer: burst % 2 === 0 ? 0.35 : -0.35,
            drift: true,
          });
        } else {
          rooms.handleGameAction(hostIds[i], gid, 'input', {
            mx: 0.7,
            my: -0.7,
          });
        }
      }
      await new Promise((res) => setTimeout(res, 100));
    }

    const snap = metrics.snapshot(rooms.getRoomsByStatusCount());
    console.info(
      `[LOAD BENCHMARK] rooms=${snap.activeRooms} envelopes=${deliveredEnvelopes} tickP50=${snap.tickDurationMsP50}ms tickP95=${snap.tickDurationMsP95}ms heapMb=${snap.memoryHeapUsedMb}MB`
    );

    expect(deliveredEnvelopes).toBeGreaterThan(1000);
    expect(snap.tickDurationMsP95).toBeLessThan(15);
    expect(snap.memoryHeapUsedMb).toBeLessThan(350);
  });
});
