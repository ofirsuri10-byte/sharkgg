alter table session_keys
  add column expires_at timestamptz not null default (now() + interval '30 days');

create index session_keys_expires_at_idx on session_keys (expires_at);
