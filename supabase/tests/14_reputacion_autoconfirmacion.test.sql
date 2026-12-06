-- Reputación y confirmación automática: cumplidos se confirman solos, incumplidos no,
-- "quien calla acepta" a los 30 min, cancelación al instante y llegada a tiempo/tarde.
begin;
create or replace function pg_temp.as_user(p_uid uuid) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', p_uid::text, true); execute 'set local role authenticated'; end; $$;
update public.booking_rules set auto_confirm = true, reputation_since = current_date - 60 where id = 1;
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000014a1','admin14@salon.co'),
  ('00000000-0000-0000-0000-0000000014c1','cumplido14@correo.co'),
  ('00000000-0000-0000-0000-0000000014c2','falto14@correo.co'),
  ('00000000-0000-0000-0000-0000000014c3','nuevo14@correo.co');
insert into public.customers (id, name, email, qr_nfc_token) values
  ('14141414-0000-0000-0000-0000000000c1','Cumplido','cumplido14@correo.co','qr_14_1'),
  ('14141414-0000-0000-0000-0000000000c2','Falto','falto14@correo.co','qr_14_2'),
  ('14141414-0000-0000-0000-0000000000c3','Nuevo','nuevo14@correo.co','qr_14_3');
insert into public.staff (id, name, role, commission_percentage, is_owner, active) values
  ('14141414-0000-0000-0000-0000000000b1','Barbero14','Barbería',100,false,true);
insert into public.profiles (id, role, customer_id, staff_id) values
  ('00000000-0000-0000-0000-0000000014a1','admin',null,null),
  ('00000000-0000-0000-0000-0000000014c1','client','14141414-0000-0000-0000-0000000000c1',null),
  ('00000000-0000-0000-0000-0000000014c2','client','14141414-0000-0000-0000-0000000000c2',null),
  ('00000000-0000-0000-0000-0000000014c3','client','14141414-0000-0000-0000-0000000000c3',null);

-- Historial: el cumplido vino 2 veces a tiempo; el otro faltó una vez.
alter table public.appointments disable trigger user;
insert into public.appointments (customer_id, client_name, service_type, appointment_date, staff_id, duration_minutes, status, appointment_type, source, checked_in_at)
values
  ('14141414-0000-0000-0000-0000000000c1','Cumplido','Corte', now() - interval '20 days', '14141414-0000-0000-0000-0000000000b1', 45, 'Completada', 'Reserva', 'Web', now() - interval '20 days' + interval '5 minutes'),
  ('14141414-0000-0000-0000-0000000000c1','Cumplido','Corte', now() - interval '10 days', '14141414-0000-0000-0000-0000000000b1', 45, 'Completada', 'Reserva', 'Web', now() - interval '10 days' + interval '15 minutes'),
  ('14141414-0000-0000-0000-0000000000c2','Falto','Corte', now() - interval '12 days', '14141414-0000-0000-0000-0000000000b1', 45, 'Completada', 'Reserva', 'Web', now() - interval '12 days'),
  ('14141414-0000-0000-0000-0000000000c2','Falto','Corte', now() - interval '8 days', '14141414-0000-0000-0000-0000000000b1', 45, 'Completada', 'Reserva', 'Web', now() - interval '8 days'),
  ('14141414-0000-0000-0000-0000000000c2','Falto','Corte', now() - interval '5 days', '14141414-0000-0000-0000-0000000000b1', 45, 'No asistió', 'Reserva', 'Web', null);
alter table public.appointments enable trigger user;

do $$ begin
  assert public.customer_reputation('14141414-0000-0000-0000-0000000000c1')->>'level' = 'cumplido', 'cumplido';
  assert public.customer_reputation('14141414-0000-0000-0000-0000000000c2')->>'level' = 'incumplido', 'incumplido';
  assert public.customer_reputation('14141414-0000-0000-0000-0000000000c3')->>'level' = 'nuevo', 'nuevo';
end $$;

create temp table d as
  select ((current_date + ((9 - extract(isodow from current_date)::int) % 7) + 7) + time '10:00') at time zone 'America/Bogota' as at;
grant select on d to authenticated;

-- Cumplido: se confirma al instante.
select pg_temp.as_user('00000000-0000-0000-0000-0000000014c1');
insert into public.appointments (id, customer_id, client_name, service_type, appointment_date, staff_id, duration_minutes, status, appointment_type, source)
select '14141414-0000-0000-0000-0000000000a1','14141414-0000-0000-0000-0000000000c1','Cumplido','Corte', (select at from d), '14141414-0000-0000-0000-0000000000b1', 45, 'Pendiente', 'Reserva', 'Web';
do $$ begin
  assert public.get_my_reputation()->>'level' = 'cumplido', 'el cliente ve su nivel';
end $$;
reset role;
do $$ begin
  assert (select status from public.appointments where id = '14141414-0000-0000-0000-0000000000a1') = 'Confirmada', 'cumplido confirmado solo';
  assert (select auto_confirmed from public.appointments where id = '14141414-0000-0000-0000-0000000000a1'), 'marcada auto';
  assert exists (select 1 from public.notifications where appointment_id = '14141414-0000-0000-0000-0000000000a1' and kind = 'confirmada'), 'aviso al cliente';
  assert exists (select 1 from public.notifications where appointment_id = '14141414-0000-0000-0000-0000000000a1' and kind = 'nueva' and title like '%se confirmó sola'), 'aviso al salón';
end $$;

-- Incumplido y nuevo: quedan por confirmar.
select pg_temp.as_user('00000000-0000-0000-0000-0000000014c2');
insert into public.appointments (id, customer_id, client_name, service_type, appointment_date, staff_id, duration_minutes, status, appointment_type, source)
select '14141414-0000-0000-0000-0000000000a2','14141414-0000-0000-0000-0000000000c2','Falto','Corte', (select at from d) + interval '2 hours', '14141414-0000-0000-0000-0000000000b1', 45, 'Pendiente', 'Reserva', 'Web';
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-0000000014c3');
insert into public.appointments (id, customer_id, client_name, service_type, appointment_date, staff_id, duration_minutes, status, appointment_type, source)
select '14141414-0000-0000-0000-0000000000a3','14141414-0000-0000-0000-0000000000c3','Nuevo','Corte', (select at from d) + interval '4 hours', '14141414-0000-0000-0000-0000000000b1', 45, 'Pendiente', 'Reserva', 'Web';
reset role;
do $$ begin
  assert (select status from public.appointments where id = '14141414-0000-0000-0000-0000000000a2') = 'Pendiente', 'incumplido pendiente';
  assert (select status from public.appointments where id = '14141414-0000-0000-0000-0000000000a3') = 'Pendiente', 'nuevo pendiente';
end $$;

-- Pasan 31 min sin respuesta: el nuevo se confirma solo; el incumplido no.
update public.appointments set created_at = now() - interval '31 minutes'
where id in ('14141414-0000-0000-0000-0000000000a2', '14141414-0000-0000-0000-0000000000a3');
select pg_temp.as_user('00000000-0000-0000-0000-0000000014a1');
select count(*) from public.get_my_notifications();
reset role;
do $$ begin
  assert (select status from public.appointments where id = '14141414-0000-0000-0000-0000000000a3') = 'Confirmada', 'nuevo confirmado por silencio';
  assert (select status from public.appointments where id = '14141414-0000-0000-0000-0000000000a2') = 'Pendiente', 'incumplido sigue pendiente';
end $$;

-- Cancelación con tiempo: al instante, sin marca.
select pg_temp.as_user('00000000-0000-0000-0000-0000000014c3');
do $$ declare a public.appointments; begin
  a := public.request_appointment_cancellation('14141414-0000-0000-0000-0000000000a3', 'Viaje');
  assert a.status = 'Cancelada' and not a.late_cancel, 'cancelada sin marca';
end $$;
reset role;

-- Cancelación tarde: queda marcada.
alter table public.appointments disable trigger user;
update public.appointments set appointment_date = now() + interval '1 hour', status = 'Confirmada'
where id = '14141414-0000-0000-0000-0000000000a1';
alter table public.appointments enable trigger user;
select pg_temp.as_user('00000000-0000-0000-0000-0000000014c1');
do $$ declare a public.appointments; begin
  a := public.request_appointment_cancellation('14141414-0000-0000-0000-0000000000a1', null);
  assert a.status = 'Cancelada' and a.late_cancel, 'cancelación tarde marcada';
end $$;
reset role;

-- Asistencia: llegó (anota hora) y empezar a tiempo anota la llegada.
alter table public.appointments disable trigger user;
insert into public.appointments (id, customer_id, client_name, service_type, appointment_date, staff_id, duration_minutes, status, appointment_type, source)
values ('14141414-0000-0000-0000-0000000000a4','14141414-0000-0000-0000-0000000000c3','Nuevo','Corte', now() - interval '5 minutes', '14141414-0000-0000-0000-0000000000b1', 45, 'Confirmada', 'Reserva', 'Web'),
       ('14141414-0000-0000-0000-0000000000a5','14141414-0000-0000-0000-0000000000c3','Nuevo','Corte', now() - interval '50 minutes', '14141414-0000-0000-0000-0000000000b1', 45, 'Confirmada', 'Reserva', 'Web');
alter table public.appointments enable trigger user;
select pg_temp.as_user('00000000-0000-0000-0000-0000000014a1');
do $$ declare a public.appointments; begin
  a := public.mark_appointment_arrived('14141414-0000-0000-0000-0000000000a4');
  assert a.status = 'En espera' and a.checked_in_at is not null, 'llegada anotada';
  a := public.start_appointment('14141414-0000-0000-0000-0000000000a5');
  assert a.status = 'En atención' and a.checked_in_at is null, 'empezar tarde no inventa la llegada';
end $$;
reset role;

-- Solo la dueña apaga la confirmación automática.
select pg_temp.as_user('00000000-0000-0000-0000-0000000014c1');
do $$ begin
  begin perform public.set_auto_confirm(false); raise exception 'FALLO';
  exception when others then assert sqlerrm <> 'FALLO', 'un cliente no puede apagarla'; end;
end $$;
reset role;
select 'OK 14_reputacion_autoconfirmacion';
rollback;
