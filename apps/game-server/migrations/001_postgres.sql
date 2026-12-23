-- PLAYVERSE Production PostgreSQL Migration
-- Version: 001_postgres

CREATE TABLE IF NOT EXISTS schema_migrations (
  version VARCHAR(64) PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY,
  username VARCHAR(32) NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  display_name VARCHAR(32) NOT NULL,
  avatar_color VARCHAR(16) NOT NULL DEFAULT '#8b5cf6',
  avatar_icon VARCHAR(32) NOT NULL DEFAULT 'Gamepad2',
  role VARCHAR(16) NOT NULL DEFAULT 'player',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS guest_sessions (
  id UUID PRIMARY KEY,
  token_hash VARCHAR(128) NOT NULL UNIQUE,
  display_name VARCHAR(32) NOT NULL,
  avatar_color VARCHAR(16) NOT NULL DEFAULT '#06b6d4',
  avatar_icon VARCHAR(32) NOT NULL DEFAULT 'Rocket',
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_guest_sessions_expires ON guest_sessions(expires_at);

CREATE TABLE IF NOT EXISTS player_profiles (
  player_id UUID PRIMARY KEY,
  is_guest BOOLEAN NOT NULL DEFAULT TRUE,
  bio VARCHAR(280) NOT NULL DEFAULT '',
  xp INTEGER NOT NULL DEFAULT 0,
  level INTEGER NOT NULL DEFAULT 1,
  elo_rating INTEGER NOT NULL DEFAULT 1200,
  favorite_games_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  privacy_json JSONB NOT NULL DEFAULT '{"showOnlineStatus":true,"allowInvitesFrom":"everyone","showMatchHistory":true}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS friendships (
  user_id UUID NOT NULL,
  friend_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, friend_id)
);

CREATE TABLE IF NOT EXISTS friend_requests (
  id UUID PRIMARY KEY,
  sender_id UUID NOT NULL,
  receiver_id UUID NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  responded_at TIMESTAMPTZ,
  UNIQUE(sender_id, receiver_id)
);

CREATE TABLE IF NOT EXISTS blocks (
  blocker_id UUID NOT NULL,
  blocked_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (blocker_id, blocked_id)
);

CREATE TABLE IF NOT EXISTS game_catalog (
  id VARCHAR(64) PRIMARY KEY,
  title VARCHAR(120) NOT NULL,
  category VARCHAR(32) NOT NULL,
  dimension VARCHAR(8) NOT NULL,
  engine VARCHAR(32) NOT NULL,
  status VARCHAR(16) NOT NULL,
  min_players INTEGER NOT NULL,
  max_players INTEGER NOT NULL,
  plays_count INTEGER NOT NULL DEFAULT 0,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS game_versions (
  id UUID PRIMARY KEY,
  game_id VARCHAR(64) NOT NULL REFERENCES game_catalog(id) ON DELETE CASCADE,
  version VARCHAR(32) NOT NULL,
  changelog TEXT NOT NULL,
  released_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(game_id, version)
);

CREATE TABLE IF NOT EXISTS game_rooms (
  id UUID PRIMARY KEY,
  code VARCHAR(8) NOT NULL,
  game_id VARCHAR(64) NOT NULL REFERENCES game_catalog(id),
  host_id UUID NOT NULL,
  status VARCHAR(24) NOT NULL,
  is_private BOOLEAN NOT NULL DEFAULT TRUE,
  max_players INTEGER NOT NULL,
  settings_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  closed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_game_rooms_code_status ON game_rooms(code, status);

CREATE TABLE IF NOT EXISTS room_players (
  room_id UUID NOT NULL REFERENCES game_rooms(id) ON DELETE CASCADE,
  player_id UUID NOT NULL,
  display_name VARCHAR(32) NOT NULL,
  is_host BOOLEAN NOT NULL DEFAULT FALSE,
  is_bot BOOLEAN NOT NULL DEFAULT FALSE,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  left_at TIMESTAMPTZ,
  PRIMARY KEY (room_id, player_id)
);

CREATE TABLE IF NOT EXISTS game_sessions (
  id UUID PRIMARY KEY,
  room_id UUID NOT NULL REFERENCES game_rooms(id) ON DELETE CASCADE,
  game_id VARCHAR(64) NOT NULL REFERENCES game_catalog(id),
  mode_id VARCHAR(40) NOT NULL,
  map_id VARCHAR(40) NOT NULL,
  status VARCHAR(24) NOT NULL,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ended_at TIMESTAMPTZ,
  duration_ms INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS match_results (
  id UUID PRIMARY KEY,
  session_id UUID NOT NULL REFERENCES game_sessions(id) ON DELETE CASCADE,
  room_code VARCHAR(8) NOT NULL,
  game_id VARCHAR(64) NOT NULL REFERENCES game_catalog(id),
  winner_ids_json JSONB NOT NULL,
  is_draw BOOLEAN NOT NULL DEFAULT FALSE,
  rankings_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_match_results_created ON match_results(created_at DESC);

CREATE TABLE IF NOT EXISTS player_statistics (
  player_id UUID NOT NULL,
  game_id VARCHAR(64) NOT NULL REFERENCES game_catalog(id),
  matches_played INTEGER NOT NULL DEFAULT 0,
  wins INTEGER NOT NULL DEFAULT 0,
  losses INTEGER NOT NULL DEFAULT 0,
  draws INTEGER NOT NULL DEFAULT 0,
  high_score INTEGER NOT NULL DEFAULT 0,
  total_score INTEGER NOT NULL DEFAULT 0,
  elo_rating INTEGER NOT NULL DEFAULT 1200,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (player_id, game_id)
);

CREATE TABLE IF NOT EXISTS achievements (
  id VARCHAR(64) PRIMARY KEY,
  code VARCHAR(64) NOT NULL UNIQUE,
  title VARCHAR(120) NOT NULL,
  description TEXT NOT NULL,
  xp_reward INTEGER NOT NULL,
  icon VARCHAR(32) NOT NULL
);

CREATE TABLE IF NOT EXISTS player_achievements (
  player_id UUID NOT NULL,
  achievement_id VARCHAR(64) NOT NULL REFERENCES achievements(id) ON DELETE CASCADE,
  unlocked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (player_id, achievement_id)
);

CREATE TABLE IF NOT EXISTS leaderboard_entries (
  id UUID PRIMARY KEY,
  player_id UUID NOT NULL,
  display_name VARCHAR(32) NOT NULL,
  avatar_color VARCHAR(16) NOT NULL,
  avatar_icon VARCHAR(32) NOT NULL,
  game_id VARCHAR(64) NOT NULL,
  period VARCHAR(16) NOT NULL DEFAULT 'alltime',
  matches_played INTEGER NOT NULL DEFAULT 0,
  wins INTEGER NOT NULL DEFAULT 0,
  score INTEGER NOT NULL DEFAULT 0,
  elo_rating INTEGER NOT NULL DEFAULT 1200,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(player_id, game_id, period)
);

CREATE TABLE IF NOT EXISTS reports (
  id UUID PRIMARY KEY,
  reporter_id UUID NOT NULL,
  reported_player_id UUID NOT NULL,
  room_code VARCHAR(8) NOT NULL,
  reason VARCHAR(64) NOT NULL,
  details TEXT NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'open',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS moderation_actions (
  id UUID PRIMARY KEY,
  report_id UUID REFERENCES reports(id) ON DELETE SET NULL,
  admin_id UUID NOT NULL,
  target_player_id UUID NOT NULL,
  action_type VARCHAR(32) NOT NULL,
  notes TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
