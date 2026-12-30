-- Contador global anónimo de uvas creadas.
-- Almacena únicamente un entero agregado sin mensajes, IP ni datos personales.

create table public.uvas_stats (
  id smallint primary key default 1 check (id = 1),
  total bigint not null default 0 check (total >= 0),
  updated_at timestamptz not null default now()
);

insert into public.uvas_stats (id, total)
values (1, 0)
on conflict (id) do nothing;

alter table public.uvas_stats enable row level security;
alter table public.uvas_stats force row level security;
revoke all on public.uvas_stats from public, anon, authenticated, service_role;
grant select, insert, update on public.uvas_stats to service_role;

create or replace function public.increment_uvas_count()
returns bigint
language plpgsql
set search_path = public
as $$
declare
  next_total bigint;
begin
  update public.uvas_stats
    set total = total + 1,
        updated_at = now()
    where id = 1
    returning total into next_total;

  if next_total is null then
    insert into public.uvas_stats (id, total, updated_at)
    values (1, 1, now())
    on conflict (id) do update
      set total = public.uvas_stats.total + 1,
          updated_at = now()
    returning total into next_total;
  end if;

  return next_total;
end;
$$;

revoke all on function public.increment_uvas_count() from public, anon, authenticated, service_role;
grant execute on function public.increment_uvas_count() to service_role;
