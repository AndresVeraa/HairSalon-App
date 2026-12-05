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
      where existing.status in ('Pendiente', 'Confirmada')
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
