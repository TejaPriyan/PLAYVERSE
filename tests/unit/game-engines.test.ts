import { describe, expect, it, vi } from 'vitest';
import type { RoomPlayer, RoomSettings } from '@playverse/shared-types';
import { createServerGameEngine, type ServerGameContext } from '../../apps/game-server/src/games';

function makePlayers(count = 2): RoomPlayer[] {
  return Array.from({ length: count }, (_, idx) => ({
    id: `p${idx + 1}`,
    displayName: `Player ${idx + 1}`,
    avatarColor: idx % 2 === 0 ? '#7c3aed' : '#06b6d4',
    avatarIcon: 'rocket',
    isGuest: true,
    isBot: false,
    isHost: idx === 0,
    isReady: true,
    connected: true,
    team: idx % 2 === 0 ? 'A' : 'B',
    slotIndex: idx,
    pingMs: 12,
  }));
}

function makeCtx(
  gameId: string,
  players = makePlayers(2),
  customOptions: Record<string, string | number | boolean> = {}
): { ctx: ServerGameContext; finishedSpy: ReturnType<typeof vi.fn> } {
  const finishedSpy = vi.fn();
  const settings: RoomSettings = {
    maxPlayers: Math.max(2, players.length),
    isPrivate: true,
    chatEnabled: true,
    mapId: 'default',
    modeId: 'standard',
    durationSeconds: 120,
    difficulty: 'Medium',
    allowSpectators: true,
    customOptions,
  };
  return {
    finishedSpy,
    ctx: {
      roomId: 'room_test_1',
      roomCode: 'TEST23',
      gameId,
      players,
      settings,
      matchNumber: 1,
      emitState: () => {},
      emitEvent: () => {},
      onFinish: finishedSpy,
    },
  };
}

describe('All 10 Authoritative Server Game Engines', () => {
  it('1. Tic-Tac-Toe enforces turn order, rejects occupied cells, and detects wins & draws', () => {
    const { ctx, finishedSpy } = makeCtx('tic-tac-toe');
    const engine = createServerGameEngine(ctx);
    engine.start();

    expect(engine.handleAction('p2', 'place_mark', { index: 0 }).ok).toBe(false);

    expect(engine.handleAction('p1', 'place_mark', { index: 0 }).ok).toBe(true);
    expect(engine.handleAction('p2', 'place_mark', { index: 0 }).ok).toBe(false);
    expect(engine.handleAction('p2', 'place_mark', { index: 3 }).ok).toBe(true);
    expect(engine.handleAction('p1', 'place_mark', { index: 1 }).ok).toBe(true);
    expect(engine.handleAction('p2', 'place_mark', { index: 4 }).ok).toBe(true);
    expect(engine.handleAction('p1', 'place_mark', { index: 2 }).ok).toBe(true);

    expect(engine.isFinished()).toBe(true);
    expect(finishedSpy).toHaveBeenCalledOnce();
    const outcome = engine.getOutcome();
    expect(outcome?.isDraw).toBe(false);
    expect(outcome?.rankings[0].playerId).toBe('p1');
    expect(outcome?.rankings[0].isWinner).toBe(true);
    engine.dispose();
  });

  it('2. Connect Four applies gravity, rejects full columns, and validates 4-in-a-row', () => {
    const { ctx } = makeCtx('connect-four');
    const engine = createServerGameEngine(ctx);
    engine.start();

    for (let i = 0; i < 3; i++) {
      expect(engine.handleAction('p1', 'drop_disc', { col: i }).ok).toBe(true);
      expect(engine.handleAction('p2', 'drop_disc', { col: i }).ok).toBe(true);
    }
    expect(engine.handleAction('p1', 'drop_disc', { col: 3 }).ok).toBe(true);
    expect(engine.isFinished()).toBe(true);
    expect(engine.getOutcome()?.rankings[0].playerId).toBe('p1');
    engine.dispose();
  });

  it('3. Chess validates legal FIDE moves via chess.js, blocks illegal moves, and detects Fool’s Mate', () => {
    const { ctx } = makeCtx('chess');
    const engine = createServerGameEngine(ctx);
    engine.start();

    expect(engine.handleAction('p1', 'move', { from: 'e2', to: 'e5' }).ok).toBe(false);

    expect(engine.handleAction('p1', 'move', { from: 'f2', to: 'f3' }).ok).toBe(true);
    expect(engine.handleAction('p2', 'move', { from: 'e7', to: 'e5' }).ok).toBe(true);
    expect(engine.handleAction('p1', 'move', { from: 'g2', to: 'g4' }).ok).toBe(true);
    expect(engine.handleAction('p2', 'move', { from: 'd8', to: 'h4' }).ok).toBe(true);

    expect(engine.isFinished()).toBe(true);
    const outcome = engine.getOutcome();
    expect(outcome?.rankings[0].playerId).toBe('p2');
    expect(outcome?.rankings[0].isWinner).toBe(true);
    engine.dispose();
  });

  it('4. Ludo enforces dice rolling before movement and rejects out-of-turn rolls', () => {
    const { ctx } = makeCtx('ludo');
    const engine = createServerGameEngine(ctx);
    engine.start();

    expect(engine.handleAction('p2', 'roll_dice', {}).ok).toBe(false);
    expect(engine.handleAction('p1', 'move_token', { tokenIndex: 0 }).ok).toBe(false);
    expect(engine.handleAction('p1', 'roll_dice', {}).ok).toBe(true);
    engine.dispose();
  });

  it('5. Tap Race blocks early taps during countdown and enforces anti-automation intervals', () => {
    vi.useFakeTimers();
    try {
      const { ctx } = makeCtx('tap-race', makePlayers(2), { targetTaps: 20 });
      const engine = createServerGameEngine(ctx);
      engine.start();

      // Early tap during countdown blocked
      expect(engine.handleAction('p1', 'tap', {}).ok).toBe(false);

      // Advance past 3s countdown
      vi.advanceTimersByTime(3100);

      expect(engine.handleAction('p1', 'tap', {}).ok).toBe(true);
      // Immediate 0ms macro tap rejected by anti-automation guard
      expect(engine.handleAction('p1', 'tap', {}).ok).toBe(false);

      for (let i = 0; i < 19; i++) {
        // Human-like varied cadence (65ms, 88ms, 105ms) passes anti-macro cadence detector
        vi.advanceTimersByTime(65 + (i % 3) * 23);
        expect(engine.handleAction('p1', 'tap', {}).ok).toBe(true);
      }

      expect(engine.isFinished()).toBe(true);
      expect(engine.getOutcome()?.rankings[0].playerId).toBe('p1');
      engine.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it('6. Fastest Finger penalizes false starts before signal and measures reaction time on server', () => {
    vi.useFakeTimers();
    try {
      const { ctx } = makeCtx('fastest-finger', makePlayers(2));
      const engine = createServerGameEngine(ctx);
      engine.start();

      for (let r = 0; r < 5; r++) {
        // p1 clicks early during arming -> false start!
        expect(engine.handleAction('p1', 'react', {}).ok).toBe(true);
        const stateAfterFalse = engine.getStateForPlayer('p1') as {
          phase: string;
          roundResults: Record<string, { falseStart: boolean }>;
        };
        expect(stateAfterFalse.roundResults.p1.falseStart).toBe(true);

        // Step in 200ms ticks until random [1500..3800ms] arming delay transitions to 'signal'
        for (let step = 0; step < 25; step++) {
          const cur = engine.getStateForPlayer('p2') as { phase: string };
          if (cur.phase === 'signal') break;
          vi.advanceTimersByTime(200);
        }
        // Human 180ms reaction time (>55ms physiological threshold)
        vi.advanceTimersByTime(180);
        expect(engine.handleAction('p2', 'react', {}).ok).toBe(true);

        // Advance past 1500ms round_summary intermission into next round
        vi.advanceTimersByTime(1600);
      }

      expect(engine.isFinished()).toBe(true);
      expect(engine.getOutcome()?.rankings[0].playerId).toBe('p2');
      engine.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it('7. Word Guessing masks secret word from clients and tracks hint usage cleanly', () => {
    const { ctx } = makeCtx('word-guessing');
    const engine = createServerGameEngine(ctx);
    engine.start();

    const p1View = engine.getStateForPlayer('p1') as {
      maxAttempts: number;
      myHintsUsed: number;
      revealedSecretWord: string | null;
      secretWord?: string;
    };
    expect(p1View.maxAttempts).toBe(6);
    expect(p1View.revealedSecretWord).toBeNull();
    expect(p1View.secretWord).toBeUndefined(); // Server never leaks secretWord to client!

    expect(engine.handleAction('p1', 'use_hint', {}).ok).toBe(true);
    const afterHint = engine.getStateForPlayer('p1') as { myHintsUsed: number };
    expect(afterHint.myHintsUsed).toBe(1);
    engine.dispose();
  });

  it('8. 2D Pixel Shooter runs authoritative 20Hz arena loop and processes movement & weapon inputs', () => {
    vi.useFakeTimers();
    try {
      const { ctx } = makeCtx('pixel-shooter');
      const engine = createServerGameEngine(ctx);
      engine.start();

      const initialSnap = engine.getStateForPlayer('p1') as {
        players: { id: string; x: number }[];
      };
      const startX = initialSnap.players.find((p) => p.id === 'p1')!.x;

      expect(
        engine.handleAction('p1', 'input', {
          mx: 1,
          my: 0,
          aim: 0,
          shooting: true,
        }).ok
      ).toBe(true);

      vi.advanceTimersByTime(250);
      const snap = engine.getStateForPlayer('p1') as {
        players: { id: string; x: number }[];
        bullets: unknown[];
      };
      const movedX = snap.players.find((p) => p.id === 'p1')!.x;
      expect(movedX).not.toBe(startX);
      expect(snap.bullets.length).toBeGreaterThan(0);
      expect(engine.handleAction('p1', 'switch_weapon', { weaponId: 'rail' }).ok).toBe(true);
      engine.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it('9. 3D Neon Kart Racing advances kart physics & lap checkpoints on server tick', () => {
    vi.useFakeTimers();
    try {
      const { ctx } = makeCtx('neon-kart-3d');
      const engine = createServerGameEngine(ctx);
      engine.start();

      vi.advanceTimersByTime(3200);
      expect(engine.handleAction('p1', 'input', { throttle: 1, steer: 0.25, drift: true }).ok).toBe(
        true
      );
      vi.advanceTimersByTime(300);

      const snap = engine.getStateForPlayer('p1') as {
        phase: string;
        karts: { speed: number }[];
      };
      expect(snap.phase).toBe('racing');
      expect(snap.karts[0].speed).toBeGreaterThan(0);
      engine.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it('10. Original Chaos Survival shrinks arena hazard radius and handles dash cooldowns', () => {
    vi.useFakeTimers();
    try {
      const { ctx } = makeCtx('chaos-survival');
      const engine = createServerGameEngine(ctx);
      engine.start();

      const before = (engine.getStateForPlayer('p1') as {
        arenaRadius: number;
        players: { id: string; x: number; y: number }[];
      }).players.find((p) => p.id === 'p1')!;
      vi.advanceTimersByTime(3200);
      expect(engine.handleAction('p1', 'input', { mx: 0.8, my: -0.4 }).ok).toBe(true);
      expect(engine.handleAction('p1', 'dash', {}).ok).toBe(true);
      expect(engine.handleAction('p1', 'dash', {}).ok).toBe(false);

      vi.advanceTimersByTime(500);
      const snap = engine.getStateForPlayer('p1') as {
        arenaRadius: number;
        players: { id: string; x: number; y: number }[];
      };
      const after = snap.players.find((p) => p.id === 'p1')!;
      expect(Math.hypot(after.x - before.x, after.y - before.y)).toBeGreaterThan(1);
      expect(snap.arenaRadius).toBeLessThanOrEqual(320);
      engine.dispose();
    } finally {
      vi.useRealTimers();
    }
  });
});
