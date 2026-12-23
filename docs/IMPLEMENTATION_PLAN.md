# PLAYVERSE — Repository Inspection & Concise Implementation Plan

## 1. Repository & Environment Inspection
- **Initial Repository State**: Empty workspace (`/home/user`), greenfield initialization required.
- **Runtime & Toolchain**: Node.js `v20.20.2`, npm `10.8.2`, GCC/G++/Make build toolchain, Linux x86_64 (`2 vCPUs`, `1.9 GiB RAM`).
- **Infrastructure Context**:
  - Live browser preview proxies traffic over HTTPS/WSS to ports bound to `0.0.0.0` (`https://{port}-{sandboxId}.e2b.app`). Browser clients cannot reach `localhost` directly and must communicate via relative `/api/*` and same-origin `/ws` upgrade paths (with configurable `NEXT_PUBLIC_API_URL` and `NEXT_PUBLIC_WS_URL` when frontend and game server are deployed to separate hosts such as Vercel + Fly.io/Railway).
  - External managed PostgreSQL and Redis credentials are not provisioned inside the local sandbox. We implement versioned SQL migrations (`migrations/001_initial_schema.sql` + `migrations/001_postgres.sql`) with a repository abstraction backed locally by persistent ACID SQLite (`better-sqlite3` at `data/playverse.db`) and production-ready `pg` connection pooling when `DATABASE_URL` is configured.

## 2. Architecture Overview
Monorepo organized with npm workspaces:
- `packages/shared-types`: Strict TypeScript domain models for identities, guest/account profiles, rooms, settings, games, match results, social graph, leaderboards, and observability metrics.
- `packages/game-protocol`: Wire protocol schemas, bounded message validators (`<= 8 KB`), unambiguous room-code utilities, and error codes.
- `packages/game-registry`: Unified plugin metadata catalog representing all **50 game concepts** across 9 genres + Original Chaos, explicitly distinguishing the **10 complete, server-authoritative playable releases** from the **40 phased architectural blueprints** (never rendering fake thumbnails or non-functional buttons).
- `apps/game-server`: Persistent Node.js + TypeScript authoritative multiplayer server (`ws` + REST API) handling authentication, guest sessions, room lifecycle, matchmaking, 10 isolated server game engines, social/friends, Elo & score leaderboards, achievements, moderation, and live system telemetry.
- `apps/web`: Next.js 14 (App Router) + React 18 + TypeScript + Tailwind CSS + Framer Motion + Zustand + Three.js WebGL + HTML5 Canvas + Web Audio API, served behind `server.mjs` which binds `0.0.0.0:3000` and proxies `/api/*` and WebSocket `/ws` upgrades cleanly in single-origin environments.

## 3. Networking Approach
Single transport architecture over **RFC-6455 WebSockets (`ws`)** with typed JSON envelopes (`seq`, `clientTs` / `serverTs`, bounded payload enforcement, token-bucket rate limiting, heartbeat RTT measurement, and bounded exponential-backoff reconnection with session tokens):
1. **Turn-Based Authoritative Event Model** (*Tic-Tac-Toe, Connect Four, Chess, Ludo*): Server validates turn ownership, rule legality, and turn clocks; broadcasts discrete state transitions.
2. **Timestamp-Validated Event Model** (*Tap Race, Fastest Finger, Word Guessing*): Server controls round signals using monotonic clocks, enforces anti-macro/anti-spoof guards, and filters hidden state per recipient (`getStateForPlayer`).
3. **20Hz Server-Authoritative Simulation + Client Interpolation** (*2D Pixel Shooter, 3D Neon Kart Racing, Chaos Survival*): Clients transmit clamped input intents; server simulates movement, collisions, projectiles, checkpoints, and environmental modifiers at 50ms ticks; clients render at 60fps with entity interpolation.

## 4. Room-Code & Session Design
- **Code Format**: 6-character uppercase code drawn from a 32-character unambiguous alphabet (`23456789ABCDEFGHJKLMNPQRSTUVWXYZ`, excluding `0/O/1/I`, `>1.07B` combinations) via `crypto.randomInt`, checked for uniqueness across active rooms.
- **Shareable Link**: `/join/:code` normalizes input, provisions a guest identity automatically if unauthenticated, validates room state, and connects into the lobby.
- **Lifecycle**: `waiting -> starting -> in_progress -> completed -> closing`, supporting host migration on disconnect, 45-second reconnection grace tokens during active matches, host kick/settings controls, game switching without leaving the room, and automatic idle room garbage collection.

## 5. Initial Game Selection & Vertical Slice
- **First Playable Milestone (Vertical Slice)**: End-to-end homepage -> **Tic-Tac-Toe** -> Create Private Room -> Copy Code -> Second Browser Session Joins -> Lobby Sync -> Real-Time Validated Match -> Winner/Draw Results -> Rematch -> Return to Library.
- **Full Initial Playable Lineup (10 Complete Multiplayer Games)**:
  1. `tic-tac-toe` (Board — 2P + Practice Bot)
  2. `connect-four` (Board — 2P gravity grid + Practice Bot)
  3. `chess` (Board — Standard rules via `chess.js`, clocks, promotion, draw/resign)
  4. `ludo` (Board — 2–4P cross track, safe stars, captures, home stretch)
  5. `tap-race` (Reaction — 1–8P sprint with server anti-macro verification)
  6. `fastest-finger` (Reaction — 1–8P 5-round server-timed reflex duel)
  7. `word-guessing` (Word/Brain — 1–8P secret 5-letter race with hidden server word & live opponent color grids)
  8. `pixel-shooter` (2D Shooting — 2–8P 20Hz Canvas arena, obstacles, 3 weapons, power-ups, FFA/TDM, mobile dual touch sticks)
  9. `neon-kart-3d` (3D Racing — 1–6P Three.js WebGL circuit, drifting, checkpoints, 3 laps, adaptive Low/Med/High quality)
  10. `chaos-survival` (Original Chaos / Party — 2–8P arena with rotating server-synced modifiers: Ice, Reverse Controls, Hot Bomb Tag, Shrinking Ring, Blackout, Turbo Coins)

## 6. Testing & QA Strategy
1. **Unit Tests (`tests/unit`)**: Room code generation/collision/normalization, security/rate-limiting/sanitization, and rule validation across all 10 game engines.
2. **Integration Tests (`tests/integration`)**: REST + WebSocket lifecycle, host authorization, disconnect/reconnect state recovery, host migration, DB persistence, leaderboards, and social graph.
3. **End-to-End Multi-Browser Tests (`tests/e2e`)**: Playwright automation with two isolated browser contexts executing the full 12-step vertical slice and rematch flow against the running platform.
4. **Load & Network Resilience Tests (`tests/load`)**: Multi-room concurrent simulation with artificial latency/jitter, disconnect/reconnect waves, message-rate bounds, and server tick duration P50/P95 verification.

## 7. Deployment Requirements
- **Frontend (`apps/web`)**: Deployable to Vercel or containerized Node (`NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_WS_URL`).
- **Multiplayer Server (`apps/game-server`)**: Deployable to persistent WebSocket-capable Node hosting (Fly.io, Railway, Render, ECS) with graceful `SIGTERM` room shutdown.
- **Data Tier**: Managed PostgreSQL (`DATABASE_URL`) using `migrations/001_postgres.sql`, optional Redis (`REDIS_URL`) when horizontally sharding rooms across multiple instances, and strict server-only secrets (`SESSION_SECRET`, `ADMIN_KEY`).
