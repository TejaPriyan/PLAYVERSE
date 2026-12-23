import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export interface ServerConfig {
  nodeEnv: 'development' | 'staging' | 'production' | 'test';
  port: number;
  host: string;
  sqliteDbPath: string;
  databaseUrl: string;
  sessionSecret: string;
  adminPasscode: string;
  allowedOrigins: string[];
  trustProxy: boolean;
  roomIdleTtlMs: number;
  reconnectGraceMs: number;
  maxRoomsPerIpPerMinute: number;
}

function loadDotEnvIfPresent(): void {
  const candidates = [
    path.resolve(process.cwd(), '.env'),
    path.resolve(process.cwd(), '..', '..', '.env'),
  ];
  for (const envPath of candidates) {
    if (!fs.existsSync(envPath)) continue;
    try {
      if (typeof (process as { loadEnvFile?: (p: string) => void }).loadEnvFile === 'function') {
        (process as { loadEnvFile: (p: string) => void }).loadEnvFile(envPath);
      } else {
        const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
        for (const raw of lines) {
          const line = raw.trim();
          if (!line || line.startsWith('#')) continue;
          const eq = line.indexOf('=');
          if (eq <= 0) continue;
          const key = line.slice(0, eq).trim();
          let val = line.slice(eq + 1).trim();
          if (
            (val.startsWith('"') && val.endsWith('"')) ||
            (val.startsWith("'") && val.endsWith("'"))
          ) {
            val = val.slice(1, -1);
          }
          if (!(key in process.env)) {
            process.env[key] = val;
          }
        }
      }
    } catch {
      // Ignore unreadable .env files
    }
    break;
  }
}

loadDotEnvIfPresent();

// Random per-process ephemeral secret for non-production local runs
const EPHEMERAL_DEV_SECRET = crypto.randomBytes(32).toString('hex');
const DEFAULT_DEV_ADMIN_PASSCODE = 'playverse-dev-admin';

export function loadServerConfig(overrides: Partial<ServerConfig> = {}): ServerConfig {
  const nodeEnv = (overrides.nodeEnv ||
    process.env.NODE_ENV ||
    'development') as ServerConfig['nodeEnv'];
  const rawSecret = overrides.sessionSecret ?? process.env.SESSION_SECRET;
  const rawAdmin = overrides.adminPasscode ?? process.env.ADMIN_PASSCODE;

  if (nodeEnv === 'production') {
    if (!rawSecret || rawSecret.length < 32 || rawSecret.includes('replace-with')) {
      throw new Error(
        '[PLAYVERSE SECURITY] SESSION_SECRET (>= 32 chars) must be set when NODE_ENV=production.'
      );
    }
    if (!rawAdmin || rawAdmin.length < 8 || rawAdmin.includes('replace-with')) {
      throw new Error(
        '[PLAYVERSE SECURITY] ADMIN_PASSCODE (>= 8 chars) must be set when NODE_ENV=production.'
      );
    }
  }

  const allowedOrigins = (process.env.ALLOWED_ORIGINS || 'http://localhost:3000,http://127.0.0.1:3000')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  return {
    nodeEnv,
    port: Number(process.env.GAME_SERVER_PORT || 4000),
    host: process.env.GAME_SERVER_HOST || '127.0.0.1',
    sqliteDbPath:
      process.env.SQLITE_DB_PATH || path.resolve(process.cwd(), 'data', 'playverse.db'),
    databaseUrl: process.env.DATABASE_URL || '',
    sessionSecret: rawSecret || EPHEMERAL_DEV_SECRET,
    adminPasscode: rawAdmin || DEFAULT_DEV_ADMIN_PASSCODE,
    allowedOrigins,
    trustProxy: process.env.TRUST_PROXY === '1' || process.env.TRUST_PROXY === 'true',
    roomIdleTtlMs: Number(process.env.ROOM_IDLE_TTL_MS || 30 * 60 * 1000),
    reconnectGraceMs: Number(process.env.RECONNECT_GRACE_MS || 45 * 1000),
    maxRoomsPerIpPerMinute: Number(process.env.MAX_ROOMS_PER_IP_PER_MINUTE || 20),
    ...overrides,
  };
}
