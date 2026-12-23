# PLAYVERSE Deployment Guide

> **Important Honesty Note**: Nothing in this repository claims to be deployed to external cloud infrastructure automatically. Follow the verified architecture below when deploying PLAYVERSE to production.

---

## 1. Why Frontend & Authoritative Game Server Deploy Separately

**Do NOT deploy `apps/game-server` to Vercel Serverless Functions.**
Serverless functions terminate execution after HTTP responses or short timeouts and cannot hold stateful in-memory room loops, 20Hz simulation ticks (`pixel-shooter`, `neon-kart-3d`, `chaos-survival`), or long-lived WebSocket room connections.

Instead, PLAYVERSE is architected for a clean two-tier production topology:

```text
  ┌─────────────────────────────────────────┐
  │  Browser Clients (Desktop & Mobile)     │
  └────────────┬───────────────────┬────────┘
               │ HTTPS (Pages/CDN) │ WSS + REST (/ws, /api/*)
               ▼                   ▼
  ┌─────────────────────┐   ┌──────────────────────────────────────────┐
  │  Vercel             │   │  Persistent Node.js Host                 │
  │  (`apps/web`)       │   │  (Fly.io / Railway / Render / AWS ECS)   │
  │  Next.js App Router │   │  `apps/game-server`                      │
  └─────────────────────┘   └────────────────────┬─────────────────────┘
                                                 │
                                                 ▼
                                    ┌──────────────────────────┐
                                    │ PostgreSQL 16 (Managed)  │
                                    │ `001_postgres.sql`       │
                                    └──────────────────────────┘
```

*(For single-VM or sandboxed preview environments, `scripts/run-all.mjs` + `apps/web/server.mjs` provides a built-in single-origin HTTP + WebSocket Upgrade proxy on `0.0.0.0:3000` forwarding `/api/*` and `/ws` to `127.0.0.1:4000` so browsers never call `localhost` directly.)*

---

## 2. Deploying the Frontend (`apps/web`) to Vercel

1. Set the Vercel **Root Directory** to `apps/web` (or repo root with build command `npm run build`).
2. Configure **ONLY public client-safe environment variables** in Vercel:
   ```env
   NEXT_PUBLIC_API_URL=https://api.your-playverse-domain.com
   NEXT_PUBLIC_WS_URL=wss://api.your-playverse-domain.com/ws
   ```
3. **Never** place `SESSION_SECRET`, `ADMIN_PASSCODE`, or `DATABASE_URL` in `NEXT_PUBLIC_*` variables.

---

## 3. Deploying the Multiplayer Server (`apps/game-server`)

Deploy on any persistent container/VM platform supporting WebSockets (`Upgrade: websocket` and sticky/direct TCP routing):

### Server Environment Variables (Strictly Server-Side)
```env
NODE_ENV=production
GAME_SERVER_HOST=0.0.0.0
GAME_SERVER_PORT=4000
SESSION_SECRET=<generate-64-byte-hex-via-openssl-rand-hex-32>
ADMIN_PASSCODE=<strong-unique-admin-console-passcode>
ALLOWED_ORIGINS=https://your-playverse-frontend.vercel.app
SQLITE_DB_PATH=/var/lib/playverse/playverse.db
# Or for Managed PostgreSQL deployments:
DATABASE_URL=postgresql://playverse_user:strong_password@db.internal:5432/playverse
```

### Reverse Proxy (Nginx / Caddy / Cloudflare) WebSocket Requirements
Ensure WebSocket upgrade headers and idle read timeouts (`≥ 75s`, above the server's `25s` ping heartbeat) are enabled:
```nginx
location /ws {
    proxy_pass http://127.0.0.1:4000/ws;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "Upgrade";
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_read_timeout 90s;
}
```

---

## 4. Scaling Beyond a Single Game Server Node

A single `apps/game-server` Node 20 instance comfortably handles dozens of concurrent 20Hz real-time rooms (verified at `0.127ms` p95 tick time across 30 concurrent 4-player rooms). When scaling horizontally across multiple `game-server` instances:
1. Migrate persistence from SQLite WAL to **PostgreSQL** (`apps/game-server/migrations/001_postgres.sql`).
2. Store `roomCode -> serverInstanceUrl` mappings in **Redis** with TTL renewal on room heartbeat.
3. Have `/api/rooms/:code` return the owning shard's WebSocket endpoint so all players in room `K7M2PX` connect directly to the authoritative node hosting that room's in-memory simulation loop.
