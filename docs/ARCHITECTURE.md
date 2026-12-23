# PLAYVERSE System & Multiplayer Architecture

## 1. Design Philosophy: Single Clear Networking Stack

PLAYVERSE deliberately avoids running competing networking abstractions (such as mixing Socket.IO, Colyseus, WebRTC data channels, and polling simultaneously). Instead, the platform standardizes on **one clean, versioned JSON-envelope protocol over native RFC 6455 WebSockets (`ws`)** paired with REST endpoints for stateless catalog/leaderboard reads.

### Why Native `ws` + Typed Protocol Envelopes?
1. **Minimal Framing Overhead**: Zero Socket.IO packet/namespace overhead on 20Hz real-time state snapshots (`pixel-shooter`, `neon-kart-3d`, `chaos-survival`).
2. **Strict Schema Enforcement**: Every incoming frame passes through `parseAndValidateClientEnvelope` (`@playverse/game-protocol`), enforcing an **8,192-byte (`maxPayload`)** hard ceiling before JSON parsing.
3. **Unified Transport for All 3 Game Paradigms**:
   - **Turn-Based (`tic-tac-toe`, `connect-four`, `chess`, `ludo`)**: Deterministic move validation, turn timers, state broadcast on valid transition.
   - **Event-Driven (`tap-race`, `fastest-finger`, `word-guessing`)**: Server-timestamped reflex/cadence validation and player-scoped state masking (e.g., `word-guessing` never transmits `secretWord` to clients prior to round completion).
   - **Real-Time 20Hz Simulation (`pixel-shooter`, `neon-kart-3d`, `chaos-survival`)**: Server steps physics, collisions, checkpoints, and projectiles at `50ms` intervals while clients render at `60fps` using linear/angular entity interpolation (`lerp`).

---

## 2. Room Lifecycle & State Machine

Every multiplayer room managed by `RoomManager` (`apps/game-server/src/rooms/room-manager.ts`) transitions deterministically through five states:

```text
  [waiting] ──(Host starts)──► [starting / in_progress] ──(Engine win/draw/timer)──► [completed]
      ▲                                                                                   │
      └──────────────(Host clicks Return to Lobby / Switch Game / Rematch)────────────────┘
      │
      └──(All human players leave or 15m idle TTL expires)──► [closing] ──► (Disposed & GC'd)
```

### Room Code Generation
- **Alphabet**: `ABCDEFGHJKLMNPQRSTUVWXYZ23456789` (32 unambiguous characters; `0`, `O`, `1`, `I` excluded).
- **Keyspace**: $32^6 = 1,073,741,824$ combinations, sampled via `crypto.randomInt`.
- **Input Normalization**: `normalizeRoomCode()` trims whitespace, strips spaces/hyphens/underscores, and uppercases input so `" k7m-2px "` resolves cleanly to `"K7M2PX"`.
- **Explicit Error Codes**: `INVALID_CODE`, `ROOM_NOT_FOUND`, `ROOM_FULL`, `MATCH_ALREADY_STARTED` (with one-click Spectator option), `ROOM_EXPIRED`, `KICKED_FROM_ROOM`, and `RATE_LIMITED`.

---

## 3. Reconnection & Host Migration

1. **Signed Reconnect Tokens**: On room creation or join, the server issues an HMAC-SHA256 signed `reconnectToken` binding `{ sub: playerId, roomCode, exp }`.
2. **45-Second Grace Window**: If a player's WebSocket drops mid-match, their seat is marked `connected: false` rather than immediately evicted.
3. **Bounded Exponential Backoff + Jitter**: `apps/web/src/lib/ws-client.ts` reconnects using `min(8000, 500 * 2^attempt) + jitter(0..350ms)`, re-authenticates via `auth:hello`, and automatically sends `room:join` with the stored `reconnectToken` to restore the exact live match state.
4. **Automatic Host Migration**: If the current host leaves or exceeds the disconnect grace period, `RoomManager` promotes the earliest-joined connected human player to `hostId` and broadcasts a system notification to the room.

---

## 4. Database Schema (18 Versioned Tables)

Defined in `apps/game-server/migrations/001_initial_schema.sql` (SQLite WAL) and `001_postgres.sql` (PostgreSQL):
1. `schema_migrations` *(tracks applied migration versions)*
2. `users`
3. `guest_sessions`
4. `player_profiles`
5. `friendships`
6. `friend_requests`
7. `blocks`
8. `game_catalog`
9. `game_versions`
10. `game_rooms`
11. `room_players`
12. `game_sessions`
13. `match_results`
14. `player_statistics`
15. `achievements`
16. `player_achievements`
17. `leaderboard_entries`
18. `reports`
19. `moderation_actions`
