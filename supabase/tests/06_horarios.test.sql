-- Horarios de la cita: todas las horas, con las ocupadas deshabilitadas.
begin;
create or replace function pg_temp.as_user(p_uid uuid) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', p_uid::text, true); execute 'set local role authenticated'; end; $$;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000006c1','c6@correo.co');
insert into public.customers (id, name, email, qr_nfc_token) values ('66666666-0000-0000-0000-000000000001','C6','c6@correo.co','qr_f6');
insert into public.profiles (id, role, customer_id) values ('00000000-0000-0000-0000-0000000006c1','client','66666666-0000-0000-0000-000000000001');
update public.staff set active = false;
insert into public.staff (id, name, role, commission_percentage, is_owner, active, service_types) values
  ('66666666-0000-0000-0000-0000000000b1','Solo6','Barbería',100,false,true,'{Corte}');
-- próximo sábado (nunca hoy)
create temp table d as
  select (current_date + case when extract(isodow from current_date)::int = 6 then 7
                              else (6 - extract(isodow from current_date)::int + 7) % 7 end)::date as day;
grant select on d to authenticated;
insert into public.appointments (customer_id, client_name, service_type, appointment_date, staff_id, duration_minutes, status, appointment_type, source)
select '66666666-0000-0000-0000-000000000001','C6','Corte', ((select day from d)::text || ' 10:00')::timestamp at time zone 'America/Bogota',
       '66666666-0000-0000-0000-0000000000b1', 60, 'Pendiente', 'Reserva', 'Web';

select pg_temp.as_user('00000000-0000-0000-0000-0000000006c1');
do $$ declare total int; libres int; t10 boolean; t930 boolean; t11 boolean; dia date := (select day from d); begin
  select count(*), count(*) filter (where available) into total, libres from public.get_appointment_slot_grid(dia, 60);
  if total <> 23 then raise exception 'FALLO: se esperaban 23 horas, hubo %', total; end if;
  select g.available into t10 from public.get_appointment_slot_grid(dia, 60) g where (g.slot at time zone 'America/Bogota')::time = '10:00';
  select g.available into t930 from public.get_appointment_slot_grid(dia, 60) g where (g.slot at time zone 'America/Bogota')::time = '09:30';
  select g.available into t11 from public.get_appointment_slot_grid(dia, 60) g where (g.slot at time zone 'America/Bogota')::time = '11:00';
  if t10 or t930 then raise exception 'FALLO: mostró libre una hora que se cruza con la cita'; end if;
  if not t11 then raise exception 'FALLO: 11:00 debería estar libre'; end if;
  if libres <> 20 then raise exception 'FALLO: libres esperadas 20 (9:30, 10:00 y 10:30 ocupadas), hubo %', libres; end if;
  begin perform public.get_appointment_slot_grid(dia, 60, null, 'Queratina');
    raise exception 'FALLO: ofreció un servicio que nadie hace';
  exception when others then if sqlerrm like 'FALLO%' then raise; end if; end;
  if (select count(*) from public.list_bookable_staff()) <> 1 then raise exception 'FALLO: lista de profesionales'; end if;
end $$;
reset role;
rollback;
select 'OK: horarios con horas ocupadas deshabilitadas' as resultado;
