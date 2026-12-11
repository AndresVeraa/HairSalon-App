-- Citas abiertas de días anteriores: no admiten «Llegó»; se cierran con «No vino» o «Cerrar sin cobrar».
begin;
create or replace function pg_temp.as_user(p_uid uuid) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', p_uid::text, true); execute 'set local role authenticated'; end; $$;
alter table public.appointments disable trigger user;
alter table public.appointments enable trigger trg_guard_attendance_transition;
alter table public.appointments enable trigger trg_track_appointment_cancellation;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000019a1','barbero19@salon.co');
insert into public.staff (id, name, role, commission_percentage, is_owner, active) values
  ('19191919-0000-0000-0000-0000000000b1','Barbero19','Barbería',100,false,true);
insert into public.profiles (id, role, customer_id, staff_id) values
  ('00000000-0000-0000-0000-0000000019a1','admin',null,'19191919-0000-0000-0000-0000000000b1');
insert into public.customers (id, name, email, qr_nfc_token) values
  ('19191919-0000-0000-0000-0000000000c1','Cliente19','cliente19@correo.co','qr_19_1');
insert into public.appointments (id, customer_id, client_name, service_type, appointment_date, staff_id, duration_minutes, status, appointment_type, source, checked_in_at, started_at) values
  ('19191919-0000-0000-0000-0000000000a1','19191919-0000-0000-0000-0000000000c1','Cliente19','Corte', now() - interval '2 days','19191919-0000-0000-0000-0000000000b1',45,'Confirmada','Reserva','Web',null,null),
  ('19191919-0000-0000-0000-0000000000a2','19191919-0000-0000-0000-0000000000c1','Cliente19','Corte', now() - interval '3 days','19191919-0000-0000-0000-0000000000b1',45,'En espera','Reserva','Web',now(),null),
  ('19191919-0000-0000-0000-0000000000a3','19191919-0000-0000-0000-0000000000c1','Cliente19','Barba', now() - interval '4 days','19191919-0000-0000-0000-0000000000b1',45,'Confirmada','Reserva','Web',null,null);
do $$ begin
  begin
    update public.appointments set status = 'En espera' where id = '19191919-0000-0000-0000-0000000000a1';
    raise exception 'FALLO';
  exception when others then assert sqlerrm like 'Esta cita era%', sqlerrm; end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-0000000019a1');
do $$ declare a public.appointments; begin
  a := public.close_open_appointment('19191919-0000-0000-0000-0000000000a2', 'sin_cobrar');
  assert a.status = 'Cancelada' and a.checked_in_at is null and not a.late_cancel, a::text;
  a := public.close_open_appointment('19191919-0000-0000-0000-0000000000a2', 'sin_cobrar'); -- doble toque
  assert a.status = 'Cancelada';
  a := public.close_open_appointment('19191919-0000-0000-0000-0000000000a1', 'no_vino');
  assert a.status = 'No asistió', a::text;
end $$;
reset role;
do $$ declare r jsonb; begin
  r := public.customer_reputation('19191919-0000-0000-0000-0000000000c1');
  assert (r->>'late')::int is distinct from 1, 'cerrar sin cobrar no cuenta como tarde: ' || r::text;
end $$;
select 'OK 19_cerrar_citas_abiertas';
rollback;
