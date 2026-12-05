alter table public.appointments
  add column if not exists appointment_type varchar(20) not null default 'Reserva',
  add column if not exists started_at timestamptz,
  add column if not exists started_by uuid references auth.users(id) on delete set null,
  add column if not exists checked_in_at timestamptz,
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
end;
$$;

create or replace function public.prevent_appointment_conflict()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.appointment_type = 'Reserva'
     and (tg_op = 'INSERT' or old.appointment_date is distinct from new.appointment_date) then
    if new.appointment_date <= now() then
      raise exception 'La cita debe programarse en el futuro';
    end if;
    if extract(isodow from new.appointment_date at time zone 'America/Bogota') = 7
       or (new.appointment_date at time zone 'America/Bogota')::time not between time '08:00' and time '20:00' then
      raise exception 'El horario de atención es de lunes a sábado entre 08:00 y 20:00';
    end if;
  end if;

  if new.status in ('Pendiente', 'Confirmada', 'En espera', 'En atención')
     and new.appointment_type = 'Reserva'
     and exists (
       select 1
       from public.appointments existing
       where existing.id <> new.id
         and existing.appointment_type = 'Reserva'
         and existing.status in ('Pendiente', 'Confirmada', 'En espera', 'En atención')
         and (new.staff_id is null or existing.staff_id is null or existing.staff_id = new.staff_id)
         and tstzrange(
           existing.appointment_date,
           existing.appointment_date + make_interval(mins => existing.duration_minutes),
           '[)'
         ) && tstzrange(
           new.appointment_date,
           new.appointment_date + make_interval(mins => new.duration_minutes),
           '[)'
         )
     ) then
    raise exception 'El horario seleccionado se cruza con otra cita activa';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_prevent_appointment_conflict on public.appointments;
create trigger trg_prevent_appointment_conflict
before insert or update of appointment_date, status, staff_id, duration_minutes, appointment_type on public.appointments
for each row execute function public.prevent_appointment_conflict();

create table if not exists public.checkout_operations (
  operation_id uuid primary key,
  appointment_id uuid references public.appointments(id) on delete restrict,
  service_id uuid not null references public.services(id) on delete restrict,
  points_transaction_id uuid references public.points_transactions(id) on delete set null,
  created_at timestamptz not null default now()
);

create unique index if not exists checkout_operations_appointment_uidx
  on public.checkout_operations (appointment_id)
  where appointment_id is not null;

alter table public.checkout_operations enable row level security;

drop policy if exists "admins read checkout operations" on public.checkout_operations;
create policy "admins read checkout operations" on public.checkout_operations
for select using (exists (
  select 1 from public.profiles where id = auth.uid() and role = 'admin'
));

create or replace function public.start_appointment(p_appointment_id uuid)
returns public.appointments
language plpgsql
security definer
set search_path = public
as $$
declare
  updated public.appointments;
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and role = 'admin') then
    raise exception 'Solo un administrador puede iniciar una atención';
  end if;

  update public.appointments
  set status = 'En atención',
      started_at = coalesce(started_at, now()),
      started_by = coalesce(started_by, auth.uid())
  where id = p_appointment_id
    and status in ('Pendiente', 'Confirmada', 'En espera')
  returning * into updated;

  if not found then
    select * into updated from public.appointments where id = p_appointment_id;
    if not found then raise exception 'La atención no existe'; end if;
  end if;
  return updated;
end;
$$;

revoke all on function public.start_appointment(uuid) from public, anon;
grant execute on function public.start_appointment(uuid) to authenticated;

create or replace function public.complete_appointment_with_service(
  p_appointment_id uuid,
  p_price numeric,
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
  existing_service public.services;
  existing_operation public.checkout_operations;
  created_service public.services;
  points_entry public.points_transactions;
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and role = 'admin') then
    raise exception 'Solo un administrador puede cerrar una atención';
  end if;
  if p_operation_id is null then
    raise exception 'Se requiere un identificador estable de cierre';
  end if;
  if p_price is null or p_price < 0 or p_payment_method not in ('Efectivo', 'Nequi') then
    raise exception 'El precio o método de pago no es válido';
  end if;

  select * into existing_operation
  from public.checkout_operations
  where operation_id = p_operation_id;
  if found then
    select * into existing_service from public.services where id = existing_operation.service_id;
    return existing_service;
  end if;

  select * into existing_service
  from public.services
  where appointment_id = p_appointment_id;
  if found then return existing_service; end if;

  select * into current_appointment
  from public.appointments
  where id = p_appointment_id
  for update;
  if not found then raise exception 'La atención no existe'; end if;
  if current_appointment.status = 'Completada' then
    raise exception 'La atención ya fue cerrada';
  end if;
  if current_appointment.status not in ('Confirmada', 'En espera', 'En atención') then
    raise exception 'La atención no está lista para cerrarse';
  end if;
  if current_appointment.appointment_type = 'Reserva'
     and current_appointment.appointment_date > now() then
    raise exception 'La cita todavía no ha alcanzado su hora programada';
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

  select * into points_entry
  from public.points_transactions
  where service_id = created_service.id
  order by created_at desc
  limit 1;

  update public.appointments
  set status = 'Completada',
      completed_at = now(),
      completed_by = auth.uid()
  where id = p_appointment_id;

  insert into public.checkout_operations (
    operation_id, appointment_id, service_id, points_transaction_id
  )
  values (
    p_operation_id, p_appointment_id, created_service.id, points_entry.id
  );

  return created_service;
end;
$$;

revoke all on function public.complete_appointment_with_service(uuid, numeric, varchar, text, uuid) from public, anon;
grant execute on function public.complete_appointment_with_service(uuid, numeric, varchar, text, uuid) to authenticated;
