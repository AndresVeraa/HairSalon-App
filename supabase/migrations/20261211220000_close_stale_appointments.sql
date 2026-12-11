-- =====================================================================
-- Citas que quedaron abiertas de días anteriores:
-- 1) «Llegó» y «Empezar» ya no se pueden tocar en una cita de otro día
--    (antes se anotaba una llegada de hoy en una cita del miércoles y
--    contaba como «tarde» en la reputación del cliente).
-- 2) close_open_appointment(): cierra la cita con «No vino» o
--    «Cerrar sin cobrar» (sin afectar la reputación del cliente).
-- Idempotente.
-- =====================================================================
create or replace function public.guard_attendance_transition()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.status is not distinct from old.status then return new; end if;

  if new.appointment_type = 'Reserva'
     and old.status in ('Pendiente', 'Confirmada')
     and new.status in ('En espera', 'En atención') then
    if (new.appointment_date at time zone 'America/Bogota')::date < (now() at time zone 'America/Bogota')::date then
      raise exception 'Esta cita era %. Ciérrala con «No vino» o «Cerrar sin cobrar».',
        public.format_appointment_when(new.appointment_date);
    end if;
    if now() < new.appointment_date - interval '60 minutes' then
      raise exception 'Esta cita es %. Puedes marcar «Llegó» o «Empezar» desde una hora antes.',
        public.format_appointment_when(new.appointment_date);
    end if;
  end if;

  if new.status = 'En atención' and new.customer_id is not null and exists (
    select 1 from public.appointments x
    where x.customer_id = new.customer_id and x.id <> new.id and x.status = 'En atención'
  ) then
    raise exception 'Este cliente ya está en atención en otra cita. Termina y cobra esa primero.';
  end if;
  return new;
end;
$$;

-- p_outcome: 'no_vino' (cuenta como falta) | 'sin_cobrar' (se cierra sin afectar al cliente)
create or replace function public.close_open_appointment(p_appointment_id uuid, p_outcome text)
returns public.appointments
language plpgsql
security definer
set search_path = public
as $$
declare
  a public.appointments;
begin
  if not public.is_admin() then raise exception 'Solo el salón puede cerrar citas'; end if;
  select * into a from public.appointments where id = p_appointment_id for update;
  if not found then raise exception 'No encontramos esa cita'; end if;
  if a.status not in ('Confirmada', 'En espera', 'En atención') then
    return a; -- ya estaba cerrada (doble toque)
  end if;

  if p_outcome = 'no_vino' then
    if a.status <> 'Confirmada' or a.appointment_date > now() then
      raise exception '«No vino» solo sirve para citas que ya pasaron y no tienen llegada anotada.';
    end if;
    update public.appointments set status = 'No asistió' where id = a.id returning * into a;
  elsif p_outcome = 'sin_cobrar' then
    update public.appointments
    set status = 'Cancelada', checked_in_at = null, started_at = null, cancel_requested_at = null
    where id = a.id returning * into a;
  else
    raise exception 'Opción no válida';
  end if;
  return a;
end;
$$;
revoke all on function public.close_open_appointment(uuid, text) from public, anon;
grant execute on function public.close_open_appointment(uuid, text) to authenticated;
