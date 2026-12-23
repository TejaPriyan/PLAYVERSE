import http from 'node:http';
import { fileURLToPath } from 'node:url';
import next from 'next';
import httpProxy from 'http-proxy';

const isDev = process.argv.includes('--dev') || process.env.NODE_ENV === 'development' && process.argv.includes('--dev-mode');
const dev = process.argv.includes('--dev');
const hostname = '0.0.0.0';
const port = Number(process.env.PORT || 3000);
const backendTarget = process.env.BACKEND_INTERNAL_URL || `http://127.0.0.1:${process.env.GAME_SERVER_PORT || 4000}`;

const app = next({ dev, hostname, port, dir: fileURLToPath(new URL('.', import.meta.url)) });
const handle = app.getRequestHandler();

const proxy = httpProxy.createProxyServer({
  target: backendTarget,
  ws: true,
  xfwd: true,
  changeOrigin: true,
});

proxy.on('error', (_err, _req, resOrSocket) => {
  if (resOrSocket && typeof resOrSocket.writeHead === 'function') {
    if (!resOrSocket.headersSent) {
      resOrSocket.writeHead(502, { 'Content-Type': 'application/json' });
      resOrSocket.end(JSON.stringify({ error: 'Multiplayer game server is warming up. Retrying...' }));
    }
  } else if (resOrSocket && typeof resOrSocket.destroy === 'function') {
    resOrSocket.destroy();
  }
});

await app.prepare();

const server = http.createServer((req, res) => {
  const url = req.url || '/';
  // Ensure preview iframe compatibility (no X-Frame-Options block)
  res.removeHeader('X-Frame-Options');

  if (url.startsWith('/api/')) {
    proxy.web(req, res, { target: backendTarget });
    return;
  }

  handle(req, res);
});

server.on('upgrade', (req, socket, head) => {
  const url = req.url || '';
  if (url.startsWith('/ws')) {
    proxy.ws(req, socket, head, { target: backendTarget });
  } else if (dev) {
    // Allow Next.js HMR websocket in dev mode
    const upgradeHandler = app.getUpgradeHandler();
    upgradeHandler(req, socket, head);
  } else {
    socket.destroy();
  }
});

server.listen(port, hostname, () => {
  console.log(`[PLAYVERSE WEB] Listening on http://${hostname}:${port} (dev=${dev}, proxy->${backendTarget})`);
});

const shutdown = () => {
  server.close(() => process.exit(0));
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
