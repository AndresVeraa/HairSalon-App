-- =====================================================================
-- Solicitudes sobre citas y avisos
--   Cancelación: el cliente la pide ("Cancelación pedida"); la hora sigue
--     reservada hasta que el salón la acepte o mantenga la cita.
--   Cambio de hora: el profesional (o el cliente, como contrapropuesta)
--     propone otra hora libre; queda apartada. La otra parte la acepta,
--     propone otra o cancela. Sin respuesta 2 h antes de la hora propuesta,
--     se libera y la cita queda marcada "Sin respuesta".
--   Avisos (notifications): al profesional cuando le agendan o le piden algo;
--     al cliente cuando confirman, rechazan, cancelan o le proponen cambio.
--   El estado de la cita no cambia de lista: la solicitud va en
--     appointments.request_state ('cancelacion', 'cambio', 'sin_respuesta').
--   WhatsApp del cliente: set_my_phone() para que el salón pueda escribirle.
-- Idempotente.
-- =====================================================================

alter table public.appointments
  add column if not exists request_state varchar(20),
  add column if not exists proposed_date timestamptz,
  add column if not exists proposed_by varchar(10),
  add column if not exists proposal_note varchar(200),
  add column if not exists cancel_reason varchar(200);
alter table public.appointments drop constraint if exists appointments_request_state_check;
alter table public.appointments add constraint appointments_request_state_check
  check (request_state is null or request_state in ('cancelacion', 'cambio', 'sin_respuesta'));
alter table public.appointments drop constraint if exists appointments_proposed_by_check;
alter table public.appointments add constraint appointments_proposed_by_check
  check (proposed_by is null or proposed_by in ('salon', 'cliente'));

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid references public.customers(id) on delete cascade,
  staff_id uuid references public.staff(id) on delete cascade,
  for_salon boolean not null default false,
  appointment_id uuid references public.appointments(id) on delete cascade,
  kind varchar(30) not null,
  title varchar(150) not null,
  body varchar(400) not null,
  phone varchar(30),
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index if not exists notifications_customer_idx on public.notifications (customer_id, created_at desc);
create index if not exists notifications_staff_idx on public.notifications (staff_id, created_at desc);
alter table public.notifications enable row level security;
drop policy if exists "read own notifications" on public.notifications;
create policy "read own notifications" on public.notifications for select using (
  exists (select 1 from public.profiles p where p.id = auth.uid() and (
    (p.role = 'client' and p.customer_id = notifications.customer_id)
    or (p.role = 'admin' and notifications.customer_id is null and (
      notifications.for_salon or p.staff_id is null or notifications.staff_id is null or notifications.staff_id = p.staff_id))
  ))
);

-- "sáb 5 dic, 9:00 a. m." en hora de Bogotá
create or replace function public.format_appointment_when(p_at timestamptz)
returns text
language sql
immutable
as $$
  select (array['dom','lun','mar','mié','jue','vie','sáb'])[extract(dow from p_at at time zone 'America/Bogota')::int + 1]
    || ' ' || extract(day from p_at at time zone 'America/Bogota')::int
    || ' ' || (array['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'])[extract(month from p_at at time zone 'America/Bogota')::int]
    || ', ' || ((extract(hour from p_at at time zone 'America/Bogota')::int + 11) % 12 + 1)
    || ':' || lpad(extract(minute from p_at at time zone 'America/Bogota')::int::text, 2, '0')
    || case when extract(hour from p_at at time zone 'America/Bogota') < 12 then ' a. m.' else ' p. m.' end;
$$;

create or replace function public.notify_appointment(p_appointment public.appointments, p_to text, p_kind text, p_title text, p_extra text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  staff_name text;
  customer_phone text;
  line text;
begin
  select name into staff_name from public.staff where id = p_appointment.staff_id;
  select phone into customer_phone from public.customers where id = p_appointment.customer_id;
  line := coalesce(p_appointment.client_name, 'Cliente') || ' · ' || p_appointment.service_type || ' · '
    || public.format_appointment_when(p_appointment.appointment_date)
    || coalesce(' · con ' || staff_name, '')
    || coalesce('. ' || p_extra, '');
  if p_to = 'cliente' then
    if p_appointment.customer_id is null then return; end if;
    insert into public.notifications (customer_id, appointment_id, kind, title, body)
    values (p_appointment.customer_id, p_appointment.id, p_kind, p_title, line);
  else
    insert into public.notifications (staff_id, for_salon, appointment_id, kind, title, body, phone)
    values (p_appointment.staff_id, p_appointment.staff_id is null, p_appointment.id, p_kind, p_title, line, customer_phone);
  end if;
end;
$$;
revoke all on function public.notify_appointment(public.appointments, text, text, text, text) from public, anon, authenticated;

-- Avisos automáticos por cambios de la cita.
create or replace function public.notify_appointment_changes()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    if new.appointment_type = 'Reserva' and new.status = 'Pendiente' then
      perform public.notify_appointment(new, 'salon', 'nueva', 'Nueva cita');
    end if;
    return new;
  end if;
  if new.status is distinct from old.status then
    if new.status = 'Confirmada' and old.status = 'Pendiente' then
      perform public.notify_appointment(new, 'cliente', 'confirmada', 'Tu cita quedó confirmada');
    elsif new.status = 'Rechazada' then
      perform public.notify_appointment(new, 'cliente', 'rechazada', 'No pudimos confirmar tu cita', 'Escríbenos o pide otra hora');
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists trg_notify_appointment_changes on public.appointments;
create trigger trg_notify_appointment_changes
  after insert or update of status on public.appointments
  for each row execute function public.notify_appointment_changes();

create or replace function public.is_appointment_owner(p_appointment public.appointments)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'client' and p.customer_id = p_appointment.customer_id);
$$;
revoke all on function public.is_appointment_owner(public.appointments) from public, anon, authenticated;

-- ------------------------------------------------------------ Cancelación
create or replace function public.request_appointment_cancellation(p_appointment_id uuid, p_reason text default null)
returns public.appointments
language plpgsql
security definer
set search_path = public
as $$
declare
  a public.appointments;
begin
  select * into a from public.appointments where id = p_appointment_id for update;
  if not found or not public.is_appointment_owner(a) then raise exception 'No encontramos esa cita'; end if;
  if a.status not in ('Pendiente', 'Confirmada') or a.appointment_date < now() then
    raise exception 'Esta cita ya no se puede cancelar. Llama al salón';
  end if;
  -- Si el salón propuso un cambio, el cliente puede cancelar directo.
  if a.request_state = 'cambio' and a.proposed_by = 'salon' then
    update public.appointments set status = 'Cancelada', request_state = null, proposed_date = null, proposed_by = null,
      cancel_reason = nullif(trim(coalesce(p_reason, '')), '')
    where id = a.id returning * into a;
    perform public.notify_appointment(a, 'salon', 'cancelada', 'Cancelaron la cita', 'No aceptó el cambio de hora');
    return a;
  end if;
  update public.appointments set request_state = 'cancelacion', cancel_reason = nullif(trim(coalesce(p_reason, '')), '')
  where id = a.id returning * into a;
  perform public.notify_appointment(a, 'salon', 'cancelacion', 'Piden cancelar una cita', 'Motivo: ' || coalesce(a.cancel_reason, 'sin motivo'));
  return a;
end;
$$;
revoke all on function public.request_appointment_cancellation(uuid, text) from public, anon;
grant execute on function public.request_appointment_cancellation(uuid, text) to authenticated;

create or replace function public.resolve_appointment_cancellation(p_appointment_id uuid, p_accept boolean)
returns public.appointments
language plpgsql
security definer
set search_path = public
as $$
declare
  a public.appointments;
begin
  if not public.is_admin() then raise exception 'Solo el salón puede responder la cancelación'; end if;
  select * into a from public.appointments where id = p_appointment_id for update;
  if not found or a.request_state is distinct from 'cancelacion' then raise exception 'No hay cancelación pedida para esa cita'; end if;
  if p_accept then
    update public.appointments set status = 'Cancelada', request_state = null where id = a.id returning * into a;
    perform public.notify_appointment(a, 'cliente', 'cancelada', 'Tu cita fue cancelada');
  else
    update public.appointments set request_state = null where id = a.id returning * into a;
    perform public.notify_appointment(a, 'cliente', 'mantenida', 'El salón mantuvo tu cita', 'Si no puedes ir, llámanos');
  end if;
  return a;
end;
$$;
revoke all on function public.resolve_appointment_cancellation(uuid, boolean) from public, anon;
grant execute on function public.resolve_appointment_cancellation(uuid, boolean) to authenticated;

-- --------------------------------------------------------- Cambio de hora
create or replace function public.propose_appointment_time(p_appointment_id uuid, p_new_date timestamptz, p_note text default null)
returns public.appointments
language plpgsql
security definer
set search_path = public
as $$
declare
  a public.appointments;
  who text;
  local_ts timestamp;
begin
  select * into a from public.appointments where id = p_appointment_id for update;
  if not found then raise exception 'No encontramos esa cita'; end if;
  if public.is_admin() then who := 'salon';
  elsif public.is_appointment_owner(a) then who := 'cliente';
  else raise exception 'No puedes cambiar esta cita'; end if;
  if a.status not in ('Pendiente', 'Confirmada') then raise exception 'Esta cita ya no se puede cambiar'; end if;
  if who = 'cliente' and not (a.request_state = 'cambio' and a.proposed_by = 'salon') then
    raise exception 'Para cambiar la hora, pide una cita nueva o espera la propuesta del salón';
  end if;
  if p_new_date is null or p_new_date < now() + interval '2 hours' then
    raise exception 'Elige una hora con al menos 2 horas de anticipación';
  end if;
  local_ts := p_new_date at time zone 'America/Bogota';
  if extract(isodow from local_ts) = 7 or local_ts::time < time '08:00'
     or (local_ts + make_interval(mins => coalesce(a.duration_minutes, 60)))::time > time '20:00' then
    raise exception 'Esa hora está fuera del horario del salón';
  end if;
  if exists (
    select 1 from public.appointments e
    where e.id <> a.id and e.status in ('Pendiente', 'Confirmada', 'En espera', 'En atención')
      and (e.staff_id is null or a.staff_id is null or e.staff_id = a.staff_id)
      and (
        tstzrange(e.appointment_date, e.appointment_date + make_interval(mins => coalesce(e.duration_minutes, 60)), '[)')
          && tstzrange(p_new_date, p_new_date + make_interval(mins => coalesce(a.duration_minutes, 60)), '[)')
        or (e.request_state = 'cambio' and e.proposed_date is not null and
          tstzrange(e.proposed_date, e.proposed_date + make_interval(mins => coalesce(e.duration_minutes, 60)), '[)')
            && tstzrange(p_new_date, p_new_date + make_interval(mins => coalesce(a.duration_minutes, 60)), '[)'))
      )
  ) then
    raise exception 'Esa hora ya está ocupada. Elige otra';
  end if;
  update public.appointments
  set request_state = 'cambio', proposed_date = p_new_date, proposed_by = who,
      proposal_note = nullif(trim(coalesce(p_note, '')), '')
  where id = a.id returning * into a;
  if who = 'salon' then
    perform public.notify_appointment(a, 'cliente', 'cambio', 'Te proponen otra hora',
      'Nueva hora: ' || public.format_appointment_when(p_new_date) || coalesce('. ' || a.proposal_note, ''));
  else
    perform public.notify_appointment(a, 'salon', 'cambio', 'El cliente propone otra hora',
      'Nueva hora: ' || public.format_appointment_when(p_new_date) || coalesce('. ' || a.proposal_note, ''));
  end if;
  return a;
end;
$$;
revoke all on function public.propose_appointment_time(uuid, timestamptz, text) from public, anon;
grant execute on function public.propose_appointment_time(uuid, timestamptz, text) to authenticated;

create or replace function public.accept_appointment_proposal(p_appointment_id uuid)
returns public.appointments
language plpgsql
security definer
set search_path = public
as $$
declare
  a public.appointments;
  who text;
begin
  select * into a from public.appointments where id = p_appointment_id for update;
  if not found or a.request_state is distinct from 'cambio' then raise exception 'Esa propuesta ya no está vigente'; end if;
  if public.is_admin() then who := 'salon';
  elsif public.is_appointment_owner(a) then who := 'cliente';
  else raise exception 'No puedes responder esta propuesta'; end if;
  if who = a.proposed_by then raise exception 'Espera la respuesta de la otra parte'; end if;
  update public.appointments
  set appointment_date = a.proposed_date, status = 'Confirmada', request_state = null,
      proposed_date = null, proposed_by = null, proposal_note = null
  where id = a.id returning * into a;
  if who = 'cliente' then
    perform public.notify_appointment(a, 'salon', 'aceptada', 'Aceptaron el cambio de hora');
  else
    perform public.notify_appointment(a, 'cliente', 'aceptada', 'Tu nueva hora quedó confirmada');
  end if;
  return a;
end;
$$;
revoke all on function public.accept_appointment_proposal(uuid) from public, anon;
grant execute on function public.accept_appointment_proposal(uuid) to authenticated;

-- Propuestas sin respuesta 2 h antes de la hora propuesta: se libera la hora.
create or replace function public.expire_appointment_proposals()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  a public.appointments;
begin
  for a in
    update public.appointments
    set request_state = 'sin_respuesta', proposed_date = null
    where request_state = 'cambio' and proposed_date < now() + interval '2 hours'
    returning *
  loop
    perform public.notify_appointment(a, 'salon', 'sin_respuesta', 'Sin respuesta al cambio de hora', 'Llama al cliente');
  end loop;
end;
$$;
revoke all on function public.expire_appointment_proposals() from public, anon;
grant execute on function public.expire_appointment_proposals() to authenticated;

-- --------------------------------------------------------------- Avisos
create or replace function public.get_my_notifications(p_limit integer default 30)
returns setof public.notifications
language plpgsql
security definer
set search_path = public
as $$
declare
  me public.profiles;
begin
  perform public.expire_appointment_proposals();
  select * into me from public.profiles where id = auth.uid();
  if not found then return; end if;
  return query
  select n.* from public.notifications n
  where (me.role = 'client' and n.customer_id = me.customer_id)
     or (me.role = 'admin' and n.customer_id is null and (n.for_salon or me.staff_id is null or n.staff_id is null or n.staff_id = me.staff_id))
  order by n.created_at desc
  limit least(greatest(coalesce(p_limit, 30), 1), 100);
end;
$$;
revoke all on function public.get_my_notifications(integer) from public, anon;
grant execute on function public.get_my_notifications(integer) to authenticated;

create or replace function public.mark_notifications_read(p_ids uuid[])
returns void
language sql
security definer
set search_path = public
as $$
  update public.notifications n set read_at = now()
  where n.id = any (p_ids) and n.read_at is null
    and n.id in (select g.id from public.get_my_notifications(100) g);
$$;
revoke all on function public.mark_notifications_read(uuid[]) from public, anon;
grant execute on function public.mark_notifications_read(uuid[]) to authenticated;

-- ------------------------------------------------------- WhatsApp cliente
create or replace function public.set_my_phone(p_phone text)
returns public.customers
language plpgsql
security definer
set search_path = public
as $$
declare
  digits text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  c public.customers;
begin
  if length(digits) < 7 or length(digits) > 15 then raise exception 'Escribe un número de WhatsApp válido'; end if;
  update public.customers set phone = digits
  where id = (select customer_id from public.profiles where id = auth.uid() and role = 'client')
  returning * into c;
  if not found then raise exception 'No encontramos tu tarjeta'; end if;
  return c;
exception when unique_violation then
  raise exception 'Ese número ya está registrado en otra tarjeta';
end;
$$;
revoke all on function public.set_my_phone(text) from public, anon;
grant execute on function public.set_my_phone(text) to authenticated;

-- El cliente ya no cancela directo: ahora pide la cancelación.
drop function if exists public.cancel_my_appointment(uuid);

-- Horarios: las horas propuestas en un cambio cuentan como ocupadas.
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
  perform public.expire_appointment_proposals();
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
          and (
            tstzrange(e.appointment_date, e.appointment_date + make_interval(mins => coalesce(e.duration_minutes, 60)), '[)')
              && tstzrange(g.slot, g.slot + make_interval(mins => p_duration_minutes), '[)')
            -- Una hora propuesta en un cambio queda apartada mientras se responde.
            or (e.request_state = 'cambio' and e.proposed_date is not null and
              tstzrange(e.proposed_date, e.proposed_date + make_interval(mins => coalesce(e.duration_minutes, 60)), '[)')
                && tstzrange(g.slot, g.slot + make_interval(mins => p_duration_minutes), '[)'))
          )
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
