-- Instantáneas diarias agregadas del análisis de deseos 2027.
-- Almacena únicamente métricas agregadas anónimas (k-anonymity) y resumen editorial;
-- nunca contiene mensajes individuales ni datos personales.

create table public.deseos_metricas (
  snapshot_date date primary key,
  generated_at timestamptz not null default now(),
  status text not null check (status in ('published', 'collecting')),
  total_processed integer not null default 0 check (total_processed >= 0),
  valid_wishes integer not null default 0 check (valid_wishes >= 0),
  sampled boolean not null default false,
  decision_model text not null check (length(decision_model) between 1 and 80),
  editorial_model text not null check (length(editorial_model) between 1 and 80),
  payload jsonb not null check (jsonb_typeof(payload) = 'object' and pg_column_size(payload) <= 65536)
);

create index deseos_metricas_status_date_idx
  on public.deseos_metricas (status, snapshot_date desc);

alter table public.deseos_metricas enable row level security;
alter table public.deseos_metricas force row level security;
revoke all on public.deseos_metricas from public, anon, authenticated, service_role;
grant select, insert, update on public.deseos_metricas to service_role;
