-- PRIME ESPORT — Accounts, Privacy, Granular Roles & User-Created Tournaments Schema
-- Cloudflare D1 (SQLite) Companion Migration

-- User privacy & avatar metadata extensions
CREATE TABLE IF NOT EXISTS user_privacy_settings (
  user_id TEXT PRIMARY KEY,
  profile_visibility TEXT NOT NULL DEFAULT 'public' CHECK (profile_visibility IN ('public', 'members', 'private')),
  show_online_status INTEGER NOT NULL DEFAULT 1,
  notify_replies INTEGER NOT NULL DEFAULT 1,
  notify_reactions INTEGER NOT NULL DEFAULT 1,
  notify_announcements INTEGER NOT NULL DEFAULT 1,
  notify_tournaments INTEGER NOT NULL DEFAULT 1,
  notify_security INTEGER NOT NULL DEFAULT 1,
  avatar_type TEXT NOT NULL DEFAULT 'provider' CHECK (avatar_type IN ('provider', 'preset', 'upload', 'none')),
  avatar_url TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS user_login_history (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  device_summary TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_login_history_user ON user_login_history(user_id, created_at DESC);

-- Custom Roles & Granular Permissions
CREATE TABLE IF NOT EXISTS custom_roles (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  description TEXT,
  badge_color TEXT NOT NULL DEFAULT '#FF1E32',
  permissions_json TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS role_assignments (
  user_id TEXT PRIMARY KEY,
  role TEXT NOT NULL,
  custom_role_id TEXT,
  permissions_json TEXT NOT NULL DEFAULT '[]',
  assigned_by TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (custom_role_id) REFERENCES custom_roles(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_role_assignments_role ON role_assignments(role);

CREATE TABLE IF NOT EXISTS role_audit_logs (
  id TEXT PRIMARY KEY,
  actor_uid TEXT NOT NULL,
  actor_email TEXT NOT NULL,
  target_uid TEXT,
  target_email TEXT,
  action TEXT NOT NULL,
  previous_role TEXT,
  next_role TEXT,
  summary TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_role_audit_created ON role_audit_logs(created_at DESC);

-- User-Created Tournament Platform
CREATE TABLE IF NOT EXISTS user_tournaments (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  game_name TEXT NOT NULL,
  description TEXT NOT NULL,
  banner_url TEXT,
  format TEXT NOT NULL CHECK (format IN ('single_elimination', 'double_elimination', 'round_robin', 'group_stage', 'group_knockout', 'custom')),
  participation_type TEXT NOT NULL CHECK (participation_type IN ('solo', 'team')),
  min_participants INTEGER NOT NULL DEFAULT 2,
  max_participants INTEGER NOT NULL DEFAULT 16,
  registration_open_at TEXT,
  registration_close_at TEXT,
  tournament_date TEXT NOT NULL,
  timezone TEXT NOT NULL DEFAULT 'UTC',
  rules TEXT NOT NULL,
  schedule_notes TEXT,
  visibility TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'private')),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('pending_approval', 'open', 'closed', 'ongoing', 'completed', 'cancelled', 'rejected')),
  cancel_reason TEXT,
  featured INTEGER NOT NULL DEFAULT 0,
  organizer_uid TEXT NOT NULL,
  organizer_name TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_user_tournaments_status ON user_tournaments(visibility, status, tournament_date);
CREATE INDEX IF NOT EXISTS idx_user_tournaments_org ON user_tournaments(organizer_uid);

CREATE TABLE IF NOT EXISTS user_tournament_participants (
  id TEXT PRIMARY KEY,
  tournament_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  display_name TEXT NOT NULL,
  avatar_url TEXT,
  in_game_id TEXT NOT NULL,
  team_name TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'withdrawn')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(tournament_id, user_id),
  FOREIGN KEY (tournament_id) REFERENCES user_tournaments(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_t_participants_t ON user_tournament_participants(tournament_id, status);

CREATE TABLE IF NOT EXISTS user_tournament_teams (
  id TEXT PRIMARY KEY,
  tournament_id TEXT NOT NULL,
  name TEXT NOT NULL,
  captain_uid TEXT NOT NULL,
  captain_name TEXT NOT NULL,
  members_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL,
  FOREIGN KEY (tournament_id) REFERENCES user_tournaments(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS user_tournament_matches (
  id TEXT PRIMARY KEY,
  tournament_id TEXT NOT NULL,
  match_key TEXT NOT NULL,
  stage TEXT NOT NULL,
  group_name TEXT,
  round INTEGER NOT NULL,
  position INTEGER NOT NULL,
  participant_a_id TEXT,
  participant_a_name TEXT NOT NULL,
  participant_b_id TEXT,
  participant_b_name TEXT NOT NULL,
  score_a INTEGER,
  score_b INTEGER,
  winner_id TEXT,
  winner_name TEXT,
  next_match_key TEXT,
  next_slot TEXT,
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'completed', 'bye')),
  scheduled_at TEXT,
  notes TEXT,
  updated_at TEXT NOT NULL,
  UNIQUE(tournament_id, match_key),
  FOREIGN KEY (tournament_id) REFERENCES user_tournaments(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_t_matches_t ON user_tournament_matches(tournament_id, stage, round);

CREATE TABLE IF NOT EXISTS user_tournament_updates (
  id TEXT PRIMARY KEY,
  tournament_id TEXT NOT NULL,
  author_uid TEXT NOT NULL,
  author_name TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (tournament_id) REFERENCES user_tournaments(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS tournament_reports (
  id TEXT PRIMARY KEY,
  tournament_id TEXT NOT NULL,
  tournament_name TEXT NOT NULL,
  reporter_uid TEXT NOT NULL,
  reporter_name TEXT NOT NULL,
  reason TEXT NOT NULL,
  details TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewing', 'resolved', 'dismissed')),
  resolution_note TEXT,
  resolved_by TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_t_reports_status ON tournament_reports(status, created_at DESC);
