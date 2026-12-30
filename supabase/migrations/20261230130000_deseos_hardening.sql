-- Endurecimiento adicional a nivel de esquema en PostgreSQL / Supabase.
-- 1. Restringe ciphertext a Base64 válido con longitud múltiplo de 4.
-- 2. Impide fechas futuras que eludirían la purga automática de 30 días.
-- 3. Fuerza RLS también para el propietario de la tabla (service_role conserva BYPASSRLS).

alter table public.deseos
  add constraint deseos_ciphertext_base64_chk
    check (ciphertext ~ '^[A-Za-z0-9+/]+=*$' and length(ciphertext) % 4 = 0),
  add constraint deseos_created_at_not_future_chk
    check (created_at <= now() + interval '5 minutes');

alter table public.deseos force row level security;
