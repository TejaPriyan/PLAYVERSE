import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

// Auto-load local .env if present
const envFile = path.resolve('.env');
if (fs.existsSync(envFile) && typeof process.loadEnvFile === 'function') {
  try {
    process.loadEnvFile(envFile);
  } catch {
    // Ignore malformed optional .env
  }
}

const mode = process.argv[2] || 'start';
const isDev = mode === 'dev';

if (!isDev && !fs.existsSync(path.resolve('apps/web/.next/BUILD_ID'))) {
  console.log('[PLAYVERSE] Production build (.next) not found — building @playverse/web...');
  execSync('npm run build', { stdio: 'inherit' });
}

const isWin = process.platform === 'win32';
const npxBin = isWin ? 'npx.cmd' : 'npx';
const serverArgs = isDev
  ? ['tsx', 'watch', 'apps/game-server/src/index.ts']
  : ['tsx', 'apps/game-server/src/index.ts'];

const webArgs = isDev ? ['apps/web/server.mjs', '--dev'] : ['apps/web/server.mjs'];

const port = process.env.PORT || '3000';
const gameServerPort = process.env.GAME_SERVER_PORT || '4000';
const env = {
  ...process.env,
  NODE_ENV: isDev ? 'development' : 'production',
  GAME_SERVER_HOST: '127.0.0.1',
  GAME_SERVER_PORT: gameServerPort,
  PORT: port,
};

console.log(`[PLAYVERSE] Launching (${mode}) — Web: http://localhost:${port} | Game Server: 127.0.0.1:${gameServerPort}`);

const gameServerProc = spawn(npxBin, serverArgs, {
  stdio: 'inherit',
  env,
  shell: isWin,
});

const webProc = spawn(process.execPath, webArgs, {
  stdio: 'inherit',
  env,
});

let shuttingDown = false;
function killTree(child) {
  if (!child || child.killed || !child.pid) return;
  if (isWin) {
    try {
      execSync(`taskkill /pid ${child.pid} /t /f`, { stdio: 'ignore' });
    } catch {
      try { child.kill('SIGTERM'); } catch {}
    }
  } else {
    try { child.kill('SIGTERM'); } catch {}
  }
}

function terminateAll() {
  if (shuttingDown) return;
  shuttingDown = true;
  killTree(gameServerProc);
  killTree(webProc);
}

process.on('SIGTERM', () => {
  terminateAll();
  process.exit(0);
});
process.on('SIGINT', () => {
  terminateAll();
  process.exit(0);
});

gameServerProc.on('exit', (code) => {
  if (!shuttingDown) {
    console.error(`[PLAYVERSE] game-server exited unexpectedly (code ${code ?? 0}) — shutting down web.`);
    terminateAll();
    process.exit(code && code !== 0 ? code : 1);
  }
});

webProc.on('exit', (code) => {
  terminateAll();
  process.exit(code ?? 0);
});
