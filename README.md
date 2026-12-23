# PLAYVERSE — Real-Time Server-Authoritative Multiplayer Browser Gaming Platform

![CI](https://github.com/TejaPriyan/PLAYVERSE/actions/workflows/ci.yml/badge.svg)
![License: MIT](https://img.shields.io/badge/License-MIT-cyan.svg)
![Node.js](https://img.shields.io/badge/Node.js-20%2B-339933.svg)
![TypeScript](https://img.shields.io/badge/TypeScript-Strict-3178C6.svg)

PLAYVERSE is a multi-genre real-time browser gaming platform built with a **strictly server-authoritative WebSocket multiplayer engine**, **6-character private & public room codes**, **zero-friction guest play with seamless persistent account upgrades**, and **10 genuinely playable 2D & 3D games** (plus a typed 50-game universe plugin registry).

---

## Live Playable Games (10 Complete Server-Validated Modules)

Every playable card in the Game Library launches a real multiplayer game validated on `apps/game-server`:

| # | Game | ID | Dimension | Players | Networking Model | Highlights |
|---|---|---|---|---|---|---|
| 1 | **Neon Tic-Tac-Toe** | `tic-tac-toe` | 2D | 2 | Turn-based | 12-step vertical slice, turn timers, win-line detection, instant rematch |
| 2 | **Royal Ludo Arena** | `ludo` | 2D | 2–4 | Turn-based | Server cryptographic dice, home track, safe stars, token captures, `[BOT]` AI |
| 3 | **Grandmaster Chess** | `chess` | 2D | 2 | Turn-based | Full FIDE legality via `chess.js` (castling, en passant, promotion, clocks, resignation, draw offers) |
| 4 | **Gravity Connect Four** | `connect-four` | 2D | 2 | Turn-based | 7×6 gravity grid, 4-direction line detection, keyboard column `1–7` accessibility |
| 5 | **Hyper Tap Sprint** | `tap-race` | 2D | 1–6 | Event-driven | Server rate cap + zero-variance anti-macro cadence detector |
| 6 | **Fastest Finger Reflex** | `fastest-finger` | 2D | 1–8 | Event-driven | 5-round server-timed signal, false-start penalties, ≥55ms physiological threshold |
| 7 | **Cipher Word Clash** | `word-guessing` | 2D | 1–6 | Turn/Event | Server-hidden 5-letter target word (never sent to client before round end), hints, live opponent color grids |
| 8 | **2D Pixel Arena Shooter** | `pixel-shooter` | 2D | 1–6 | 20Hz Real-Time Tick | Free-For-All, Team Deathmatch & **Co-op Drone Survival**, 3 weapons, pickups, 60fps client interpolation + virtual twin-stick touch |
| 9 | **3D Neon Kart Racing** | `neon-kart-3d` | **3D WebGL** | 1–6 | 20Hz Real-Time Tick | Three.js 3D track (`InstancedMesh` pylons, Low/Medium/High quality scaling, automatic 2D Canvas fallback, full GPU `dispose()`), server lap & checkpoint validation |
| 10 | **Original Chaos: Shrinking Bomb Tag** | `chaos-survival` | 2D | 2–8 | 20Hz Real-Time Tick | Shrinking hazard ring, dash-shove knockback, hot-potato Pulse Bomb countdown |

*(An additional 40 games across Phases 2–4 are registered in `@playverse/game-registry` with `status: 'planned'` and can be inspected via the **Inspect Full 50-Game Universe Roadmap** toggle in `/games` without polluting the live playable catalog.)*

---

## Monorepo Architecture

```text
playverse/
├── apps/
│   ├── game-server/          # Node.js HTTP REST + WebSocket (`ws`) authoritative multiplayer server
│   │   ├── migrations/       # Versioned SQL migrations (001_initial_schema.sql + 001_postgres.sql, 18 tables)
│   │   └── src/              # Engines, RoomManager, SQLite WAL repository, crypto, rate limiters, metrics
│   └── web/                  # Next.js 14 App Router UI + single-origin HTTP/WS gateway (`server.mjs`)
│       └── src/              # Pages, components, 10 lazy-loaded game renderers, Web Audio SFX, WS client
├── packages/
│   ├── shared-types/         # Shared TypeScript domain interfaces
│   ├── game-protocol/        # WS message schemas, room code utilities, 8KB bounds, XSS sanitization
│   └── game-registry/        # 50-game plugin metadata registry & multi-filter query engine
├── scripts/
│   └── run-all.mjs           # Orchestrates game-server (127.0.0.1:4000) + web gateway (0.0.0.0:3000)
├── tests/
│   ├── unit/                 # Protocol, security, room codes, and all 10 game engine rule tests
│   ├── integration/          # Full HTTP + WS + SQLite lifecycle, reconnect & host migration tests
│   ├── load/                 # 30-room / 120-player concurrent 20Hz tick benchmark
│   └── e2e/                  # Real two-browser Playwright multiplayer tests
└── docs/                     # Architecture, Deployment, Security Checklist, Performance & Roadmap docs
```

---

## Quick Start (Local Development)

### 1. Prerequisites
- **Node.js** `v20+` and **npm** `v10+`

### 2. Install & Run Database Migrations
```bash
cp .env.example .env
npm install
npm run db:migrate
```
By default, SQLite WAL database files are created at `./data/playverse.db` with all 18 platform tables and seeded catalog/achievement definitions.

### 3. Build & Start Production-Optimized Local Stack
```bash
npm run build
npm start
```
- **Web App & Single-Origin WS Proxy**: `http://0.0.0.0:3000`
- **Authoritative Game Server (Internal)**: `http://127.0.0.1:4000`

*(For hot-reloading development on machines with ≥4 GB RAM, run `npm run dev`.)*

---

## Running Automated QA & Tests

```bash
# TypeScript strict typecheck across all 5 workspaces
npm run typecheck

# Unit + Full-Stack Integration + 30-Room Concurrent 20Hz Load Tests (Vitest)
npm test

# Two-Browser Headless Chromium End-to-End Multiplayer Suite (Playwright)
npm run test:e2e
```

---

## Completed Features vs. Planned Roadmap

### Completed & Verified
- **Zero-Fake-Data Live Home, Library, Details, Join Link (`/join/[code]`), Lobby (`/room/[code]`), Leaderboards, Social, Profile & Protected Admin Console (`/admin`)**
- **6-Character Human-Friendly Room Codes** (`ABCDEFGHJKLMNPQRSTUVWXYZ23456789` — excludes `0, O, 1, I`) with lowercase/space/hyphen normalization and explicit error states (`INVALID_CODE`, `ROOM_NOT_FOUND`, `ROOM_FULL`, `MATCH_ALREADY_STARTED`, `ROOM_EXPIRED`, `KICKED_FROM_ROOM`)
- **Seamless Reconnection & Host Migration**: Signed `reconnectToken` with 45-second disconnect grace window, bounded client exponential backoff + jitter (`500ms -> 8s`), automatic room & match state resync, and automatic host promotion on host exit
- **In-Room Game Switching**: Host can switch between any of the 10 playable 2D/3D games without changing the 6-character room code
- **Guest + Persistent Accounts**: Instant guest sessions + `scrypt`-hashed account upgrade that preserves guest XP, level, Elo, match history, and unlocked achievements
- **Social & Safety**: Friends list, friend requests, live room presence & join, in-app room invites, player mute, block, abuse reporting, and admin moderation actions
- **Procedural Web Audio Mixer & Accessibility**: Master/Music/SFX sliders + mute with visual cues (`ToastViewport`), `prefers-reduced-motion` support, keyboard board navigation, and mobile touch controls (`VirtualJoystick`)

### Planned / Future Milestones (Documented in `docs/GAME_ROADMAP.md` & `docs/DEPLOYMENT.md`)
- **Phases 2–4 Game Modules (`#11–#50`)**: 40 registered blueprint concepts (e.g., Checkers, Uno-style Card Clash, 3D Parkour Obby, 3D Prop Hunt, Co-op Boss Raid) ready to plug into `createServerGameEngine` and `GameStageLoader`
- **Multi-Region Horizontal Room Sharding**: Single-instance SQLite WAL / PostgreSQL persistence is complete; multi-node Redis Pub/Sub room-directory routing for cross-region game server clusters is specified in `docs/DEPLOYMENT.md`
- **WebRTC Voice Chat**: Text chat & quick emotes are live; optional proximity/party voice chat is intentionally excluded from v1.0 for moderation safety

---

## Documentation Index
- [`docs/IMPLEMENTATION_PLAN.md`](docs/IMPLEMENTATION_PLAN.md) — Architectural decisions & phased plan
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — System & protocol architecture
- [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) — Split Vercel (Frontend) + Persistent Node/Docker (Game Server) + PostgreSQL deployment guide
- [`docs/SECURITY_CHECKLIST.md`](docs/SECURITY_CHECKLIST.md) — Threat model, anti-cheat, auth & rate-limit checklist
- [`docs/PERFORMANCE_GUIDE.md`](docs/PERFORMANCE_GUIDE.md) — Measured server tick benchmarks, bundle budgets & WebGL memory management
- [`docs/GAME_ROADMAP.md`](docs/GAME_ROADMAP.md) — Complete 50-game universe specification
