-- Pruebas de la Fase 2 integrada: catálogo, personal activo, reglas de
-- reserva del cliente, asignación automática, bono de bienvenida y promoción.
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/03_catalogo_citas.test.sql
-- La prueba de concurrencia real vive en supabase/tests/03b_concurrencia.sh.

begin;

-- Ayudas de prueba: repartir cortes en días distintos (un sello por día) y
-- marcar al cliente como presente hoy (requisito del 50%).
create or replace function pg_temp.spread_cut_days(p_customer uuid) returns void language sql security definer as $h$
  update public.services s set created_at = now() - make_interval(days => x.rn::int)
  from (select id, row_number() over (order by created_at desc, id) rn from public.services where customer_id = p_customer) x
  where x.id = s.id;
$h$;
create or replace function pg_temp.mark_present(p_customer uuid) returns void language sql security definer as $h$
  insert into public.customer_visits (customer_id, visit_date, source)
  values (p_customer, public.business_day(now()), 'Salón') on conflict do nothing;
$h$;

create or replace function pg_temp.as_user(p_uid uuid) returns void language plpgsql as $$
begin
  if p_uid is null then
    perform set_config('request.jwt.claim.sub', '', true);
    execute 'set local role anon';
  else
    perform set_config('request.jwt.claim.sub', p_uid::text, true);
    execute 'set local role authenticated';
  end if;
end;
$$;

-- Próximo lunes (hora Bogotá) a partir de hoy, para no depender de la fecha.
create or replace function pg_temp.next_monday_at(p_time text) returns timestamptz language sql as $$
  select ((((now() at time zone 'America/Bogota')::date + 7 - extract(isodow from (now() at time zone 'America/Bogota'))::int + 1))::text
          || ' ' || p_time)::timestamp at time zone 'America/Bogota'
$$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000002a1', 'admin2.test@salon.co'),
  ('00000000-0000-0000-0000-0000000002c1', 'cliente2a.test@correo.co'),
  ('00000000-0000-0000-0000-0000000002c2', 'cliente2b.test@correo.co');
insert into public.customers (id, name, email, qr_nfc_token) values
  ('22222222-0000-0000-0000-000000000001', 'Cliente A', 'cliente2a.test@correo.co', 'qr_f2_a'),
  ('22222222-0000-0000-0000-000000000002', 'Cliente B', 'cliente2b.test@correo.co', 'qr_f2_b');
insert into public.profiles (id, role, customer_id) values
  ('00000000-0000-0000-0000-0000000002a1', 'admin', null),
  ('00000000-0000-0000-0000-0000000002c1', 'client', '22222222-0000-0000-0000-000000000001'),
  ('00000000-0000-0000-0000-0000000002c2', 'client', '22222222-0000-0000-0000-000000000002');

-- ---------------------------------------------------------- F2.6 bono
do $$
begin
  if not exists (
    select 1 from public.points_transactions
    where customer_id = '22222222-0000-0000-0000-000000000001' and description = 'Bono de bienvenida' and points_earned = 10
  ) then
    raise exception 'FALLO F2.6: el bono de bienvenida no quedó en el historial';
  end if;
end;
$$;

-- ---------------------------------------------------------- F2.5 política del cliente
select pg_temp.as_user('00000000-0000-0000-0000-0000000002c1');
do $$
begin
  insert into public.appointments (customer_id, client_name, service_type, appointment_date, status, appointment_type)
  values ('22222222-0000-0000-0000-000000000001', 'Cliente A', 'Corte', pg_temp.next_monday_at('10:00'), 'Confirmada', 'Walk-in');
  raise exception 'FALLO F2.5: el cliente creó una cita Confirmada/Walk-in';
exception when insufficient_privilege then null;
end;
$$;

-- La duración la impone el catálogo (Coloración = 180), no el cliente.
do $$
declare a public.appointments;
begin
  insert into public.appointments (customer_id, client_name, service_type, appointment_date, duration_minutes)
  values ('22222222-0000-0000-0000-000000000001', 'Cliente A', 'Coloración', pg_temp.next_monday_at('08:00'), 15)
  returning * into a;
  if a.duration_minutes <> 180 or a.staff_id is null then
    raise exception 'FALLO F2.5: duración % / profesional asignado %', a.duration_minutes, a.staff_id;
  end if;
end;
$$;
reset role;

-- ---------------------------------------------------------- F2.3 hora de cierre
select pg_temp.as_user('00000000-0000-0000-0000-0000000002c1');
do $$
begin
  insert into public.appointments (customer_id, client_name, service_type, appointment_date)
  values ('22222222-0000-0000-0000-000000000001', 'Cliente A', 'Coloración', pg_temp.next_monday_at('19:00'));
  raise exception 'FALLO F2.3: se aceptó una cita que termina a las 22:00';
exception when others then
  if sqlerrm like 'FALLO%' then raise; end if;
end;
$$;
do $$
begin
  insert into public.appointments (customer_id, client_name, service_type, appointment_date)
  values ('22222222-0000-0000-0000-000000000001', 'Cliente A', 'Corte', pg_temp.next_monday_at('19:00'));
end;
$$;
reset role;

-- ---------------------------------------------------------- F2.4 solapamientos
-- Cliente B pide repetidamente las 08:30: se asigna otro profesional
-- automáticamente hasta que no queda ninguno.
create temp table test_ctx as select count(*)::int as active_staff from public.staff where active;
grant select on test_ctx to authenticated;
-- Varias personas distintas piden las 08:30 (un mismo cliente no puede tener dos citas cruzadas).
do $$
declare
  active_staff int;
  booked int := 0;
begin
  select t.active_staff into active_staff from test_ctx t;
  for i in 1..10 loop
    begin
      -- Clientes distintos (sin tarjeta): un mismo cliente no puede tener dos citas que se crucen.
      insert into public.appointments (customer_id, client_name, service_type, appointment_date)
      values (null, 'Cliente B' || booked, 'Corte', pg_temp.next_monday_at('08:30'));
      booked := booked + 1;
    exception when others then
      exit;
    end;
  end loop;
  -- La Coloración de A ocupa a un profesional de 08:00 a 11:00: B consigue
  -- exactamente a los demás y luego el horario se agota.
  if booked <> active_staff - 1 then
    raise exception 'FALLO F2.4: se esperaban % reservas a las 08:30 y hubo %', active_staff - 1, booked;
  end if;
  if exists (select 1 from public.get_available_appointment_slots(
        (pg_temp.next_monday_at('08:30') at time zone 'America/Bogota')::date, 60, null) s
        where s.slot = pg_temp.next_monday_at('08:30')) then
    raise exception 'FALLO F2.4: quedan slots libres a una hora ya llena';
  end if;
  if booked < 1 then
    raise exception 'FALLO F2.4: no se asignó ningún profesional disponible';
  end if;
end;
$$;
reset role;

-- No hay dos reservas activas solapadas para el mismo profesional.
do $$
begin
  if exists (
    select 1 from public.appointments a join public.appointments b
      on a.id < b.id and a.staff_id = b.staff_id
     and tstzrange(a.appointment_date, a.appointment_date + make_interval(mins => a.duration_minutes))
      && tstzrange(b.appointment_date, b.appointment_date + make_interval(mins => b.duration_minutes))
    where a.appointment_type = 'Reserva' and b.appointment_type = 'Reserva'
      and a.status in ('Pendiente','Confirmada','En espera','En atención')
      and b.status in ('Pendiente','Confirmada','En espera','En atención')
  ) then
    raise exception 'FALLO F2.4: existen reservas solapadas';
  end if;
end;
$$;

-- La restricción EXCLUDE (appointment_resource_reservations) bloquea un
-- solapamiento aunque se desactive la validación del trigger.
do $$
declare sid uuid;
begin
  select staff_id into sid from public.appointments
  where customer_id = '22222222-0000-0000-0000-000000000001' and service_type = 'Coloración';
  alter table public.appointments disable trigger trg_prevent_appointment_conflict;
  begin
    insert into public.appointments (customer_id, client_name, service_type, appointment_date, staff_id, duration_minutes)
    values (null, 'Directo', 'Corte', pg_temp.next_monday_at('09:00'), sid, 60);
    raise exception 'FALLO F2.4: la restricción EXCLUDE no bloqueó el solapamiento';
  exception when exclusion_violation then null;
  end;
  alter table public.appointments enable trigger trg_prevent_appointment_conflict;
end;
$$;

-- ---------------------------------------------------------- F2.2 personal inactivo
update public.staff set active = false where name = 'Nelly peluquera';
select pg_temp.as_user('00000000-0000-0000-0000-0000000002c2');
do $$
begin
  if exists (select 1 from public.get_available_appointment_slots(
      (pg_temp.next_monday_at('12:00') at time zone 'America/Bogota')::date, 60, null) where staff_name = 'Nelly peluquera') then
    raise exception 'FALLO F2.2: personal inactivo aparece en la disponibilidad';
  end if;
end;
$$;
reset role;
update public.staff set active = true where name = 'Nelly peluquera';

-- ---------------------------------------------------------- Promoción por id, no por nombre
update public.staff set name = 'Jhon B.' where name = 'Jhon barber';
select pg_temp.as_user('00000000-0000-0000-0000-0000000002a1');
do $$
declare
  sid uuid := (select id from public.staff where name = 'Jhon B.');
  other uuid := (select id from public.staff where name = 'Nelly peluquera');
  q record;
begin
  if public.get_barber_promotion_staff() <> sid then
    raise exception 'FALLO promoción: la regla no apunta al barbero renombrado';
  end if;
  -- Fidelización v2: los sellos cuentan con cualquier profesional; con 4, el siguiente sale a mitad.
  for i in 1..4 loop
    perform public.complete_standalone_service_checkout(gen_random_uuid(), '22222222-0000-0000-0000-000000000002', 'Cliente B', case when i = 2 then other else sid end, 'Corte', 18000, 18000, 'Efectivo');
  end loop;
  perform pg_temp.spread_cut_days('22222222-0000-0000-0000-000000000002');
  perform pg_temp.mark_present('22222222-0000-0000-0000-000000000002');
  select * into q from public.calculate_service_checkout('22222222-0000-0000-0000-000000000002', sid, 'Corte', 18000);
  if q.discount_percentage <> 50 or q.final_amount <> 9000 then
    raise exception 'FALLO sellos: con 4 sellos el corte no sale a mitad (%)', q.discount_percentage;
  end if;
  perform public.set_barber_promotion_staff(other);
  select * into q from public.calculate_service_checkout('22222222-0000-0000-0000-000000000002', other, 'Corte', 18000);
  if q.discount_percentage <> 50 then
    raise exception 'FALLO sellos: el beneficio depende del profesional';
  end if;
  perform public.set_barber_promotion_staff(sid);
end;
$$;
reset role;

-- ---------------------------------------------------------- Catálogo: puntos y duración configurables
update public.service_types set points = 25, duration_minutes = 45 where name = 'Peinado';
select pg_temp.as_user('00000000-0000-0000-0000-0000000002a1');
do $$
declare
  before_points int;
  sid uuid := (select id from public.staff where name = 'Nelly peluquera');
begin
  select total_points into before_points from public.customers where id = '22222222-0000-0000-0000-000000000001';
  perform public.complete_standalone_service_checkout(gen_random_uuid(), '22222222-0000-0000-0000-000000000001', 'Cliente A', sid, 'Peinado', 30000, 30000, 'Nequi');
  if (select total_points from public.customers where id = '22222222-0000-0000-0000-000000000001') - before_points <> 25 then
    raise exception 'FALLO catálogo: los puntos no salen del catálogo';
  end if;
end;
$$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-0000000002c1');
do $$
declare a public.appointments;
begin
  insert into public.appointments (customer_id, client_name, service_type, appointment_date, duration_minutes)
  values ('22222222-0000-0000-0000-000000000001', 'Cliente A', 'Peinado', pg_temp.next_monday_at('15:00'), 60)
  returning * into a;
  if a.duration_minutes <> 45 then
    raise exception 'FALLO catálogo: la duración de la reserva no sale del catálogo (%)', a.duration_minutes;
  end if;
end;
$$;
reset role;

\echo 'OK: todas las pruebas de citas y cobros pasaron'
rollback;
