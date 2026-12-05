-- =====================================================================
-- Horarios de la cita: el cliente ve TODAS las horas del día y elige una.
--   * Cada media hora entre 8:00 y 20:00 (hora de Bogotá).
--   * Una hora está libre si al menos un profesional activo (o el elegido)
--     no tiene otra cita que se cruce con [hora, hora + duración del servicio).
--   * Las horas ocupadas o ya pasadas se devuelven con available = false
--     para mostrarlas deshabilitadas.
--   * La reserva sigue protegida en el servidor por el trigger de conflictos
--     y la restricción EXCLUDE: dos clientes no pueden tomar la misma hora.
-- Idempotente.

drop function if exists public.get_appointment_slot_grid(date, integer, uuid);
-- =====================================================================

create or replace function public.get_appointment_slot_grid(
  p_date date,
  p_duration_minutes integer,
  p_staff_id uuid default null,
  p_service_type varchar default null
)
returns table (slot timestamptz, available boolean, staff_id uuid, staff_name varchar)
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
  if p_date < (now() at time zone 'America/Bogota')::date then
    raise exception 'Elige una fecha de hoy en adelante';
  end if;
  if extract(isodow from p_date) = 7 then
    raise exception 'Los domingos no atendemos. Elige otro día';
  end if;
  if not exists (
    select 1 from public.staff s where s.active and (p_staff_id is null or s.id = p_staff_id)
      and (p_service_type is null or coalesce(array_length(s.service_types, 1), 0) = 0
           or p_service_type = any (s.service_types))
  ) then
    raise exception 'Nadie ofrece ese servicio con esa selección. Prueba con otro profesional';
  end if;

  first_slot := (p_date::text || ' 08:00:00')::timestamp at time zone 'America/Bogota';
  last_slot := (p_date::text || ' 20:00:00')::timestamp at time zone 'America/Bogota';

  return query
  select g.slot,
         free.id is not null and g.slot > now(),
         case when g.slot > now() then free.id end,
         case when g.slot > now() then free.name end
  from generate_series(first_slot, last_slot - make_interval(mins => p_duration_minutes), interval '30 minutes') as g(slot)
  left join lateral (
    select s.id, s.name
    from public.staff s
    where s.active and (p_staff_id is null or s.id = p_staff_id)
      and (p_service_type is null or coalesce(array_length(s.service_types, 1), 0) = 0
           or p_service_type = any (s.service_types))
      and not exists (
        select 1 from public.appointments e
        where e.status in ('Pendiente', 'Confirmada', 'En espera', 'En atención')
          and (e.staff_id is null or e.staff_id = s.id)
          and tstzrange(e.appointment_date, e.appointment_date + make_interval(mins => coalesce(e.duration_minutes, 60)), '[)')
              && tstzrange(g.slot, g.slot + make_interval(mins => p_duration_minutes), '[)')
      )
    order by (
      select count(*) from public.appointments d
      where d.staff_id = s.id and d.status in ('Pendiente', 'Confirmada', 'En espera', 'En atención')
        and (d.appointment_date at time zone 'America/Bogota')::date = p_date
    ), s.name
    limit 1
  ) as free on true
  order by g.slot;
end;
$$;

revoke all on function public.get_appointment_slot_grid(date, integer, uuid, varchar) from public, anon;
grant execute on function public.get_appointment_slot_grid(date, integer, uuid, varchar) to authenticated;

-- Profesionales que el cliente puede elegir (solo nombre e id).
create or replace function public.list_bookable_staff()
returns table (id uuid, name varchar, service_types text[])
language sql
security definer
set search_path = public
stable
as $$
  select s.id, s.name, s.service_types from public.staff s where s.active order by s.name;
$$;
revoke all on function public.list_bookable_staff() from public, anon;
grant execute on function public.list_bookable_staff() to authenticated;
