alter table public.appointments
  add column if not exists staff_id uuid references public.staff(id) on delete restrict,
  add column if not exists duration_minutes integer not null default 60;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.appointments'::regclass
      and conname = 'appointments_duration_check'
  ) then
    alter table public.appointments
      add constraint appointments_duration_check
      check (duration_minutes between 15 and 480);
  end if;
end;
$$;

create index if not exists appointments_staff_date_idx
  on public.appointments (staff_id, appointment_date, status);

create or replace function public.prevent_appointment_conflict()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.appointment_date <= now() then
    raise exception 'La cita debe programarse en el futuro';
  end if;

  if extract(isodow from new.appointment_date at time zone 'America/Bogota') = 7
     or (new.appointment_date at time zone 'America/Bogota')::time not between time '08:00' and time '20:00' then
    raise exception 'El horario de atención es de lunes a sábado entre 08:00 y 20:00';
  end if;

  if new.status in ('Pendiente', 'Confirmada')
     and exists (
       select 1
       from public.appointments existing
       where existing.id <> new.id
         and existing.status in ('Pendiente', 'Confirmada')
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
before insert or update of appointment_date, status, staff_id, duration_minutes on public.appointments
for each row execute function public.prevent_appointment_conflict();

create or replace function public.get_available_appointment_slots(
  p_date date,
  p_duration_minutes integer,
  p_staff_id uuid default null
)
returns table (
  slot timestamptz,
  staff_id uuid,
  staff_name varchar
)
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

  first_slot := ((p_date::text || ' 08:00:00')::timestamp at time zone 'America/Bogota');
  last_slot := ((p_date::text || ' 20:00:00')::timestamp at time zone 'America/Bogota');

  if extract(isodow from first_slot at time zone 'America/Bogota') = 7 then
    return;
  end if;

  return query
  select slots.slot, candidates.id, candidates.name
  from generate_series(
    first_slot,
    last_slot - make_interval(mins => p_duration_minutes),
    interval '30 minutes'
  ) as slots(slot)
  cross join lateral (
    select s.id, s.name
    from public.staff s
    where p_staff_id is null or s.id = p_staff_id
  ) as candidates
  where slots.slot > now()
    and not exists (
      select 1
      from public.appointments existing
      where existing.status in ('Pendiente', 'Confirmada', 'En espera', 'En atención')
        and (existing.staff_id is null or existing.staff_id = candidates.id)
        and tstzrange(
          existing.appointment_date,
          existing.appointment_date + make_interval(mins => existing.duration_minutes),
          '[)'
        ) && tstzrange(
          slots.slot,
          slots.slot + make_interval(mins => p_duration_minutes),
          '[)'
        )
    )
  order by slots.slot, candidates.name;
end;
$$;

revoke all on function public.get_available_appointment_slots(date, integer, uuid) from public, anon;
grant execute on function public.get_available_appointment_slots(date, integer, uuid) to authenticated;
