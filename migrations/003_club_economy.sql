-- Money unit: integer cents. 500 cents is 5.00 chips. Table blinds in SharkGG are already cents.

create table if not exists clubs (
  id bigint generated always as identity primary key,
  stage text not null,
  display_id text not null,
  name text not null,
  owner_player_id bigint not null references players (id),
  level integer not null default 1,
  auto_accept boolean not null default true,
  bad_beat_cents bigint not null default 0,
  bad_beat_on boolean not null default true,
  notice text not null default '',
  created_at timestamptz not null default now(),
  unique (stage, display_id)
);

create table if not exists club_levels (
  level integer primary key,
  name text not null,
  max_members integer not null,
  monthly_price_cents bigint not null
);

insert into club_levels (level, name, max_members, monthly_price_cents) values
  (0, 'Free', 100, 0),
  (1, 'Level 1', 250, 0),
  (2, 'Level 2', 500, 0),
  (3, 'Level 3', 1000, 0),
  (4, 'Level 4', 2500, 0),
  (5, 'Level 5', 5000, 0),
  (6, 'Level 6', 10000, 0),
  (7, 'Level 7', 20000, 0),
  (8, 'Level 8', 35000, 0),
  (9, 'Level 9', 50000, 0)
on conflict (level) do nothing;

create table if not exists club_members (
  id bigint generated always as identity primary key,
  club_id bigint not null references clubs (id),
  player_id bigint not null references players (id),
  role text not null,
  chips_cents bigint not null default 0,
  credit_cents bigint,
  revenue_share integer not null default 0,
  referrer_member_id bigint references club_members (id),
  permissions jsonb not null default '{}',
  joined_at timestamptz not null default now(),
  unique (club_id, player_id),
  constraint club_members_chips_nonneg check (chips_cents >= 0),
  constraint club_members_credit_nonneg check (credit_cents is null or credit_cents >= 0),
  constraint club_members_role check (role in ('owner', 'manager', 'super', 'agent', 'player'))
);

create table if not exists tx_ledger (
  id bigint generated always as identity primary key,
  club_id bigint not null references clubs (id),
  player_id bigint not null references players (id),
  amount_cents bigint not null,
  kind text not null,
  memo text not null default '',
  actor_id bigint,
  created_at timestamptz not null default now()
);

create table if not exists chip_requests (
  id bigint generated always as identity primary key,
  club_id bigint not null references clubs (id),
  player_id bigint not null references players (id),
  amount_cents bigint not null,
  status text not null default 'open',
  resolved_by bigint,
  created_at timestamptz not null default now(),
  constraint chip_requests_status check (status in ('open', 'approved', 'rejected'))
);

create table if not exists trade_records (
  id bigint generated always as identity primary key,
  club_id bigint not null references clubs (id),
  actor_id bigint not null,
  target_id bigint not null,
  kind text not null,
  amount_cents bigint not null,
  created_at timestamptz not null default now()
);

create table if not exists commission_ledger (
  id bigint generated always as identity primary key,
  club_id bigint not null references clubs (id),
  player_id bigint not null,
  table_id text not null,
  hand_number integer not null,
  amount_cents bigint not null,
  created_at timestamptz not null default now()
);

create table if not exists rake_ledger (
  id bigint generated always as identity primary key,
  club_id bigint not null references clubs (id),
  table_id text not null,
  hand_number integer not null,
  rake_cents bigint not null,
  created_at timestamptz not null default now(),
  unique (table_id, hand_number)
);

create table if not exists table_seat_stakes (
  table_id text not null,
  club_id bigint not null references clubs (id),
  player_id bigint not null references players (id),
  stack_cents bigint not null,
  boot_id text not null,
  primary key (table_id, player_id)
);

create table if not exists hand_players (
  id bigint generated always as identity primary key,
  stage text not null,
  table_id text not null,
  hand_number integer not null,
  player_id bigint not null,
  vpip boolean not null default false,
  pfr boolean not null default false,
  saw_flop boolean not null default false,
  won_showdown boolean not null default false
);

create table if not exists security_alerts (
  id bigint generated always as identity primary key,
  stage text not null,
  kind text not null,
  detail text not null,
  created_at timestamptz not null default now()
);

create table if not exists inbox_messages (
  id bigint generated always as identity primary key,
  club_id bigint not null references clubs (id),
  player_id bigint not null,
  body text not null,
  created_at timestamptz not null default now()
);
