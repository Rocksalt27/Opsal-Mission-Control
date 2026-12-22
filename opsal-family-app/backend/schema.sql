-- =====================================================================
-- Opsal Family App — foundational relational schema (PostgreSQL 15+)
-- ---------------------------------------------------------------------
-- Foundation only: users, sessions, devices/push tokens, module slots,
-- generic module items, board layout, audit log, bot sources, Bot Hub
-- message bus (bus_events, routing_rules, bot_dispatches, approvals),
-- notifications, and morning briefs. No module-specific tables yet;
-- each module adds its own tables when it is filled in.
-- =====================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ---------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------
CREATE TYPE person_id          AS ENUM ('bruce', 'summer');
CREATE TYPE member_role        AS ENUM ('admin');
CREATE TYPE client_platform    AS ENUM ('android', 'web_ipad', 'web_desktop', 'web_other');
CREATE TYPE module_slot_id     AS ENUM ('goals', 'finance', 'homeschool', 'todos', 'groceries', 'meals', 'purchases', 'vacation', 'retirement', 'healthcare');
CREATE TYPE module_slot_status AS ENUM ('empty', 'in_design', 'in_build', 'live', 'paused');
CREATE TYPE actor_kind         AS ENUM ('person', 'bot', 'system');
CREATE TYPE bot_status         AS ENUM ('active', 'planned', 'private', 'retired');
CREATE TYPE autonomy_tier      AS ENUM ('auto', 'prep_and_show', 'always_ask');
CREATE TYPE approval_policy    AS ENUM ('either_admin', 'both_admins', 'affected_person', 'bruce_only', 'summer_only');
CREATE TYPE event_direction    AS ENUM ('inbound_to_hub', 'outbound_to_bot', 'bot_result', 'internal');
CREATE TYPE event_status       AS ENUM ('received', 'routed', 'unrouted', 'processed', 'ignored', 'rejected', 'failed');
CREATE TYPE dispatch_status    AS ENUM ('queued', 'awaiting_approval', 'approved', 'rejected', 'dispatched', 'in_progress', 'completed', 'failed', 'cancelled', 'expired');
CREATE TYPE notification_channel AS ENUM ('urgent', 'approvals', 'morning_brief', 'bot_updates', 'gentle_nudge');
CREATE TYPE brief_status       AS ENUM ('collecting', 'assembled', 'published', 'failed');

-- ---------------------------------------------------------------------
-- Users & sessions (Bruce and Summer, equal full admins)
-- ---------------------------------------------------------------------
CREATE TABLE users (
  id            person_id PRIMARY KEY,
  display_name  text NOT NULL,
  login_email   text UNIQUE,
  role          member_role NOT NULL DEFAULT 'admin',
  full_admin    boolean NOT NULL DEFAULT true CHECK (full_admin),
  timezone      text NOT NULL DEFAULT 'America/Los_Angeles',
  created_at    timestamptz NOT NULL DEFAULT now()
);

INSERT INTO users (id, display_name) VALUES ('bruce', 'Bruce'), ('summer', 'Summer');

CREATE TABLE sessions (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      person_id NOT NULL REFERENCES users(id),
  device_id    uuid,
  platform     client_platform NOT NULL,
  auth_method  text NOT NULL CHECK (auth_method IN ('passkey', 'google', 'magic_link')),
  token_hash   text NOT NULL UNIQUE,
  issued_at    timestamptz NOT NULL DEFAULT now(),
  expires_at   timestamptz NOT NULL,
  revoked_at   timestamptz
);
CREATE INDEX sessions_user_idx ON sessions (user_id) WHERE revoked_at IS NULL;

-- ---------------------------------------------------------------------
-- Devices & push tokens
-- ---------------------------------------------------------------------
CREATE TABLE devices (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id          person_id NOT NULL REFERENCES users(id),
  platform          text NOT NULL CHECK (platform IN ('android', 'web')),
  push_token        text UNIQUE,
  app_version       text,
  os_version        text,
  device_model      text,
  enabled_channels  notification_channel[] NOT NULL DEFAULT ARRAY['urgent','approvals','morning_brief','bot_updates','gentle_nudge']::notification_channel[],
  registered_at     timestamptz NOT NULL DEFAULT now(),
  last_seen_at      timestamptz NOT NULL DEFAULT now(),
  invalidated_at    timestamptz
);
CREATE INDEX devices_owner_idx ON devices (owner_id) WHERE invalidated_at IS NULL;

ALTER TABLE sessions
  ADD CONSTRAINT sessions_device_fk FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE SET NULL;

CREATE TABLE quiet_hours_policies (
  user_id         person_id PRIMARY KEY REFERENCES users(id),
  enabled         boolean NOT NULL DEFAULT true,
  timezone        text NOT NULL DEFAULT 'America/Los_Angeles',
  windows         jsonb NOT NULL DEFAULT '[{"days":["mon","tue","wed","thu","fri","sat","sun"],"start":"21:30","end":"06:00"}]'::jsonb,
  behavior        text NOT NULL DEFAULT 'hold_until_end' CHECK (behavior IN ('hold_until_end', 'deliver_silently', 'drop_if_stale')),
  allow_channels  notification_channel[] NOT NULL DEFAULT ARRAY['urgent']::notification_channel[],
  shift_aware     boolean NOT NULL DEFAULT false,
  updated_by      person_id REFERENCES users(id),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

INSERT INTO quiet_hours_policies (user_id) VALUES ('bruce'), ('summer');

-- ---------------------------------------------------------------------
-- Module slots (8 empty slots) & generic items placeholder
-- ---------------------------------------------------------------------
CREATE TABLE module_slots (
  id                     module_slot_id PRIMARY KEY,
  title                  text NOT NULL,
  description            text,
  status                 module_slot_status NOT NULL DEFAULT 'empty',
  board_order            integer NOT NULL UNIQUE,
  suggested_fill_phase   smallint CHECK (suggested_fill_phase BETWEEN 1 AND 9),
  visual                 jsonb NOT NULL DEFAULT '{}'::jsonb,
  permissions            jsonb NOT NULL DEFAULT '{}'::jsonb,
  notifications          jsonb NOT NULL DEFAULT '{}'::jsonb,
  config                 jsonb NOT NULL DEFAULT '{}'::jsonb,
  manifest_version       integer NOT NULL DEFAULT 1,
  version                integer NOT NULL DEFAULT 1,
  updated_by_kind        actor_kind,
  updated_by_person      person_id REFERENCES users(id),
  updated_by_bot         text,
  updated_at             timestamptz NOT NULL DEFAULT now()
);

INSERT INTO module_slots (id, title, board_order, suggested_fill_phase) VALUES
  ('goals',      'Goals & Horizon',             1, 5),
  ('finance',    'Finance & Money Ladder',      2, 4),
  ('homeschool', 'Homeschool Studio',           3, 6),
  ('todos',      'Family To-Dos & Doable Wins', 4, 1),
  ('groceries',  'Grocery List',                5, 2),
  ('meals',      'Meal Planning',               6, 2),
  ('purchases',  'Purchases & Sales',           7, 3),
  ('vacation',   'Vacation & Trips',            8, 7),
  ('retirement', 'Retirement & Freedom',        9, 8),
  ('healthcare', 'Family Healthcare Hub',      10, 9);

-- Generic per-slot items so early modules and bot write-backs have a home
-- before a module defines its own tables. Module-specific columns go in data.
CREATE TABLE module_items (
  id                 text PRIMARY KEY,
  slot_id            module_slot_id NOT NULL REFERENCES module_slots(id),
  kind               text NOT NULL DEFAULT 'item',
  title              text NOT NULL,
  status             text NOT NULL DEFAULT 'open',
  tags               text[] NOT NULL DEFAULT '{}',
  data               jsonb NOT NULL DEFAULT '{}'::jsonb,
  owner_id           person_id REFERENCES users(id),
  version            integer NOT NULL DEFAULT 1,
  created_by_kind    actor_kind NOT NULL,
  created_by_person  person_id REFERENCES users(id),
  created_by_bot     text,
  updated_by_kind    actor_kind NOT NULL,
  updated_by_person  person_id REFERENCES users(id),
  updated_by_bot     text,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  deleted_at         timestamptz
);
CREATE INDEX module_items_slot_idx ON module_items (slot_id, status) WHERE deleted_at IS NULL;
CREATE INDEX module_items_tags_idx ON module_items USING gin (tags);

-- Shared board layout (order, hidden slots, theme). Editable by either admin.
CREATE TABLE board_layout (
  id              smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  slot_order      module_slot_id[] NOT NULL DEFAULT ARRAY['goals','finance','homeschool','todos','groceries','meals','purchases','vacation','retirement','healthcare']::module_slot_id[],
  hidden_slots    module_slot_id[] NOT NULL DEFAULT '{}',
  theme           jsonb NOT NULL DEFAULT '{}'::jsonb,
  version         integer NOT NULL DEFAULT 1,
  updated_by      person_id REFERENCES users(id),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
INSERT INTO board_layout (id) VALUES (1);

-- ---------------------------------------------------------------------
-- Bot sources
-- ---------------------------------------------------------------------
CREATE TABLE bot_sources (
  id                   text PRIMARY KEY,
  display_name         text NOT NULL,
  owner                text NOT NULL DEFAULT 'family' CHECK (owner IN ('bruce', 'summer', 'family')),
  status               bot_status NOT NULL DEFAULT 'planned',
  transport            text NOT NULL DEFAULT 'webhook_push' CHECK (transport IN ('webhook_push', 'polling_pull', 'manual_relay')),
  writable_slots       module_slot_id[] NOT NULL DEFAULT '{}',
  allowed_event_types  text[] NOT NULL DEFAULT '{}',
  default_autonomy     autonomy_tier NOT NULL DEFAULT 'prep_and_show',
  credential_ref       text,
  webhook_url          text,
  notes                text,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now()
);

INSERT INTO bot_sources (id, display_name, owner, status, default_autonomy, notes) VALUES
  ('chief-bot',        'Chief Bot',          'bruce',  'active',  'prep_and_show', NULL),
  ('summer-boss-bot',  'Summer''s Boss Bot', 'summer', 'active',  'prep_and_show', 'Summer has full admin authority.'),
  ('cal',              'Cal',                'family', 'active',  'prep_and_show', NULL),
  ('meal-bot',         'Meal Bot',           'family', 'active',  'prep_and_show', NULL),
  ('ramit-bot',        'Ramit Bot',          'family', 'active',  'prep_and_show', NULL),
  ('homeschool-bot',   'Homeschool Bot',     'summer', 'active',  'prep_and_show', NULL),
  ('mark',             'Mark',               'family', 'active',  'prep_and_show', 'Buying and selling.'),
  ('scratch-pad',      'Scratch Pad',        'bruce',  'private', 'always_ask',    'Only idea.promoted after Bruce says "promote this".'),
  ('vacation-planner', 'Vacation Planner',   'family', 'planned', 'prep_and_show', NULL),
  ('maintenance',      'Maintenance',        'family', 'planned', 'prep_and_show', NULL),
  ('healthcare',       'Healthcare',         'family', 'planned', 'always_ask',    NULL),
  ('call-bot',         'Call Bot',           'family', 'planned', 'always_ask',    'Human approval before dialing.');

UPDATE bot_sources SET transport = 'manual_relay' WHERE id = 'scratch-pad';

-- Replay protection for bot webhooks
CREATE TABLE bot_webhook_receipts (
  bot_id           text NOT NULL REFERENCES bot_sources(id),
  idempotency_key  text NOT NULL,
  received_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (bot_id, idempotency_key)
);

-- ---------------------------------------------------------------------
-- Bot Hub message bus
-- ---------------------------------------------------------------------
CREATE TABLE bus_events (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type             text NOT NULL,
  direction        event_direction NOT NULL DEFAULT 'inbound_to_hub',
  status           event_status NOT NULL DEFAULT 'received',
  source_kind      text NOT NULL CHECK (source_kind IN ('app', 'bot', 'system')),
  source_person    person_id REFERENCES users(id),
  source_bot       text REFERENCES bot_sources(id),
  source_surface   text,
  module_slot      module_slot_id REFERENCES module_slots(id),
  payload          jsonb NOT NULL DEFAULT '{}'::jsonb,
  tags             text[] NOT NULL DEFAULT '{}',
  actor_kind       actor_kind NOT NULL,
  actor_person     person_id REFERENCES users(id),
  actor_bot        text REFERENCES bot_sources(id),
  autonomy_tier    autonomy_tier NOT NULL DEFAULT 'prep_and_show',
  correlation_id   uuid NOT NULL,
  causation_id     uuid REFERENCES bus_events(id),
  idempotency_key  text,
  occurred_at      timestamptz NOT NULL DEFAULT now(),
  received_at      timestamptz NOT NULL DEFAULT now(),
  schema_version   smallint NOT NULL DEFAULT 1
);
CREATE INDEX bus_events_correlation_idx ON bus_events (correlation_id, received_at);
CREATE INDEX bus_events_type_idx ON bus_events (type, received_at DESC);
CREATE INDEX bus_events_tags_idx ON bus_events USING gin (tags);
CREATE UNIQUE INDEX bus_events_idem_idx ON bus_events (source_bot, idempotency_key) WHERE idempotency_key IS NOT NULL AND source_bot IS NOT NULL;

CREATE TABLE routing_rules (
  id                  text PRIMARY KEY,
  name                text NOT NULL,
  enabled             boolean NOT NULL DEFAULT true,
  priority            integer NOT NULL DEFAULT 100,
  match               jsonb NOT NULL,
  target_kind         text NOT NULL CHECK (target_kind IN ('bot', 'board', 'brief_collector')),
  target_bot          text REFERENCES bot_sources(id),
  target_notify       text[] NOT NULL DEFAULT '{}',
  autonomy_tier       autonomy_tier NOT NULL DEFAULT 'prep_and_show',
  approval_policy     approval_policy,
  continue_matching   boolean NOT NULL DEFAULT false,
  max_chain_depth     smallint NOT NULL DEFAULT 3,
  notes               text,
  updated_by          person_id REFERENCES users(id),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CHECK (target_kind <> 'bot' OR target_bot IS NOT NULL)
);

INSERT INTO routing_rules (id, name, priority, match, target_kind, target_bot, target_notify, autonomy_tier, approval_policy, enabled, notes) VALUES
  ('route-sell-to-mark', 'Sell requests go to Mark', 10,
   '{"eventTypes":["purchase.sell_requested","todo.created","todo.tagged"],"anyTags":["sell","marketplace","facebook_marketplace"]}',
   'bot', 'mark', '{}', 'prep_and_show', 'either_admin', true, 'Mark drafts the listing; posting publicly requires a human yes.'),
  ('route-buy-to-mark', 'Buy/research requests go to Mark', 20,
   '{"eventTypes":["purchase.buy_requested","purchase.research_requested"]}',
   'bot', 'mark', '{}', 'prep_and_show', 'either_admin', true, NULL),
  ('route-mark-listing-status', 'Mark listing/sale status flows back to the board', 10,
   '{"eventTypes":["listing.*","purchase.status_updated"],"sourceBots":["mark"]}',
   'board', NULL, '{bruce,summer}', 'auto', NULL, true, NULL),
  ('route-health-appointment-needed', 'Healthcare flags needed appointment -> Call Bot (always ask)', 10,
   '{"eventTypes":["health.appointment_needed","appointment.needed"],"sourceBots":["healthcare"]}',
   'bot', 'call-bot', '{}', 'always_ask', 'either_admin', true, 'Human confirms the date and approves before Call Bot dials.'),
  ('route-appointment-booked', 'Booking confirmation flows back to the board', 10,
   '{"eventTypes":["appointment.booked","call.completed"],"sourceBots":["call-bot"]}',
   'board', NULL, '{bruce,summer}', 'auto', NULL, true, NULL),
  ('route-meals-to-meal-bot', 'Meal plan day due goes to Meal Bot', 30,
   '{"eventTypes":["meal.plan_day_due"]}',
   'bot', 'meal-bot', '{}', 'prep_and_show', NULL, true, NULL),
  ('route-homeschool-to-homeschool-bot', 'Homeschool prep requests go to Homeschool Bot', 30,
   '{"eventTypes":["homeschool.*"],"moduleSlots":["homeschool"]}',
   'bot', 'homeschool-bot', '{}', 'prep_and_show', NULL, true, NULL),
  ('route-trip-to-vacation-planner', 'Trip planning goes to Vacation Planner (future bot)', 30,
   '{"eventTypes":["trip.planning_started"]}',
   'bot', 'vacation-planner', '{}', 'prep_and_show', NULL, false, NULL),
  ('route-maintenance-to-maintenance-bot', 'Home maintenance to-dos go to Maintenance (future bot)', 30,
   '{"eventTypes":["todo.created","todo.tagged"],"anyTags":["maintenance"],"moduleSlots":["todos"]}',
   'bot', 'maintenance', '{}', 'prep_and_show', NULL, false, NULL),
  ('route-brief-standup', 'Specialist standups go to the Morning Brief collector', 5,
   '{"eventTypes":["brief.standup_submitted"]}',
   'brief_collector', NULL, '{}', 'auto', NULL, true, NULL),
  ('route-scratch-pad-promoted', 'Promoted Scratch Pad ideas go to the board for Bruce + Chief Bot review', 5,
   '{"eventTypes":["idea.promoted"],"sourceBots":["scratch-pad"]}',
   'board', NULL, '{bruce}', 'always_ask', 'bruce_only', true, 'Only after Bruce explicitly says "promote this".');

CREATE TABLE bot_dispatches (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id            uuid NOT NULL REFERENCES bus_events(id),
  correlation_id      uuid NOT NULL,
  routing_rule_id     text REFERENCES routing_rules(id),
  target_bot          text NOT NULL REFERENCES bot_sources(id),
  parent_dispatch_id  uuid REFERENCES bot_dispatches(id),
  chain_depth         smallint NOT NULL DEFAULT 0,
  autonomy_tier       autonomy_tier NOT NULL,
  approval_policy     approval_policy,
  status              dispatch_status NOT NULL DEFAULT 'queued',
  instruction         jsonb NOT NULL DEFAULT '{}'::jsonb,
  prepared_result     jsonb,
  result              jsonb,
  attempts            integer NOT NULL DEFAULT 0,
  last_error          text,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  dispatched_at       timestamptz,
  completed_at        timestamptz,
  approval_expires_at timestamptz
);
CREATE INDEX bot_dispatches_status_idx ON bot_dispatches (status, updated_at);
CREATE INDEX bot_dispatches_corr_idx ON bot_dispatches (correlation_id);
CREATE INDEX bot_dispatches_bot_idx ON bot_dispatches (target_bot, status);

CREATE TABLE dispatch_status_history (
  id            bigserial PRIMARY KEY,
  dispatch_id   uuid NOT NULL REFERENCES bot_dispatches(id) ON DELETE CASCADE,
  from_status   dispatch_status,
  to_status     dispatch_status NOT NULL,
  actor_kind    actor_kind NOT NULL,
  actor_person  person_id REFERENCES users(id),
  actor_bot     text REFERENCES bot_sources(id),
  note          text,
  at            timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE dispatch_approvals (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dispatch_id  uuid NOT NULL REFERENCES bot_dispatches(id) ON DELETE CASCADE,
  decided_by   person_id NOT NULL REFERENCES users(id),
  decision     text NOT NULL CHECK (decision IN ('approve', 'reject', 'request_changes')),
  note         text,
  decided_via  text NOT NULL DEFAULT 'android' CHECK (decided_via IN ('android', 'web', 'voice', 'slack')),
  decided_at   timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- Notifications: rules + delivery log
-- ---------------------------------------------------------------------
CREATE TABLE notification_rules (
  id               text PRIMARY KEY,
  name             text NOT NULL,
  enabled          boolean NOT NULL DEFAULT true,
  trigger_event    text NOT NULL,
  module_slot      module_slot_id REFERENCES module_slots(id),
  channel          notification_channel NOT NULL,
  recipients       text NOT NULL DEFAULT 'both' CHECK (recipients IN ('both', 'bruce', 'summer', 'actor_only', 'other_person')),
  title_template   text NOT NULL,
  body_template    text NOT NULL,
  deep_link        text,
  updated_by       person_id REFERENCES users(id),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE notification_deliveries (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  device_id        uuid REFERENCES devices(id) ON DELETE SET NULL,
  recipient        person_id NOT NULL REFERENCES users(id),
  channel          notification_channel NOT NULL,
  payload          jsonb NOT NULL,
  correlation_id   uuid,
  state            text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'held_quiet_hours', 'sent', 'failed', 'dropped', 'opened')),
  deliver_after    timestamptz,
  fcm_message_id   text,
  error            text,
  created_at       timestamptz NOT NULL DEFAULT now(),
  sent_at          timestamptz
);
CREATE INDEX notification_deliveries_pending_idx ON notification_deliveries (state, deliver_after);

-- ---------------------------------------------------------------------
-- Morning Meeting Brief
-- ---------------------------------------------------------------------
CREATE TABLE morning_brief_standups (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  brief_date    date NOT NULL,
  bot_id        text NOT NULL REFERENCES bot_sources(id),
  submission    jsonb NOT NULL,
  submitted_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (brief_date, bot_id)
);

CREATE TABLE morning_briefs (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  brief_date         date NOT NULL UNIQUE,
  status             brief_status NOT NULL DEFAULT 'collecting',
  sections           jsonb NOT NULL DEFAULT '[]'::jsonb,
  received_from      text[] NOT NULL DEFAULT '{}',
  missing_from       text[] NOT NULL DEFAULT '{}',
  short_text         text,
  voice_script       text,
  voice_audio_url    text,
  voice_status       text CHECK (voice_status IN ('pending', 'ready', 'failed')),
  assembled_at       timestamptz,
  published_at       timestamptz,
  acknowledged_by    person_id[] NOT NULL DEFAULT '{}'
);

-- ---------------------------------------------------------------------
-- Audit log (who updated what, from where)
-- ---------------------------------------------------------------------
CREATE TABLE audit_log (
  id             bigserial PRIMARY KEY,
  at             timestamptz NOT NULL DEFAULT now(),
  actor_kind     actor_kind NOT NULL,
  actor_person   person_id REFERENCES users(id),
  actor_bot      text REFERENCES bot_sources(id),
  actor_system   text,
  action         text NOT NULL CHECK (action IN ('create','update','complete','delete','restore','reorder','configure','approve','reject','dispatch','login','logout')),
  entity_type    text NOT NULL,
  entity_id      text NOT NULL,
  module_slot    module_slot_id REFERENCES module_slots(id),
  via            text NOT NULL,
  before_state   jsonb,
  after_state    jsonb,
  summary        text NOT NULL
);
CREATE INDEX audit_log_entity_idx ON audit_log (entity_type, entity_id, at DESC);
CREATE INDEX audit_log_actor_idx ON audit_log (actor_person, at DESC);

-- Audit log is append-only.
CREATE OR REPLACE FUNCTION audit_log_immutable() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'audit_log is append-only';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER audit_log_no_update_delete
  BEFORE UPDATE OR DELETE ON audit_log
  FOR EACH ROW EXECUTE FUNCTION audit_log_immutable();
