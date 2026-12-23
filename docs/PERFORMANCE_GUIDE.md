# PLAYVERSE Performance & Optimization Guide

> **Engineering Transparency Principle**: PLAYVERSE never promises "zero-lag" physics (network speed-of-light RTT always exists) or untested "10,000 concurrent player" claims. All metrics below were measured directly on this codebase (`Linux 6.1, 2 vCPUs, 1.9 GiB RAM`).

---

## 1. Measured Server Simulation & Load Benchmarks

Executed via `tests/load/concurrent-rooms.test.ts` (`npm test`), running **30 concurrent active 4-player rooms (120 active players)** across 20Hz real-time arena shooter (`pixel-shooter`), 3D kart racing (`neon-kart-3d`), and shrinking-hazard chaos (`chaos-survival`) engines simultaneously:

| Metric | Measured Result | Target Budget |
|---|---|---|
| Concurrent Active Real-Time Rooms | `30 rooms (120 players)` | `30 rooms` |
| Server Simulation Tick Rate | `20 Hz (50.0 ms interval)` | `20 Hz` |
| **Median Server Tick Duration (`p50`)** | **`0.055 ms`** | `< 5.0 ms` |
| **95th Percentile Tick Duration (`p95`)** | **`0.127 ms`** | `< 15.0 ms` |
| Active Process Heap Usage | **`17.6 MB`** | `< 350 MB` |
| State Envelopes Dispatched (800ms window) | `2,142 envelopes` | `> 1,000` |

### Realistic Single-Node Capacity & Bottlenecks
- **CPU / JSON Serialization**: While physics/collision stepping takes `<0.15ms` per tick, broadcasting JSON snapshots to `N` WebSocket sockets scales linearly with connected players (`O(rooms × playersPerRoom)`). On a single `2 vCPU / 2 GB RAM` Node 20 instance, practical comfortable headroom is **~60–100 concurrent real-time rooms (~250–400 concurrent players)** or **~500+ turn-based rooms** before JSON serialization and TCP socket write buffers become noticeable.
- **Scaling Path**: Beyond ~400 concurrent real-time players, shard rooms across multiple `apps/game-server` instances behind Redis room-code routing (`docs/DEPLOYMENT.md`) and optionally switch snapshot payloads from UTF-8 JSON to binary MessagePack/ArrayBuffers.

---

## 2. Frontend Bundle Budgets & Lazy Loading

Measured via `npm run build` (`next build`, Next.js 14.2.35):

| Route | Route Chunk | First Load JS |
|---|---|---|
| Shared Baseline (`_app` / layout) | — | **`87.6 kB`** |
| `/` (Live Home) | `45.3 kB` | `164 kB` |
| `/games` (Searchable Multi-Filter Library) | `7.01 kB` | `126 kB` |
| `/room/[code]` (Multiplayer Lobby + Dynamic Stage) | `10.2 kB` | **`129 kB`** |
| `/leaderboards` | `3.61 kB` | `102 kB` |
| `/profile` | `6.46 kB` | `105 kB` |
| `/admin` | `4.56 kB` | `92.1 kB` |

- **Zero Upfront Three.js Cost on Non-3D Pages**: `apps/web/src/games/GameStageLoader.tsx` wraps all 10 game renderers in `next/dynamic(..., { ssr: false })`. Three.js is downloaded **only** when a player enters a `neon-kart-3d` match!

---

## 3. 3D WebGL, Canvas Interpolation & Memory Hygiene

1. **60fps Client Entity Interpolation over 20Hz Network Snapshots**:
   - `PixelShooterClient`, `NeonKart3DClient`, and `ChaosSurvivalClient` decouple rendering (`requestAnimationFrame`) from network ticks (`20Hz`), smoothly interpolating (`lerp`) remote player positions and heading angles every frame so movement remains fluid even with `40–100ms` network RTT.
2. **Three.js GPU Resource Cleanup (`NeonKart3DClient.tsx`)**:
   - Track border pylons are batched into a single **`THREE.InstancedMesh`** to minimize WebGL draw calls.
   - Adaptive Quality (`low` / `medium` / `high`) adjusts `renderer.setPixelRatio(...)`, antialiasing, and directional light shadow maps automatically based on device hardware or user preference.
   - On match exit or route navigation, `useEffect` cleanup cancels `requestAnimationFrame`, removes window/pointer listeners, traverses the scene to call `.dispose()` on every `BufferGeometry` and `Material`, and calls `renderer.dispose()` + `renderer.forceContextLoss()` to prevent GPU memory leaks.
   - If WebGL context creation is unavailable (e.g., restricted headless/embedded GPU environments), `NeonKart3DClient` automatically falls back to a top-down 2D Canvas renderer so gameplay never crashes.
