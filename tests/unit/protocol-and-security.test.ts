import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  clampSettingsUpdate,
  isValidRoomCode,
  MAX_WS_PAYLOAD_BYTES,
  normalizeRoomCode,
  parseAndValidateClientEnvelope,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  sanitizeChatText,
  sanitizeDisplayName,
} from '@playverse/game-protocol';
import { ALL_UNIVERSE_GAMES, filterGames, PLAYABLE_GAMES } from '@playverse/game-registry';
import type { RoomSettings } from '@playverse/shared-types';
import { PlayverseDatabase } from '../../apps/game-server/src/db/database';
import { MetricsCollector } from '../../apps/game-server/src/monitoring/metrics';
import { RoomManager } from '../../apps/game-server/src/rooms/room-manager';
import {
  hashPassword,
  SlidingWindowRateLimiter,
  signToken,
  verifyPassword,
  verifyToken,
} from '../../apps/game-server/src/security/crypto';

describe('Room Code Generation & Normalization', () => {
  it('generates 6-character unambiguous unique codes excluding 0, O, 1, I', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pv-unit-'));
    const db = new PlayverseDatabase(path.join(tmpDir, 'u.db'), 'unit-secret-key-0123456789');
    const rm = new RoomManager(
      db,
      new MetricsCollector(),
      { sendToPlayer: () => {} },
      'unit-secret-key-0123456789',
      { roomIdleTtlMs: 60_000, reconnectGraceMs: 45_000 }
    );

    const seen = new Set<string>();
    for (let i = 0; i < 1500; i++) {
      const code = rm.generateUniqueCode();
      expect(code).toHaveLength(ROOM_CODE_LENGTH);
      expect(isValidRoomCode(code)).toBe(true);
      expect(code).not.toMatch(/[0O1I]/);
      for (const ch of code) {
        expect(ROOM_CODE_ALPHABET.includes(ch)).toBe(true);
      }
      seen.add(code);
    }
    expect(seen.size).toBeGreaterThan(1490);

    rm.shutdownAll();
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('normalizes lowercase, spaces, and hyphens cleanly', () => {
    expect(normalizeRoomCode(' k7m-2px ')).toBe('K7M2PX');
    expect(isValidRoomCode(normalizeRoomCode('k7m 2px'))).toBe(true);
    expect(isValidRoomCode('SHORT')).toBe(false);
    expect(isValidRoomCode('OIO101')).toBe(false);
  });
});

describe('Protocol Validation & Input Sanitization', () => {
  it('strips HTML/XSS vectors from chat and display names', () => {
    const dirtyChat = '<script>alert("xss")</script>Hello   <b>World</b>!';
    const cleanChat = sanitizeChatText(dirtyChat);
    expect(cleanChat).not.toContain('<script>');
    expect(cleanChat).not.toContain('<b>');
    expect(cleanChat).toContain('Hello');

    const dirtyName = '<img src=x onerror=alert(1)>Nova';
    const cleanName = sanitizeDisplayName(dirtyName);
    expect(cleanName).not.toContain('<');
    expect(cleanName).not.toContain('>');
  });

  it('rejects oversized or malformed WebSocket envelopes', () => {
    const huge = JSON.stringify({
      type: 'chat:send',
      payload: { text: 'A'.repeat(MAX_WS_PAYLOAD_BYTES + 500) },
    });
    expect(parseAndValidateClientEnvelope(huge).ok).toBe(false);
    expect(parseAndValidateClientEnvelope('{not-json').ok).toBe(false);

    const valid = parseAndValidateClientEnvelope(
      JSON.stringify({ type: 'game:action', payload: { action: 'place_mark', data: { index: 4 } } })
    );
    expect(valid.ok).toBe(true);
  });

  it('clamps room settings within safe player and duration bounds', () => {
    const base: RoomSettings = {
      maxPlayers: 4,
      isPrivate: true,
      chatEnabled: true,
      mapId: 'arena',
      modeId: 'ffa',
      durationSeconds: 180,
      difficulty: 'Medium',
      allowSpectators: true,
      customOptions: {},
    };
    const clamped = clampSettingsUpdate(
      base,
      { maxPlayers: 999, durationSeconds: -50, isPrivate: false },
      2,
      4
    );
    expect(clamped.maxPlayers).toBe(4);
    expect(clamped.durationSeconds).toBeGreaterThanOrEqual(15);
    expect(clamped.isPrivate).toBe(false);
  });
});

describe('Security: Password Hashing, Signed Tokens & Rate Limiting', () => {
  it('hashes passwords with scrypt + salt and verifies timing-safely', () => {
    const hash = hashPassword('CorrectHorseBatteryStaple!');
    expect(hash).not.toContain('CorrectHorseBatteryStaple!');
    expect(verifyPassword('CorrectHorseBatteryStaple!', hash)).toBe(true);
    expect(verifyPassword('WrongPassword123!', hash)).toBe(false);
  });

  it('signs HMAC tokens and rejects tampered or expired tokens', () => {
    const secret = 'unit-test-secret-key-0123456789';
    const tok = signToken({ sub: 'usr_123', kind: 'user', exp: Date.now() + 60_000 }, secret);
    const verified = verifyToken(tok, secret);
    expect(verified?.sub).toBe('usr_123');

    const parts = tok.split('.');
    const tampered = `${parts[0]}a.${parts[1]}`;
    expect(verifyToken(tampered, secret)).toBeNull();

    const expired = signToken({ sub: 'usr_123', kind: 'user', exp: Date.now() - 1000 }, secret);
    expect(verifyToken(expired, secret)).toBeNull();
  });

  it('enforces sliding window rate limits accurately', () => {
    const limiter = new SlidingWindowRateLimiter(3, 5000);
    expect(limiter.allow('ip1', 1000)).toBe(true);
    expect(limiter.allow('ip1', 1100)).toBe(true);
    expect(limiter.allow('ip1', 1200)).toBe(true);
    expect(limiter.allow('ip1', 1300)).toBe(false);
    expect(limiter.allow('ip1', 6200)).toBe(true);
  });
});

describe('50-Game Universe Registry & Filtering', () => {
  it('registers 50 total games with 10 genuinely playable modules', () => {
    expect(ALL_UNIVERSE_GAMES.length).toBe(50);
    expect(PLAYABLE_GAMES.length).toBe(10);
    expect(filterGames({ dimension: '3D' }).some((g) => g.id === 'neon-kart-3d')).toBe(true);
    expect(filterGames({ tag: 'cooperative' }).some((g) => g.id === 'pixel-shooter')).toBe(true);
  });
});
