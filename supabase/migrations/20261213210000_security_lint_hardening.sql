-- =====================================================================
-- Ajustes del Security Advisor de Supabase:
-- 1) Las funciones de disparadores (triggers) no deben poder llamarse
--    como RPC: se quita el permiso EXECUTE a public/anon/authenticated.
--    Los disparadores siguen funcionando (Postgres no revisa ese permiso
--    al dispararse).
-- 2) service_duration_minutes y service_points: solo usuarios con sesión.
-- 3) search_path fijo en las funciones que no lo tenían.
-- create_enrollment_invitation sigue abierta a anon: la usa el registro
-- antes de iniciar sesión (tiene límite de invitaciones por hora).
-- Idempotente.
-- =====================================================================
do $$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as sig
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.prorettype = 'trigger'::regtype
      and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
  end loop;
end $$;

revoke execute on function public.service_duration_minutes(character varying) from public, anon;
grant execute on function public.service_duration_minutes(character varying) to authenticated;
revoke execute on function public.service_points(character varying) from public, anon;
grant execute on function public.service_points(character varying) to authenticated;

alter function public.format_appointment_when(timestamp with time zone) set search_path = public;
alter function public.normalize_customer_contact() set search_path = public;
alter function public.check_phone(text) set search_path = public;
alter function public.check_alias(text) set search_path = public;
alter function public.business_day(timestamp with time zone) set search_path = public;
