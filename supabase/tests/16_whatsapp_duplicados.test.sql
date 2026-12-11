-- Aviso por WhatsApp (configuración privada) y freno de citas duplicadas.
begin;
create or replace function pg_temp.as_user(p_uid uuid) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', p_uid::text, true); execute 'set local role authenticated'; end; $$;
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000016a1','duena16@salon.co'),
  ('00000000-0000-0000-0000-0000000016c1','cliente16@correo.co');
insert into public.staff (id, name, role, commission_percentage, is_owner, active) values
  ('16161616-0000-0000-0000-0000000000b1','Duena16','Barbería',100,true,true);
insert into public.customers (id, name, email, qr_nfc_token) values
  ('16161616-0000-0000-0000-0000000000c1','Cliente16','cliente16@correo.co','qr_16_1');
insert into public.profiles (id, role, customer_id, staff_id) values
  ('00000000-0000-0000-0000-0000000016a1','admin',null,'16161616-0000-0000-0000-0000000000b1'),
  ('00000000-0000-0000-0000-0000000016c1','client','16161616-0000-0000-0000-0000000000c1',null);

-- La dueña guarda el número y la llave; la llave nunca se devuelve.
select pg_temp.as_user('00000000-0000-0000-0000-0000000016a1');
do $$ declare r jsonb; begin
  r := public.set_whatsapp_alerts('310 613 4407', 'llave-secreta', true);
  assert r->>'phone' = '+573106134407', r::text;
  assert (r->>'has_key')::boolean and r->>'apikey' is null and r::text not like '%llave-secreta%', 'no expone la llave';
end $$;
reset role;

-- Un cliente no puede leer la tabla ni cambiar el ajuste.
select pg_temp.as_user('00000000-0000-0000-0000-0000000016c1');
do $$ begin
  begin perform 1 from public.salon_alerts; raise exception 'FALLO';
  exception when others then assert sqlerrm <> 'FALLO', 'cliente no lee la llave'; end;
  begin perform public.set_whatsapp_alerts('3000000000', 'x', true); raise exception 'FALLO';
  exception when others then assert sqlerrm <> 'FALLO', 'cliente no cambia el ajuste'; end;
end $$;

-- Doble toque: la segunda cita a la misma hora se rechaza.
create temp table d as
  select ((current_date + ((9 - extract(isodow from current_date)::int) % 7) + 7) + time '10:00') at time zone 'America/Bogota' as at;
insert into public.appointments (customer_id, client_name, service_type, appointment_date, staff_id, duration_minutes, status, appointment_type, source)
select '16161616-0000-0000-0000-0000000000c1','Cliente16','Corte', (select at from d), '16161616-0000-0000-0000-0000000000b1', 45, 'Pendiente', 'Reserva', 'Web';
do $$ begin
  begin
    insert into public.appointments (customer_id, client_name, service_type, appointment_date, staff_id, duration_minutes, status, appointment_type, source)
    select '16161616-0000-0000-0000-0000000000c1','Cliente16','Corte', (select at from d) + interval '15 minutes', null, 45, 'Pendiente', 'Reserva', 'Web';
    raise exception 'FALLO';
  exception when others then assert sqlerrm like 'Ya tienes una cita a esa hora%', sqlerrm; end;
end $$;
reset role;
do $$ begin
  assert (select count(*) from public.appointments where customer_id = '16161616-0000-0000-0000-0000000000c1') = 1, 'una sola cita';
end $$;
select 'OK 16_whatsapp_duplicados';
rollback;
