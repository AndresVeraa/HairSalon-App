-- =====================================================================
-- Avisos al instante: publica avisos y citas en Supabase Realtime para que
-- la campanita y la agenda se actualicen apenas cambian (sin esperar el
-- siguiente ciclo de actualización). Realtime respeta las políticas RLS.
-- Idempotente.
-- =====================================================================
do $$
declare
  t text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    return;
  end if;
  foreach t in array array['notifications', 'appointments'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end;
$$;
