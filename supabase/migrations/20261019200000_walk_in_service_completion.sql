alter table public.appointments
  add column if not exists appointment_type varchar(20) not null default 'Reserva',
  add column if not exists checked_in_at timestamptz,
  add column if not exists started_at timestamptz,
  add column if not exists completed_at timestamptz,
  add column if not exists completed_by uuid references auth.users(id) on delete set null;

alter table public.services
  add column if not exists appointment_id uuid references public.appointments(id) on delete set null;

create unique index if not exists services_appointment_id_uidx
  on public.services (appointment_id)
  where appointment_id is not null;

do $$
begin
  if exists (
    select 1 from pg_constraint
    where conrelid = 'public.appointments'::regclass
      and conname = 'appointments_status_check'
  ) then
    alter table public.appointments drop constraint appointments_status_check;
  end if;
  alter table public.appointments
    add constraint appointments_status_check
    check (status in ('Pendiente', 'Confirmada', 'En espera', 'En atención', 'Rechazada', 'Cancelada', 'No asistió', 'Completada'));

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.appointments'::regclass
      and conname = 'appointments_type_check'
  ) then
    alter table public.appointments
      add constraint appointments_type_check
      check (appointment_type in ('Reserva', 'Walk-in'));
  end if;
end;
$$;

create or replace function public.prevent_appointment_conflict()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.appointment_type = 'Reserva' and new.appointment_date <= now() then
    raise exception 'La cita debe programarse en el futuro';
  end if;

  if extract(isodow from new.appointment_date at time zone 'America/Bogota') = 7
     or (new.appointment_date at time zone 'America/Bogota')::time not between time '08:00' and time '20:00' then
    raise exception 'El horario de atención es de lunes a sábado entre 08:00 y 20:00';
  end if;

  if new.status in ('Pendiente', 'Confirmada', 'En espera', 'En atención')
     and exists (
       select 1
       from public.appointments existing
       where existing.id <> new.id
         and existing.status in ('Pendiente', 'Confirmada', 'En espera', 'En atención')
         and (new.staff_id is null or existing.staff_id is null or existing.staff_id = new.staff_id)
         and tstzrange(existing.appointment_date,
           existing.appointment_date + make_interval(mins => existing.duration_minutes), '[)')
           && tstzrange(new.appointment_date,
           new.appointment_date + make_interval(mins => new.duration_minutes), '[)')
     ) then
    raise exception 'El horario seleccionado se cruza con otra atención activa';
  end if;
  return new;
end;
$$;

create or replace function public.create_walk_in_appointment(
  p_customer_id uuid,
  p_client_name varchar,
  p_service_type varchar,
  p_staff_id uuid,
  p_duration_minutes integer
)
returns public.appointments
language plpgsql
security definer
set search_path = public
as $$
declare
  created public.appointments;
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and role = 'admin') then
    raise exception 'Solo un administrador puede registrar una atención sin cita';
  end if;
  if p_staff_id is null or nullif(trim(p_client_name), '') is null or nullif(trim(p_service_type), '') is null then
    raise exception 'Cliente, servicio y profesional son obligatorios';
  end if;
  insert into public.appointments (
    customer_id, client_name, service_type, appointment_date, source, status,
    staff_id, duration_minutes, appointment_type, checked_in_at
  )
  values (
    p_customer_id, trim(p_client_name), trim(p_service_type), now(), 'Walk-in',
    'En espera', p_staff_id, p_duration_minutes, 'Walk-in', now()
  )
  returning * into created;
  return created;
end;
$$;

create or replace function public.complete_appointment_with_service(
  p_appointment_id uuid,
  p_price numeric,
  p_payment_method varchar,
  p_notes text default null
)
returns public.services
language plpgsql
security definer
set search_path = public
as $$
declare
  current_appointment public.appointments;
  created_service public.services;
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and role = 'admin') then
    raise exception 'Solo un administrador puede cerrar una atención';
  end if;
  if p_price is null or p_price < 0 or p_payment_method not in ('Efectivo', 'Nequi') then
    raise exception 'El precio o método de pago no es válido';
  end if;

  select * into current_appointment
  from public.appointments
  where id = p_appointment_id
  for update;
  if not found then
    raise exception 'La atención no existe';
  end if;
  if current_appointment.status = 'Completada' or exists (
    select 1 from public.services where appointment_id = p_appointment_id
  ) then
    raise exception 'La atención ya fue cerrada';
  end if;
  if current_appointment.status not in ('Confirmada', 'En espera', 'En atención') then
    raise exception 'La atención no está lista para cerrarse';
  end if;

  insert into public.services (
    client_name, customer_id, staff_id, service_type, price, payment_method,
    notes, created_at, appointment_id
  )
  values (
    current_appointment.client_name, current_appointment.customer_id,
    current_appointment.staff_id, current_appointment.service_type, p_price,
    p_payment_method, p_notes, now(), p_appointment_id
  )
  returning * into created_service;

  update public.appointments
  set status = 'Completada', completed_at = now(), completed_by = auth.uid()
  where id = p_appointment_id;
  return created_service;
end;
$$;

create or replace function public.list_customer_service_history()
returns table (
  service_type varchar,
  price numeric,
  created_at timestamptz,
  staff_name varchar
)
language sql
security definer
set search_path = public
as $$
  select s.service_type, s.price, s.created_at, st.name
  from public.services s
  left join public.staff st on st.id = s.staff_id
  where s.customer_id = (select customer_id from public.profiles where id = auth.uid())
  order by s.created_at desc
  limit 20;
$$;

revoke all on function public.create_walk_in_appointment(uuid, varchar, varchar, uuid, integer) from public, anon;
grant execute on function public.create_walk_in_appointment(uuid, varchar, varchar, uuid, integer) to authenticated;
revoke all on function public.complete_appointment_with_service(uuid, numeric, varchar, text) from public, anon;
grant execute on function public.complete_appointment_with_service(uuid, numeric, varchar, text) to authenticated;
revoke all on function public.list_customer_service_history() from public, anon;
grant execute on function public.list_customer_service_history() to authenticated;
