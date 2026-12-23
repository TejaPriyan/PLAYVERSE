# PLAYVERSE Security & Anti-Cheat Checklist

## 1. Authentication, Passwords & Secrets
- [x] **No Plaintext Passwords**: Persistent account passwords in `users.password_hash` are hashed with `crypto.scryptSync` (`N=16384, r=8, p=1`) + unique 16-byte random salt and verified with `crypto.timingSafeEqual` (`apps/game-server/src/security/crypto.ts`).
- [x] **Signed Session & Reconnect Tokens**: All guest, user, admin, and room-reconnect tokens use HMAC-SHA256 signatures with explicit expiration timestamps (`exp`) validated on every REST and WebSocket request.
- [x] **Constant-Time Admin Verification**: `/api/admin/login` validates `ADMIN_PASSCODE` using `crypto.timingSafeEqual` and issues short-lived (`8h`) `kind: 'admin'` tokens; `/api/admin/overview` and `/api/admin/reports/:id/moderate` reject unauthorized callers with `403`.
- [x] **Server-Only Secrets**: `SESSION_SECRET`, `ADMIN_PASSCODE`, `SQLITE_DB_PATH`, and `DATABASE_URL` live exclusively in `apps/game-server` and are never exposed in `NEXT_PUBLIC_*` client bundles.

## 2. Server-Authoritative Anti-Cheat Controls
- [x] **Never Trust Client Scores or Win Claims**: Clients only send raw player intents (`place_mark`, `drop_disc`, `move`, `roll_dice`, `tap`, `react`, `submit_word`, `input`, `dash`). Winners, Elo deltas, XP rewards, and match durations are computed 100% on `apps/game-server`.
- [x] **Turn & Seat Ownership Enforcement**: Turn-based games (`tic-tac-toe`, `connect-four`, `chess`, `ludo`) verify `playerId === currentTurnPlayerId`; spectators are strictly blocked from game actions.
- [x] **Tested Chess Rules Engine**: `apps/game-server/src/games/chess.ts` validates every move through `chess.js` rather than custom movement heuristics.
- [x] **Hidden Server Information Masking**: `word-guessing.ts` (`getStateForPlayer`) strips `secretWord` from all live client snapshots until `this.finished === true`.
- [x] **Anti-Macro & Physiological Reaction Thresholds**:
  - `tap-race.ts` rejects impossible `<38ms` (`>26 taps/sec`) bursts AND detects synthetic zero-variance macro scripts (`stdDev < 1.1ms` over 12 consecutive rapid taps).
  - `fastest-finger.ts` penalizes early clicks during `arming` as False Starts (`0 pts`) and rejects `<55ms` pre-fire triggers.
- [x] **Server-Clamped Movement & Checkpoints**:
  - `pixel-shooter.ts` normalizes input vectors (`hypot(mx, my) <= 1`), enforces weapon `fireIntervalMs` and magazine reload timers on the server, and computes projectile hitboxes server-side.
  - `neon-kart-3d.ts` validates sequential track checkpoints (`0 -> 1 -> 2 -> 3`) on the server so karts cannot skip laps or teleport.

## 3. Transport, Input Sanitization & Abuse Prevention
- [x] **WebSocket Payload Cap**: `WebSocketServer` enforces `maxPayload: 8192` bytes, and `parseAndValidateClientEnvelope` validates envelope shape and allowed message types before dispatch.
- [x] **Sliding-Window Rate Limiting**:
  - IP-based rate limiters protect `/api/auth/*`, `/api/rooms` creation, and `room:join` brute-force attempts.
  - Per-socket rate limiters cap incoming WS messages and room chat frequency.
- [x] **XSS & Control-Character Sanitization**: `sanitizeChatText` and `sanitizeDisplayName` strip `<`, `>`, and ASCII control characters (`\u0000-\u001F`) before storage or broadcast.
- [x] **Player Safety Controls**: Host Kick (`room:kick`), client-side Mute (`toggleMutePlayer`), persistent Block (`blocks` table preventing friend requests & invites), and Abuse Reporting (`reports` + `moderation_actions` tables).
- [x] **Ethical Monetization Policy**: Zero gambling, lootboxes, real-money wagering, or pay-to-win mechanics exist anywhere in PLAYVERSE.
