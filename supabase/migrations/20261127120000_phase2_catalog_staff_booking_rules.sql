-- =====================================================================
-- Fase 2 (integración) - se ejecuta DESPUÉS de
-- 20261127100000_serialized_checkout_stable_loyalty.sql y conserva su
-- diseño: cierre serializado con importe esperado, reservas por recurso con
-- EXCLUDE (appointment_resource_reservations) y promoción por profesional
-- (loyalty_promotion_rules).
--
--   I1. Corrige complete_standalone_service_checkout y
--       complete_appointment_checkout: asignaban una fila completa a una
--       variable de fila con SELECT ... INTO y fallaban siempre
--       ("invalid input syntax for type uuid").
--   I2. Catálogo de servicios en la base (duración y puntos configurables).
--   I3. Personal activo/inactivo y profesional de la promoción configurable
--       desde la interfaz.
--   I4. Reserva sin profesional: se asigna uno activo y libre, en lugar de
--       bloquear a todo el equipo. La duración sale del catálogo.
--   I5. Un cliente solo puede crear solicitudes "Pendiente" de tipo "Reserva".
--   I6. El bono de bienvenida queda en el historial de puntos.
-- Idempotente.
-- =====================================================================

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin')
$$;
revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

-- ---------------------------------------------------------------- I1
create or replace function public.complete_standalone_service_checkout(
  p_operation_id uuid,
  p_customer_id uuid,
  p_client_name varchar,
  p_staff_id uuid,
  p_service_type varchar,
  p_original_price numeric,
  p_expected_final_amount numeric,
  p_payment_method varchar,
  p_notes text default null
)
returns public.services
language plpgsql
security definer
set search_path = public
as $$
declare
  existing_operation public.checkout_operations;
  existing_service public.services;
  calculated_final numeric;
begin
  if not public.is_admin() then
    raise exception 'Solo un administrador puede registrar un servicio';
  end if;
  if p_operation_id is null then raise exception 'Se requiere un identificador estable'; end if;
  if nullif(trim(p_client_name), '') is null
     or p_original_price is null or p_original_price < 0
     or p_payment_method not in ('Efectivo', 'Nequi') then
    raise exception 'Los datos del servicio no son válidos';
  end if;
  if p_staff_id is null or not exists (select 1 from public.staff s where s.id = p_staff_id) then
    raise exception 'Selecciona un profesional válido';
  end if;

  perform pg_advisory_xact_lock(38422, hashtext(p_operation_id::text));
  select * into existing_operation from public.checkout_operations where operation_id = p_operation_id;
  if found then
    if existing_operation.appointment_id is not null then
      raise exception 'Este identificador ya pertenece a un cierre de cita';
    end if;
    select * into existing_service from public.services where id = existing_operation.service_id;
    return existing_service;
  end if;

  if p_customer_id is not null then
    perform 1 from public.customers c where c.id = p_customer_id for update;
    if not found then raise exception 'El cliente no existe'; end if;
  end if;

  select quote.final_amount into calculated_final
  from public.calculate_service_checkout(p_customer_id, p_staff_id, p_service_type, p_original_price) quote;
  if p_expected_final_amount is null or calculated_final is distinct from p_expected_final_amount then
    raise exception 'El precio cambió. Revisa el nuevo importe: %', calculated_final;
  end if;

  return public.complete_standalone_service(
    p_operation_id, p_customer_id, p_client_name, p_staff_id, p_service_type,
    p_original_price, p_payment_method, p_notes
  );
end;
$$;
revoke all on function public.complete_standalone_service_checkout(uuid, uuid, varchar, uuid, varchar, numeric, numeric, varchar, text) from public, anon;
grant execute on function public.complete_standalone_service_checkout(uuid, uuid, varchar, uuid, varchar, numeric, numeric, varchar, text) to authenticated;

create or replace function public.complete_appointment_checkout(
  p_appointment_id uuid,
  p_price numeric,
  p_expected_final_amount numeric,
  p_payment_method varchar,
  p_notes text default null,
  p_operation_id uuid default gen_random_uuid()
)
returns public.services
language plpgsql
security definer
set search_path = public
as $$
declare
  current_appointment public.appointments;
  existing_operation public.checkout_operations;
  existing_service public.services;
  calculated_final numeric;
begin
  if not public.is_admin() then
    raise exception 'Solo un administrador puede cerrar una atención';
  end if;
  if p_operation_id is null then raise exception 'Se requiere un identificador estable de cierre'; end if;

  perform pg_advisory_xact_lock(38422, hashtext(p_operation_id::text));
  select * into current_appointment from public.appointments where id = p_appointment_id for update;
  if not found then raise exception 'La atención no existe'; end if;

  select * into existing_operation from public.checkout_operations where operation_id = p_operation_id;
  if found then
    if existing_operation.appointment_id is distinct from p_appointment_id then
      raise exception 'Este identificador ya pertenece a otra operación';
    end if;
    select * into existing_service from public.services where id = existing_operation.service_id;
    return existing_service;
  end if;

  select * into existing_service from public.services where appointment_id = p_appointment_id;
  if found then return existing_service; end if;

  if p_price is null or p_price < 0 or p_payment_method not in ('Efectivo', 'Nequi') then
    raise exception 'El precio o método de pago no es válido';
  end if;
  if current_appointment.status not in ('Confirmada', 'En espera', 'En atención') then
    raise exception 'La atención no está lista para cerrarse';
  end if;
  if current_appointment.appointment_type = 'Reserva' and current_appointment.appointment_date > now() then
    raise exception 'La cita todavía no ha alcanzado su hora programada';
  end if;
  if current_appointment.customer_id is not null then
    perform 1 from public.customers c where c.id = current_appointment.customer_id for update;
    if not found then raise exception 'El cliente asociado ya no existe'; end if;
  end if;

  select quote.final_amount into calculated_final
  from public.calculate_service_checkout(
    current_appointment.customer_id, current_appointment.staff_id,
    current_appointment.service_type, p_price
  ) quote;
  if p_expected_final_amount is null or calculated_final is distinct from p_expected_final_amount then
    raise exception 'El precio cambió. Revisa el nuevo importe: %', calculated_final;
  end if;

  return public.complete_appointment_with_service(p_appointment_id, p_price, p_payment_method, p_notes, p_operation_id);
end;
$$;
revoke all on function public.complete_appointment_checkout(uuid, numeric, numeric, varchar, text, uuid) from public, anon;
grant execute on function public.complete_appointment_checkout(uuid, numeric, numeric, varchar, text, uuid) to authenticated;

-- ---------------------------------------------------------------- I2
create table if not exists public.service_types (
  name varchar(100) primary key,
  duration_minutes integer not null default 60 check (duration_minutes between 15 and 480),
  points integer not null default 10 check (points >= 0),
  active boolean not null default true,
  sort_order integer not null default 100,
  created_at timestamptz not null default now()
);

insert into public.service_types (name, duration_minutes, points, sort_order) values
  ('Corte', 60, 15, 10),
  ('Corte + barba', 75, 15, 20),
  ('Peinado', 60, 15, 30),
  ('Cepillado', 60, 15, 40),
  ('Coloración', 180, 40, 50),
  ('Tratamiento', 120, 40, 60),
  ('Keratina', 180, 85, 70),
  ('Alisado', 180, 85, 80),
  ('Otro', 60, 10, 90)
on conflict (name) do nothing;

alter table public.service_types enable row level security;
drop policy if exists "authenticated read service types" on public.service_types;
create policy "authenticated read service types" on public.service_types
  for select to authenticated using (active or public.is_admin());
drop policy if exists "admins manage service types" on public.service_types;
create policy "admins manage service types" on public.service_types
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

create or replace function public.service_duration_minutes(p_service_type varchar)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select st.duration_minutes from public.service_types st where lower(st.name) = lower(trim(p_service_type))),
    60)
$$;

create or replace function public.service_points(p_service_type varchar)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select st.points from public.service_types st where lower(st.name) = lower(trim(p_service_type))),
    10)
$$;

-- ---------------------------------------------------------------- I3
alter table public.staff add column if not exists active boolean not null default true;

create or replace function public.get_barber_promotion_staff()
returns uuid
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'Solo un administrador puede consultar la promoción'; end if;
  return (select r.target_staff_id from public.loyalty_promotion_rules r where r.rule_key = 'fourth_eligible_cut');
end;
$$;
revoke all on function public.get_barber_promotion_staff() from public, anon;
grant execute on function public.get_barber_promotion_staff() to authenticated;

create or replace function public.set_barber_promotion_staff(p_staff_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'Solo un administrador puede cambiar la promoción'; end if;
  if not exists (select 1 from public.staff s where s.id = p_staff_id) then
    raise exception 'Selecciona un profesional válido';
  end if;
  insert into public.loyalty_promotion_rules (rule_key, target_staff_id)
  values ('fourth_eligible_cut', p_staff_id)
  on conflict (rule_key) do update set target_staff_id = excluded.target_staff_id;
  insert into public.admin_audit_log (actor_id, action, entity_type, entity_id, new_data)
  values (auth.uid(), 'UPDATE', 'loyalty_promotion_rules', p_staff_id, jsonb_build_object('rule_key', 'fourth_eligible_cut'));
  return p_staff_id;
end;
$$;
revoke all on function public.set_barber_promotion_staff(uuid) from public, anon;
grant execute on function public.set_barber_promotion_staff(uuid) to authenticated;

-- ---------------------------------------------------------------- I6
create or replace function public.process_service_points()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  calculated_points int;
begin
  if new.customer_id is null then return new; end if;
  calculated_points := public.service_points(new.service_type);
  insert into public.points_transactions (customer_id, service_id, points_earned, description)
  values (new.customer_id, new.id, calculated_points, 'Puntos acumulados por ' || new.service_type);
  update public.customers set total_points = total_points + calculated_points where id = new.customer_id;
  return new;
end;
$$;

create or replace function public.record_welcome_points()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.total_points > 0 then
    insert into public.points_transactions (customer_id, points_earned, description, created_at)
    values (new.id, new.total_points, 'Bono de bienvenida', new.created_at);
  end if;
  return new;
end;
$$;

drop trigger if exists trg_record_welcome_points on public.customers;
create trigger trg_record_welcome_points
after insert on public.customers
for each row execute function public.record_welcome_points();

-- Clientes existentes: se anota el bono una sola vez si el saldo supera al
-- historial en al menos 10 puntos (el bono que nunca se registró).
insert into public.points_transactions (customer_id, points_earned, description, created_at)
select c.id, 10, 'Bono de bienvenida', c.created_at
from public.customers c
where not exists (
    select 1 from public.points_transactions t where t.customer_id = c.id and t.description = 'Bono de bienvenida'
  )
  and c.total_points - coalesce((
    select sum(t.points_earned - t.points_redeemed) from public.points_transactions t where t.customer_id = c.id
  ), 0) >= 10;

-- ---------------------------------------------------------------- I4
-- Misma lógica que 20261127100000 (validación de horario, bloqueo por día),
-- con la duración del catálogo y asignación automática de profesional.
create or replace function public.prevent_appointment_conflict()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  scheduling_change boolean;
  availability_change boolean;
  local_start timestamp;
  local_end timestamp;
  candidate uuid;
begin
  if new.appointment_type = 'Reserva'
     and (tg_op = 'INSERT' or old.service_type is distinct from new.service_type) then
    new.duration_minutes := public.service_duration_minutes(new.service_type);
  end if;

  scheduling_change := tg_op = 'INSERT'
    or old.appointment_date is distinct from new.appointment_date
    or old.duration_minutes is distinct from new.duration_minutes
    or old.service_type is distinct from new.service_type
    or old.staff_id is distinct from new.staff_id
    or old.appointment_type is distinct from new.appointment_type;
  availability_change := scheduling_change
    or (new.status in ('Pendiente', 'Confirmada', 'En espera', 'En atención')
        and old.status not in ('Pendiente', 'Confirmada', 'En espera', 'En atención'));

  if new.appointment_type <> 'Reserva'
     or not availability_change
     or new.status not in ('Pendiente', 'Confirmada', 'En espera', 'En atención') then
    return new;
  end if;

  if new.appointment_date <= now() then
    raise exception 'La cita debe programarse en el futuro';
  end if;
  local_start := new.appointment_date at time zone 'America/Bogota';
  local_end := (new.appointment_date + make_interval(mins => new.duration_minutes)) at time zone 'America/Bogota';
  if extract(isodow from local_start) = 7
     or local_start::date <> local_end::date
     or local_start::time < time '08:00'
     or local_end::time > time '20:00' then
    raise exception 'La atención debe finalizar entre las 08:00 y las 20:00, de lunes a sábado (hora de Bogotá)';
  end if;

  perform pg_advisory_xact_lock(38421, hashtext(local_start::date::text));

  if new.staff_id is null then
    select s.id into candidate
    from public.staff s
    where s.active
      and not exists (
        select 1 from public.appointments e
        where e.id <> new.id
          and e.appointment_type = 'Reserva'
          and e.status in ('Pendiente', 'Confirmada', 'En espera', 'En atención')
          and (e.staff_id is null or e.staff_id = s.id)
          and tstzrange(e.appointment_date, e.appointment_date + make_interval(mins => e.duration_minutes), '[)')
              && tstzrange(new.appointment_date, new.appointment_date + make_interval(mins => new.duration_minutes), '[)')
      )
    order by s.name
    limit 1;
    if candidate is null then
      raise exception 'El horario seleccionado ya no está disponible';
    end if;
    new.staff_id := candidate;
  elsif (tg_op = 'INSERT' or old.staff_id is distinct from new.staff_id)
        and not exists (select 1 from public.staff s where s.id = new.staff_id and s.active) then
    raise exception 'El profesional seleccionado no está disponible';
  end if;

  if exists (
    select 1 from public.appointments e
    where e.id <> new.id
      and e.appointment_type = 'Reserva'
      and e.status in ('Pendiente', 'Confirmada', 'En espera', 'En atención')
      and (e.staff_id is null or e.staff_id = new.staff_id)
      and tstzrange(e.appointment_date, e.appointment_date + make_interval(mins => e.duration_minutes), '[)')
          && tstzrange(new.appointment_date, new.appointment_date + make_interval(mins => new.duration_minutes), '[)')
  ) then
    raise exception 'El horario seleccionado se cruza con otra cita activa';
  end if;
  return new;
end;
$$;

-- Reservas antiguas sin profesional: siguen bloqueando a todo el personal,
-- pero solo al activo.
create or replace function public.sync_appointment_resource_reservations()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.appointment_resource_reservations where appointment_id = new.id;
  if new.appointment_type = 'Reserva'
     and new.status in ('Pendiente', 'Confirmada', 'En espera', 'En atención') then
    insert into public.appointment_resource_reservations (appointment_id, staff_id, appointment_range)
    select new.id, s.id,
      tstzrange(new.appointment_date, new.appointment_date + make_interval(mins => new.duration_minutes), '[)')
    from public.staff s
    where (new.staff_id is null and s.active) or s.id = new.staff_id;
  end if;
  return new;
end;
$$;

-- Disponibilidad: solo personal activo; nunca días pasados ni domingos.
create or replace function public.get_available_appointment_slots(
  p_date date,
  p_duration_minutes integer,
  p_staff_id uuid default null
)
returns table (slot timestamptz, staff_id uuid, staff_name varchar)
language plpgsql
security definer
set search_path = public
as $$
declare
  first_slot timestamptz;
  last_slot timestamptz;
begin
  if auth.uid() is null then
    raise exception 'Debes iniciar sesión para consultar disponibilidad';
  end if;
  if p_date is null or p_duration_minutes not between 15 and 480 then
    raise exception 'La fecha o duración de la cita no es válida';
  end if;
  if p_date < (now() at time zone 'America/Bogota')::date or extract(isodow from p_date) = 7 then
    return;
  end if;

  first_slot := (p_date::text || ' 08:00:00')::timestamp at time zone 'America/Bogota';
  last_slot := (p_date::text || ' 20:00:00')::timestamp at time zone 'America/Bogota';

  return query
  select slots.slot, candidates.id, candidates.name
  from generate_series(first_slot, last_slot - make_interval(mins => p_duration_minutes), interval '30 minutes') as slots(slot)
  cross join lateral (
    select s.id, s.name from public.staff s
    where s.active and (p_staff_id is null or s.id = p_staff_id)
  ) as candidates
  where slots.slot > now()
    and not exists (
      select 1 from public.appointments e
      where e.appointment_type = 'Reserva'
        and e.status in ('Pendiente', 'Confirmada', 'En espera', 'En atención')
        and (e.staff_id is null or e.staff_id = candidates.id)
        and tstzrange(e.appointment_date, e.appointment_date + make_interval(mins => e.duration_minutes), '[)')
            && tstzrange(slots.slot, slots.slot + make_interval(mins => p_duration_minutes), '[)')
    )
  order by slots.slot, candidates.name;
end;
$$;
revoke all on function public.get_available_appointment_slots(date, integer, uuid) from public, anon;
grant execute on function public.get_available_appointment_slots(date, integer, uuid) to authenticated;

-- ---------------------------------------------------------------- I5
drop policy if exists "customers create own appointments" on public.appointments;
create policy "customers create own appointments" on public.appointments
for insert to authenticated
with check (
  customer_id = (select p.customer_id from public.profiles p where p.id = auth.uid())
  and status = 'Pendiente'
  and appointment_type = 'Reserva'
  and source = 'Web'
  and checked_in_at is null
  and started_at is null
  and started_by is null
  and completed_at is null
  and completed_by is null
);
