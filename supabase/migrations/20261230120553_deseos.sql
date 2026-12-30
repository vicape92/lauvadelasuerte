create table public.deseos (
  withdrawal_hash text primary key check (withdrawal_hash ~ '^[0-9a-f]{64}$'),
  consent text not null check (consent = 'ranking-es-v1'),
  created_at timestamptz not null default now(),
  ciphertext text not null check (length(ciphertext) between 40 and 2172)
);
create index deseos_created_at_idx on public.deseos (created_at);
alter table public.deseos enable row level security;
revoke all on public.deseos from public, anon, authenticated, service_role;
grant select, insert, delete on public.deseos to service_role;
