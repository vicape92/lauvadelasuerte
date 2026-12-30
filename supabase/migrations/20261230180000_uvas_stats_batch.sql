-- Incremento por lotes del contador global de uvas creadas para absorber picos
-- de alta concurrencia (5.000+ usuarios simultáneos) reduciendo contención en la fila id=1.

create or replace function public.increment_uvas_count_by(p_delta integer)
returns bigint
language plpgsql
set search_path = public
as $$
declare
  next_total bigint;
begin
  if p_delta is null or p_delta < 1 or p_delta > 10000 then
    raise exception 'Delta inválido: %', p_delta;
  end if;

  update public.uvas_stats
    set total = total + p_delta,
        updated_at = now()
    where id = 1
    returning total into next_total;

  if next_total is null then
    insert into public.uvas_stats (id, total, updated_at)
    values (1, p_delta, now())
    on conflict (id) do update
      set total = public.uvas_stats.total + p_delta,
          updated_at = now()
    returning total into next_total;
  end if;

  return next_total;
end;
$$;

revoke all on function public.increment_uvas_count_by(integer) from public, anon, authenticated, service_role;
grant execute on function public.increment_uvas_count_by(integer) to service_role;
