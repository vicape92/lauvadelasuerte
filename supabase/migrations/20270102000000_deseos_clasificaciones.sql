-- Cola asíncrona y clasificaciones estructuradas por deseo para Gemini Decision 2.
-- Reglas de privacidad y diseño:
-- 1. public.deseos permanece inmutable (sin GRANT UPDATE sobre ciphertext).
-- 2. Aquí NUNCA se guarda texto libre ni PII: solo IDs del catálogo cerrado.
-- 3. FK ON DELETE CASCADE garantiza retirada RGPD y purga automática a 30 días.

create table if not exists public.deseos_clasificaciones (
  withdrawal_hash text primary key
    references public.deseos (withdrawal_hash) on delete cascade,
  status text not null default 'pending'
    check (status in ('pending', 'processing', 'done', 'failed')),
  evaluator_version integer not null default 0 check (evaluator_version >= 0),
  attempts integer not null default 0 check (attempts >= 0),
  next_attempt_at timestamptz not null default now(),
  lease_expires_at timestamptz,
  classified_at timestamptz,
  last_error text check (last_error is null or length(last_error) <= 120),
  valid boolean,
  prefiltered boolean not null default false,
  primary_category text
    check (primary_category is null or primary_category ~ '^[a-z0-9_]{1,40}$'),
  secondary_categories text[] not null default '{}'
    check (cardinality(secondary_categories) <= 4),
  primary_concept text
    check (primary_concept is null or primary_concept ~ '^[a-z0-9_]{1,60}$'),
  secondary_concepts text[] not null default '{}'
    check (cardinality(secondary_concepts) <= 4),
  emotion text
    check (emotion is null or emotion ~ '^[a-z0-9_]{1,40}$'),
  recipient text
    check (recipient is null or recipient ~ '^[a-z0-9_]{1,40}$'),
  nature text
    check (nature is null or nature ~ '^[a-z0-9_]{1,40}$'),
  concrete boolean not null default false,
  gratitude boolean not null default false,
  resilience boolean not null default false,
  humor boolean not null default false,
  refined boolean not null default false,
  category_confidence real
    check (category_confidence is null or (category_confidence >= 0 and category_confidence <= 1)),
  concept_confidence real
    check (concept_confidence is null or (concept_confidence >= 0 and concept_confidence <= 1)),
  updated_at timestamptz not null default now()
);

create index if not exists deseos_clasificaciones_queue_idx
  on public.deseos_clasificaciones (next_attempt_at, withdrawal_hash)
  where status in ('pending', 'processing');

create index if not exists deseos_clasificaciones_done_idx
  on public.deseos_clasificaciones (evaluator_version, classified_at)
  where status = 'done';

alter table public.deseos_clasificaciones enable row level security;
alter table public.deseos_clasificaciones force row level security;
revoke all on public.deseos_clasificaciones from public, anon, authenticated, service_role;
grant select, insert, update, delete on public.deseos_clasificaciones to service_role;

-- Encolado automático y atómico en la misma transacción que INSERT INTO public.deseos.
create or replace function public.enqueue_deseo_clasificacion()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  insert into public.deseos_clasificaciones (withdrawal_hash)
  values (new.withdrawal_hash)
  on conflict (withdrawal_hash) do nothing;
  return new;
end;
$$;

drop trigger if exists trg_deseos_enqueue_classification on public.deseos;
create trigger trg_deseos_enqueue_classification
  after insert on public.deseos
  for each row
  execute function public.enqueue_deseo_clasificacion();

-- Backfill único e idempotente de los deseos vigentes que ya existían antes de la migración.
insert into public.deseos_clasificaciones (withdrawal_hash)
select d.withdrawal_hash
from public.deseos d
where d.created_at > now() - interval '719 hours'
on conflict (withdrawal_hash) do nothing;

-- Reclama de forma segura un micro-lote de deseos pendientes (o antiguos de versión anterior)
-- usando FOR UPDATE SKIP LOCKED para evitar solapes entre workers.
create or replace function public.claim_pending_deseos(
  p_limit integer default 20,
  p_lease_seconds integer default 120,
  p_evaluator_version integer default 3,
  p_max_attempts integer default 5
)
returns table (
  withdrawal_hash text,
  consent text,
  ciphertext text,
  attempts integer
)
language plpgsql
set search_path = public
as $$
declare
  safe_limit integer := greatest(1, least(coalesce(p_limit, 20), 100));
  safe_lease integer := greatest(15, least(coalesce(p_lease_seconds, 120), 900));
  safe_version integer := greatest(1, coalesce(p_evaluator_version, 3));
  safe_max_attempts integer := greatest(1, least(coalesce(p_max_attempts, 5), 20));
begin
  -- Cierra leases expirados que ya agotaron el máximo de intentos.
  update public.deseos_clasificaciones c
  set status = 'failed',
      lease_expires_at = null,
      last_error = coalesce(c.last_error, 'lease_exhausted'),
      updated_at = now()
  where c.status = 'processing'
    and coalesce(c.lease_expires_at, to_timestamp(0)) <= now()
    and c.attempts >= safe_max_attempts;

  return query
  with candidates as (
    select c.withdrawal_hash, d.consent, d.ciphertext,
           (c.status = 'done' and c.evaluator_version < safe_version) as is_regrade
    from public.deseos_clasificaciones c
    join public.deseos d on d.withdrawal_hash = c.withdrawal_hash
    where d.created_at > now() - interval '719 hours'
      and (
        (c.status = 'pending' and c.next_attempt_at <= now() and c.attempts < safe_max_attempts)
        or (c.status = 'processing' and coalesce(c.lease_expires_at, to_timestamp(0)) <= now() and c.attempts < safe_max_attempts)
        or (c.status = 'done' and c.evaluator_version < safe_version)
      )
    order by c.next_attempt_at asc, c.withdrawal_hash asc
    limit safe_limit
    for update of c skip locked
  ),
  claimed as (
    update public.deseos_clasificaciones c
    set status = 'processing',
        attempts = case when cand.is_regrade then 1 else c.attempts + 1 end,
        lease_expires_at = now() + make_interval(secs => safe_lease),
        updated_at = now()
    from candidates cand
    where c.withdrawal_hash = cand.withdrawal_hash
    returning c.withdrawal_hash, cand.consent, cand.ciphertext, c.attempts
  )
  select claimed.withdrawal_hash, claimed.consent, claimed.ciphertext, claimed.attempts
  from claimed;
end;
$$;

revoke all on function public.claim_pending_deseos(integer, integer, integer, integer)
  from public, anon, authenticated, service_role;
grant execute on function public.claim_pending_deseos(integer, integer, integer, integer)
  to service_role;

-- Agrega en una sola consulta SQL todos los contadores brutos de las clasificaciones
-- vigentes (sin texto libre) para materializar métricas live y alimentar a Gemini Helium.
create or replace function public.compute_deseos_aggregates(
  p_evaluator_version integer default 3,
  p_time_zone text default 'Europe/Madrid'
)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  safe_version integer := greatest(1, coalesce(p_evaluator_version, 3));
  safe_tz text := coalesce(nullif(p_time_zone, ''), 'Europe/Madrid');
  day_start timestamptz := (date_trunc('day', now() at time zone safe_tz) at time zone safe_tz);
  result jsonb;
begin
  with active_rows as (
    select c.*
    from public.deseos_clasificaciones c
    join public.deseos d on d.withdrawal_hash = c.withdrawal_hash
    where d.created_at > now() - interval '719 hours'
  ),
  done_rows as (
    select *
    from active_rows
    where status = 'done'
      and evaluator_version >= safe_version
  ),
  totals as (
    select
      count(*)::int as total_processed,
      count(*) filter (where valid is true)::int as valid_wishes,
      count(*) filter (where valid is not true)::int as discarded_wishes,
      count(*) filter (where valid is true and refined is true)::int as refined_wishes,
      coalesce(sum(category_confidence::double precision) filter (where valid is true), 0) as cat_confidence_sum,
      coalesce(sum(concept_confidence::double precision) filter (where valid is true), 0) as concept_confidence_sum,
      count(*) filter (where valid is true and concrete is true)::int as concrete_count,
      count(*) filter (where valid is true and gratitude is true)::int as gratitude_count,
      count(*) filter (where valid is true and resilience is true)::int as resilience_count,
      count(*) filter (where valid is true and humor is true)::int as humor_count,
      count(*) filter (where classified_at >= day_start)::int as classified_today
    from done_rows
  ),
  queue_counts as (
    select
      count(*) filter (where status = 'pending' or (status = 'done' and evaluator_version < safe_version))::int as pending_count,
      count(*) filter (where status = 'processing')::int as processing_count,
      count(*) filter (where status = 'failed')::int as failed_count
    from active_rows
  ),
  primary_cats as (
    select coalesce(jsonb_object_agg(primary_category, cnt), '{}'::jsonb) as obj
    from (
      select primary_category, count(*)::int as cnt
      from done_rows
      where valid is true and primary_category is not null
      group by primary_category
    ) s
  ),
  presence_cats as (
    select coalesce(jsonb_object_agg(cat, cnt), '{}'::jsonb) as obj
    from (
      select u.cat, count(*)::int as cnt
      from done_rows b
      cross join lateral (
        select distinct x as cat
        from unnest(array_remove(array_append(b.secondary_categories, b.primary_category), null)) as x
      ) u
      where b.valid is true
      group by u.cat
    ) s
  ),
  concepts as (
    select coalesce(jsonb_object_agg(concept, cnt), '{}'::jsonb) as obj
    from (
      select u.concept, count(*)::int as cnt
      from done_rows b
      cross join lateral (
        select distinct x as concept
        from unnest(array_remove(array_append(b.secondary_concepts, b.primary_concept), null)) as x
      ) u
      where b.valid is true
      group by u.concept
    ) s
  ),
  emotions as (
    select coalesce(jsonb_object_agg(emotion, cnt), '{}'::jsonb) as obj
    from (
      select emotion, count(*)::int as cnt
      from done_rows
      where valid is true and emotion is not null
      group by emotion
    ) s
  ),
  recipients as (
    select coalesce(jsonb_object_agg(recipient, cnt), '{}'::jsonb) as obj
    from (
      select recipient, count(*)::int as cnt
      from done_rows
      where valid is true and recipient is not null
      group by recipient
    ) s
  ),
  natures as (
    select coalesce(jsonb_object_agg(nature, cnt), '{}'::jsonb) as obj
    from (
      select nature, count(*)::int as cnt
      from done_rows
      where valid is true and nature is not null
      group by nature
    ) s
  )
  select jsonb_build_object(
    'totalProcessed', t.total_processed,
    'validWishes', t.valid_wishes,
    'discardedWishes', t.discarded_wishes,
    'refinedWishes', t.refined_wishes,
    'catConfidenceSum', t.cat_confidence_sum,
    'conceptConfidenceSum', t.concept_confidence_sum,
    'concreteCount', t.concrete_count,
    'gratitudeCount', t.gratitude_count,
    'resilienceCount', t.resilience_count,
    'humorCount', t.humor_count,
    'primaryCategoryCounts', pc.obj,
    'presenceCategoryCounts', prc.obj,
    'conceptCounts', cc.obj,
    'emotionCounts', ec.obj,
    'recipientCounts', rc.obj,
    'natureCounts', nc.obj,
    'classifiedToday', t.classified_today,
    'pendingCount', q.pending_count,
    'processingCount', q.processing_count,
    'failedCount', q.failed_count
  )
  into result
  from totals t
  cross join queue_counts q
  cross join primary_cats pc
  cross join presence_cats prc
  cross join concepts cc
  cross join emotions ec
  cross join recipients rc
  cross join natures nc;

  return result;
end;
$$;

revoke all on function public.compute_deseos_aggregates(integer, text)
  from public, anon, authenticated, service_role;
grant execute on function public.compute_deseos_aggregates(integer, text)
  to service_role;
