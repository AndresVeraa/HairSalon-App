-- Avisos por Telegram: token privado, conexión del chat y envío al agendar.
-- Usa un "net" simulado (pg_net no existe en la base local).
begin;
create schema if not exists net;
create table net.sent (id bigserial primary key, url text, body jsonb);
create table net._http_response (id bigint, status_code int, content text, timed_out boolean, error_msg text);
create function net.http_get(url text, params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 5000)
returns bigint language sql as $$ insert into net.sent (url) values (url) returning id $$;
create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 5000)
returns bigint language sql as $$ insert into net.sent (url, body) values (url, body) returning id $$;
grant usage on schema net to authenticated;

create or replace function pg_temp.as_user(p_uid uuid) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', p_uid::text, true); execute 'set local role authenticated'; end; $$;
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000017a1','duena17@salon.co'),
  ('00000000-0000-0000-0000-0000000017c1','cliente17@correo.co');
insert into public.staff (id, name, role, commission_percentage, is_owner, active) values
  ('17171717-0000-0000-0000-0000000000b1','Duena17','Barbería',100,true,true);
insert into public.customers (id, name, email, qr_nfc_token, phone) values
  ('17171717-0000-0000-0000-0000000000c1','Cliente17','cliente17@correo.co','qr_17_1','3001234567');
insert into public.profiles (id, role, customer_id, staff_id) values
  ('00000000-0000-0000-0000-0000000017a1','admin',null,'17171717-0000-0000-0000-0000000000b1'),
  ('00000000-0000-0000-0000-0000000017c1','client','17171717-0000-0000-0000-0000000000c1',null);
update public.salon_alerts set enabled = false, callmebot_apikey = null, telegram_token = null, telegram_chat_id = null where id = 1;

select pg_temp.as_user('00000000-0000-0000-0000-0000000017a1');
do $$ declare r jsonb; begin
  begin perform public.set_telegram_token('hola'); raise exception 'FALLO';
  exception when others then assert sqlerrm like 'Ese no parece un token%', sqlerrm; end;
  r := public.set_telegram_token(' 123456789:AAH-token_de_prueba_largo_0123456789abc ');
  assert (r->>'has_token')::boolean and not (r->>'linked')::boolean, r::text;
  assert r::text not like '%AAH-token%', 'no expone el token';
  assert public.telegram_link_start();
  assert public.telegram_link_finish()->>'status' = 'waiting', 'sin respuesta aún';
end $$;
reset role;

-- Telegram responde con el «Iniciar» de Luz Marina.
insert into net._http_response (id, status_code, content)
select telegram_link_request, 200,
  '{"ok":true,"result":[{"update_id":5,"message":{"chat":{"id":987654,"type":"private","first_name":"Luz","last_name":"Marina"},"text":"/start"}}]}'
from public.salon_alerts where id = 1;
do $$ begin
  assert (select url from net.sent order by id desc limit 1) like 'https://api.telegram.org/bot123456789:%/getUpdates%';
end $$;

select pg_temp.as_user('00000000-0000-0000-0000-0000000017a1');
do $$ declare r jsonb; begin
  r := public.telegram_link_finish();
  assert r->>'status' = 'linked' and r->>'chat_name' = 'Luz Marina', r::text;
  r := public.get_salon_alerts();
  assert (r->>'linked')::boolean and (r->>'enabled')::boolean, r::text;
  assert public.test_whatsapp_alert();
end $$;
reset role;

-- El cliente no ve ni cambia nada.
select pg_temp.as_user('00000000-0000-0000-0000-0000000017c1');
do $$ begin
  begin perform public.get_salon_alerts(); raise exception 'FALLO';
  exception when others then assert sqlerrm <> 'FALLO', 'cliente no lee'; end;
  begin perform public.set_telegram_token('123456789:AAH-otro_token_de_prueba_0123456789xyz'); raise exception 'FALLO';
  exception when others then assert sqlerrm <> 'FALLO', 'cliente no cambia'; end;
end $$;

-- El cliente agenda: llega el aviso a Telegram con sus datos.
insert into public.appointments (customer_id, client_name, service_type, appointment_date, staff_id, duration_minutes, status, appointment_type, source)
select '17171717-0000-0000-0000-0000000000c1','Cliente17','Corte',
  ((current_date + ((9 - extract(isodow from current_date)::int) % 7) + 7) + time '11:00') at time zone 'America/Bogota',
  '17171717-0000-0000-0000-0000000000b1', 45, 'Pendiente', 'Reserva', 'Web';
reset role;
do $$ declare b jsonb; begin
  select body into b from net.sent order by id desc limit 1;
  assert b->>'chat_id' = '987654', b::text;
  assert b->>'text' like '%Nueva cita%Cliente17%Corte%3001234567%', b->>'text';
end $$;

-- Apagado: no envía.
select pg_temp.as_user('00000000-0000-0000-0000-0000000017a1');
do $$ begin
  assert not (public.set_salon_alerts_enabled(false)->>'enabled')::boolean;
end $$;
reset role;
do $$ begin assert not public.send_salon_whatsapp('x'); end $$;
select 'OK 17_avisos_telegram';
rollback;
