# PLAYVERSE 50-Game Universe Registry & Roadmap

All 50 game concepts are registered with typed metadata, network models, player limits, dimensions, and category classifications in `packages/game-registry/src/index.ts`.

- **Phase 1 (LIVE PLAYABLE — 10 Games)**: Complete server-authoritative engines in `apps/game-server/src/games/*` + lazy-loaded interactive client renderers in `apps/web/src/games/*`. Shown by default in the Game Library so zero dead thumbnails ever appear.
- **Phases 2–4 (PLANNED BLUEPRINTS — 40 Games)**: Architectural plugin specs ready to implement via `ServerGameInstance` (`engine-interface.ts`) and `GameStageLoader.tsx`. Inspectable in-app via the **"Inspect Full 50-Game Universe Roadmap"** toggle on `/games`.

---

## Phase 1: Live Playable Release (10 Complete Multiplayer Games)

| # | Slug | Title | Category | Dim | Players | Network Model | Status |
|---|---|---|---|---|---|---|---|
| 1 | `tic-tac-toe` | Neon Tic-Tac-Toe | Board | 2D | 2 | `turn-based` | **LIVE** |
| 2 | `ludo` | Royal Ludo Arena | Board | 2D | 2–4 | `turn-based` | **LIVE** |
| 3 | `chess` | Grandmaster Chess (`chess.js`) | Board | 2D | 2 | `turn-based` | **LIVE** |
| 4 | `connect-four` | Gravity Connect Four | Board | 2D | 2 | `turn-based` | **LIVE** |
| 5 | `tap-race` | Hyper Tap Sprint | Reaction | 2D | 1–6 | `event-driven` | **LIVE** |
| 6 | `fastest-finger` | Fastest Finger Reflex | Reaction | 2D | 1–8 | `event-driven` | **LIVE** |
| 7 | `word-guessing` | Cipher Word Clash | Word | 2D | 1–6 | `event-driven` | **LIVE** |
| 8 | `pixel-shooter` | 2D Pixel Arena Shooter (FFA/TDM/Co-op) | Shooting | 2D | 1–6 | `realtime-tick` | **LIVE** |
| 9 | `neon-kart-3d` | 3D Neon Kart Racing (Three.js) | Racing | **3D** | 1–6 | `realtime-tick` | **LIVE** |
| 10 | `chaos-survival` | Original Chaos: Shrinking Bomb Tag | Original Chaos | 2D | 2–8 | `realtime-tick` | **LIVE** |

---

## Phases 2–4: Registered Universe Roadmap (40 Planned Plugin Specs)

### A. Classic & Board Games (`board`)
- **#11** Checkers (`checkers`, 2D, 2P, `turn-based`, Phase 2)
- **#12** Snakes and Ladders (`snakes-ladders`, 2D, 2–4P, `turn-based`, Phase 2)
- **#13** Battleship (`battleship`, 2D, 2P, `turn-based`, Phase 2)
- **#14** Dominoes (`dominoes`, 2D, 2–4P, `turn-based`, Phase 3)
- **#15** Carrom Arena (`carrom-arena`, 2D, 2–4P, `event-driven`, Phase 3)
- **#16** Uno-Style Card Clash (`card-clash`, 2D, 2–6P, `turn-based`, Phase 2)

### B. Action & Shooting Games (`shooting`)
- **#17** Top-Down Zombie Survival (`zombie-survival-2d`, 2D Co-op, 1–4P, `realtime-tick`, Phase 2)
- **#18** Tank Battle Arena (`tank-battle`, 2D, 2–6P, `realtime-tick`, Phase 2)
- **#19** Space Laser Duel (`space-laser-duel`, 2D, 2–4P, `realtime-tick`, Phase 3)
- **#20** Paintball Splat Arena (`paintball-arena`, 2D, 2–8P, `realtime-tick`, Phase 3)
- **#21** 3D Arena Blaster (`arena-blaster-3d`, 3D, 2–8P, `realtime-tick`, Phase 3)
- **#22** Dodgeball Chaos (`dodgeball-chaos`, 2D, 2–6P, `realtime-tick`, Phase 2)
- **#23** Turret Defense Co-op (`turret-defense-coop`, 2D Co-op, 1–4P, `realtime-tick`, Phase 3)

### C. Racing & Movement Games (`racing`)
- **#24** 2D Drift Racer (`drift-racer-2d`, 2D, 1–6P, `realtime-tick`, Phase 2)
- **#25** Obstacle Sprint Runner (`obstacle-sprint`, 2D, 1–8P, `realtime-tick`, Phase 2)
- **#26** Hovercraft Neon Race (`hovercraft-race`, 3D, 1–6P, `realtime-tick`, Phase 3)
- **#27** Parkour Obby Challenge (`parkour-obby-3d`, 3D, 1–12P, `realtime-tick`, Phase 2)
- **#28** Lava Floor Escape (`lava-escape`, 3D, 2–8P, `realtime-tick`, Phase 3)
- **#29** Jetpack Tunnel Race (`jetpack-tunnel`, 2D, 1–6P, `realtime-tick`, Phase 3)
- **#30** Endless Highway Multiplayer Challenge (`endless-highway`, 3D, 1–8P, `realtime-tick`, Phase 4)

### D. Party & Social Deduction (`party` / `social`)
- **#31** Draw and Guess (`draw-and-guess`, 2D, 3–10P, `event-driven`, Phase 2)
- **#32** Impostor Among Crew (`impostor-crew`, 2D, 4–10P, `realtime-tick`, Phase 3)
- **#33** Trivia Showdown (`trivia-showdown`, 2D, 1–12P, `event-driven`, Phase 2)
- **#34** Emoji Guess (`emoji-guess`, 2D, 2–10P, `event-driven`, Phase 2)
- **#35** Truth or Bluff (`truth-or-bluff`, 2D, 3–8P, `turn-based`, Phase 3)
- **#36** Mini-Game Marathon (`minigame-marathon`, 2D, 2–8P, `realtime-tick`, Phase 4)

### E. Reaction, Speed & Skill (`reaction`)
- **#37** Color Match Rush (`color-match-rush`, 2D, 1–8P, `event-driven`, Phase 2)
- **#38** Aim Trainer Duel (`aim-trainer-duel`, 2D, 1–4P, `event-driven`, Phase 2)
- **#39** Memory Tile Battle (`memory-tile-battle`, 2D, 1–4P, `turn-based`, Phase 2)
- **#40** Rhythm Key Smash (`rhythm-key-smash`, 2D, 1–6P, `event-driven`, Phase 3)

### F. Word, Brain & Strategy (`word`)
- **#41** Typing Speed Race (`typing-speed-race`, 2D, 1–8P, `event-driven`, Phase 2)
- **#42** Crossword Sprint (`crossword-sprint`, 2D, 1–4P, `event-driven`, Phase 3)
- **#43** Math Blitz Duel (`math-blitz-duel`, 2D, 1–6P, `event-driven`, Phase 2)
- **#44** Logic Grid Battle (`logic-grid-battle`, 2D, 1–4P, `event-driven`, Phase 4)
- **#45** Territory Capture Strategy (`territory-capture`, 2D, 2–6P, `realtime-tick`, Phase 3)
- **#46** Tower Defense Duel (`tower-defense-duel`, 2D, 2P, `realtime-tick`, Phase 4)

### G. Casual Arcade & 3D Worlds (`arcade` / `worlds-3d`)
- **#47** Air Hockey (`air-hockey`, 2D, 2P, `realtime-tick`, Phase 2)
- **#48** 8-Ball Pool (`pool-8ball`, 2D, 2P, `turn-based`, Phase 3)
- **#49** 3D Prop Hunt (`prop-hunt-3d`, 3D, 4–10P, `realtime-tick`, Phase 4)
- **#50** 3D Co-op Boss Raid (`boss-raid-3d`, 3D Co-op, 1–6P, `realtime-tick`, Phase 4)
