import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import Database from 'better-sqlite3';
import { ALL_UNIVERSE_GAMES } from '@playverse/game-registry';
import { sanitizeDisplayName } from '@playverse/game-protocol';
import type {
  AbuseReport,
  AchievementDef,
  DailyChallenge,
  FriendEntry,
  FriendRequestEntry,
  LeaderboardRow,
  MatchResultSummary,
  PlayerGameStat,
  PlayerIdentity,
  PlayerMatchRank,
  PlayerProfile,
  PrivacySettings,
} from '@playverse/shared-types';
import {
  hashPassword,
  hashToken,
  signToken,
  verifyPassword,
  verifyToken,
} from '../security/crypto.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const DEFAULT_ACHIEVEMENTS: AchievementDef[] = [
  {
    id: 'ach_first_match',
    code: 'FIRST_MATCH',
    title: 'Welcome to the Verse',
    description: 'Complete your first multiplayer or practice match on PLAYVERSE.',
    xpReward: 100,
    icon: 'Sparkles',
  },
  {
    id: 'ach_first_win',
    code: 'FIRST_WIN',
    title: 'First Victory',
    description: 'Claim 1st place in any PLAYVERSE match.',
    xpReward: 150,
    icon: 'Trophy',
  },
  {
    id: 'ach_veteran_5',
    code: 'FIVE_WINS',
    title: 'Arcade Contender',
    description: 'Win 5 matches across any games.',
    xpReward: 300,
    icon: 'Flame',
  },
  {
    id: 'ach_board_master',
    code: 'BOARD_VICTOR',
    title: 'Tactical Mind',
    description: 'Win a match in Chess, Ludo, Connect 4, or Tic-Tac-Toe.',
    xpReward: 200,
    icon: 'Crown',
  },
  {
    id: 'ach_speed_demon',
    code: 'KART_CHAMP',
    title: '3D Apex Racer',
    description: 'Win a 3D Neon Kart Grand Prix.',
    xpReward: 250,
    icon: 'Car',
  },
  {
    id: 'ach_sharpshooter',
    code: 'ARENA_ACE',
    title: 'Pixel Sharpshooter',
    description: 'Win a match in 2D Pixel Arena Shooter.',
    xpReward: 250,
    icon: 'Crosshair',
  },
  {
    id: 'ach_word_smith',
    code: 'CIPHER_BREAKER',
    title: 'Cipher Breaker',
    description: 'Crack the secret word and win Cipher Word Clash.',
    xpReward: 200,
    icon: 'Type',
  },
  {
    id: 'ach_chaos_lord',
    code: 'CHAOS_SURVIVOR',
    title: 'Master of Original Chaos',
    description: 'Triumph in Original Chaos: Modifier Survival.',
    xpReward: 250,
    icon: 'Zap',
  },
];

const AVATAR_COLORS = [
  '#8b5cf6',
  '#06b6d4',
  '#ec4899',
  '#f97316',
  '#10b981',
  '#eab308',
  '#3b82f6',
];

const AVATAR_ICONS = ['Gamepad2', 'Rocket', 'Crown', 'Zap', 'Flame', 'Crosshair', 'Shield', 'Star'];

export function computeLevelFromXp(xp: number): number {
  return Math.max(1, Math.floor(Math.sqrt(Math.max(0, xp) / 100)) + 1);
}

class NodeSqliteAdapter {
  private sync: any;
  constructor(dbFilePath: string) {
    const nodeRequire = createRequire(import.meta.url);
    const { DatabaseSync } = nodeRequire('node:sqlite');
    this.sync = new DatabaseSync(dbFilePath);
  }
  exec(sql: string): void {
    this.sync.exec(sql);
  }
  pragma(sql: string): any {
    try {
      return this.sync.exec('PRAGMA ' + sql);
    } catch {
      return null;
    }
  }
  prepare(sql: string): any {
    const stmt = this.sync.prepare(sql);
    return {
      get: (...args: any[]) => stmt.get(...args),
      all: (...args: any[]) => stmt.all(...args),
      run: (...args: any[]) => stmt.run(...args),
    };
  }
  transaction<T extends (...args: any[]) => any>(fn: T): T {
    return ((...args: any[]) => {
      this.sync.exec('BEGIN');
      try {
        const res = fn(...args);
        this.sync.exec('COMMIT');
        return res;
      } catch (err) {
        this.sync.exec('ROLLBACK');
        throw err;
      }
    }) as T;
  }
  close(): void {
    this.sync.close();
  }
}

export class PlayverseDatabase {
  public readonly sqlite: any;
  private readonly sessionSecret: string;

  constructor(dbFilePath: string, sessionSecret: string) {
    this.sessionSecret = sessionSecret;
    if (dbFilePath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbFilePath), { recursive: true });
    }
    try {
      this.sqlite = new Database(dbFilePath);
    } catch {
      this.sqlite = new NodeSqliteAdapter(dbFilePath);
    }
    this.sqlite.pragma('journal_mode = WAL');
    this.sqlite.pragma('foreign_keys = ON');
    this.sqlite.pragma('busy_timeout = 5000');
    this.runMigrations();
    this.seedStaticData();
  }

  public runMigrations(): void {
    const migrationPath = path.resolve(__dirname, '../../migrations/001_initial_schema.sql');
    const sql = fs.readFileSync(migrationPath, 'utf8');
    this.sqlite.exec(sql);
    const exists = this.sqlite
      .prepare('SELECT version FROM schema_migrations WHERE version = ?')
      .get('001_initial_schema');
    if (!exists) {
      this.sqlite
        .prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)')
        .run('001_initial_schema', new Date().toISOString());
    }
  }

  private seedStaticData(): void {
    const now = new Date().toISOString();
    const upsertGame = this.sqlite.prepare(`
      INSERT INTO game_catalog (id, title, category, dimension, engine, status, min_players, max_players, updated_at)
      VALUES (@id, @title, @category, @dimension, @engine, @status, @minPlayers, @maxPlayers, @updatedAt)
      ON CONFLICT(id) DO UPDATE SET
        title = excluded.title,
        category = excluded.category,
        dimension = excluded.dimension,
        engine = excluded.engine,
        status = excluded.status,
        min_players = excluded.min_players,
        max_players = excluded.max_players,
        updated_at = excluded.updated_at
    `);
    const upsertVersion = this.sqlite.prepare(`
      INSERT OR IGNORE INTO game_versions (id, game_id, version, changelog, released_at)
      VALUES (?, ?, ?, ?, ?)
    `);
    const upsertAch = this.sqlite.prepare(`
      INSERT INTO achievements (id, code, title, description, xp_reward, icon)
      VALUES (@id, @code, @title, @description, @xpReward, @icon)
      ON CONFLICT(id) DO UPDATE SET
        title = excluded.title,
        description = excluded.description,
        xp_reward = excluded.xp_reward
    `);

    const seedTx = this.sqlite.transaction(() => {
      for (const game of ALL_UNIVERSE_GAMES) {
        upsertGame.run({
          id: game.id,
          title: game.title,
          category: game.category,
          dimension: game.dimension,
          engine: game.engine,
          status: game.status,
          minPlayers: game.minPlayers,
          maxPlayers: game.maxPlayers,
          updatedAt: now,
        });
        upsertVersion.run(
          crypto.randomUUID(),
          game.id,
          game.version,
          'Initial catalog registration',
          game.addedAt
        );
      }
      for (const ach of DEFAULT_ACHIEVEMENTS) {
        upsertAch.run(ach);
      }
    });
    seedTx();
  }

  public createGuestSession(preferredName?: string): {
    identity: PlayerIdentity;
    sessionToken: string;
  } {
    const id = crypto.randomUUID();
    const suffix = crypto.randomInt(1000, 9999);
    const displayName = sanitizeDisplayName(preferredName, `Player_${suffix}`);
    const avatarColor = AVATAR_COLORS[crypto.randomInt(0, AVATAR_COLORS.length)];
    const avatarIcon = AVATAR_ICONS[crypto.randomInt(0, AVATAR_ICONS.length)];
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000);

    const sessionToken = signToken(
      { sub: id, kind: 'guest', exp: expiresAt.getTime() },
      this.sessionSecret
    );
    const tokenHash = hashToken(sessionToken);

    const tx = this.sqlite.transaction(() => {
      this.sqlite
        .prepare(
          `INSERT INTO guest_sessions (id, token_hash, display_name, avatar_color, avatar_icon, expires_at, created_at, last_seen_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          id,
          tokenHash,
          displayName,
          avatarColor,
          avatarIcon,
          expiresAt.toISOString(),
          now.toISOString(),
          now.toISOString()
        );
      this.sqlite
        .prepare(
          `INSERT INTO player_profiles (player_id, is_guest, xp, level, elo_rating, updated_at)
           VALUES (?, 1, 0, 1, 1200, ?)`
        )
        .run(id, now.toISOString());
    });
    tx();

    return {
      sessionToken,
      identity: {
        id,
        username: `guest_${id.slice(0, 6)}`,
        displayName,
        avatarColor,
        avatarIcon,
        isGuest: true,
        level: 1,
        xp: 0,
        eloRating: 1200,
        role: 'player',
        createdAt: now.toISOString(),
      },
    };
  }

  public registerAccount(params: {
    username: string;
    password: string;
    displayName?: string;
    existingGuestId?: string;
  }): { ok: true; identity: PlayerIdentity; sessionToken: string } | { ok: false; error: string } {
    const cleanUsername = params.username.trim().toLowerCase();
    if (!/^[a-z0-9_]{3,20}$/.test(cleanUsername)) {
      return {
        ok: false,
        error: 'Username must be 3–20 characters using letters, numbers, or underscores.',
      };
    }
    if (!params.password || params.password.length < 6 || params.password.length > 128) {
      return { ok: false, error: 'Password must be at least 6 characters.' };
    }

    const existing = this.sqlite
      .prepare('SELECT id FROM users WHERE username = ?')
      .get(cleanUsername);
    if (existing) {
      return { ok: false, error: 'Username is already taken.' };
    }

    const existingGuest = params.existingGuestId
      ? (this.sqlite
          .prepare('SELECT avatar_color, avatar_icon FROM guest_sessions WHERE id = ?')
          .get(params.existingGuestId) as { avatar_color?: string; avatar_icon?: string } | undefined)
      : undefined;

    const id = params.existingGuestId || crypto.randomUUID();
    const displayName = sanitizeDisplayName(params.displayName || params.username, cleanUsername);
    const avatarColor =
      existingGuest?.avatar_color || AVATAR_COLORS[crypto.randomInt(0, AVATAR_COLORS.length)];
    const avatarIcon =
      existingGuest?.avatar_icon || AVATAR_ICONS[crypto.randomInt(0, AVATAR_ICONS.length)];
    const now = new Date();
    const passwordHash = hashPassword(params.password);

    const tx = this.sqlite.transaction(() => {
      if (params.existingGuestId) {
        this.sqlite.prepare('DELETE FROM guest_sessions WHERE id = ?').run(params.existingGuestId);
      }
      this.sqlite
        .prepare(
          `INSERT INTO users (id, username, password_hash, display_name, avatar_color, avatar_icon, role, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, 'player', ?, ?)`
        )
        .run(
          id,
          cleanUsername,
          passwordHash,
          displayName,
          avatarColor,
          avatarIcon,
          now.toISOString(),
          now.toISOString()
        );
      this.sqlite
        .prepare(
          `INSERT INTO player_profiles (player_id, is_guest, xp, level, elo_rating, updated_at)
           VALUES (?, 0, 0, 1, 1200, ?)
           ON CONFLICT(player_id) DO UPDATE SET is_guest = 0, updated_at = excluded.updated_at`
        )
        .run(id, now.toISOString());
    });
    tx();

    const exp = now.getTime() + 30 * 24 * 60 * 60 * 1000;
    const sessionToken = signToken({ sub: id, kind: 'user', exp }, this.sessionSecret);
    const identity = this.getIdentityById(id)!;
    return { ok: true, identity, sessionToken };
  }

  public loginAccount(params: {
    username: string;
    password: string;
  }): { ok: true; identity: PlayerIdentity; sessionToken: string } | { ok: false; error: string } {
    const cleanUsername = params.username.trim().toLowerCase();
    const row = this.sqlite
      .prepare('SELECT id, password_hash FROM users WHERE username = ?')
      .get(cleanUsername) as { id: string; password_hash: string } | undefined;

    if (!row || !verifyPassword(params.password, row.password_hash)) {
      return { ok: false, error: 'Invalid username or password.' };
    }

    const identity = this.getIdentityById(row.id);
    if (!identity) {
      return { ok: false, error: 'Account profile missing.' };
    }

    const exp = Date.now() + 30 * 24 * 60 * 60 * 1000;
    const sessionToken = signToken({ sub: row.id, kind: 'user', exp }, this.sessionSecret);
    return { ok: true, identity, sessionToken };
  }

  public getIdentityByToken(sessionToken: string | undefined): PlayerIdentity | null {
    if (!sessionToken) return null;
    const claims = verifyToken(sessionToken, this.sessionSecret);
    if (!claims || (claims.kind !== 'guest' && claims.kind !== 'user')) return null;

    if (claims.kind === 'guest') {
      const guest = this.sqlite
        .prepare('SELECT id, expires_at FROM guest_sessions WHERE id = ?')
        .get(claims.sub) as { id: string; expires_at: string } | undefined;
      if (!guest || new Date(guest.expires_at).getTime() < Date.now()) {
        return null;
      }
      this.sqlite
        .prepare('UPDATE guest_sessions SET last_seen_at = ? WHERE id = ?')
        .run(new Date().toISOString(), claims.sub);
    }

    return this.getIdentityById(claims.sub);
  }

  public getIdentityById(playerId: string): PlayerIdentity | null {
    const profile = this.sqlite
      .prepare('SELECT xp, level, elo_rating, is_guest FROM player_profiles WHERE player_id = ?')
      .get(playerId) as
      | { xp: number; level: number; elo_rating: number; is_guest: number }
      | undefined;

    const user = this.sqlite
      .prepare(
        'SELECT id, username, display_name, avatar_color, avatar_icon, role, created_at FROM users WHERE id = ?'
      )
      .get(playerId) as
      | {
        id: string;
        username: string;
        display_name: string;
        avatar_color: string;
        avatar_icon: string;
        role: 'player' | 'admin';
        created_at: string;
      }
      | undefined;

    if (user) {
      return {
        id: user.id,
        username: user.username,
        displayName: user.display_name,
        avatarColor: user.avatar_color,
        avatarIcon: user.avatar_icon,
        isGuest: false,
        level: profile?.level ?? 1,
        xp: profile?.xp ?? 0,
        eloRating: profile?.elo_rating ?? 1200,
        role: user.role,
        createdAt: user.created_at,
      };
    }

    const guest = this.sqlite
      .prepare(
        'SELECT id, display_name, avatar_color, avatar_icon, created_at FROM guest_sessions WHERE id = ?'
      )
      .get(playerId) as
      | {
        id: string;
        display_name: string;
        avatar_color: string;
        avatar_icon: string;
        created_at: string;
      }
      | undefined;

    if (!guest) return null;

    return {
      id: guest.id,
      username: `guest_${guest.id.slice(0, 6)}`,
      displayName: guest.display_name,
      avatarColor: guest.avatar_color,
      avatarIcon: guest.avatar_icon,
      isGuest: true,
      level: profile?.level ?? 1,
      xp: profile?.xp ?? 0,
      eloRating: profile?.elo_rating ?? 1200,
      role: 'player',
      createdAt: guest.created_at,
    };
  }

  public updatePlayerAppearanceAndPrivacy(
    playerId: string,
    patch: {
      displayName?: string;
      avatarColor?: string;
      avatarIcon?: string;
      bio?: string;
      favoriteGames?: string[];
      privacy?: Partial<PrivacySettings>;
    }
  ): PlayerProfile | null {
    const identity = this.getIdentityById(playerId);
    if (!identity) return null;

    const newName = patch.displayName
      ? sanitizeDisplayName(patch.displayName, identity.displayName)
      : identity.displayName;
    const newColor =
      patch.avatarColor && /^#[0-9a-fA-F]{6}$/.test(patch.avatarColor)
        ? patch.avatarColor
        : identity.avatarColor;
    const newIcon =
      patch.avatarIcon && AVATAR_ICONS.includes(patch.avatarIcon)
        ? patch.avatarIcon
        : identity.avatarIcon;

    const now = new Date().toISOString();
    const tx = this.sqlite.transaction(() => {
      if (identity.isGuest) {
        this.sqlite
          .prepare(
            'UPDATE guest_sessions SET display_name = ?, avatar_color = ?, avatar_icon = ? WHERE id = ?'
          )
          .run(newName, newColor, newIcon, playerId);
      } else {
        this.sqlite
          .prepare(
            'UPDATE users SET display_name = ?, avatar_color = ?, avatar_icon = ?, updated_at = ? WHERE id = ?'
          )
          .run(newName, newColor, newIcon, now, playerId);
      }

      const profRow = this.sqlite
        .prepare('SELECT bio, favorite_games_json, privacy_json FROM player_profiles WHERE player_id = ?')
        .get(playerId) as
        | { bio: string; favorite_games_json: string; privacy_json: string }
        | undefined;

      const currentBio = profRow?.bio ?? '';
      const currentFavs: string[] = profRow ? JSON.parse(profRow.favorite_games_json) : [];
      const currentPrivacy: PrivacySettings = profRow
        ? JSON.parse(profRow.privacy_json)
        : { showOnlineStatus: true, allowInvitesFrom: 'everyone', showMatchHistory: true };

      const nextBio =
        typeof patch.bio === 'string' ? patch.bio.replace(/[<>]/g, '').slice(0, 200) : currentBio;
      const nextFavs = Array.isArray(patch.favoriteGames)
        ? patch.favoriteGames.filter((g) => typeof g === 'string').slice(0, 20)
        : currentFavs;
      const nextPrivacy: PrivacySettings = {
        showOnlineStatus:
          typeof patch.privacy?.showOnlineStatus === 'boolean'
            ? patch.privacy.showOnlineStatus
            : currentPrivacy.showOnlineStatus,
        allowInvitesFrom:
          patch.privacy?.allowInvitesFrom === 'everyone' ||
            patch.privacy?.allowInvitesFrom === 'friends' ||
            patch.privacy?.allowInvitesFrom === 'nobody'
            ? patch.privacy.allowInvitesFrom
            : currentPrivacy.allowInvitesFrom,
        showMatchHistory:
          typeof patch.privacy?.showMatchHistory === 'boolean'
            ? patch.privacy.showMatchHistory
            : currentPrivacy.showMatchHistory,
      };

      this.sqlite
        .prepare(
          'UPDATE player_profiles SET bio = ?, favorite_games_json = ?, privacy_json = ?, updated_at = ? WHERE player_id = ?'
        )
        .run(nextBio, JSON.stringify(nextFavs), JSON.stringify(nextPrivacy), now, playerId);

      this.sqlite
        .prepare(
          'UPDATE leaderboard_entries SET display_name = ?, avatar_color = ?, avatar_icon = ? WHERE player_id = ?'
        )
        .run(newName, newColor, newIcon, playerId);
    });
    tx();

    return this.getPlayerProfile(playerId);
  }

  public recordRoomCreated(params: {
    roomId: string;
    code: string;
    gameId: string;
    hostId: string;
    isPrivate: boolean;
    maxPlayers: number;
    settingsJson: string;
  }): void {
    this.sqlite
      .prepare(
        `INSERT OR REPLACE INTO game_rooms (id, code, game_id, host_id, status, is_private, max_players, settings_json, created_at)
         VALUES (?, ?, ?, ?, 'waiting', ?, ?, ?, ?)`
      )
      .run(
        params.roomId,
        params.code,
        params.gameId,
        params.hostId,
        params.isPrivate ? 1 : 0,
        params.maxPlayers,
        params.settingsJson,
        new Date().toISOString()
      );
  }

  public updateRoomStatus(roomId: string, status: string, closed = false): void {
    this.sqlite
      .prepare('UPDATE game_rooms SET status = ?, closed_at = COALESCE(?, closed_at) WHERE id = ?')
      .run(status, closed ? new Date().toISOString() : null, roomId);
  }

  public persistMatchOutcome(params: {
    matchId: string;
    roomId: string;
    roomCode: string;
    gameId: string;
    gameTitle: string;
    modeId: string;
    mapId: string;
    startedAtMs: number;
    endedAtMs: number;
    isDraw: boolean;
    rawRankings: {
      playerId: string;
      displayName: string;
      avatarColor: string;
      avatarIcon: string;
      isBot: boolean;
      rank: number;
      score: number;
      isWinner: boolean;
      stats: Record<string, number | string>;
    }[];
  }): {
    summary: MatchResultSummary;
    unlockedByPlayer: Record<string, AchievementDef[]>;
  } {
    const durationMs = Math.max(500, params.endedAtMs - params.startedAtMs);
    const finishedAt = new Date(params.endedAtMs).toISOString();
    const startedAtIso = new Date(params.startedAtMs).toISOString();
    const unlockedByPlayer: Record<string, AchievementDef[]> = {};

    const humanParticipants = params.rawRankings.filter((r) => !r.isBot);
    const humanElos = new Map<string, number>();
    for (const p of humanParticipants) {
      const iden = this.getIdentityById(p.playerId);
      humanElos.set(p.playerId, iden?.eloRating ?? 1200);
    }

    const finalRankings: PlayerMatchRank[] = [];

    const tx = this.sqlite.transaction(() => {
      // Ensure room exists in game_rooms (for ad-hoc rooms)
      const roomRow = this.sqlite
        .prepare('SELECT id FROM game_rooms WHERE id = ?')
        .get(params.roomId);
      if (!roomRow) {
        this.sqlite
          .prepare(
            `INSERT INTO game_rooms (id, code, game_id, host_id, status, is_private, max_players, settings_json, created_at)
             VALUES (?, ?, ?, ?, 'in_progress', 1, 8, '{}', ?)`
          )
          .run(
            params.roomId,
            params.roomCode,
            params.gameId,
            params.rawRankings[0]?.playerId || 'system',
            startedAtIso
          );
      }

      const sessionId = crypto.randomUUID();
      this.sqlite
        .prepare(
          `INSERT INTO game_sessions (id, room_id, game_id, mode_id, map_id, status, started_at, ended_at, duration_ms)
           VALUES (?, ?, ?, ?, ?, 'completed', ?, ?, ?)`
        )
        .run(
          sessionId,
          params.roomId,
          params.gameId,
          params.modeId,
          params.mapId,
          startedAtIso,
          finishedAt,
          durationMs
        );

      this.sqlite
        .prepare('UPDATE game_catalog SET plays_count = plays_count + 1, updated_at = ? WHERE id = ?')
        .run(finishedAt, params.gameId);

      for (const r of params.rawRankings) {
        if (r.isBot) {
          finalRankings.push({
            ...r,
            xpEarned: 0,
            eloDelta: 0,
          });
          continue;
        }

        const identity = this.getIdentityById(r.playerId);
        const currentElo = humanElos.get(r.playerId) ?? 1200;
        const otherHumans = humanParticipants.filter((p) => p.playerId !== r.playerId);
        let eloDelta = 0;
        if (otherHumans.length >= 1) {
          const oppAvg =
            otherHumans.reduce((acc, p) => acc + (humanElos.get(p.playerId) ?? 1200), 0) /
            otherHumans.length;
          const expected = 1 / (1 + Math.pow(10, (oppAvg - currentElo) / 400));
          const actual = params.isDraw ? 0.5 : r.isWinner ? 1 : 0;
          eloDelta = Math.round(32 * (actual - expected));
        }
        const xpEarned = r.isWinner ? 120 : params.isDraw ? 70 : 45;

        finalRankings.push({
          ...r,
          xpEarned,
          eloDelta,
        });

        // Update per-game stats
        this.sqlite
          .prepare(
            `INSERT INTO player_statistics (player_id, game_id, matches_played, wins, losses, draws, high_score, total_score, elo_rating, updated_at)
             VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(player_id, game_id) DO UPDATE SET
               matches_played = matches_played + 1,
               wins = wins + excluded.wins,
               losses = losses + excluded.losses,
               draws = draws + excluded.draws,
               high_score = MAX(high_score, excluded.high_score),
               total_score = total_score + excluded.total_score,
               elo_rating = MAX(100, elo_rating + ?),
               updated_at = excluded.updated_at`
          )
          .run(
            r.playerId,
            params.gameId,
            r.isWinner && !params.isDraw ? 1 : 0,
            !r.isWinner && !params.isDraw ? 1 : 0,
            params.isDraw ? 1 : 0,
            r.score,
            Math.max(0, r.score),
            Math.max(100, currentElo + eloDelta),
            finishedAt,
            eloDelta
          );

        // Check & unlock achievements
        const unlocked = this.evaluateAchievementsTx(r.playerId, params.gameId, r.isWinner && !params.isDraw, finishedAt);
        unlockedByPlayer[r.playerId] = unlocked;
        const bonusAchXp = unlocked.reduce((sum, a) => sum + a.xpReward, 0);

        const nextXp = (identity?.xp ?? 0) + xpEarned + bonusAchXp;
        const nextLevel = computeLevelFromXp(nextXp);
        const nextGlobalElo = Math.max(100, currentElo + eloDelta);

        this.sqlite
          .prepare(
            `INSERT INTO player_profiles (player_id, is_guest, xp, level, elo_rating, updated_at)
             VALUES (?, ?, ?, ?, ?, ?)
             ON CONFLICT(player_id) DO UPDATE SET
               xp = ?,
               level = ?,
               elo_rating = ?,
               updated_at = ?`
          )
          .run(
            r.playerId,
            identity?.isGuest ? 1 : 0,
            nextXp,
            nextLevel,
            nextGlobalElo,
            finishedAt,
            nextXp,
            nextLevel,
            nextGlobalElo,
            finishedAt
          );

        // Update game leaderboard entry & global leaderboard entry
        const gameStat = this.sqlite
          .prepare(
            'SELECT matches_played, wins, total_score, elo_rating FROM player_statistics WHERE player_id = ? AND game_id = ?'
          )
          .get(r.playerId, params.gameId) as {
            matches_played: number;
            wins: number;
            total_score: number;
            elo_rating: number;
          };

        this.sqlite
          .prepare(
            `INSERT INTO leaderboard_entries (id, player_id, display_name, avatar_color, avatar_icon, game_id, period, matches_played, wins, score, elo_rating, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, 'alltime', ?, ?, ?, ?, ?)
             ON CONFLICT(player_id, game_id, period) DO UPDATE SET
               display_name = excluded.display_name,
               avatar_color = excluded.avatar_color,
               avatar_icon = excluded.avatar_icon,
               matches_played = excluded.matches_played,
               wins = excluded.wins,
               score = excluded.score,
               elo_rating = excluded.elo_rating,
               updated_at = excluded.updated_at`
          )
          .run(
            crypto.randomUUID(),
            r.playerId,
            r.displayName,
            r.avatarColor,
            r.avatarIcon,
            params.gameId,
            gameStat.matches_played,
            gameStat.wins,
            gameStat.total_score,
            gameStat.elo_rating,
            finishedAt
          );

        const globalTotals = this.sqlite
          .prepare(
            'SELECT SUM(matches_played) as mp, SUM(wins) as w, SUM(total_score) as ts FROM player_statistics WHERE player_id = ?'
          )
          .get(r.playerId) as { mp: number; w: number; ts: number };

        this.sqlite
          .prepare(
            `INSERT INTO leaderboard_entries (id, player_id, display_name, avatar_color, avatar_icon, game_id, period, matches_played, wins, score, elo_rating, updated_at)
             VALUES (?, ?, ?, ?, ?, 'global', 'alltime', ?, ?, ?, ?, ?)
             ON CONFLICT(player_id, game_id, period) DO UPDATE SET
               display_name = excluded.display_name,
               avatar_color = excluded.avatar_color,
               avatar_icon = excluded.avatar_icon,
               matches_played = excluded.matches_played,
               wins = excluded.wins,
               score = excluded.score,
               elo_rating = excluded.elo_rating,
               updated_at = excluded.updated_at`
          )
          .run(
            crypto.randomUUID(),
            r.playerId,
            r.displayName,
            r.avatarColor,
            r.avatarIcon,
            globalTotals.mp || 1,
            globalTotals.w || 0,
            globalTotals.ts || 0,
            nextGlobalElo,
            finishedAt
          );
      }

      const winnerIds = finalRankings.filter((r) => r.isWinner).map((r) => r.playerId);
      this.sqlite
        .prepare(
          `INSERT INTO match_results (id, session_id, room_code, game_id, winner_ids_json, is_draw, rankings_json, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          params.matchId,
          sessionId,
          params.roomCode,
          params.gameId,
          JSON.stringify(winnerIds),
          params.isDraw ? 1 : 0,
          JSON.stringify(finalRankings),
          finishedAt
        );
    });

    tx();

    const winnerIds = finalRankings.filter((r) => r.isWinner).map((r) => r.playerId);
    const winnerNames = finalRankings.filter((r) => r.isWinner).map((r) => r.displayName);

    return {
      summary: {
        matchId: params.matchId,
        roomId: params.roomId,
        roomCode: params.roomCode,
        gameId: params.gameId,
        gameTitle: params.gameTitle,
        modeId: params.modeId,
        winnerIds,
        winnerNames,
        isDraw: params.isDraw,
        durationMs,
        finishedAt,
        rankings: finalRankings,
      },
      unlockedByPlayer,
    };
  }

  private evaluateAchievementsTx(
    playerId: string,
    gameId: string,
    won: boolean,
    nowIso: string
  ): AchievementDef[] {
    const totals = this.sqlite
      .prepare('SELECT SUM(matches_played) as mp, SUM(wins) as w FROM player_statistics WHERE player_id = ?')
      .get(playerId) as { mp: number; w: number };

    const candidates: string[] = [];
    if ((totals.mp || 0) >= 1) candidates.push('ach_first_match');
    if (won) candidates.push('ach_first_win');
    if ((totals.w || 0) >= 5) candidates.push('ach_veteran_5');
    if (won && ['tic-tac-toe', 'chess', 'ludo', 'connect-four'].includes(gameId)) {
      candidates.push('ach_board_master');
    }
    if (won && gameId === 'neon-kart-3d') candidates.push('ach_speed_demon');
    if (won && gameId === 'pixel-shooter') candidates.push('ach_sharpshooter');
    if (won && gameId === 'word-guessing') candidates.push('ach_word_smith');
    if (won && gameId === 'chaos-survival') candidates.push('ach_chaos_lord');

    const newlyUnlocked: AchievementDef[] = [];
    for (const achId of candidates) {
      const res = this.sqlite
        .prepare(
          'INSERT OR IGNORE INTO player_achievements (player_id, achievement_id, unlocked_at) VALUES (?, ?, ?)'
        )
        .run(playerId, achId, nowIso);
      if (res.changes > 0) {
        const def = DEFAULT_ACHIEVEMENTS.find((a) => a.id === achId);
        if (def) newlyUnlocked.push({ ...def, unlockedAt: nowIso });
      }
    }
    return newlyUnlocked;
  }

  public getLeaderboard(params: {
    gameId?: string;
    friendsOnlyForPlayerId?: string;
    limit?: number;
  }): LeaderboardRow[] {
    const gameId = params.gameId || 'global';
    const limit = Math.min(100, Math.max(1, params.limit || 25));

    let rows: {
      player_id: string;
      display_name: string;
      avatar_color: string;
      avatar_icon: string;
      game_id: string;
      matches_played: number;
      wins: number;
      score: number;
      elo_rating: number;
    }[];

    if (params.friendsOnlyForPlayerId) {
      rows = this.sqlite
        .prepare(
          `SELECT le.* FROM leaderboard_entries le
           WHERE le.game_id = ? AND le.period = 'alltime'
             AND (le.player_id = ? OR le.player_id IN (SELECT friend_id FROM friendships WHERE user_id = ?))
           ORDER BY le.elo_rating DESC, le.wins DESC, le.score DESC
           LIMIT ?`
        )
        .all(gameId, params.friendsOnlyForPlayerId, params.friendsOnlyForPlayerId, limit) as typeof rows;
    } else {
      rows = this.sqlite
        .prepare(
          `SELECT * FROM leaderboard_entries
           WHERE game_id = ? AND period = 'alltime'
           ORDER BY elo_rating DESC, wins DESC, score DESC
           LIMIT ?`
        )
        .all(gameId, limit) as typeof rows;
    }

    return rows.map((r, idx) => {
      const prof = this.sqlite
        .prepare('SELECT level FROM player_profiles WHERE player_id = ?')
        .get(r.player_id) as { level: number } | undefined;
      return {
        rank: idx + 1,
        playerId: r.player_id,
        displayName: r.display_name,
        avatarColor: r.avatar_color,
        avatarIcon: r.avatar_icon,
        level: prof?.level ?? 1,
        gameId: r.game_id,
        matchesPlayed: r.matches_played,
        wins: r.wins,
        score: r.score,
        eloRating: r.elo_rating,
      };
    });
  }

  public getRecentMatches(limit = 10, forPlayerId?: string): MatchResultSummary[] {
    const rows = this.sqlite
      .prepare(
        `SELECT mr.id, mr.room_code, mr.game_id, mr.winner_ids_json, mr.is_draw, mr.rankings_json, mr.created_at,
                gs.room_id, gs.mode_id, gs.duration_ms, gc.title as game_title
         FROM match_results mr
         JOIN game_sessions gs ON gs.id = mr.session_id
         JOIN game_catalog gc ON gc.id = mr.game_id
         ORDER BY mr.created_at DESC
         LIMIT ?`
      )
      .all(forPlayerId ? 60 : limit) as {
        id: string;
        room_code: string;
        game_id: string;
        winner_ids_json: string;
        is_draw: number;
        rankings_json: string;
        created_at: string;
        room_id: string;
        mode_id: string;
        duration_ms: number;
        game_title: string;
      }[];

    const mapped = rows.map((row) => {
      const rankings = JSON.parse(row.rankings_json) as PlayerMatchRank[];
      const winnerIds = JSON.parse(row.winner_ids_json) as string[];
      const winnerNames = rankings.filter((rk) => rk.isWinner).map((rk) => rk.displayName);
      return {
        matchId: row.id,
        roomId: row.room_id,
        roomCode: row.room_code,
        gameId: row.game_id,
        gameTitle: row.game_title,
        modeId: row.mode_id,
        winnerIds,
        winnerNames,
        isDraw: Boolean(row.is_draw),
        durationMs: row.duration_ms,
        finishedAt: row.created_at,
        rankings,
      };
    });

    if (forPlayerId) {
      return mapped
        .filter((m) => m.rankings.some((r) => r.playerId === forPlayerId))
        .slice(0, limit);
    }
    return mapped;
  }

  public getPlayCountsByGame(): Record<string, number> {
    const rows = this.sqlite
      .prepare('SELECT id, plays_count FROM game_catalog')
      .all() as { id: string; plays_count: number }[];
    const out: Record<string, number> = {};
    for (const r of rows) out[r.id] = r.plays_count;
    return out;
  }

  public getDailyChallenges(playerId?: string): DailyChallenge[] {
    let boardPlays = 0;
    let actionPlays = 0;
    let totalWins = 0;
    if (playerId) {
      const stats = this.sqlite
        .prepare('SELECT game_id, matches_played, wins FROM player_statistics WHERE player_id = ?')
        .all(playerId) as { game_id: string; matches_played: number; wins: number }[];
      for (const s of stats) {
        totalWins += s.wins;
        if (['tic-tac-toe', 'chess', 'ludo', 'connect-four'].includes(s.game_id)) {
          boardPlays += s.matches_played;
        }
        if (['pixel-shooter', 'neon-kart-3d', 'chaos-survival'].includes(s.game_id)) {
          actionPlays += s.matches_played;
        }
      }
    }

    return [
      {
        id: 'daily_board_2',
        title: 'Board Tactician',
        description: 'Play 2 matches across Tic-Tac-Toe, Ludo, Chess, or Connect 4.',
        gameId: 'ludo',
        gameTitle: 'Board Games',
        targetValue: 2,
        currentValue: Math.min(2, boardPlays),
        xpReward: 150,
        completed: boardPlays >= 2,
      },
      {
        id: 'daily_action_1',
        title: 'Real-Time Adrenaline',
        description: 'Compete in 2D Pixel Shooter, 3D Neon Kart, or Original Chaos.',
        gameId: 'neon-kart-3d',
        gameTitle: '3D Neon Kart Racing',
        targetValue: 1,
        currentValue: Math.min(1, actionPlays),
        xpReward: 150,
        completed: actionPlays >= 1,
      },
      {
        id: 'daily_win_1',
        title: 'Champion Crown',
        description: 'Win 1 match in any game across PLAYVERSE.',
        gameId: 'tic-tac-toe',
        gameTitle: 'Any Game',
        targetValue: 1,
        currentValue: Math.min(1, totalWins),
        xpReward: 200,
        completed: totalWins >= 1,
      },
    ];
  }

  public getPlayerProfile(playerId: string): PlayerProfile | null {
    const identity = this.getIdentityById(playerId);
    if (!identity) return null;

    const profRow = this.sqlite
      .prepare('SELECT bio, favorite_games_json, privacy_json FROM player_profiles WHERE player_id = ?')
      .get(playerId) as
      | { bio: string; favorite_games_json: string; privacy_json: string }
      | undefined;

    const statRows = this.sqlite
      .prepare(
        'SELECT game_id, matches_played, wins, losses, draws, high_score, total_score, elo_rating FROM player_statistics WHERE player_id = ?'
      )
      .all(playerId) as {
        game_id: string;
        matches_played: number;
        wins: number;
        losses: number;
        draws: number;
        high_score: number;
        total_score: number;
        elo_rating: number;
      }[];

    const perGameStats: PlayerGameStat[] = statRows.map((s) => ({
      gameId: s.game_id,
      matchesPlayed: s.matches_played,
      wins: s.wins,
      losses: s.losses,
      draws: s.draws,
      highScore: s.high_score,
      totalScore: s.total_score,
      eloRating: s.elo_rating,
    }));

    const matchesPlayed = perGameStats.reduce((sum, s) => sum + s.matchesPlayed, 0);
    const wins = perGameStats.reduce((sum, s) => sum + s.wins, 0);
    const losses = perGameStats.reduce((sum, s) => sum + s.losses, 0);
    const draws = perGameStats.reduce((sum, s) => sum + s.draws, 0);
    const totalScore = perGameStats.reduce((sum, s) => sum + s.totalScore, 0);
    const winRate = matchesPlayed > 0 ? Math.round((wins / matchesPlayed) * 100) : 0;

    const lb = this.getLeaderboard({ gameId: 'global', limit: 100 });
    const rankItem = lb.find((r) => r.playerId === playerId);

    const unlockedRows = this.sqlite
      .prepare('SELECT achievement_id, unlocked_at FROM player_achievements WHERE player_id = ?')
      .all(playerId) as { achievement_id: string; unlocked_at: string }[];
    const unlockedMap = new Map(unlockedRows.map((u) => [u.achievement_id, u.unlocked_at]));

    const achievements: AchievementDef[] = DEFAULT_ACHIEVEMENTS.map((a) => ({
      ...a,
      unlockedAt: unlockedMap.get(a.id),
    }));

    return {
      ...identity,
      bio: profRow?.bio ?? '',
      favoriteGames: profRow ? JSON.parse(profRow.favorite_games_json) : [],
      privacy: profRow
        ? JSON.parse(profRow.privacy_json)
        : { showOnlineStatus: true, allowInvitesFrom: 'everyone', showMatchHistory: true },
      statsSummary: {
        matchesPlayed,
        wins,
        losses,
        draws,
        winRate,
        totalScore,
        globalRank: rankItem ? rankItem.rank : null,
      },
      perGameStats,
      achievements,
      recentMatches: this.getRecentMatches(10, playerId),
    };
  }

  // ===================== SOCIAL, FRIENDS, BLOCKS & REPORTS =====================

  public findPlayerByUsernameOrDisplay(query: string): PlayerIdentity | null {
    const clean = query.trim();
    const userRow = this.sqlite
      .prepare('SELECT id FROM users WHERE LOWER(username) = LOWER(?) OR LOWER(display_name) = LOWER(?)')
      .get(clean, clean) as { id: string } | undefined;
    if (userRow) return this.getIdentityById(userRow.id);

    const guestRow = this.sqlite
      .prepare('SELECT id FROM guest_sessions WHERE LOWER(display_name) = LOWER(?) ORDER BY last_seen_at DESC LIMIT 1')
      .get(clean) as { id: string } | undefined;
    if (guestRow) return this.getIdentityById(guestRow.id);
    return null;
  }

  public isBlocked(playerA: string, playerB: string): boolean {
    const row = this.sqlite
      .prepare(
        'SELECT 1 FROM blocks WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?)'
      )
      .get(playerA, playerB, playerB, playerA);
    return Boolean(row);
  }

  public blockPlayer(blockerId: string, blockedId: string): void {
    if (blockerId === blockedId) return;
    const now = new Date().toISOString();
    const tx = this.sqlite.transaction(() => {
      this.sqlite
        .prepare('INSERT OR IGNORE INTO blocks (blocker_id, blocked_id, created_at) VALUES (?, ?, ?)')
        .run(blockerId, blockedId, now);
      this.sqlite
        .prepare(
          'DELETE FROM friendships WHERE (user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?)'
        )
        .run(blockerId, blockedId, blockedId, blockerId);
      this.sqlite
        .prepare(
          'DELETE FROM friend_requests WHERE (sender_id = ? AND receiver_id = ?) OR (sender_id = ? AND receiver_id = ?)'
        )
        .run(blockerId, blockedId, blockedId, blockerId);
    });
    tx();
  }

  public unblockPlayer(blockerId: string, blockedId: string): void {
    this.sqlite
      .prepare('DELETE FROM blocks WHERE blocker_id = ? AND blocked_id = ?')
      .run(blockerId, blockedId);
  }

  public listBlockedIds(blockerId: string): { id: string; displayName: string }[] {
    const rows = this.sqlite
      .prepare('SELECT blocked_id FROM blocks WHERE blocker_id = ?')
      .all(blockerId) as { blocked_id: string }[];
    return rows.map((r) => ({
      id: r.blocked_id,
      displayName: this.getIdentityById(r.blocked_id)?.displayName || 'Unknown Player',
    }));
  }

  public sendFriendRequest(
    senderId: string,
    targetQueryOrId: string
  ): { ok: true; request: FriendRequestEntry } | { ok: false; error: string } {
    let target = this.getIdentityById(targetQueryOrId);
    if (!target) {
      target = this.findPlayerByUsernameOrDisplay(targetQueryOrId);
    }
    if (!target) {
      return { ok: false, error: 'Player not found.' };
    }
    if (target.id === senderId) {
      return { ok: false, error: 'You cannot add yourself as a friend.' };
    }
    if (this.isBlocked(senderId, target.id)) {
      return { ok: false, error: 'Cannot send friend request to this player.' };
    }

    const alreadyFriends = this.sqlite
      .prepare('SELECT 1 FROM friendships WHERE user_id = ? AND friend_id = ?')
      .get(senderId, target.id);
    if (alreadyFriends) {
      return { ok: false, error: 'Already in your friends list.' };
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    this.sqlite
      .prepare(
        `INSERT INTO friend_requests (id, sender_id, receiver_id, status, created_at)
         VALUES (?, ?, ?, 'pending', ?)
         ON CONFLICT(sender_id, receiver_id) DO UPDATE SET status = 'pending', created_at = excluded.created_at`
      )
      .run(id, senderId, target.id, now);

    const sender = this.getIdentityById(senderId)!;
    const actualRow = this.sqlite
      .prepare('SELECT id, created_at FROM friend_requests WHERE sender_id = ? AND receiver_id = ?')
      .get(senderId, target.id) as { id: string; created_at: string };

    return {
      ok: true,
      request: {
        id: actualRow.id,
        senderId,
        senderName: sender.displayName,
        senderUsername: sender.username,
        senderAvatarColor: sender.avatarColor,
        receiverId: target.id,
        receiverName: target.displayName,
        status: 'pending',
        createdAt: actualRow.created_at,
      },
    };
  }

  public respondFriendRequest(
    receiverId: string,
    requestId: string,
    accept: boolean
  ): { ok: boolean; senderId?: string; error?: string } {
    const req = this.sqlite
      .prepare('SELECT * FROM friend_requests WHERE id = ? AND receiver_id = ? AND status = ?')
      .get(requestId, receiverId, 'pending') as
      | { id: string; sender_id: string; receiver_id: string }
      | undefined;

    if (!req) {
      return { ok: false, error: 'Friend request not found.' };
    }

    const now = new Date().toISOString();
    const tx = this.sqlite.transaction(() => {
      this.sqlite
        .prepare('UPDATE friend_requests SET status = ?, responded_at = ? WHERE id = ?')
        .run(accept ? 'accepted' : 'rejected', now, requestId);

      if (accept) {
        this.sqlite
          .prepare('INSERT OR IGNORE INTO friendships (user_id, friend_id, created_at) VALUES (?, ?, ?)')
          .run(req.sender_id, req.receiver_id, now);
        this.sqlite
          .prepare('INSERT OR IGNORE INTO friendships (user_id, friend_id, created_at) VALUES (?, ?, ?)')
          .run(req.receiver_id, req.sender_id, now);
      }
    });
    tx();
    return { ok: true, senderId: req.sender_id };
  }

  public listFriendRequests(playerId: string): {
    incoming: FriendRequestEntry[];
    outgoing: FriendRequestEntry[];
  } {
    const inRows = this.sqlite
      .prepare("SELECT * FROM friend_requests WHERE receiver_id = ? AND status = 'pending' ORDER BY created_at DESC")
      .all(playerId) as { id: string; sender_id: string; receiver_id: string; status: 'pending'; created_at: string }[];
    const outRows = this.sqlite
      .prepare("SELECT * FROM friend_requests WHERE sender_id = ? AND status = 'pending' ORDER BY created_at DESC")
      .all(playerId) as { id: string; sender_id: string; receiver_id: string; status: 'pending'; created_at: string }[];

    const mapRow = (r: { id: string; sender_id: string; receiver_id: string; status: 'pending'; created_at: string }): FriendRequestEntry => {
      const s = this.getIdentityById(r.sender_id);
      const rc = this.getIdentityById(r.receiver_id);
      return {
        id: r.id,
        senderId: r.sender_id,
        senderName: s?.displayName || 'Player',
        senderUsername: s?.username || 'player',
        senderAvatarColor: s?.avatarColor || '#8b5cf6',
        receiverId: r.receiver_id,
        receiverName: rc?.displayName || 'Player',
        status: r.status,
        createdAt: r.created_at,
      };
    };

    return {
      incoming: inRows.map(mapRow),
      outgoing: outRows.map(mapRow),
    };
  }

  public listFriends(
    playerId: string,
    getPresence: (friendId: string) => {
      online: boolean;
      roomCode?: string;
      gameTitle?: string;
      allowJoin: boolean;
    }
  ): FriendEntry[] {
    const rows = this.sqlite
      .prepare('SELECT friend_id FROM friendships WHERE user_id = ?')
      .all(playerId) as { friend_id: string }[];

    const out: FriendEntry[] = [];
    for (const r of rows) {
      const iden = this.getIdentityById(r.friend_id);
      if (!iden) continue;
      const prof = this.sqlite
        .prepare('SELECT privacy_json FROM player_profiles WHERE player_id = ?')
        .get(r.friend_id) as { privacy_json: string } | undefined;
      const privacy: PrivacySettings = prof
        ? JSON.parse(prof.privacy_json)
        : { showOnlineStatus: true, allowInvitesFrom: 'everyone', showMatchHistory: true };

      const pres = getPresence(r.friend_id);
      const visibleOnline = privacy.showOnlineStatus ? pres.online : false;

      out.push({
        playerId: iden.id,
        username: iden.username,
        displayName: iden.displayName,
        avatarColor: iden.avatarColor,
        avatarIcon: iden.avatarIcon,
        level: iden.level,
        isOnline: visibleOnline,
        activeRoomCode: visibleOnline && pres.allowJoin ? pres.roomCode : undefined,
        activeGameTitle: visibleOnline ? pres.gameTitle : undefined,
        allowJoin: visibleOnline && pres.allowJoin,
      });
    }
    return out;
  }

  public createAbuseReport(params: {
    reporterId: string;
    reportedPlayerId: string;
    roomCode: string;
    reason: string;
    details: string;
  }): AbuseReport {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const cleanReason = params.reason.replace(/[<>]/g, '').slice(0, 64) || 'conduct';
    const cleanDetails = params.details.replace(/[<>]/g, '').slice(0, 500);
    const cleanRoom = params.roomCode.replace(/[^A-Z0-9]/gi, '').slice(0, 8);

    this.sqlite
      .prepare(
        `INSERT INTO reports (id, reporter_id, reported_player_id, room_code, reason, details, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'open', ?)`
      )
      .run(id, params.reporterId, params.reportedPlayerId, cleanRoom, cleanReason, cleanDetails, now);

    return {
      id,
      reporterId: params.reporterId,
      reporterName: this.getIdentityById(params.reporterId)?.displayName || 'Player',
      reportedPlayerId: params.reportedPlayerId,
      reportedPlayerName: this.getIdentityById(params.reportedPlayerId)?.displayName || 'Player',
      roomCode: cleanRoom,
      reason: cleanReason,
      details: cleanDetails,
      status: 'open',
      createdAt: now,
    };
  }

  public listAbuseReports(): AbuseReport[] {
    const rows = this.sqlite
      .prepare('SELECT * FROM reports ORDER BY created_at DESC LIMIT 50')
      .all() as {
        id: string;
        reporter_id: string;
        reported_player_id: string;
        room_code: string;
        reason: string;
        details: string;
        status: AbuseReport['status'];
        created_at: string;
      }[];

    return rows.map((r) => ({
      id: r.id,
      reporterId: r.reporter_id,
      reporterName: this.getIdentityById(r.reporter_id)?.displayName || r.reporter_id.slice(0, 8),
      reportedPlayerId: r.reported_player_id,
      reportedPlayerName:
        this.getIdentityById(r.reported_player_id)?.displayName || r.reported_player_id.slice(0, 8),
      roomCode: r.room_code,
      reason: r.reason,
      details: r.details,
      status: r.status,
      createdAt: r.created_at,
    }));
  }

  public moderateReport(params: {
    reportId: string;
    adminId: string;
    status: 'resolved' | 'dismissed';
    actionType: string;
    notes: string;
  }): boolean {
    const rep = this.sqlite
      .prepare('SELECT id, reported_player_id FROM reports WHERE id = ?')
      .get(params.reportId) as { id: string; reported_player_id: string } | undefined;
    if (!rep) return false;

    const now = new Date().toISOString();
    const tx = this.sqlite.transaction(() => {
      this.sqlite
        .prepare('UPDATE reports SET status = ? WHERE id = ?')
        .run(params.status, params.reportId);
      this.sqlite
        .prepare(
          `INSERT INTO moderation_actions (id, report_id, admin_id, target_player_id, action_type, notes, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          crypto.randomUUID(),
          params.reportId,
          params.adminId,
          rep.reported_player_id,
          params.actionType.slice(0, 32),
          params.notes.slice(0, 300),
          now
        );
    });
    tx();
    return true;
  }

  public close(): void {
    this.sqlite.close();
  }
}
