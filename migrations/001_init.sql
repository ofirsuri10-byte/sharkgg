create table players (
  id bigint generated always as identity primary key,
  stage text not null,
  identity_sub text,
  display_name text not null,
  balance bigint not null default 4866000,
  bonus_balance bigint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint players_balance_nonneg check (balance >= 0),
  constraint players_bonus_nonneg check (bonus_balance >= 0),
  constraint players_stage_known check (stage in ('production', 'preview', 'local'))
);

create unique index players_identity_stage_uidx
  on players (identity_sub, stage)
  where identity_sub is not null;

create table session_keys (
  key_hash text primary key,
  player_id bigint not null references players (id) on delete cascade,
  created_at timestamptz not null default now()
);

create index session_keys_player_id_idx on session_keys (player_id);

create table hand_histories (
  id bigint generated always as identity primary key,
  stage text not null,
  table_id text not null,
  played_at timestamptz not null default now(),
  board jsonb not null,
  pot bigint not null,
  rake bigint not null,
  summary jsonb not null,
  constraint hand_histories_money_nonneg check (pot >= 0 and rake >= 0)
);

create index hand_histories_table_played_idx
  on hand_histories (stage, table_id, played_at desc);

create table table_seats (
  stage text not null,
  table_id text not null,
  seat integer not null,
  player_id bigint not null references players (id) on delete cascade,
  stack bigint not null,
  sitting_out boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (stage, table_id, seat),
  constraint table_seats_stack_nonneg check (stack >= 0),
  constraint table_seats_seat_nonneg check (seat >= 0)
);

create unique index table_seats_player_table_uidx
  on table_seats (stage, table_id, player_id);

create index table_seats_player_id_idx on table_seats (player_id);
