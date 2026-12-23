import { createGameServerApp } from './server-app.js';
import { logger } from './security/crypto.js';

export * from './server-app.js';

const normalizedArgv1 = (process.argv[1] || '').replace(/\\/g, '/');
const isDirectEntry =
  normalizedArgv1.endsWith('src/index.ts') ||
  normalizedArgv1.endsWith('dist/index.js') ||
  normalizedArgv1.endsWith('index.ts');

if (isDirectEntry) {
  const app = createGameServerApp();
  app.listen().catch((err) => {
    logger.error('Failed to start game server', {
      error: err instanceof Error ? err.message : String(err),
    });
    process.exit(1);
  });

  const gracefulShutdown = async (signal: string) => {
    logger.info(`Received ${signal}, shutting down PLAYVERSE game server gracefully...`);
    await app.close();
    process.exit(0);
  };

  process.on('SIGTERM', () => void gracefulShutdown('SIGTERM'));
  process.on('SIGINT', () => void gracefulShutdown('SIGINT'));
}
