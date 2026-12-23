import type { GameCategory, GameDifficulty, GameDimension, GamePluginMetadata } from '@playverse/shared-types';

export const PLAYABLE_GAMES: GamePluginMetadata[] = [
  {
    id: 'tic-tac-toe',
    number: 1,
    title: 'Neon Tic-Tac-Toe',
    tagline: 'Lightning-fast tactical 3×3 grid duels with series scoring.',
    description:
      'Classic 3×3 tactical duel reimagined for instant real-time matches. Claim three aligned cells before your rival, race the 20-second shot clock, and chain rematches.',
    category: 'board',
    dimension: '2D',
    engine: 'react-grid',
    status: 'playable',
    phase: 1,
    minPlayers: 2,
    maxPlayers: 2,
    supportsSinglePlayerPractice: true,
    supportsPrivateRoom: true,
    supportsQuickMatch: true,
    supportsMobile: true,
    supportsTeams: false,
    difficulty: 'Easy',
    estimatedDurationMinutes: 2,
    tags: ['board', 'competitive', 'brain', 'two-player', 'quick'],
    controls: {
      desktop: 'Left Click or Arrow Keys + Enter to place mark on an empty cell.',
      mobile: 'Tap any empty cell on your turn.',
    },
    rules: [
      'Players alternate placing X and O marks on a 3×3 grid.',
      'First player to align 3 marks horizontally, vertically, or diagonally wins.',
      'Each turn has a server-enforced 20-second timer.',
      'If all 9 squares fill without a 3-in-a-row line, the round ends in a draw.',
    ],
    recommendedDevice: 'Any desktop, tablet, or smartphone browser.',
    networkModel: 'turn-based',
    maps: [{ id: 'cyber-grid', name: 'Cyber Grid', description: 'Holographic 3×3 tactical board.' }],
    modes: [
      { id: 'standard', name: 'Standard Duel', description: 'Single authoritative match.' },
      { id: 'blitz', name: '10s Blitz Clock', description: 'Rapid 10-second shot clock per move.' },
    ],
    configurableSettings: [
      {
        key: 'turnSeconds',
        label: 'Turn Timer',
        type: 'select',
        defaultValue: 20,
        options: [
          { value: 10, label: '10 Seconds' },
          { value: 20, label: '20 Seconds' },
          { value: 30, label: '30 Seconds' },
        ],
      },
    ],
    version: '1.0.0',
    addedAt: '2026-10-01T00:00:00Z',
    accentColor: '#06b6d4',
    secondaryColor: '#8b5cf6',
    iconName: 'Grid3X3',
  },
  {
    id: 'ludo',
    number: 2,
    title: 'Ludo Royale',
    tagline: '2–4 player cross-board race with captures, safe stars, and home stretch.',
    description:
      'Roll server-verified dice, deploy four tokens out of your yard on a 6, hunt opponent tokens across the 52-tile loop, shelter on star safe zones, and guide all tokens home.',
    category: 'board',
    dimension: '2D',
    engine: 'react-grid',
    status: 'playable',
    phase: 2,
    minPlayers: 2,
    maxPlayers: 4,
    supportsSinglePlayerPractice: true,
    supportsPrivateRoom: true,
    supportsQuickMatch: true,
    supportsMobile: true,
    supportsTeams: false,
    difficulty: 'Easy',
    estimatedDurationMinutes: 8,
    tags: ['board', 'party', 'competitive', 'two-player', 'four-plus'],
    controls: {
      desktop: 'Click Roll Dice on your turn, then click any highlighted legal token.',
      mobile: 'Tap Roll Dice, then tap a glowing legal token to advance.',
    },
    rules: [
      'Roll a 6 to unlock a token from your home base onto your starting safe square.',
      'Rolling a 6, capturing an opponent, or bringing a token home grants a bonus roll (three consecutive 6s forfeit the turn).',
      'Landing on an opponent token outside the 8 starred safe squares sends their token back to base.',
      'Tokens must roll the exact remaining steps to enter the center home triangle. First to bring tokens home wins (or Quick 2-Token Sprint mode).',
    ],
    recommendedDevice: 'Desktop, tablet, or portrait/landscape mobile.',
    networkModel: 'turn-based',
    maps: [{ id: 'royal-cross', name: 'Royal Neon Cross', description: 'Classic 52-tile track with 8 star shields.' }],
    modes: [
      { id: 'quick-2', name: 'Quick Royale (First 2 Tokens Home)', description: 'Fast-paced party rules: land 2 tokens home to win!' },
      { id: 'classic-4', name: 'Classic Full Board (All 4 Tokens)', description: 'Traditional marathon rules: bring all 4 tokens home.' },
    ],
    configurableSettings: [
      {
        key: 'tokensToWin',
        label: 'Tokens Needed to Win',
        type: 'select',
        defaultValue: 2,
        options: [
          { value: 1, label: '1 Token (Turbo)' },
          { value: 2, label: '2 Tokens (Quick)' },
          { value: 4, label: '4 Tokens (Classic)' },
        ],
      },
    ],
    version: '1.0.0',
    addedAt: '2026-10-04T00:00:00Z',
    accentColor: '#f97316',
    secondaryColor: '#ec4899',
    iconName: 'Dices',
  },
  {
    id: 'chess',
    number: 3,
    title: 'Grandmaster Chess',
    tagline: 'Full FIDE-rule chess with castling, en passant, promotion, and live clocks.',
    description:
      'Compete under complete standard chess rules powered by server-validated move legality: check, checkmate, castling, en passant, promotion, draw detection, algebraic move log, and dual clocks.',
    category: 'board',
    dimension: '2D',
    engine: 'react-grid',
    status: 'playable',
    phase: 2,
    minPlayers: 2,
    maxPlayers: 2,
    supportsSinglePlayerPractice: true,
    supportsPrivateRoom: true,
    supportsQuickMatch: true,
    supportsMobile: true,
    supportsTeams: false,
    difficulty: 'Hard',
    estimatedDurationMinutes: 10,
    tags: ['board', 'brain', 'competitive', 'two-player'],
    controls: {
      desktop: 'Click a piece to inspect legal target squares, then click destination (select promotion piece when advancing pawns to rank 8/1).',
      mobile: 'Tap piece then tap highlighted legal destination square.',
    },
    rules: [
      'Complete standard chess rules: legal moves, check, checkmate, castling, en passant, and pawn promotion.',
      'Automatic stalemate, insufficient material, threefold repetition, and 50-move draw enforcement.',
      'Server-authoritative per-player countdown clocks; flagging on time awards victory to the opponent.',
      'Players may resign or offer/accept a draw during active play.',
    ],
    recommendedDevice: 'Any browser on desktop, tablet, or phone.',
    networkModel: 'turn-based',
    maps: [{ id: 'obsidian-board', name: 'Obsidian & Cyan 8×8', description: 'High-contrast tournament board with coordinate markers.' }],
    modes: [
      { id: 'rapid-5m', name: 'Rapid 5+0', description: '5 minutes per player.' },
      { id: 'blitz-3m', name: 'Blitz 3+0', description: '3 minutes per player.' },
      { id: 'classical-10m', name: 'Standard 10+0', description: '10 minutes per player.' },
    ],
    configurableSettings: [
      {
        key: 'clockSeconds',
        label: 'Time Control',
        type: 'select',
        defaultValue: 300,
        options: [
          { value: 180, label: '3 Min Blitz' },
          { value: 300, label: '5 Min Rapid' },
          { value: 600, label: '10 Min Classical' },
        ],
      },
    ],
    version: '1.0.0',
    addedAt: '2026-10-06T00:00:00Z',
    accentColor: '#8b5cf6',
    secondaryColor: '#06b6d4',
    iconName: 'Crown',
  },
  {
    id: 'connect-four',
    number: 4,
    title: 'Gravity Connect 4',
    tagline: 'Drop plasma discs into a 7×6 vertical rack and link four in any direction.',
    description:
      'Strategic vertical connection duel. Anticipate gravity drops, build double traps, block diagonal threats, and connect four discs before your opponent.',
    category: 'board',
    dimension: '2D',
    engine: 'react-grid',
    status: 'playable',
    phase: 2,
    minPlayers: 2,
    maxPlayers: 2,
    supportsSinglePlayerPractice: true,
    supportsPrivateRoom: true,
    supportsQuickMatch: true,
    supportsMobile: true,
    supportsTeams: false,
    difficulty: 'Easy',
    estimatedDurationMinutes: 4,
    tags: ['board', 'brain', 'competitive', 'two-player'],
    controls: {
      desktop: 'Click any column (1–7) to drop your disc into the lowest open slot.',
      mobile: 'Tap any column to drop your disc.',
    },
    rules: [
      'Players take turns dropping colored discs into a 7-column, 6-row vertical grid.',
      'Discs fall straight down to occupy the lowest available cell within the column.',
      'First player to connect 4 of their discs horizontally, vertically, or diagonally wins.',
    ],
    recommendedDevice: 'Any browser on desktop or mobile.',
    networkModel: 'turn-based',
    maps: [{ id: 'plasma-rack', name: 'Plasma 7×6 Rack', description: 'Standard tournament Connect Four matrix.' }],
    modes: [{ id: 'standard', name: 'Classic 4-in-a-Row', description: '20-second move clock.' }],
    configurableSettings: [],
    version: '1.0.0',
    addedAt: '2026-10-08T00:00:00Z',
    accentColor: '#ec4899',
    secondaryColor: '#06b6d4',
    iconName: 'CircleDot',
  },
  {
    id: 'tap-race',
    number: 25,
    title: 'Hyper Tap Race',
    tagline: '1–8 player high-velocity tap sprint with server anti-macro protection.',
    description:
      'Pure finger speed showdown! Sprint across the neon track by tapping or pressing Space/Click faster than up to 7 rivals while server-side cadence telemetry blocks robotic macros.',
    category: 'reaction',
    dimension: '2D',
    engine: 'react-grid',
    status: 'playable',
    phase: 2,
    minPlayers: 1,
    maxPlayers: 8,
    supportsSinglePlayerPractice: true,
    supportsPrivateRoom: true,
    supportsQuickMatch: true,
    supportsMobile: true,
    supportsTeams: false,
    difficulty: 'Easy',
    estimatedDurationMinutes: 1,
    tags: ['reaction', 'party', 'competitive', 'four-plus', 'single-player'],
    controls: {
      desktop: 'Repeatedly tap Spacebar / Enter or click the Turbo Pad.',
      mobile: 'Rapidly tap the oversized Turbo Pad with your fingers.',
    },
    rules: [
      'After the 3-2-1 countdown, tap rapidly to advance your racer toward the target tap goal.',
      'First player to reach the tap goal wins immediately; otherwise highest count when time expires wins.',
      'Server anti-automation validates inter-tap timing and penalizes synthetic zero-variance macro scripts.',
    ],
    recommendedDevice: 'Touchscreen phones/tablets or desktop keyboards.',
    networkModel: 'event-driven',
    maps: [{ id: 'neon-dragstrip', name: '100m Neon Dragstrip', description: 'Live 8-lane telemetry sprint.' }],
    modes: [
      { id: 'sprint-80', name: '80-Tap Sprint (20s)', description: 'Fast burst sprint to 80 taps.' },
      { id: 'endurance-140', name: '140-Tap Overdrive (30s)', description: 'Endurance finger marathon.' },
    ],
    configurableSettings: [
      {
        key: 'targetTaps',
        label: 'Target Taps',
        type: 'select',
        defaultValue: 80,
        options: [
          { value: 50, label: '50 Taps (Quick)' },
          { value: 80, label: '80 Taps (Standard)' },
          { value: 140, label: '140 Taps (Marathon)' },
        ],
      },
    ],
    version: '1.0.0',
    addedAt: '2026-10-10T00:00:00Z',
    accentColor: '#10b981',
    secondaryColor: '#06b6d4',
    iconName: 'Zap',
  },
  {
    id: 'fastest-finger',
    number: 26,
    title: 'Fastest Finger Reflex',
    tagline: '5-round server-timed millisecond reaction duel. Don’t jump the gun!',
    description:
      'Hold steady in the dark... the instant the emerald signal fires, strike! Server monotonic timestamps measure reaction times and penalize early false starts.',
    category: 'reaction',
    dimension: '2D',
    engine: 'react-grid',
    status: 'playable',
    phase: 3,
    minPlayers: 1,
    maxPlayers: 8,
    supportsSinglePlayerPractice: true,
    supportsPrivateRoom: true,
    supportsQuickMatch: true,
    supportsMobile: true,
    supportsTeams: false,
    difficulty: 'Medium',
    estimatedDurationMinutes: 2,
    tags: ['reaction', 'party', 'competitive', 'four-plus', 'single-player'],
    controls: {
      desktop: 'Press Spacebar or Click the Signal Pad the instant it turns emerald green.',
      mobile: 'Tap the Signal Zone immediately when it flashes green.',
    },
    rules: [
      '5 consecutive reflex rounds with unpredictable server-controlled wait intervals (1.5s–4.2s).',
      'Reacting BEFORE the signal triggers a False Start penalty (+800ms / 0 round points).',
      'Server records authoritative reaction timestamps and rejects impossible <55ms spoofed packets.',
      'Highest cumulative reflex score across 5 rounds takes the crown.',
    ],
    recommendedDevice: 'Any desktop or mobile browser.',
    networkModel: 'event-driven',
    maps: [{ id: 'reflex-chamber', name: 'Zero-Pulse Chamber', description: 'High-contrast distraction-free signal arena.' }],
    modes: [{ id: 'five-round', name: '5-Round Showdown', description: 'Best total across 5 signals.' }],
    configurableSettings: [],
    version: '1.0.0',
    addedAt: '2026-10-12T00:00:00Z',
    accentColor: '#06b6d4',
    secondaryColor: '#10b981',
    iconName: 'Timer',
  },
  {
    id: 'word-guessing',
    number: 30,
    title: 'Cipher Word Clash',
    tagline: 'Multiplayer 5-letter secret word race with live rival color telemetry.',
    description:
      'All players race simultaneously to crack the same server-hidden 5-letter secret word within 6 attempts. Watch opponents’ tile color grids light up live without revealing their letters!',
    category: 'word',
    dimension: '2D',
    engine: 'react-grid',
    status: 'playable',
    phase: 2,
    minPlayers: 1,
    maxPlayers: 8,
    supportsSinglePlayerPractice: true,
    supportsPrivateRoom: true,
    supportsQuickMatch: true,
    supportsMobile: true,
    supportsTeams: false,
    difficulty: 'Medium',
    estimatedDurationMinutes: 4,
    tags: ['word', 'brain', 'competitive', 'four-plus', 'single-player'],
    controls: {
      desktop: 'Type letters on physical keyboard or click on-screen keyboard; Enter submits, Backspace deletes.',
      mobile: 'Tap the responsive on-screen QWERTY keyboard.',
    },
    rules: [
      'Server selects a secret 5-letter English word that remains hidden from network payloads until match end.',
      'Green = right letter & spot; Amber = letter in word, wrong spot; Slate = letter not in word.',
      'Up to 6 guesses in 180 seconds. Optional Hint reveals one position for a 150-point penalty.',
      'Fewer guesses and faster solve time earn higher points!',
    ],
    recommendedDevice: 'Desktop, tablet, or smartphone.',
    networkModel: 'event-driven',
    maps: [{ id: 'cipher-vault', name: 'Cipher Vault', description: '5×6 cryptographic word matrix.' }],
    modes: [{ id: 'race', name: 'Simultaneous Cipher Race', description: 'Shared word, fastest high-accuracy solver wins.' }],
    configurableSettings: [],
    version: '1.0.0',
    addedAt: '2026-10-15T00:00:00Z',
    accentColor: '#eab308',
    secondaryColor: '#8b5cf6',
    iconName: 'Type',
  },
  {
    id: 'pixel-shooter',
    number: 6,
    title: '2D Pixel Arena Shooter',
    tagline: 'Top-down 20Hz authoritative arena combat with 3 weapons, cover, and co-op waves.',
    description:
      'Fast top-down tactical shooter on HTML5 Canvas. Dodge behind cover, swap between Pulse Rifle, Scatter Blaster, and Rail Sniper, grab shield & rapid-fire pickups, and dominate in Free-For-All, Team Deathmatch, or Co-op Drone Survival!',
    category: 'shooting',
    dimension: '2D',
    engine: 'canvas-2d',
    status: 'playable',
    phase: 3,
    minPlayers: 1,
    maxPlayers: 8,
    supportsSinglePlayerPractice: true,
    supportsPrivateRoom: true,
    supportsQuickMatch: true,
    supportsMobile: true,
    supportsTeams: true,
    difficulty: 'Medium',
    estimatedDurationMinutes: 3,
    tags: ['shooting', 'arcade', 'competitive', 'cooperative', 'survival', 'four-plus', 'single-player'],
    controls: {
      desktop: 'WASD / Arrows to move, Mouse to aim & Left Click to fire, R to reload, 1/2/3 to switch weapon.',
      mobile: 'Left virtual joystick moves; Right virtual joystick aims & fires; tap weapon/reload buttons.',
    },
    rules: [
      'Server validates movement speed, obstacle collisions, ammo magazines, projectile hits, and respawns at 20Hz.',
      'Free-For-All: First player to 10 eliminations or leader at timer end wins.',
      'Team Deathmatch: Team Alpha vs Team Omega combined eliminations.',
      'Co-op Survival: Players team up against escalating waves of rogue security drones!',
    ],
    recommendedDevice: 'Desktop with mouse/keyboard or landscape mobile/tablet.',
    networkModel: 'authoritative-tick',
    tickRateHz: 20,
    maps: [
      { id: 'neon-citadel', name: 'Neon Citadel', description: 'Symmetrical 5-bunker arena with central overdrive pad.' },
      { id: 'cyber-bunker', name: 'Cyber Bunker', description: 'Close-quarters corridors favoring Scatter Blasters.' },
    ],
    modes: [
      { id: 'ffa', name: 'Free-For-All', description: 'Every operator for themselves (first to 10 kills).' },
      { id: 'tdm', name: 'Team Deathmatch', description: 'Alpha vs Omega squad battle.', teamBased: true },
      { id: 'coop-survival', name: 'Co-op Drone Survival', description: 'Survive escalating rogue drone waves together!', teamBased: true },
    ],
    configurableSettings: [
      {
        key: 'scoreLimit',
        label: 'Elimination Limit',
        type: 'select',
        defaultValue: 10,
        options: [
          { value: 8, label: '8 Eliminations' },
          { value: 10, label: '10 Eliminations' },
          { value: 15, label: '15 Eliminations' },
        ],
      },
    ],
    version: '1.0.0',
    addedAt: '2026-10-19T00:00:00Z',
    accentColor: '#ec4899',
    secondaryColor: '#06b6d4',
    iconName: 'Crosshair',
  },
  {
    id: 'neon-kart-3d',
    number: 10,
    title: '3D Neon Kart Racing',
    tagline: 'Three.js WebGL multiplayer circuit racing with drift boosts and 3-lap checkpoints.',
    description:
      'Strap into stylized low-poly neon karts in real-time 3D WebGL! Carve corners, hold Drift to charge turbo sparks, hit boost pads, battle through 6 server-verified checkpoints per lap, and cross the checkered gantry first.',
    category: 'racing',
    dimension: '3D',
    engine: 'three-webgl',
    status: 'playable',
    phase: 4,
    minPlayers: 1,
    maxPlayers: 6,
    supportsSinglePlayerPractice: true,
    supportsPrivateRoom: true,
    supportsQuickMatch: true,
    supportsMobile: true,
    supportsTeams: false,
    difficulty: 'Medium',
    estimatedDurationMinutes: 3,
    tags: ['racing', 'worlds-3d', 'competitive', 'four-plus', 'single-player'],
    controls: {
      desktop: 'W/Up Accelerate, S/Down Brake/Reverse, A/D or Left/Right Steer, Space/Shift Drift Boost.',
      mobile: 'Left/Right steer buttons on left; Gas, Brake, and Drift Boost pedals on right.',
    },
    rules: [
      'Complete 3 full laps by passing all 6 track checkpoints in sequence (server prevents shortcutting).',
      'Holding Drift while steering charges a mini-turbo burst released when straightening out.',
      'Passing over cyan chevron pads triggers an instant speed surge; leaving asphalt slows chassis speed.',
      'Adaptive graphics (Low / Medium / High) keep frame rates smooth across laptops and mobile devices.',
    ],
    recommendedDevice: 'WebGL-capable desktop, laptop, tablet, or modern smartphone.',
    networkModel: 'authoritative-tick',
    tickRateHz: 20,
    maps: [
      { id: 'hyperion-circuit', name: 'Hyperion Speedway', description: 'Sweeping high-speed neon circuit with twin drift hairpins.' },
      { id: 'nebula-loop', name: 'Nebula Technical Track', description: 'Tight S-curves rewarding precision drift boosts.' },
    ],
    modes: [
      { id: 'grand-prix-3', name: '3-Lap Grand Prix', description: 'Standard 3-lap multiplayer race.' },
      { id: 'sprint-2', name: '2-Lap Sprint', description: 'Quick 2-lap dash.' },
    ],
    configurableSettings: [
      {
        key: 'laps',
        label: 'Lap Count',
        type: 'select',
        defaultValue: 3,
        options: [
          { value: 2, label: '2 Laps' },
          { value: 3, label: '3 Laps' },
          { value: 5, label: '5 Laps' },
        ],
      },
    ],
    version: '1.0.0',
    addedAt: '2026-10-23T00:00:00Z',
    accentColor: '#06b6d4',
    secondaryColor: '#f97316',
    iconName: 'Car',
  },
  {
    id: 'chaos-survival',
    number: 50,
    title: 'Original Chaos: Modifier Survival',
    tagline: 'Every 12 seconds the server mutates physics: Ice, Reverse Controls, Bomb Tag & Shrinking Ring!',
    description:
      'PLAYVERSE flagship ORIGINAL CHAOS arena! Battle up to 8 friends on a suspended sky platform while the server unleashes wild environmental modifiers every 12 seconds—pass the ticking Hot Bomb, survive Reverse Controls, dash-bump rivals off slippery ice, and grab Chaos Orbs!',
    category: 'original-chaos',
    dimension: '2D',
    engine: 'canvas-2d',
    status: 'playable',
    phase: 5,
    minPlayers: 1,
    maxPlayers: 8,
    supportsSinglePlayerPractice: true,
    supportsPrivateRoom: true,
    supportsQuickMatch: true,
    supportsMobile: true,
    supportsTeams: false,
    difficulty: 'Medium',
    estimatedDurationMinutes: 2,
    tags: ['original-chaos', 'party', 'survival', 'social', 'competitive', 'four-plus', 'single-player'],
    controls: {
      desktop: 'WASD / Arrow Keys to move, Spacebar to Dash-Shove rivals & pass the Hot Bomb!',
      mobile: 'Left virtual joystick moves; Right DASH button shoves opponents & passes the Hot Bomb.',
    },
    rules: [
      'Every 12 seconds, the authoritative server activates a synchronized Chaos Modifier for all players.',
      'Modifiers include: Hot Bomb Tag, Reverse Controls, Cryo Ice Physics, Shrinking Ring, Fog Blackout, and Hyper Orbs.',
      'Use Dash-Shove (Spacebar) to knock opponents toward the void edge or transfer the Hot Bomb before detonation!',
      'Earn survival points every second alive plus orb & knockout bonuses; last survivor or top score at 75s wins!',
    ],
    recommendedDevice: 'Any desktop, tablet, or smartphone.',
    networkModel: 'authoritative-tick',
    tickRateHz: 20,
    maps: [{ id: 'void-octagon', name: 'Sky Void Octagon', description: 'Dynamic shrinking energy platform above the abyss.' }],
    modes: [
      { id: 'chaos-royale', name: 'Chaos Royale (3 Lives)', description: '75-second mutating survival brawl.' },
      { id: 'endless-bomb', name: 'Bomb Tag Frenzy', description: 'Rapid bomb-tag rotations and high knockback.' },
    ],
    configurableSettings: [
      {
        key: 'lives',
        label: 'Player Lives',
        type: 'select',
        defaultValue: 3,
        options: [
          { value: 2, label: '2 Lives (Sudden Death)' },
          { value: 3, label: '3 Lives (Standard)' },
          { value: 5, label: '5 Lives (Brawl)' },
        ],
      },
    ],
    version: '1.0.0',
    addedAt: '2026-10-27T00:00:00Z',
    accentColor: '#f97316',
    secondaryColor: '#8b5cf6',
    iconName: 'Flame',
  },
];

interface BlueprintSeed {
  id: string;
  number: number;
  title: string;
  tagline: string;
  category: GameCategory;
  dimension: GameDimension;
  engine: 'react-grid' | 'canvas-2d' | 'three-webgl';
  phase: 2 | 3 | 4 | 5;
  minPlayers: number;
  maxPlayers: number;
  difficulty: GameDifficulty;
  networkModel: 'turn-based' | 'event-driven' | 'authoritative-tick';
  tags: string[];
}

const BLUEPRINT_SEEDS: BlueprintSeed[] = [
  { id: 'snakes-and-ladders', number: 5, title: 'Snakes & Ladders Cosmic', tagline: '2–6 player warp chutes and boost ladders.', category: 'board', dimension: '2D', engine: 'react-grid', phase: 2, minPlayers: 2, maxPlayers: 6, difficulty: 'Easy', networkModel: 'turn-based', tags: ['board', 'party', 'four-plus'] },
  { id: 'checkers', number: 7, title: 'Neon Checkers', tagline: 'Diagonal jumps and multi-capture king promotions.', category: 'board', dimension: '2D', engine: 'react-grid', phase: 2, minPlayers: 2, maxPlayers: 2, difficulty: 'Medium', networkModel: 'turn-based', tags: ['board', 'brain', 'two-player'] },
  { id: 'reversi', number: 8, title: 'Othello Reversi', tagline: 'Outflank rival discs across an 8×8 tactical grid.', category: 'board', dimension: '2D', engine: 'react-grid', phase: 2, minPlayers: 2, maxPlayers: 2, difficulty: 'Medium', networkModel: 'turn-based', tags: ['board', 'brain', 'two-player'] },
  { id: 'battleship', number: 9, title: 'Fleet Radar Command', tagline: 'Hidden server-verified fleet grids and salvo strikes.', category: 'board', dimension: '2D', engine: 'react-grid', phase: 2, minPlayers: 2, maxPlayers: 2, difficulty: 'Medium', networkModel: 'turn-based', tags: ['board', 'brain', 'two-player'] },
  { id: 'dots-and-boxes', number: 11, title: 'Dots & Boxes Matrix', tagline: 'Claim grid edges and chain territory captures.', category: 'board', dimension: '2D', engine: 'react-grid', phase: 2, minPlayers: 2, maxPlayers: 4, difficulty: 'Easy', networkModel: 'turn-based', tags: ['board', 'brain', 'two-player'] },
  { id: 'rock-paper-scissors', number: 12, title: 'RPS Mindgames Championship', tagline: 'Simultaneous sealed-commit throws in best-of-7 sets.', category: 'board', dimension: '2D', engine: 'react-grid', phase: 2, minPlayers: 2, maxPlayers: 2, difficulty: 'Easy', networkModel: 'event-driven', tags: ['board', 'party', 'two-player'] },
  { id: 'card-match-clash', number: 13, title: 'Multiplayer Memory Cards', tagline: 'Turn-based card-pair hunting with combo streaks.', category: 'board', dimension: '2D', engine: 'react-grid', phase: 2, minPlayers: 2, maxPlayers: 4, difficulty: 'Easy', networkModel: 'turn-based', tags: ['board', 'brain', 'party'] },
  { id: 'arena-shooter-3d', number: 14, title: '3D Cyber Arena Shooter', tagline: 'Low-poly FPS/TPS arena combat with authoritative hit-reg.', category: 'shooting', dimension: '3D', engine: 'three-webgl', phase: 4, minPlayers: 2, maxPlayers: 8, difficulty: 'Hard', networkModel: 'authoritative-tick', tags: ['shooting', 'competitive', 'four-plus'] },
  { id: 'paintball-arena', number: 15, title: 'Splat Paintball CTF', tagline: 'Colorful team capture-the-flag splatters.', category: 'shooting', dimension: '2D', engine: 'canvas-2d', phase: 3, minPlayers: 2, maxPlayers: 8, difficulty: 'Medium', networkModel: 'authoritative-tick', tags: ['shooting', 'party', 'competitive'] },
  { id: 'zombie-survival', number: 16, title: 'Outbreak Co-op Survival', tagline: 'Squad wave defense with revives and resource drops.', category: 'shooting', dimension: '2D', engine: 'canvas-2d', phase: 3, minPlayers: 1, maxPlayers: 4, difficulty: 'Hard', networkModel: 'authoritative-tick', tags: ['shooting', 'cooperative', 'survival'] },
  { id: 'aim-gallery', number: 17, title: 'Precision Aim Lab', tagline: 'Timed moving-target accuracy trials.', category: 'shooting', dimension: '2D', engine: 'canvas-2d', phase: 3, minPlayers: 1, maxPlayers: 8, difficulty: 'Medium', networkModel: 'event-driven', tags: ['shooting', 'reaction', 'single-player'] },
  { id: 'drift-challenge', number: 18, title: 'Apex Drift Multiplier', tagline: 'Chain hairpins for 10× drift score combos.', category: 'racing', dimension: '2D', engine: 'canvas-2d', phase: 3, minPlayers: 1, maxPlayers: 6, difficulty: 'Medium', networkModel: 'authoritative-tick', tags: ['racing', 'competitive'] },
  { id: 'obstacle-racing', number: 19, title: 'Gauntlet Sprint Run', tagline: 'Rotating beams, falling tiles, and checkpoint dashes.', category: 'racing', dimension: '3D', engine: 'three-webgl', phase: 4, minPlayers: 2, maxPlayers: 8, difficulty: 'Medium', networkModel: 'authoritative-tick', tags: ['racing', 'party', 'four-plus'] },
  { id: 'demolition-derby', number: 20, title: 'Demolition Bumper Arena', tagline: 'Vehicle collision brawl—last chassis standing wins.', category: 'racing', dimension: '3D', engine: 'three-webgl', phase: 4, minPlayers: 2, maxPlayers: 8, difficulty: 'Medium', networkModel: 'authoritative-tick', tags: ['racing', 'survival', 'party'] },
  { id: 'highway-dodge', number: 21, title: 'Neon Highway Outrun', tagline: 'Endless high-speed lane weaving score duel.', category: 'racing', dimension: '2D', engine: 'canvas-2d', phase: 3, minPlayers: 1, maxPlayers: 6, difficulty: 'Easy', networkModel: 'event-driven', tags: ['racing', 'arcade', 'single-player'] },
  { id: 'hide-and-seek', number: 22, title: 'Shadow Hide & Seek', tagline: 'Fog-of-war hiders vs flashlight seekers.', category: 'social', dimension: '2D', engine: 'canvas-2d', phase: 3, minPlayers: 3, maxPlayers: 8, difficulty: 'Easy', networkModel: 'authoritative-tick', tags: ['social', 'party', 'four-plus'] },
  { id: 'prop-hunt', number: 23, title: 'Mimic Prop Hunt', tagline: 'Disguise as arcade props while seekers scan the room.', category: 'social', dimension: '3D', engine: 'three-webgl', phase: 5, minPlayers: 3, maxPlayers: 8, difficulty: 'Medium', networkModel: 'authoritative-tick', tags: ['social', 'party', 'four-plus'] },
  { id: 'neon-tag', number: 24, title: 'Hyper Tag Arena', tagline: 'Fast role-transfer tag across bounce-pad maps.', category: 'social', dimension: '2D', engine: 'canvas-2d', phase: 3, minPlayers: 2, maxPlayers: 8, difficulty: 'Easy', networkModel: 'authoritative-tick', tags: ['social', 'party', 'four-plus'] },
  { id: 'infection-tag', number: 27, title: 'Cyber Infection', tagline: 'One alpha glitch spreads on contact—survive the clock!', category: 'social', dimension: '2D', engine: 'canvas-2d', phase: 3, minPlayers: 3, maxPlayers: 10, difficulty: 'Medium', networkModel: 'authoritative-tick', tags: ['social', 'survival', 'four-plus'] },
  { id: 'musical-zones', number: 28, title: 'Musical Warp Zones', tagline: 'Claim a shrinking safe pad before the beat drops.', category: 'social', dimension: '2D', engine: 'canvas-2d', phase: 5, minPlayers: 3, maxPlayers: 8, difficulty: 'Easy', networkModel: 'authoritative-tick', tags: ['social', 'party', 'four-plus'] },
  { id: 'ragdoll-battle', number: 29, title: 'Wobble Physics Brawl', tagline: 'Push, grab, and launch rivals off crumbling platforms.', category: 'party', dimension: '3D', engine: 'three-webgl', phase: 5, minPlayers: 2, maxPlayers: 6, difficulty: 'Medium', networkModel: 'authoritative-tick', tags: ['party', 'competitive', 'four-plus'] },
  { id: 'obstacle-chaos', number: 31, title: 'Wipeout Obstacle Chaos', tagline: 'Sweeper arms and bounce bumpers to the crown.', category: 'party', dimension: '3D', engine: 'three-webgl', phase: 5, minPlayers: 2, maxPlayers: 8, difficulty: 'Medium', networkModel: 'authoritative-tick', tags: ['party', 'racing', 'four-plus'] },
  { id: 'mini-golf-party', number: 32, title: 'Cosmic Mini Golf', tagline: '9-hole simultaneous putt physics with windmill hazards.', category: 'party', dimension: '2D', engine: 'canvas-2d', phase: 3, minPlayers: 1, maxPlayers: 6, difficulty: 'Easy', networkModel: 'event-driven', tags: ['party', 'competitive', 'single-player'] },
  { id: 'color-tile-drop', number: 33, title: 'Color Tile Survival', tagline: 'Stand on the announced color before all other tiles vanish!', category: 'party', dimension: '3D', engine: 'three-webgl', phase: 4, minPlayers: 2, maxPlayers: 8, difficulty: 'Easy', networkModel: 'authoritative-tick', tags: ['party', 'survival', 'reaction'] },
  { id: 'giant-ball-soccer', number: 34, title: 'Giant Orb Arena Soccer', tagline: '3v3 bumper physics soccer with boost dashes.', category: 'party', dimension: '2D', engine: 'canvas-2d', phase: 3, minPlayers: 2, maxPlayers: 6, difficulty: 'Medium', networkModel: 'authoritative-tick', tags: ['party', 'competitive', 'cooperative'] },
  { id: 'button-mash-battle', number: 35, title: 'Tug-of-War Mash Duel', tagline: 'Push the plasma core into your rival’s base.', category: 'reaction', dimension: '2D', engine: 'react-grid', phase: 2, minPlayers: 2, maxPlayers: 2, difficulty: 'Easy', networkModel: 'event-driven', tags: ['reaction', 'two-player'] },
  { id: 'rapid-math-duel', number: 36, title: 'Rapid Math Sprint', tagline: 'Solve mental arithmetic flashes faster than the lobby.', category: 'reaction', dimension: '2D', engine: 'react-grid', phase: 2, minPlayers: 1, maxPlayers: 8, difficulty: 'Medium', networkModel: 'event-driven', tags: ['reaction', 'brain', 'single-player'] },
  { id: 'pattern-repeat', number: 37, title: 'Synth Pattern Repeat', tagline: 'Echo escalating audio-visual synth sequences.', category: 'reaction', dimension: '2D', engine: 'react-grid', phase: 2, minPlayers: 1, maxPlayers: 6, difficulty: 'Medium', networkModel: 'event-driven', tags: ['reaction', 'brain', 'single-player'] },
  { id: 'word-chain', number: 38, title: 'Last-Letter Word Chain', tagline: 'Link valid dictionary words under a shrinking bomb fuse.', category: 'word', dimension: '2D', engine: 'react-grid', phase: 2, minPlayers: 2, maxPlayers: 8, difficulty: 'Medium', networkModel: 'turn-based', tags: ['word', 'party', 'four-plus'] },
  { id: 'word-scramble', number: 39, title: 'Anagram Scramble Blitz', tagline: 'Unscramble 8 shuffled words before anyone else.', category: 'word', dimension: '2D', engine: 'react-grid', phase: 2, minPlayers: 1, maxPlayers: 8, difficulty: 'Easy', networkModel: 'event-driven', tags: ['word', 'brain', 'single-player'] },
  { id: 'trivia-battle', number: 40, title: 'Galactic Trivia Showdown', tagline: '10 timed multi-category quiz rounds with speed bonuses.', category: 'word', dimension: '2D', engine: 'react-grid', phase: 2, minPlayers: 1, maxPlayers: 10, difficulty: 'Easy', networkModel: 'event-driven', tags: ['word', 'brain', 'party', 'four-plus'] },
  { id: 'sudoku-duel', number: 41, title: 'Speed Sudoku Clash', tagline: 'Shared 9×9 logic board scored per verified cell.', category: 'word', dimension: '2D', engine: 'react-grid', phase: 2, minPlayers: 1, maxPlayers: 4, difficulty: 'Hard', networkModel: 'event-driven', tags: ['brain', 'competitive', 'single-player'] },
  { id: 'platformer-race', number: 42, title: '2D Cyber Parkour Race', tagline: 'Side-scrolling wall-jumps, lasers, and checkpoint sprints.', category: 'arcade', dimension: '2D', engine: 'canvas-2d', phase: 3, minPlayers: 1, maxPlayers: 6, difficulty: 'Medium', networkModel: 'authoritative-tick', tags: ['arcade', 'racing', 'competitive'] },
  { id: 'space-shooter-coop', number: 43, title: 'Starfighter Boss Armada', tagline: 'Co-op bullet-curtain space shooter with boss phases.', category: 'arcade', dimension: '2D', engine: 'canvas-2d', phase: 3, minPlayers: 1, maxPlayers: 4, difficulty: 'Hard', networkModel: 'authoritative-tick', tags: ['arcade', 'shooting', 'cooperative'] },
  { id: 'bomber-grid', number: 44, title: 'Blast Maze Arena', tagline: 'Crate-busting power-ups and chain-reaction blasts.', category: 'arcade', dimension: '2D', engine: 'canvas-2d', phase: 3, minPlayers: 2, maxPlayers: 4, difficulty: 'Medium', networkModel: 'authoritative-tick', tags: ['arcade', 'party', 'competitive'] },
  { id: 'social-hub-3d', number: 45, title: '3D Playverse Plaza', tagline: 'Walkable 3D social hub with emotes and game portals.', category: 'worlds-3d', dimension: '3D', engine: 'three-webgl', phase: 4, minPlayers: 1, maxPlayers: 16, difficulty: 'Easy', networkModel: 'authoritative-tick', tags: ['worlds-3d', 'social', 'cooperative'] },
  { id: 'coin-world-3d', number: 46, title: '3D Sky Coin Rush', tagline: 'Jump across low-poly islands collecting golden shards.', category: 'worlds-3d', dimension: '3D', engine: 'three-webgl', phase: 4, minPlayers: 1, maxPlayers: 8, difficulty: 'Easy', networkModel: 'authoritative-tick', tags: ['worlds-3d', 'arcade', 'four-plus'] },
  { id: 'one-giant-coop', number: 47, title: 'Everyone Controls One Mech', tagline: 'Split-role co-op: legs, thrusters, and arms on one giant!', category: 'original-chaos', dimension: '3D', engine: 'three-webgl', phase: 5, minPlayers: 2, maxPlayers: 4, difficulty: 'Hard', networkModel: 'authoritative-tick', tags: ['original-chaos', 'cooperative', 'party'] },
  { id: 'invisible-maze', number: 48, title: 'Flash-Pulse Invisible Maze', tagline: 'Walls shimmer every 4 seconds—memorize and sprint!', category: 'original-chaos', dimension: '2D', engine: 'canvas-2d', phase: 5, minPlayers: 1, maxPlayers: 8, difficulty: 'Medium', networkModel: 'authoritative-tick', tags: ['original-chaos', 'brain', 'party'] },
  { id: 'secret-saboteur', number: 49, title: 'Station Saboteur', tagline: 'Repair reactor nodes while one hidden traitor stalls the clock.', category: 'original-chaos', dimension: '2D', engine: 'canvas-2d', phase: 5, minPlayers: 4, maxPlayers: 8, difficulty: 'Medium', networkModel: 'authoritative-tick', tags: ['original-chaos', 'social', 'party', 'four-plus'] },
];

export const PLANNED_GAMES: GamePluginMetadata[] = BLUEPRINT_SEEDS.map((seed) => ({
  id: seed.id,
  number: seed.number,
  title: seed.title,
  tagline: seed.tagline,
  description: `${seed.tagline} Registered in the PLAYVERSE modular plugin roadmap (Phase ${seed.phase}) using the ${seed.networkModel} networking pipeline.`,
  category: seed.category,
  dimension: seed.dimension,
  engine: seed.engine,
  status: 'planned',
  phase: seed.phase,
  minPlayers: seed.minPlayers,
  maxPlayers: seed.maxPlayers,
  supportsSinglePlayerPractice: seed.minPlayers === 1,
  supportsPrivateRoom: true,
  supportsQuickMatch: true,
  supportsMobile: true,
  supportsTeams: seed.tags.includes('cooperative'),
  difficulty: seed.difficulty,
  estimatedDurationMinutes: 4,
  tags: seed.tags,
  controls: {
    desktop: 'Standard keyboard/mouse controls via PLAYVERSE plugin lifecycle.',
    mobile: 'Responsive touch interface.',
  },
  rules: ['Planned Phase ' + seed.phase + ' module in the 50-game PLAYVERSE universe architecture.'],
  recommendedDevice: 'Desktop or mobile browser.',
  networkModel: seed.networkModel,
  maps: [{ id: 'default', name: 'Standard Arena', description: 'Default arena configuration.' }],
  modes: [{ id: 'standard', name: 'Standard', description: 'Default mode.' }],
  configurableSettings: [],
  version: '0.1.0-roadmap',
  addedAt: '2026-10-01T00:00:00Z',
  accentColor: '#64748b',
  secondaryColor: '#475569',
  iconName: 'Sparkles',
}));

export const ALL_UNIVERSE_GAMES: GamePluginMetadata[] = [...PLAYABLE_GAMES, ...PLANNED_GAMES].sort(
  (a, b) => a.number - b.number
);

export function getPlayableGames(): GamePluginMetadata[] {
  return PLAYABLE_GAMES;
}

export function getAllUniverseGames(): GamePluginMetadata[] {
  return ALL_UNIVERSE_GAMES;
}

export function getGameById(id: string): GamePluginMetadata | undefined {
  return ALL_UNIVERSE_GAMES.find((g) => g.id === id);
}

export function getPlayableGameById(id: string): GamePluginMetadata | undefined {
  return PLAYABLE_GAMES.find((g) => g.id === id);
}

export interface GameFilterQuery {
  search?: string;
  category?: GameCategory | 'all';
  dimension?: GameDimension | 'all';
  tag?: string | 'all';
  playerCount?: 'any' | '1' | '2' | '4+';
  difficulty?: GameDifficulty | 'all';
  sortBy?: 'featured' | 'newest' | 'most-played';
  includePlanned?: boolean;
  playCounts?: Record<string, number>;
}

export function filterGames(query: GameFilterQuery): GamePluginMetadata[] {
  const source = query.includePlanned ? ALL_UNIVERSE_GAMES : PLAYABLE_GAMES;
  const searchLower = (query.search || '').trim().toLowerCase();

  const filtered = source.filter((game) => {
    if (searchLower) {
      const hay = `${game.title} ${game.tagline} ${game.description} ${game.category} ${game.tags.join(' ')}`.toLowerCase();
      if (!hay.includes(searchLower)) return false;
    }
    if (query.category && query.category !== 'all' && game.category !== query.category) {
      return false;
    }
    if (query.dimension && query.dimension !== 'all' && game.dimension !== query.dimension) {
      return false;
    }
    if (query.difficulty && query.difficulty !== 'all' && game.difficulty !== query.difficulty) {
      return false;
    }
    if (query.tag && query.tag !== 'all') {
      if (query.tag === 'single-player') {
        if (!game.supportsSinglePlayerPractice && game.minPlayers > 1) return false;
      } else if (query.tag === 'multiplayer') {
        if (game.maxPlayers < 2) return false;
      } else if (!game.tags.includes(query.tag) && game.category !== query.tag) {
        return false;
      }
    }
    if (query.playerCount && query.playerCount !== 'any') {
      if (query.playerCount === '1' && !game.supportsSinglePlayerPractice && game.minPlayers > 1) {
        return false;
      }
      if (query.playerCount === '2' && (game.minPlayers > 2 || game.maxPlayers < 2)) {
        return false;
      }
      if (query.playerCount === '4+' && game.maxPlayers < 4) {
        return false;
      }
    }
    return true;
  });

  if (query.sortBy === 'newest') {
    return [...filtered].sort((a, b) => b.addedAt.localeCompare(a.addedAt));
  }
  if (query.sortBy === 'most-played') {
    const counts = query.playCounts || {};
    return [...filtered].sort((a, b) => (counts[b.id] || 0) - (counts[a.id] || 0));
  }
  return filtered;
}

export const CATEGORY_LABELS: Record<GameCategory, string> = {
  board: 'Board Games',
  shooting: 'Shooting',
  racing: 'Racing',
  social: 'Social & Stealth',
  party: 'Party Physics',
  reaction: 'Tap & Reaction',
  word: 'Word & Brain',
  arcade: '2D Arcade',
  'worlds-3d': '3D Worlds',
  'original-chaos': 'Original Chaos',
};
