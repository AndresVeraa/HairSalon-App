-- =====================================================================
-- Control de asistencia a prueba de toques equivocados:
-- 1) «Llegó» y «Empezar» solo desde 1 hora antes de la cita (antes se
--    podían tocar horas antes y la llegada contaba como «a tiempo»).
-- 2) Un cliente no puede estar «En atención» en dos citas a la vez.
-- Se valida en la base de datos, así aplica a todos los botones. Idempotente.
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
     and new.status in ('En espera', 'En atención')
     and now() < new.appointment_date - interval '60 minutes' then
    raise exception 'Esta cita es %. Puedes marcar «Llegó» o «Empezar» desde una hora antes.',
      public.format_appointment_when(new.appointment_date);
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
drop trigger if exists trg_guard_attendance_transition on public.appointments;
create trigger trg_guard_attendance_transition
  before update of status on public.appointments
  for each row execute function public.guard_attendance_transition();
