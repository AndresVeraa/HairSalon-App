create or replace function public.resolve_service_code(p_service_type varchar)
returns text
language sql
immutable
set search_path = public
as $$
  select case lower(trim(coalesce(p_service_type, '')))
    when 'corte' then 'haircut'
    when 'corte + barba' then 'haircut_beard'
    when 'peinado' then 'hairstyle'
    when 'cepillado' then 'blowdry'
    when 'coloración' then 'color'
    when 'tratamiento' then 'treatment'
    when 'keratina' then 'keratin'
    when 'alisado' then 'straightening'
    else 'other'
  end;
$$;

alter table public.services
  add column if not exists service_code text not null default 'other';

update public.services
set service_code = public.resolve_service_code(service_type)
where service_code = 'other'
  and public.resolve_service_code(service_type) <> 'other';

create or replace function public.set_service_code()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.service_code := public.resolve_service_code(new.service_type);
  return new;
end;
$$;

drop trigger if exists trg_set_service_code on public.services;
create trigger trg_set_service_code
before insert or update of service_type on public.services
for each row execute function public.set_service_code();

create table if not exists public.loyalty_promotion_rules (
  rule_key text primary key,
  target_staff_id uuid not null references public.staff(id) on delete restrict,
  created_at timestamptz not null default now()
);

-- Profesional de la promoción: "Jhon barber" si existe; si no, el único
-- profesional de barbería que no sea dueño. Si no hay un candidato claro, la
-- regla queda vacía (sin descuento) y se elige después en Configuración.
insert into public.loyalty_promotion_rules (rule_key, target_staff_id)
select 'fourth_eligible_cut', candidate.id
from (
  select s.id from public.staff s
  where lower(trim(s.name)) = 'jhon barber'
  union all
  select s.id from public.staff s
  where not exists (select 1 from public.staff j where lower(trim(j.name)) = 'jhon barber')
    and not s.is_owner
    and lower(s.role) like 'barber%'
    and (select count(*) from public.staff b where not b.is_owner and lower(b.role) like 'barber%') = 1
) candidate
limit 1
on conflict (rule_key) do nothing;

alter table public.loyalty_promotion_rules enable row level security;
revoke all on public.loyalty_promotion_rules from public, anon, authenticated;

do $$
begin
  if not exists (
    select 1 from public.loyalty_promotion_rules
    where rule_key = 'fourth_eligible_cut'
  ) then
    raise notice 'No se encontró un profesional para la promoción de cuarta visita. Elígelo en Configuración; mientras tanto no se aplica el descuento.';
  end if;
end;
$$;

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
  expected_duration integer;
begin
  scheduling_change := tg_op = 'INSERT'
    or old.appointment_date is distinct from new.appointment_date
    or old.duration_minutes is distinct from new.duration_minutes
    or old.service_type is distinct from new.service_type
    or old.staff_id is distinct from new.staff_id
    or old.appointment_type is distinct from new.appointment_type;
  availability_change := scheduling_change
    or (
      new.status in ('Pendiente', 'Confirmada', 'En espera', 'En atención')
      and old.status not in ('Pendiente', 'Confirmada', 'En espera', 'En atención')
    );

  if new.appointment_type = 'Reserva' and scheduling_change then
    expected_duration := case lower(trim(new.service_type))
      when 'corte' then 60
      when 'corte + barba' then 75
      when 'peinado' then 60
      when 'cepillado' then 60
      when 'coloración' then 180
      when 'tratamiento' then 120
      when 'keratina' then 180
      when 'alisado' then 180
      else 60
    end;
    if new.duration_minutes <> expected_duration then
      raise exception 'La duración no coincide con el servicio seleccionado (% minutos)', expected_duration;
    end if;
  end if;

  if new.appointment_type = 'Reserva'
     and availability_change
     and new.status in ('Pendiente', 'Confirmada', 'En espera', 'En atención') then
    if new.appointment_date <= now() then
      raise exception 'La cita debe programarse en el futuro';
    end if;

    local_start := new.appointment_date at time zone 'America/Bogota';
    local_end := (new.appointment_date + make_interval(mins => new.duration_minutes))
      at time zone 'America/Bogota';
    if extract(isodow from local_start) = 7
       or local_start::date <> local_end::date
       or local_start::time < time '08:00'
       or local_end::time > time '20:00' then
      raise exception 'La atención debe finalizar entre las 08:00 y las 20:00, de lunes a sábado (hora de Bogotá)';
    end if;

    if new.staff_id is not null and not exists (
      select 1 from public.staff s where s.id = new.staff_id
    ) then
      raise exception 'El profesional seleccionado no existe';
    end if;

    perform pg_advisory_xact_lock(
      38421,
      hashtext(local_start::date::text)
    );

    if exists (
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
  end if;
  return new;
end;
$$;

create extension if not exists btree_gist;

create table if not exists public.appointment_resource_reservations (
  appointment_id uuid not null references public.appointments(id) on delete cascade,
  staff_id uuid not null references public.staff(id) on delete cascade,
  appointment_range tstzrange not null,
  primary key (appointment_id, staff_id),
  exclude using gist (staff_id with =, appointment_range with &&)
);

alter table public.appointment_resource_reservations enable row level security;
revoke all on public.appointment_resource_reservations from public, anon, authenticated;

lock table public.appointments in share row exclusive mode;

insert into public.appointment_resource_reservations (appointment_id, staff_id, appointment_range)
select a.id, s.id,
  tstzrange(a.appointment_date, a.appointment_date + make_interval(mins => a.duration_minutes), '[)')
from public.appointments a
join public.staff s on a.staff_id = s.id or a.staff_id is null
where a.appointment_type = 'Reserva'
  and a.status in ('Pendiente', 'Confirmada', 'En espera', 'En atención');

create or replace function public.sync_appointment_resource_reservations()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.appointment_resource_reservations
  where appointment_id = new.id;

  if new.appointment_type = 'Reserva'
     and new.status in ('Pendiente', 'Confirmada', 'En espera', 'En atención') then
    if new.staff_id is null then
      insert into public.appointment_resource_reservations (
        appointment_id, staff_id, appointment_range
      )
      select new.id, s.id,
        tstzrange(new.appointment_date, new.appointment_date + make_interval(mins => new.duration_minutes), '[)')
      from public.staff s;
    else
      insert into public.appointment_resource_reservations (
        appointment_id, staff_id, appointment_range
      )
      values (
        new.id, new.staff_id,
        tstzrange(new.appointment_date, new.appointment_date + make_interval(mins => new.duration_minutes), '[)')
      );
    end if;
  end if;
  return new;
end;
$$;

create or replace function public.sync_new_staff_reservations()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.appointment_resource_reservations (
    appointment_id, staff_id, appointment_range
  )
  select a.id, new.id,
    tstzrange(a.appointment_date, a.appointment_date + make_interval(mins => a.duration_minutes), '[)')
  from public.appointments a
  where a.staff_id is null
    and a.appointment_type = 'Reserva'
    and a.status in ('Pendiente', 'Confirmada', 'En espera', 'En atención');
  return new;
end;
$$;

drop trigger if exists trg_sync_appointment_resource_reservations on public.appointments;
create trigger trg_sync_appointment_resource_reservations
after insert or update of appointment_date, status, staff_id, duration_minutes, appointment_type
on public.appointments
for each row execute function public.sync_appointment_resource_reservations();

drop trigger if exists trg_sync_new_staff_reservations on public.staff;
create trigger trg_sync_new_staff_reservations
after insert on public.staff
for each row execute function public.sync_new_staff_reservations();

drop trigger if exists trg_prevent_appointment_conflict on public.appointments;
create trigger trg_prevent_appointment_conflict
before insert or update of appointment_date, status, staff_id, duration_minutes, appointment_type, service_type
on public.appointments
for each row execute function public.prevent_appointment_conflict();

create or replace function public.calculate_service_checkout(
  p_customer_id uuid,
  p_staff_id uuid,
  p_service_type varchar,
  p_original_price numeric
)
returns table (
  original_price numeric,
  discount_percentage numeric,
  discount_amount numeric,
  final_amount numeric,
  promotion_applied boolean
)
language plpgsql
security definer
set search_path = public
as $$
declare
  eligible_cuts integer := 0;
  promo_already_used boolean := false;
  target_staff uuid;
  service_code_value text;
  discount_pct numeric := 0;
  discount_value numeric := 0;
  final_value numeric;
begin
  if auth.uid() is null then raise exception 'Se requiere una sesión autenticada'; end if;
  if p_original_price is null or p_original_price < 0 then
    raise exception 'El precio base no es válido';
  end if;
  if p_staff_id is not null and not exists (select 1 from public.staff s where s.id = p_staff_id) then
    raise exception 'Selecciona un profesional válido';
  end if;
  if not exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and (p.role = 'admin' or p.customer_id = p_customer_id)
  ) then
    raise exception 'No puedes calcular la fidelización de otro cliente';
  end if;

  select r.target_staff_id into target_staff
  from public.loyalty_promotion_rules r
  where r.rule_key = 'fourth_eligible_cut';
  -- Sin regla configurada: target_staff queda nulo y no se aplica descuento.

  service_code_value := public.resolve_service_code(p_service_type);
  if p_customer_id is not null then
    select count(*)::integer into eligible_cuts
    from public.services s
    where s.customer_id = p_customer_id
      and s.staff_id = target_staff
      and s.service_code in ('haircut', 'haircut_beard');

    select exists (
      select 1 from public.services s
      where s.customer_id = p_customer_id
        and s.staff_id = target_staff
        and s.service_code in ('haircut', 'haircut_beard')
        and s.promotion_applied
    ) into promo_already_used;

    if p_staff_id = target_staff
       and service_code_value in ('haircut', 'haircut_beard')
       and eligible_cuts = 3
       and not promo_already_used then
      discount_pct := 5;
    end if;
  end if;

  discount_value := round(p_original_price * discount_pct / 100.0, 2);
  final_value := p_original_price - discount_value;
  return query select p_original_price, discount_pct, discount_value, final_value,
    discount_pct > 0;
end;
$$;

revoke all on function public.calculate_service_checkout(uuid, uuid, varchar, numeric) from public, anon;
grant execute on function public.calculate_service_checkout(uuid, uuid, varchar, numeric) to authenticated;

create or replace function public.get_customer_loyalty_summary(p_customer_id uuid default null)
returns table (
  customer_id uuid,
  total_points integer,
  total_cuts integer,
  promotion_visits integer,
  promotion_used boolean
)
language plpgsql
security definer
set search_path = public
as $$
declare
  resolved_customer uuid;
  is_admin boolean;
  target_staff uuid;
begin
  select exists (
    select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'
  ) into is_admin;

  select r.target_staff_id into target_staff
  from public.loyalty_promotion_rules r
  where r.rule_key = 'fourth_eligible_cut';
  -- Sin regla configurada: las visitas de promoción cuentan 0.

  if p_customer_id is null and is_admin then
    return query
    select c.id, c.total_points,
      (select count(*)::integer from public.services s
       where s.customer_id = c.id and s.service_code in ('haircut', 'haircut_beard')),
      (select count(*)::integer from public.services s
       where s.customer_id = c.id and s.staff_id = target_staff
         and s.service_code in ('haircut', 'haircut_beard')),
      exists (select 1 from public.services s
        where s.customer_id = c.id and s.staff_id = target_staff
          and s.service_code in ('haircut', 'haircut_beard') and s.promotion_applied)
    from public.customers c;
    return;
  end if;

  resolved_customer := p_customer_id;
  if resolved_customer is null then
    select p.customer_id into resolved_customer
    from public.profiles p
    where p.id = auth.uid();
  end if;
  if resolved_customer is null then raise exception 'Cliente no encontrado'; end if;
  if not exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and (p.role = 'admin' or p.customer_id = resolved_customer)
  ) then
    raise exception 'No puedes consultar la fidelización de otro cliente';
  end if;

  return query
  select c.id, c.total_points,
    (select count(*)::integer from public.services s
     where s.customer_id = c.id and s.service_code in ('haircut', 'haircut_beard')),
    (select count(*)::integer from public.services s
     where s.customer_id = c.id and s.staff_id = target_staff
       and s.service_code in ('haircut', 'haircut_beard')),
    exists (select 1 from public.services s
      where s.customer_id = c.id and s.staff_id = target_staff
        and s.service_code in ('haircut', 'haircut_beard') and s.promotion_applied)
  from public.customers c
  where c.id = resolved_customer;
end;
$$;

revoke all on function public.get_customer_loyalty_summary(uuid) from public, anon;
grant execute on function public.get_customer_loyalty_summary(uuid) to authenticated;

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
  created_service public.services;
  calculated_final numeric;
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin') then
    raise exception 'Solo un administrador puede registrar un servicio';
  end if;
  if p_operation_id is null then raise exception 'Se requiere un identificador estable'; end if;
  if nullif(trim(p_client_name), '') is null
     or p_original_price is null or p_original_price < 0
     or p_payment_method not in ('Efectivo', 'Nequi') then
    raise exception 'Los datos del servicio no son válidos';
  end if;

  perform pg_advisory_xact_lock(38422, hashtext(p_operation_id::text));
  select * into existing_operation from public.checkout_operations
  where operation_id = p_operation_id;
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
  from public.calculate_service_checkout(
    p_customer_id, p_staff_id, p_service_type, p_original_price
  ) quote;
  if p_expected_final_amount is null or calculated_final is distinct from p_expected_final_amount then
    raise exception 'El precio cambió. Revisa el nuevo importe: %', calculated_final;
  end if;

  select public.complete_standalone_service(
    p_operation_id, p_customer_id, p_client_name, p_staff_id, p_service_type,
    p_original_price, p_payment_method, p_notes
  ) into created_service;
  return created_service;
end;
$$;

revoke all on function public.complete_standalone_service_checkout(uuid, uuid, varchar, uuid, varchar, numeric, numeric, varchar, text)
  from public, anon;
grant execute on function public.complete_standalone_service_checkout(uuid, uuid, varchar, uuid, varchar, numeric, numeric, varchar, text)
  to authenticated;
revoke all on function public.complete_standalone_service(uuid, uuid, varchar, uuid, varchar, numeric, varchar, text)
  from public, anon, authenticated;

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
  created_service public.services;
  calculated_final numeric;
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin') then
    raise exception 'Solo un administrador puede cerrar una atención';
  end if;
  if p_operation_id is null then raise exception 'Se requiere un identificador estable de cierre'; end if;

  perform pg_advisory_xact_lock(38422, hashtext(p_operation_id::text));
  select * into current_appointment
  from public.appointments
  where id = p_appointment_id
  for update;
  if not found then raise exception 'La atención no existe'; end if;

  select * into existing_operation from public.checkout_operations
  where operation_id = p_operation_id;
  if found then
    if existing_operation.appointment_id is distinct from p_appointment_id then
      raise exception 'Este identificador ya pertenece a otra operación';
    end if;
    select * into existing_service from public.services where id = existing_operation.service_id;
    return existing_service;
  end if;

  select * into existing_service from public.services
  where appointment_id = p_appointment_id;
  if found then return existing_service; end if;

  if p_price is null or p_price < 0 or p_payment_method not in ('Efectivo', 'Nequi') then
    raise exception 'El precio o método de pago no es válido';
  end if;
  if current_appointment.status not in ('Confirmada', 'En espera', 'En atención') then
    raise exception 'La atención no está lista para cerrarse';
  end if;
  if current_appointment.appointment_type = 'Reserva'
     and current_appointment.appointment_date > now() then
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

  select public.complete_appointment_with_service(
    p_appointment_id, p_price, p_payment_method, p_notes, p_operation_id
  ) into created_service;
  return created_service;
end;
$$;

revoke all on function public.complete_appointment_checkout(uuid, numeric, numeric, varchar, text, uuid)
  from public, anon;
grant execute on function public.complete_appointment_checkout(uuid, numeric, numeric, varchar, text, uuid)
  to authenticated;
revoke all on function public.complete_appointment_with_service(uuid, numeric, varchar, text, uuid)
  from public, anon, authenticated;
