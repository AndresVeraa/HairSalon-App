-- =====================================================================
-- Avisos de citas nuevas por Telegram (gratis, sin límites de usuarios).
-- Reemplaza a CallMeBot como canal principal; el disparador de citas no
-- cambia: sigue llamando a send_salon_whatsapp(), que ahora envía por
-- Telegram cuando el bot está conectado.
--
-- Pasos de la dueña (desde Ajustes):
--   1) Crea su bot con @BotFather y pega el token.
--   2) Abre su bot en Telegram y toca «Iniciar».
--   3) Toca «Conectar»: el sistema lee ese «Iniciar» y guarda el chat.
-- El token nunca sale de la base de datos. Idempotente.
-- =====================================================================

alter table public.salon_alerts
  add column if not exists telegram_token text,
  add column if not exists telegram_chat_id text,
  add column if not exists telegram_chat_name text,
  add column if not exists telegram_link_request bigint;

create or replace function public.get_salon_alerts()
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
  return jsonb_build_object(
    'enabled', r.enabled,
    'has_token', coalesce(r.telegram_token, '') <> '',
    'linked', coalesce(r.telegram_chat_id, '') <> '',
    'chat_name', r.telegram_chat_name);
end;
$$;
revoke all on function public.get_salon_alerts() from public, anon;
grant execute on function public.get_salon_alerts() to authenticated;

-- Guarda el token del bot. Un token nuevo obliga a volver a conectar.
create or replace function public.set_telegram_token(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  clean text := regexp_replace(coalesce(p_token, ''), '\s', '', 'g');
begin
  if not public.is_salon_manager() then raise exception 'Solo la dueña puede cambiar esto'; end if;
  if clean !~ '^\d{6,12}:[A-Za-z0-9_-]{30,}$' then
    raise exception 'Ese no parece un token de bot. Cópialo completo del mensaje de @BotFather (números, dos puntos y letras).';
  end if;
  update public.salon_alerts
  set telegram_token = clean,
      telegram_chat_id = case when telegram_token is distinct from clean then null else telegram_chat_id end,
      telegram_chat_name = case when telegram_token is distinct from clean then null else telegram_chat_name end,
      telegram_link_request = null,
      updated_at = now()
  where id = 1;
  return public.get_salon_alerts();
end;
$$;
revoke all on function public.set_telegram_token(text) from public, anon;
grant execute on function public.set_telegram_token(text) to authenticated;

-- Paso 1 de «Conectar»: pide a Telegram los últimos mensajes del bot.
-- pg_net envía la petición al terminar esta llamada; la respuesta se lee en el paso 2.
create or replace function public.telegram_link_start()
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.salon_alerts;
  req bigint;
begin
  if not public.is_salon_manager() then raise exception 'Solo la dueña puede conectar los avisos'; end if;
  select * into r from public.salon_alerts where id = 1;
  if coalesce(r.telegram_token, '') = '' then raise exception 'Primero pega el token del bot y toca «Guardar token».'; end if;
  if to_regprocedure('net.http_get(text,jsonb,jsonb,integer)') is null then
    raise exception 'El servidor no tiene activado el envío de avisos (pg_net).';
  end if;
  execute 'select net.http_get($1)' into req
  using 'https://api.telegram.org/bot' || r.telegram_token || '/getUpdates?limit=20&allowed_updates=%5B%22message%22%5D';
  update public.salon_alerts set telegram_link_request = req where id = 1;
  return true;
end;
$$;
revoke all on function public.telegram_link_start() from public, anon;
grant execute on function public.telegram_link_start() to authenticated;

-- Paso 2 de «Conectar»: lee la respuesta y guarda el chat de quien tocó «Iniciar».
-- Devuelve status: waiting | linked | no_message | bad_token | error
create or replace function public.telegram_link_finish()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.salon_alerts;
  resp record;
  body jsonb;
  last_msg jsonb;
begin
  if not public.is_salon_manager() then raise exception 'Solo la dueña puede conectar los avisos'; end if;
  select * into r from public.salon_alerts where id = 1;
  if r.telegram_link_request is null then return jsonb_build_object('status', 'error'); end if;

  execute 'select status_code, content, timed_out, error_msg from net._http_response where id = $1'
  into resp using r.telegram_link_request;
  if resp is null then return jsonb_build_object('status', 'waiting'); end if;
  if resp.status_code in (401, 404) then return jsonb_build_object('status', 'bad_token'); end if;
  if resp.status_code is distinct from 200 then return jsonb_build_object('status', 'error'); end if;

  begin
    body := resp.content::jsonb;
  exception when others then
    return jsonb_build_object('status', 'error');
  end;

  select m into last_msg
  from jsonb_array_elements(coalesce(body->'result', '[]'::jsonb)) as u(x),
       lateral (select x->'message' as m) s
  where m is not null and m->'chat'->>'type' = 'private'
  order by (x->>'update_id')::bigint desc
  limit 1;
  if last_msg is null then return jsonb_build_object('status', 'no_message'); end if;

  update public.salon_alerts
  set telegram_chat_id = last_msg->'chat'->>'id',
      telegram_chat_name = nullif(trim(coalesce(last_msg->'chat'->>'first_name', '') || ' ' || coalesce(last_msg->'chat'->>'last_name', '')), ''),
      telegram_link_request = null,
      enabled = true,
      updated_at = now()
  where id = 1;
  return jsonb_build_object('status', 'linked', 'chat_name',
    (select telegram_chat_name from public.salon_alerts where id = 1));
end;
$$;
revoke all on function public.telegram_link_finish() from public, anon;
grant execute on function public.telegram_link_finish() to authenticated;

create or replace function public.set_salon_alerts_enabled(p_enabled boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_salon_manager() then raise exception 'Solo la dueña puede cambiar esto'; end if;
  update public.salon_alerts set enabled = coalesce(p_enabled, false), updated_at = now() where id = 1;
  return public.get_salon_alerts();
end;
$$;
revoke all on function public.set_salon_alerts_enabled(boolean) from public, anon;
grant execute on function public.set_salon_alerts_enabled(boolean) to authenticated;

-- Envío del aviso. Telegram si está conectado; si no, CallMeBot (si quedó una llave).
-- Nunca lanza error: un aviso fallido no debe impedir agendar la cita.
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
  if not r.enabled and not p_force then return false; end if;

  if coalesce(r.telegram_token, '') <> '' and coalesce(r.telegram_chat_id, '') <> '' then
    if to_regprocedure('net.http_post(text,jsonb,jsonb,jsonb,integer)') is null then return false; end if;
    execute 'select net.http_post(url := $1, body := $2)'
    using 'https://api.telegram.org/bot' || r.telegram_token || '/sendMessage',
          jsonb_build_object('chat_id', r.telegram_chat_id, 'text', p_text, 'disable_web_page_preview', true);
    return true;
  end if;

  if coalesce(r.callmebot_apikey, '') <> '' and to_regprocedure('net.http_get(text,jsonb,jsonb,integer)') is not null then
    execute 'select net.http_get($1)'
    using 'https://api.callmebot.com/whatsapp.php?phone=' || replace(r.whatsapp_phone, '+', '%2B')
      || '&apikey=' || r.callmebot_apikey
      || '&text=' || replace(replace(replace(replace(replace(replace(p_text, '%', '%25'), ' ', '+'), '&', '%26'), '#', '%23'), chr(10), '%0A'), '?', '%3F');
    return true;
  end if;
  return false;
exception when others then
  return false;
end;
$$;
revoke all on function public.send_salon_whatsapp(text, boolean) from public, anon, authenticated;

-- Mensaje de cita nueva, con iconos para leerlo de un vistazo.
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
  if new.appointment_type <> 'Reserva'
     or not exists (select 1 from public.profiles where id = auth.uid() and role = 'client') then
    return null;
  end if;
  select * into a from public.appointments where id = new.id;
  select name into staff_name from public.staff where id = a.staff_id;
  select phone into customer_phone from public.customers where id = a.customer_id;
  perform public.send_salon_whatsapp(
    '💈 Nueva cita - Hair Style' || chr(10)
    || '👤 ' || coalesce(a.client_name, 'Cliente') || chr(10)
    || '✂️ ' || a.service_type || coalesce(' con ' || staff_name, '') || chr(10)
    || '🕐 ' || public.format_appointment_when(a.appointment_date) || chr(10)
    || case when a.status = 'Confirmada' then '✅ Se confirmó sola (cliente cumplido).'
            else '⏳ Por confirmar: entra a la app.' end
    || coalesce(chr(10) || '📱 ' || customer_phone, ''));
  return null;
end;
$$;
