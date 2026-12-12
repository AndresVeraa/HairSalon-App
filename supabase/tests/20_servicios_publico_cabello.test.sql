-- Servicios por público, sexo del cliente, largo del cabello y nota en la cita.
begin;
create or replace function pg_temp.as_user(p_uid uuid) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', p_uid::text, true); execute 'set local role authenticated'; end; $$;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000020c1','cliente20@correo.co');
insert into public.staff (id, name, role, commission_percentage, is_owner, active) values
  ('20202020-0000-0000-0000-0000000000b1','Estilista20','Peluquería',100,false,true);
insert into public.customers (id, name, email, qr_nfc_token) values
  ('20202020-0000-0000-0000-0000000000c1','Cliente20','cliente20@correo.co','qr_20_1');
insert into public.profiles (id, role, customer_id) values
  ('00000000-0000-0000-0000-0000000020c1','client','20202020-0000-0000-0000-0000000000c1');
do $$ begin
  assert coalesce((select audience from public.service_types where name = 'Corte + barba'), 'hombre') = 'hombre';
  assert coalesce((select price_mode from public.service_types where name = 'Queratina'), 'segun_cabello') = 'segun_cabello';
  assert coalesce((select audience from public.service_types where name = 'Corte'), 'todos') = 'todos';
  assert coalesce((select description from public.service_types where name = 'Corte'), 'x') <> '';
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-0000000020c1');
do $$ begin
  begin perform public.set_my_gender('otro'); raise exception 'FALLO';
  exception when others then assert sqlerrm = 'Opción no válida', sqlerrm; end;
  assert public.set_my_gender('sin_dato') = 'sin_dato';
  assert public.set_my_gender('mujer') = 'mujer';
end $$;
insert into public.appointments (customer_id, client_name, service_type, appointment_date, staff_id, duration_minutes, status, appointment_type, source, hair_length, client_note)
select '20202020-0000-0000-0000-0000000000c1','Cliente20','Corte',
  ((current_date + ((9 - extract(isodow from current_date)::int) % 7) + 7) + time '10:00') at time zone 'America/Bogota',
  '20202020-0000-0000-0000-0000000000b1', 180, 'Pendiente', 'Reserva', 'Web', 'largo', 'Tengo el cabello muy grueso';
reset role;
do $$ begin
  assert (select gender from public.customers where id = '20202020-0000-0000-0000-0000000000c1') = 'mujer';
  assert (select hair_length from public.appointments where customer_id = '20202020-0000-0000-0000-0000000000c1') = 'largo';
  begin
    update public.appointments set hair_length = 'enorme' where customer_id = '20202020-0000-0000-0000-0000000000c1';
    raise exception 'FALLO';
  exception when check_violation then null; end;
end $$;
select 'OK 20_servicios_publico_cabello';
rollback;
