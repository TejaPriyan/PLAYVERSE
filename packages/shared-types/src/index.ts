export type GameCategory =
  | 'board'
  | 'shooting'
  | 'racing'
  | 'social'
  | 'party'
  | 'reaction'
  | 'word'
  | 'arcade'
  | 'worlds-3d'
  | 'original-chaos';

export type GameDimension = '2D' | '3D';
export type GameEngineType = 'react-grid' | 'canvas-2d' | 'three-webgl';
export type GameStatus = 'playable' | 'planned';
export type GameDifficulty = 'Easy' | 'Medium' | 'Hard';
export type NetworkModel = 'turn-based' | 'event-driven' | 'authoritative-tick';

export interface GameSettingOption {
  value: string | number | boolean;
  label: string;
}

export interface GameSettingSchema {
  key: string;
  label: string;
  type: 'select' | 'boolean';
  defaultValue: string | number | boolean;
  options?: GameSettingOption[];
}

export interface GameMapOption {
  id: string;
  name: string;
  description: string;
}

export interface GameModeOption {
  id: string;
  name: string;
  description: string;
  teamBased?: boolean;
}

export interface GamePluginMetadata {
  id: string;
  number: number; // 1..50 from Master Project Spec
  title: string;
  tagline: string;
  description: string;
  category: GameCategory;
  dimension: GameDimension;
  engine: GameEngineType;
  status: GameStatus;
  phase: 1 | 2 | 3 | 4 | 5;
  minPlayers: number;
  maxPlayers: number;
  supportsSinglePlayerPractice: boolean;
  supportsPrivateRoom: boolean;
  supportsQuickMatch: boolean;
  supportsMobile: boolean;
  supportsTeams: boolean;
  difficulty: GameDifficulty;
  estimatedDurationMinutes: number;
  tags: string[];
  controls: {
    desktop: string;
    mobile: string;
  };
  rules: string[];
  recommendedDevice: string;
  networkModel: NetworkModel;
  tickRateHz?: number;
  maps: GameMapOption[];
  modes: GameModeOption[];
  configurableSettings: GameSettingSchema[];
  version: string;
  addedAt: string;
  accentColor: string;
  secondaryColor: string;
  iconName: string;
}

export interface PrivacySettings {
  showOnlineStatus: boolean;
  allowInvitesFrom: 'everyone' | 'friends' | 'nobody';
  showMatchHistory: boolean;
}

export interface PlayerIdentity {
  id: string;
  username: string;
  displayName: string;
  avatarColor: string;
  avatarIcon: string;
  isGuest: boolean;
  level: number;
  xp: number;
  eloRating: number;
  role: 'player' | 'admin';
  createdAt: string;
}

export interface PlayerGameStat {
  gameId: string;
  matchesPlayed: number;
  wins: number;
  losses: number;
  draws: number;
  highScore: number;
  totalScore: number;
  eloRating: number;
}

export interface AchievementDef {
  id: string;
  code: string;
  title: string;
  description: string;
  xpReward: number;
  icon: string;
  unlockedAt?: string;
}

export interface PlayerProfile extends PlayerIdentity {
  bio: string;
  favoriteGames: string[];
  privacy: PrivacySettings;
  statsSummary: {
    matchesPlayed: number;
    wins: number;
    losses: number;
    draws: number;
    winRate: number;
    totalScore: number;
    globalRank: number | null;
  };
  perGameStats: PlayerGameStat[];
  achievements: AchievementDef[];
  recentMatches: MatchResultSummary[];
}

export type RoomStatus = 'waiting' | 'starting' | 'in_progress' | 'completed' | 'closing';

export interface RoomPlayer {
  id: string;
  displayName: string;
  avatarColor: string;
  avatarIcon: string;
  isGuest: boolean;
  isBot: boolean;
  isHost: boolean;
  isReady: boolean;
  connected: boolean;
  disconnectedAt?: number;
  team: 'A' | 'B' | null;
  slotIndex: number;
  pingMs: number;
}

export interface RoomSettings {
  maxPlayers: number;
  isPrivate: boolean;
  chatEnabled: boolean;
  mapId: string;
  modeId: string;
  durationSeconds: number;
  difficulty: GameDifficulty;
  allowSpectators: boolean;
  customOptions: Record<string, string | number | boolean>;
}

export interface RoomSnapshot {
  roomId: string;
  code: string;
  gameId: string;
  gameTitle: string;
  status: RoomStatus;
  hostId: string;
  players: RoomPlayer[];
  spectators: RoomPlayer[];
  settings: RoomSettings;
  createdAt: number;
  startedAt?: number;
  countdownEndsAt?: number;
  invitePath: string;
  matchNumber: number;
}

export interface PublicRoomListing {
  roomId: string;
  code: string;
  gameId: string;
  gameTitle: string;
  hostName: string;
  playerCount: number;
  maxPlayers: number;
  status: RoomStatus;
  modeId: string;
  mapId: string;
}

export interface PlayerMatchRank {
  playerId: string;
  displayName: string;
  avatarColor: string;
  avatarIcon: string;
  isBot: boolean;
  rank: number;
  score: number;
  isWinner: boolean;
  stats: Record<string, number | string>;
  xpEarned: number;
  eloDelta: number;
}

export interface MatchResultSummary {
  matchId: string;
  roomId: string;
  roomCode: string;
  gameId: string;
  gameTitle: string;
  modeId: string;
  winnerIds: string[];
  winnerNames: string[];
  isDraw: boolean;
  durationMs: number;
  finishedAt: string;
  rankings: PlayerMatchRank[];
}

export interface ChatMessage {
  id: string;
  roomCode: string;
  senderId: string;
  senderName: string;
  senderColor: string;
  text: string;
  emote?: string;
  scope: 'lobby' | 'match' | 'system';
  createdAt: number;
}

export interface FriendEntry {
  playerId: string;
  username: string;
  displayName: string;
  avatarColor: string;
  avatarIcon: string;
  level: number;
  isOnline: boolean;
  activeRoomCode?: string;
  activeGameTitle?: string;
  allowJoin: boolean;
}

export interface FriendRequestEntry {
  id: string;
  senderId: string;
  senderName: string;
  senderUsername: string;
  senderAvatarColor: string;
  receiverId: string;
  receiverName: string;
  status: 'pending' | 'accepted' | 'rejected';
  createdAt: string;
}

export interface LeaderboardRow {
  rank: number;
  playerId: string;
  displayName: string;
  avatarColor: string;
  avatarIcon: string;
  level: number;
  gameId: string;
  matchesPlayed: number;
  wins: number;
  score: number;
  eloRating: number;
}

export interface DailyChallenge {
  id: string;
  title: string;
  description: string;
  gameId: string;
  gameTitle: string;
  targetValue: number;
  currentValue: number;
  xpReward: number;
  completed: boolean;
}

export interface AbuseReport {
  id: string;
  reporterId: string;
  reporterName: string;
  reportedPlayerId: string;
  reportedPlayerName: string;
  roomCode: string;
  reason: string;
  details: string;
  status: 'open' | 'reviewed' | 'resolved' | 'dismissed';
  createdAt: string;
}

export interface PlatformHomeSummary {
  onlinePlayers: number;
  activeRoomsCount: number;
  publicRooms: PublicRoomListing[];
  recentMatches: MatchResultSummary[];
  globalLeaderboard: LeaderboardRow[];
  playCountsByGame: Record<string, number>;
  dailyChallenges: DailyChallenge[];
  announcements: {
    id: string;
    title: string;
    body: string;
    tag: string;
    publishedAt: string;
  }[];
}

export interface ServerMetricsSnapshot {
  uptimeSeconds: number;
  activeConnections: number;
  authenticatedSessions: number;
  activeRooms: number;
  roomsByStatus: Record<RoomStatus, number>;
  roomCreationsTotal: number;
  roomCreationFailures: number;
  joinAttemptsTotal: number;
  joinFailures: number;
  disconnectionsTotal: number;
  reconnectionsSucceeded: number;
  messagesReceivedTotal: number;
  messagesSentTotal: number;
  messageRatePerSec: number;
  tickDurationMsP50: number;
  tickDurationMsP95: number;
  apiErrorsTotal: number;
  dbErrorsTotal: number;
  memoryRssMb: number;
  memoryHeapUsedMb: number;
  cpuLoad1m: number;
}
