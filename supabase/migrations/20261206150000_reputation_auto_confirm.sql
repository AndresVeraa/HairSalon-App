-- =====================================================================
-- Reputación del cliente y citas que se confirman solas.
--   Cada cita deja una marca: cumplió (llegó hasta 20 min después de la
--   hora), llegó tarde, no vino o canceló tarde (menos de 3 h antes).
--   Se cuentan solo las citas desde el 6 de diciembre de 2026.
--   Grupos (últimas 5 citas con marca):
--     cumplido   -> ya vino 2+ veces y sin fallos: su cita se confirma sola.
--     incumplido -> faltó sin avisar, o 2+ fallos (tarde / canceló tarde):
--                   su cita siempre la decide una persona.
--     nuevo      -> el resto: queda por confirmar; si nadie responde en
--                   30 min, se confirma sola.
--   Cancelaciones del cliente: se aceptan al instante y la hora se libera.
--   La dueña puede apagar todo en Ajustes (booking_rules.auto_confirm).
-- Idempotente.
-- =====================================================================

create table if not exists public.booking_rules (
  id smallint primary key default 1 check (id = 1),
  auto_confirm boolean not null default true,
  on_time_minutes integer not null default 20,
  silence_minutes integer not null default 30,
  min_lead_hours integer not null default 2,
  late_cancel_hours integer not null default 3,
  reputation_since date not null default date '2026-12-06',
  updated_at timestamptz not null default now()
);
insert into public.booking_rules (id) values (1) on conflict (id) do nothing;
alter table public.booking_rules enable row level security;
drop policy if exists "booking rules: lectura" on public.booking_rules;
create policy "booking rules: lectura" on public.booking_rules for select to authenticated using (true);

alter table public.appointments
  add column if not exists auto_confirmed boolean not null default false,
  add column if not exists cancel_requested_at timestamptz,
  add column if not exists cancelled_at timestamptz,
  add column if not exists late_cancel boolean not null default false,
  add column if not exists urgent_notified boolean not null default false;

create or replace function public.set_auto_confirm(p_on boolean)
returns public.booking_rules
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.booking_rules;
begin
  if not public.is_salon_manager() then raise exception 'Solo la dueña puede cambiar esto'; end if;
  update public.booking_rules set auto_confirm = coalesce(p_on, true), updated_at = now() where id = 1 returning * into r;
  return r;
end;
$$;
revoke all on function public.set_auto_confirm(boolean) from public, anon;
grant execute on function public.set_auto_confirm(boolean) to authenticated;

-- ------------------------------------------------------------ Reputación
create or replace function public.customer_reputation(p_customer_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  r public.booking_rules;
  attended integer;
  on_time integer := 0;
  late integer := 0;
  no_show integer := 0;
  late_cancel integer := 0;
  level text;
  ev record;
begin
  select * into r from public.booking_rules where id = 1;
  if p_customer_id is null then return null; end if;

  select count(*)::integer into attended
  from public.appointments a
  where a.customer_id = p_customer_id
    and a.appointment_type = 'Reserva'
    and a.appointment_date >= r.reputation_since::timestamp at time zone 'America/Bogota'
    and a.status in ('En espera', 'En atención', 'Completada');

  for ev in
    select a.status, a.late_cancel, a.checked_in_at, a.appointment_date
    from public.appointments a
    where a.customer_id = p_customer_id
      and a.appointment_type = 'Reserva'
      and a.appointment_date >= r.reputation_since::timestamp at time zone 'America/Bogota'
      and (a.status in ('En espera', 'En atención', 'Completada', 'No asistió')
           or (a.status = 'Cancelada' and a.late_cancel))
    order by a.appointment_date desc
    limit 5
  loop
    if ev.status = 'No asistió' then
      no_show := no_show + 1;
    elsif ev.status = 'Cancelada' then
      late_cancel := late_cancel + 1;
    elsif ev.checked_in_at is not null
      and ev.checked_in_at > ev.appointment_date + make_interval(mins => r.on_time_minutes) then
      late := late + 1;
    else
      on_time := on_time + 1;
    end if;
  end loop;

  level := case
    when no_show > 0 or late + late_cancel >= 2 then 'incumplido'
    when attended >= 2 and late + late_cancel = 0 then 'cumplido'
    else 'nuevo'
  end;
  return jsonb_build_object('level', level, 'attended', attended, 'on_time', on_time,
    'late', late, 'no_show', no_show, 'late_cancel', late_cancel);
end;
$$;
revoke all on function public.customer_reputation(uuid) from public, anon, authenticated;

create or replace function public.get_my_reputation()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select public.customer_reputation(p.customer_id)
  from public.profiles p where p.id = auth.uid() and p.role = 'client';
$$;
revoke all on function public.get_my_reputation() from public, anon;
grant execute on function public.get_my_reputation() to authenticated;

create or replace function public.get_customer_reputations(p_ids uuid[])
returns table (customer_id uuid, reputation jsonb)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'Solo el salón puede ver esto'; end if;
  return query
  select x.id, public.customer_reputation(x.id)
  from (select distinct unnest(coalesce(p_ids, '{}')) as id) x
  where x.id is not null;
end;
$$;
revoke all on function public.get_customer_reputations(uuid[]) from public, anon;
grant execute on function public.get_customer_reputations(uuid[]) to authenticated;

-- ------------------------------------------- Marcas de cancelación (horas)
create or replace function public.track_appointment_cancellation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  hours integer;
begin
  select late_cancel_hours into hours from public.booking_rules where id = 1;
  if new.request_state = 'cancelacion' and old.request_state is distinct from 'cancelacion' then
    new.cancel_requested_at := coalesce(new.cancel_requested_at, now());
  end if;
  if new.status = 'Cancelada' and old.status is distinct from 'Cancelada' then
    new.cancelled_at := now();
    new.late_cancel := new.cancel_requested_at is not null
      and new.cancel_requested_at > old.appointment_date - make_interval(hours => coalesce(hours, 3));
  end if;
  return new;
end;
$$;
drop trigger if exists trg_track_appointment_cancellation on public.appointments;
create trigger trg_track_appointment_cancellation
  before update on public.appointments
  for each row execute function public.track_appointment_cancellation();

-- ------------------------------------- Confirmación al crear (cumplidos)
-- Corre después del aviso "Nueva cita" (orden alfabético de triggers).
create or replace function public.auto_confirm_new_appointment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.booking_rules;
begin
  select * into r from public.booking_rules where id = 1;
  if not r.auto_confirm or new.appointment_type <> 'Reserva' or new.status <> 'Pendiente'
     or new.customer_id is null
     or new.appointment_date < now() + make_interval(hours => r.min_lead_hours) then
    return null;
  end if;
  if public.customer_reputation(new.customer_id)->>'level' = 'cumplido' then
    update public.appointments set status = 'Confirmada', auto_confirmed = true where id = new.id;
    update public.notifications
    set title = 'Nueva cita · se confirmó sola', body = body || '. Cliente cumplido'
    where appointment_id = new.id and kind = 'nueva';
  end if;
  return null;
end;
$$;
drop trigger if exists zz_auto_confirm_new_appointment on public.appointments;
create trigger zz_auto_confirm_new_appointment
  after insert on public.appointments
  for each row execute function public.auto_confirm_new_appointment();

-- ------------------------------ Reglas que corren solas (al abrir la app)
create or replace function public.run_appointment_rules()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.booking_rules;
  a public.appointments;
  owner_staff uuid;
begin
  select * into r from public.booking_rules where id = 1;
  if not r.auto_confirm then return; end if;

  -- Nadie respondió en 30 min y la cita es con tiempo: se confirma sola (no a incumplidos).
  for a in
    select * from public.appointments x
    where x.status = 'Pendiente' and x.appointment_type = 'Reserva' and x.request_state is null
      and x.created_at < now() - make_interval(mins => r.silence_minutes)
      and x.appointment_date >= now() + make_interval(hours => r.min_lead_hours)
      and coalesce(public.customer_reputation(x.customer_id)->>'level', 'nuevo') <> 'incumplido'
    for update skip locked
  loop
    update public.appointments set status = 'Confirmada', auto_confirmed = true where id = a.id returning * into a;
    perform public.notify_appointment(a, 'salon', 'auto', 'Cita confirmada sola',
      'Nadie respondió en ' || r.silence_minutes || ' min');
  end loop;

  -- Falta poco y sigue sin respuesta: aviso a la dueña (una vez).
  select id into owner_staff from public.staff where is_owner limit 1;
  for a in
    update public.appointments x set urgent_notified = true
    where x.status = 'Pendiente' and x.appointment_type = 'Reserva' and not x.urgent_notified
      and x.appointment_date > now()
      and x.appointment_date < now() + make_interval(hours => r.min_lead_hours)
    returning *
  loop
    insert into public.notifications (staff_id, for_salon, appointment_id, kind, title, body)
    select owner_staff, owner_staff is null, a.id, 'urgente', 'Cita sin confirmar',
      coalesce(a.client_name, 'Cliente') || ' · ' || a.service_type || ' · '
        || public.format_appointment_when(a.appointment_date) || '. Confírmala o recházala';
  end loop;
end;
$$;
revoke all on function public.run_appointment_rules() from public, anon;
grant execute on function public.run_appointment_rules() to authenticated;

-- ---------------------------------- Cancelación del cliente: al instante
create or replace function public.request_appointment_cancellation(p_appointment_id uuid, p_reason text default null)
returns public.appointments
language plpgsql
security definer
set search_path = public
as $$
declare
  a public.appointments;
  r public.booking_rules;
begin
  select * into r from public.booking_rules where id = 1;
  select * into a from public.appointments where id = p_appointment_id for update;
  if not found or not public.is_appointment_owner(a) then raise exception 'No encontramos esa cita'; end if;
  if a.status not in ('Pendiente', 'Confirmada') or a.appointment_date < now() then
    raise exception 'Esta cita ya no se puede cancelar. Llama al salón';
  end if;
  -- Si el salón propuso un cambio, el cliente puede cancelar directo (no cuenta como falta).
  if a.request_state = 'cambio' and a.proposed_by = 'salon' then
    update public.appointments set status = 'Cancelada', request_state = null, proposed_date = null, proposed_by = null,
      cancel_reason = nullif(trim(coalesce(p_reason, '')), '')
    where id = a.id returning * into a;
    perform public.notify_appointment(a, 'salon', 'cancelada', 'Cancelaron la cita', 'No aceptó el cambio de hora');
    return a;
  end if;
  if r.auto_confirm then
    update public.appointments
    set cancel_requested_at = now(), status = 'Cancelada', request_state = null,
        cancel_reason = nullif(trim(coalesce(p_reason, '')), '')
    where id = a.id returning * into a;
    perform public.notify_appointment(a, 'salon', 'cancelada',
      case when a.late_cancel then 'Cancelaron tarde una cita' else 'Cancelaron una cita' end,
      'La hora quedó libre. Motivo: ' || coalesce(a.cancel_reason, 'sin motivo'));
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

-- ------------------------------------------------- Asistencia (de toques)
create or replace function public.mark_appointment_arrived(p_appointment_id uuid)
returns public.appointments
language plpgsql
security definer
set search_path = public
as $$
declare
  a public.appointments;
begin
  if not public.is_admin() then raise exception 'Solo el salón puede marcar la llegada'; end if;
  update public.appointments
  set status = 'En espera', checked_in_at = coalesce(checked_in_at, now())
  where id = p_appointment_id and status in ('Pendiente', 'Confirmada')
  returning * into a;
  if not found then
    select * into a from public.appointments where id = p_appointment_id;
    if not found then raise exception 'No encontramos esa cita'; end if;
  end if;
  return a;
end;
$$;
revoke all on function public.mark_appointment_arrived(uuid) from public, anon;
grant execute on function public.mark_appointment_arrived(uuid) to authenticated;

-- Empezar sin haber marcado la llegada: si es a tiempo, se anota la llegada;
-- si ya es tarde no se sabe cuándo llegó, así que no se le cobra al cliente.
create or replace function public.start_appointment(p_appointment_id uuid)
returns public.appointments
language plpgsql
security definer
set search_path = public
as $$
declare
  updated public.appointments;
  tolerance integer;
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and role = 'admin') then
    raise exception 'Solo un administrador puede iniciar una atención';
  end if;
  select on_time_minutes into tolerance from public.booking_rules where id = 1;

  update public.appointments
  set status = 'En atención',
      started_at = coalesce(started_at, now()),
      started_by = coalesce(started_by, auth.uid()),
      checked_in_at = coalesce(checked_in_at,
        case when now() <= appointment_date + make_interval(mins => coalesce(tolerance, 20)) then now() end)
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

-- Las reglas corren cada vez que alguien abre sus avisos.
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
  perform public.run_appointment_rules();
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
