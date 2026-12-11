-- =====================================================================
-- 1) Aviso por WhatsApp a la dueña cuando un cliente agenda una cita
--    (CallMeBot, gratuito). El número y la llave se guardan en una tabla
--    que nadie puede leer desde la app; solo la dueña la cambia por RPC.
-- 2) Citas duplicadas: un cliente no puede tener dos citas abiertas que
--    se crucen, ni crear más de 3 citas por hora (doble toque, bots).
-- Idempotente.
-- =====================================================================

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_net with schema extensions;
  end if;
end;
$$;

create table if not exists public.salon_alerts (
  id smallint primary key default 1 check (id = 1),
  whatsapp_phone text not null default '+573106134407',
  callmebot_apikey text,
  enabled boolean not null default false,
  updated_at timestamptz not null default now()
);
insert into public.salon_alerts (id) values (1) on conflict (id) do nothing;
alter table public.salon_alerts enable row level security;
-- Sin políticas: ni clientes ni equipo leen la llave por la API.
revoke all on public.salon_alerts from anon, authenticated;

create or replace function public.get_whatsapp_alerts()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  r public.salon_alerts;
begin
  if not public.is_salon_manager() then raise exception 'Solo la dueña puede ver esto'; end if;
  select * into r from public.salon_alerts where id = 1;
  return jsonb_build_object('phone', r.whatsapp_phone, 'enabled', r.enabled,
    'has_key', r.callmebot_apikey is not null and r.callmebot_apikey <> '');
end;
$$;
revoke all on function public.get_whatsapp_alerts() from public, anon;
grant execute on function public.get_whatsapp_alerts() to authenticated;

create or replace function public.set_whatsapp_alerts(p_phone text, p_apikey text default null, p_enabled boolean default true)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  digits text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  clean_phone text;
begin
  clean_phone := '+' || case when length(digits) = 10 then '57' || digits else digits end;
  if not public.is_salon_manager() then raise exception 'Solo la dueña puede cambiar esto'; end if;
  if clean_phone !~ '^\+57\d{10}$' then raise exception 'Escribe el celular con 10 dígitos, por ejemplo 3106134407'; end if;
  update public.salon_alerts
  set whatsapp_phone = clean_phone,
      callmebot_apikey = coalesce(nullif(trim(p_apikey), ''), callmebot_apikey),
      enabled = coalesce(p_enabled, true),
      updated_at = now()
  where id = 1;
  return public.get_whatsapp_alerts();
end;
$$;
revoke all on function public.set_whatsapp_alerts(text, text, boolean) from public, anon;
grant execute on function public.set_whatsapp_alerts(text, text, boolean) to authenticated;

-- Envía el mensaje (en segundo plano, con pg_net). Sin llave o sin pg_net, no hace nada.
create or replace function public.send_salon_whatsapp(p_text text, p_force boolean default false)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.salon_alerts;
begin
  select * into r from public.salon_alerts where id = 1;
  if (not r.enabled and not p_force) or coalesce(r.callmebot_apikey, '') = '' then return false; end if;
  if to_regprocedure('net.http_get(text,jsonb,jsonb,integer)') is null then return false; end if;
  execute 'select net.http_get($1)'
  using 'https://api.callmebot.com/whatsapp.php?phone=' || replace(r.whatsapp_phone, '+', '%2B')
    || '&apikey=' || r.callmebot_apikey
    || '&text=' || replace(replace(replace(replace(replace(replace(p_text, '%', '%25'), ' ', '+'), '&', '%26'), '#', '%23'), chr(10), '%0A'), '?', '%3F');
  return true;
exception when others then
  return false; -- un aviso fallido nunca debe impedir agendar la cita
end;
$$;
revoke all on function public.send_salon_whatsapp(text, boolean) from public, anon, authenticated;

create or replace function public.test_whatsapp_alert()
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_salon_manager() then raise exception 'Solo la dueña puede probar los avisos'; end if;
  return public.send_salon_whatsapp('Hair Style: prueba de avisos. Así te llegarán las citas nuevas.', true);
end;
$$;
revoke all on function public.test_whatsapp_alert() from public, anon;
grant execute on function public.test_whatsapp_alert() to authenticated;

-- Al agendar: corre después de la confirmación automática (orden alfabético).
create or replace function public.whatsapp_new_appointment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  a public.appointments;
  staff_name text;
  customer_phone text;
begin
  -- Solo las que pide un cliente desde su celular (no las que agenda el salón).
  if new.appointment_type <> 'Reserva'
     or not exists (select 1 from public.profiles where id = auth.uid() and role = 'client') then
    return null;
  end if;
  select * into a from public.appointments where id = new.id;
  select name into staff_name from public.staff where id = a.staff_id;
  select phone into customer_phone from public.customers where id = a.customer_id;
  perform public.send_salon_whatsapp(
    'Hair Style - Nueva cita' || chr(10)
    || coalesce(a.client_name, 'Cliente') || ' - ' || a.service_type || chr(10)
    || public.format_appointment_when(a.appointment_date)
    || coalesce(' con ' || staff_name, '') || chr(10)
    || case when a.status = 'Confirmada' then 'Se confirmó sola (cliente cumplido).'
            else 'Por confirmar: entra a la app.' end
    || coalesce(chr(10) || 'Cel: ' || customer_phone, ''));
  return null;
end;
$$;
drop trigger if exists zzz_whatsapp_new_appointment on public.appointments;
create trigger zzz_whatsapp_new_appointment
  after insert on public.appointments
  for each row execute function public.whatsapp_new_appointment();

-- ----------------------------------------------- Citas duplicadas del cliente
create or replace function public.prevent_duplicate_customer_appointment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.customer_id is null or new.appointment_type <> 'Reserva' then return new; end if;
  if exists (
    select 1 from public.appointments x
    where x.customer_id = new.customer_id
      and x.id <> new.id
      and x.status in ('Pendiente', 'Confirmada', 'En espera', 'En atención')
      and tstzrange(x.appointment_date, x.appointment_date + make_interval(mins => coalesce(x.duration_minutes, 45)))
       && tstzrange(new.appointment_date, new.appointment_date + make_interval(mins => coalesce(new.duration_minutes, 45)))
  ) then
    raise exception 'Ya tienes una cita a esa hora. Mírala en «Citas».';
  end if;
  if exists (select 1 from public.profiles where id = auth.uid() and role = 'client') and (
    select count(*) from public.appointments x
    where x.customer_id = new.customer_id and x.created_at > now() - interval '1 hour'
      and x.appointment_date > now()
  ) >= 3 then
    raise exception 'Ya pediste varias citas en la última hora. Si necesitas otra, escríbele al salón.';
  end if;
  return new;
end;
$$;
drop trigger if exists trg_prevent_duplicate_customer_appointment on public.appointments;
create trigger trg_prevent_duplicate_customer_appointment
  before insert on public.appointments
  for each row execute function public.prevent_duplicate_customer_appointment();
