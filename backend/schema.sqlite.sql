-- SQLite / local-dev equivalent of backend/schema.sql
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id            TEXT PRIMARY KEY,
  display_name  TEXT NOT NULL,
  login_email   TEXT UNIQUE,
  role          TEXT NOT NULL DEFAULT 'admin',
  full_admin    INTEGER NOT NULL DEFAULT 1 CHECK (full_admin = 1),
  timezone      TEXT NOT NULL DEFAULT 'America/Los_Angeles',
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  id           TEXT PRIMARY KEY,
  user_id      TEXT NOT NULL REFERENCES users(id),
  device_id    TEXT,
  platform     TEXT NOT NULL,
  auth_method  TEXT NOT NULL,
  token_hash   TEXT NOT NULL UNIQUE,
  issued_at    TEXT NOT NULL,
  expires_at   TEXT NOT NULL,
  revoked_at   TEXT
);

CREATE TABLE IF NOT EXISTS devices (
  id                TEXT PRIMARY KEY,
  owner_id          TEXT NOT NULL REFERENCES users(id),
  platform          TEXT NOT NULL CHECK (platform IN ('android', 'web')),
  push_token        TEXT UNIQUE,
  app_version       TEXT,
  os_version        TEXT,
  device_model      TEXT,
  enabled_channels  TEXT NOT NULL,
  registered_at     TEXT NOT NULL,
  last_seen_at      TEXT NOT NULL,
  invalidated_at    TEXT
);

CREATE TABLE IF NOT EXISTS quiet_hours_policies (
  user_id         TEXT PRIMARY KEY REFERENCES users(id),
  enabled         INTEGER NOT NULL DEFAULT 1,
  timezone        TEXT NOT NULL DEFAULT 'America/Los_Angeles',
  windows         TEXT NOT NULL,
  behavior        TEXT NOT NULL DEFAULT 'hold_until_end',
  allow_channels  TEXT NOT NULL,
  shift_aware     INTEGER NOT NULL DEFAULT 0,
  updated_by      TEXT REFERENCES users(id),
  updated_at      TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS module_slots (
  id                     TEXT PRIMARY KEY,
  title                  TEXT NOT NULL,
  description            TEXT,
  status                 TEXT NOT NULL DEFAULT 'empty',
  board_order            INTEGER NOT NULL UNIQUE,
  suggested_fill_phase   INTEGER,
  visual                 TEXT NOT NULL DEFAULT '{}',
  permissions            TEXT NOT NULL DEFAULT '{}',
  notifications          TEXT NOT NULL DEFAULT '{}',
  config                 TEXT NOT NULL DEFAULT '{}',
  manifest_version       INTEGER NOT NULL DEFAULT 1,
  version                INTEGER NOT NULL DEFAULT 1,
  updated_by_kind        TEXT,
  updated_by_person      TEXT REFERENCES users(id),
  updated_by_bot         TEXT,
  updated_at             TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS module_items (
  id                 TEXT PRIMARY KEY,
  slot_id            TEXT NOT NULL REFERENCES module_slots(id),
  kind               TEXT NOT NULL DEFAULT 'item',
  title              TEXT NOT NULL,
  status             TEXT NOT NULL DEFAULT 'open',
  tags               TEXT NOT NULL DEFAULT '[]',
  data               TEXT NOT NULL DEFAULT '{}',
  owner_id           TEXT REFERENCES users(id),
  version            INTEGER NOT NULL DEFAULT 1,
  created_by_kind    TEXT NOT NULL,
  created_by_person  TEXT REFERENCES users(id),
  created_by_bot     TEXT,
  updated_by_kind    TEXT NOT NULL,
  updated_by_person  TEXT REFERENCES users(id),
  updated_by_bot     TEXT,
  created_at         TEXT NOT NULL,
  updated_at         TEXT NOT NULL,
  deleted_at         TEXT
);

CREATE TABLE IF NOT EXISTS board_layout (
  id              INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  slot_order      TEXT NOT NULL,
  hidden_slots    TEXT NOT NULL DEFAULT '[]',
  theme           TEXT NOT NULL DEFAULT '{}',
  version         INTEGER NOT NULL DEFAULT 1,
  updated_by      TEXT REFERENCES users(id),
  updated_at      TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS bot_sources (
  id                   TEXT PRIMARY KEY,
  display_name         TEXT NOT NULL,
  owner                TEXT NOT NULL DEFAULT 'family',
  status               TEXT NOT NULL DEFAULT 'planned',
  transport            TEXT NOT NULL DEFAULT 'webhook_push',
  writable_slots       TEXT NOT NULL DEFAULT '[]',
  allowed_event_types  TEXT NOT NULL DEFAULT '[]',
  default_autonomy     TEXT NOT NULL DEFAULT 'prep_and_show',
  credential_ref       TEXT,
  webhook_url          TEXT,
  notes                TEXT,
  created_at           TEXT NOT NULL,
  updated_at           TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS bot_webhook_receipts (
  bot_id           TEXT NOT NULL REFERENCES bot_sources(id),
  idempotency_key  TEXT NOT NULL,
  received_at      TEXT NOT NULL,
  PRIMARY KEY (bot_id, idempotency_key)
);

CREATE TABLE IF NOT EXISTS bus_events (
  id               TEXT PRIMARY KEY,
  type             TEXT NOT NULL,
  direction        TEXT NOT NULL DEFAULT 'inbound_to_hub',
  status           TEXT NOT NULL DEFAULT 'received',
  source_kind      TEXT NOT NULL,
  source_person    TEXT REFERENCES users(id),
  source_bot       TEXT REFERENCES bot_sources(id),
  source_surface   TEXT,
  module_slot      TEXT REFERENCES module_slots(id),
  payload          TEXT NOT NULL DEFAULT '{}',
  tags             TEXT NOT NULL DEFAULT '[]',
  actor_kind       TEXT NOT NULL,
  actor_person     TEXT REFERENCES users(id),
  actor_bot        TEXT REFERENCES bot_sources(id),
  autonomy_tier    TEXT NOT NULL DEFAULT 'prep_and_show',
  correlation_id   TEXT NOT NULL,
  causation_id     TEXT REFERENCES bus_events(id),
  idempotency_key  TEXT,
  occurred_at      TEXT NOT NULL,
  received_at      TEXT NOT NULL,
  schema_version   INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS routing_rules (
  id                  TEXT PRIMARY KEY,
  name                TEXT NOT NULL,
  enabled             INTEGER NOT NULL DEFAULT 1,
  priority            INTEGER NOT NULL DEFAULT 100,
  match               TEXT NOT NULL,
  target_kind         TEXT NOT NULL,
  target_bot          TEXT REFERENCES bot_sources(id),
  target_notify       TEXT NOT NULL DEFAULT '[]',
  autonomy_tier       TEXT NOT NULL DEFAULT 'prep_and_show',
  approval_policy     TEXT,
  continue_matching   INTEGER NOT NULL DEFAULT 0,
  max_chain_depth     INTEGER NOT NULL DEFAULT 3,
  notes               TEXT,
  updated_by          TEXT REFERENCES users(id),
  updated_at          TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS bot_dispatches (
  id                  TEXT PRIMARY KEY,
  event_id            TEXT NOT NULL REFERENCES bus_events(id),
  correlation_id      TEXT NOT NULL,
  routing_rule_id     TEXT REFERENCES routing_rules(id),
  target_bot          TEXT NOT NULL REFERENCES bot_sources(id),
  parent_dispatch_id  TEXT REFERENCES bot_dispatches(id),
  chain_depth         INTEGER NOT NULL DEFAULT 0,
  autonomy_tier       TEXT NOT NULL,
  approval_policy     TEXT,
  status              TEXT NOT NULL DEFAULT 'queued',
  instruction         TEXT NOT NULL DEFAULT '{}',
  prepared_result     TEXT,
  result              TEXT,
  attempts            INTEGER NOT NULL DEFAULT 0,
  last_error          TEXT,
  created_at          TEXT NOT NULL,
  updated_at          TEXT NOT NULL,
  dispatched_at       TEXT,
  completed_at        TEXT,
  approval_expires_at TEXT
);

CREATE TABLE IF NOT EXISTS dispatch_status_history (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  dispatch_id   TEXT NOT NULL REFERENCES bot_dispatches(id) ON DELETE CASCADE,
  from_status   TEXT,
  to_status     TEXT NOT NULL,
  actor_kind    TEXT NOT NULL,
  actor_person  TEXT REFERENCES users(id),
  actor_bot     TEXT REFERENCES bot_sources(id),
  note          TEXT,
  at            TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS dispatch_approvals (
  id           TEXT PRIMARY KEY,
  dispatch_id  TEXT NOT NULL REFERENCES bot_dispatches(id) ON DELETE CASCADE,
  decided_by   TEXT NOT NULL REFERENCES users(id),
  decision     TEXT NOT NULL,
  note         TEXT,
  decided_via  TEXT NOT NULL DEFAULT 'web',
  chosen_option TEXT,
  decided_at   TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS notification_rules (
  id               TEXT PRIMARY KEY,
  name             TEXT NOT NULL,
  enabled          INTEGER NOT NULL DEFAULT 1,
  trigger_event    TEXT NOT NULL,
  module_slot      TEXT REFERENCES module_slots(id),
  channel          TEXT NOT NULL,
  recipients       TEXT NOT NULL DEFAULT 'both',
  title_template   TEXT NOT NULL,
  body_template    TEXT NOT NULL,
  deep_link        TEXT,
  updated_by       TEXT REFERENCES users(id),
  updated_at       TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS notification_deliveries (
  id               TEXT PRIMARY KEY,
  device_id        TEXT REFERENCES devices(id) ON DELETE SET NULL,
  recipient        TEXT NOT NULL REFERENCES users(id),
  channel          TEXT NOT NULL,
  payload          TEXT NOT NULL,
  correlation_id   TEXT,
  state            TEXT NOT NULL DEFAULT 'pending',
  deliver_after    TEXT,
  fcm_message_id   TEXT,
  error            TEXT,
  created_at       TEXT NOT NULL,
  sent_at          TEXT
);

CREATE TABLE IF NOT EXISTS morning_brief_standups (
  id            TEXT PRIMARY KEY,
  brief_date    TEXT NOT NULL,
  bot_id        TEXT NOT NULL REFERENCES bot_sources(id),
  submission    TEXT NOT NULL,
  submitted_at  TEXT NOT NULL,
  UNIQUE (brief_date, bot_id)
);

CREATE TABLE IF NOT EXISTS morning_briefs (
  id                 TEXT PRIMARY KEY,
  brief_date         TEXT NOT NULL UNIQUE,
  status             TEXT NOT NULL DEFAULT 'collecting',
  sections           TEXT NOT NULL DEFAULT '[]',
  received_from      TEXT NOT NULL DEFAULT '[]',
  missing_from       TEXT NOT NULL DEFAULT '[]',
  short_text         TEXT,
  voice_script       TEXT,
  voice_audio_url    TEXT,
  voice_status       TEXT,
  assembled_at       TEXT,
  published_at       TEXT,
  acknowledged_by    TEXT NOT NULL DEFAULT '[]'
);

CREATE TABLE IF NOT EXISTS audit_log (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  at             TEXT NOT NULL,
  actor_kind     TEXT NOT NULL,
  actor_person   TEXT REFERENCES users(id),
  actor_bot      TEXT REFERENCES bot_sources(id),
  actor_system   TEXT,
  action         TEXT NOT NULL,
  entity_type    TEXT NOT NULL,
  entity_id      TEXT NOT NULL,
  module_slot    TEXT REFERENCES module_slots(id),
  via            TEXT NOT NULL,
  before_state   TEXT,
  after_state    TEXT,
  summary        TEXT NOT NULL
);

CREATE TRIGGER IF NOT EXISTS audit_log_no_update
BEFORE UPDATE ON audit_log
BEGIN
  SELECT RAISE(ABORT, 'audit_log is append-only');
END;

CREATE TRIGGER IF NOT EXISTS audit_log_no_delete
BEFORE DELETE ON audit_log
BEGIN
  SELECT RAISE(ABORT, 'audit_log is append-only');
END;
