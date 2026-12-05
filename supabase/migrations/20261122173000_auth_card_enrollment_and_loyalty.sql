alter table public.customers
  add column if not exists card_status varchar(20) not null default 'Activa';

alter table public.customers
  drop constraint if exists customers_card_status_check;

alter table public.customers
  add constraint customers_card_status_check
  check (card_status in ('Activa', 'Revocada', 'Reemplazada'));

create table if not exists public.card_replacements (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers(id) on delete restrict,
  old_token varchar(100) not null,
  new_token varchar(100) not null,
  actor_id uuid not null references auth.users(id) on delete restrict,
  reason text not null,
  created_at timestamptz not null default now()
);

alter table public.card_replacements enable row level security;

drop policy if exists "admins manage card replacements" on public.card_replacements;
create policy "admins manage card replacements" on public.card_replacements
for all using (exists (
  select 1 from public.profiles where id = auth.uid() and role = 'admin'
));

create table if not exists public.enrollment_invitations (
  id uuid primary key default gen_random_uuid(),
  email varchar(255) not null,
  qr_nfc_token varchar(100) not null,
  name varchar(150),
  purpose varchar(30) not null default 'Self-enrollment',
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.enrollment_invitations enable row level security;

create or replace function public.create_enrollment_invitation(
  p_email varchar,
  p_qr_nfc_token varchar,
  p_name varchar default null,
  p_purpose varchar default 'Self-enrollment'
)
returns public.enrollment_invitations
language plpgsql
security definer
set search_path = public
as $$
declare
  invitation public.enrollment_invitations;
begin
  if nullif(trim(p_email), '') is null or nullif(trim(p_qr_nfc_token), '') is null then
    raise exception 'Correo e identificador de tarjeta son obligatorios';
  end if;
  if p_purpose not in ('Self-enrollment', 'Link-existing-card') then
    raise exception 'Tipo de invitación no válido';
  end if;
  if p_purpose = 'Link-existing-card'
     and not exists (
       select 1 from public.profiles
       where id = auth.uid() and role = 'admin'
     ) then
    raise exception 'Solo un administrador puede vincular una tarjeta existente';
  end if;
  insert into public.enrollment_invitations (
    email, qr_nfc_token, name, purpose, expires_at
  )
  values (
    lower(trim(p_email)), trim(p_qr_nfc_token), nullif(trim(p_name), ''),
    p_purpose, now() + interval '30 minutes'
  )
  returning * into invitation;
  return invitation;
end;
$$;

revoke all on function public.create_enrollment_invitation(varchar, varchar, varchar, varchar) from public, anon;
grant execute on function public.create_enrollment_invitation(varchar, varchar, varchar, varchar) to authenticated;
grant execute on function public.create_enrollment_invitation(varchar, varchar, varchar, varchar) to anon;

create or replace function public.claim_pending_enrollment()
returns public.customers
language plpgsql
security definer
set search_path = public
as $$
declare
  authenticated_email varchar;
  invitation public.enrollment_invitations;
  customer public.customers;
begin
  if auth.uid() is null then raise exception 'Se requiere una sesión verificada'; end if;

  select lower(email) into authenticated_email
  from auth.users
  where id = auth.uid();
  if authenticated_email is null then raise exception 'La sesión no tiene correo verificado'; end if;

  select * into invitation
  from public.enrollment_invitations
  where lower(email) = authenticated_email
    and used_at is null
    and expires_at > now()
  order by created_at desc
  limit 1
  for update;

  if not found then raise exception 'La invitación expiró o ya fue utilizada'; end if;

  select * into customer
  from public.customers
  where qr_nfc_token = invitation.qr_nfc_token;

  if invitation.purpose = 'Link-existing-card' then
    if not found then raise exception 'La tarjeta no está asociada a un cliente existente'; end if;
  elsif not found then
    if nullif(trim(invitation.name), '') is null then
      raise exception 'El nombre es obligatorio para crear la cuenta';
    end if;
    insert into public.customers (name, email, qr_nfc_token, total_points)
    values (trim(invitation.name), authenticated_email, invitation.qr_nfc_token, 10)
    returning * into customer;
  end if;

  update public.customers
  set email = authenticated_email
  where id = customer.id;

  insert into public.profiles (id, role, customer_id)
  values (auth.uid(), 'client', customer.id)
  on conflict (id) do update set
    role = 'client',
    customer_id = excluded.customer_id;

  update public.enrollment_invitations
  set used_at = now()
  where id = invitation.id;

  select * into customer from public.customers where id = customer.id;
  return customer;
end;
$$;

revoke all on function public.claim_pending_enrollment() from public, anon;
grant execute on function public.claim_pending_enrollment() to authenticated;

create or replace function public.lookup_customer_card(p_token varchar)
returns table (
  id uuid,
  name varchar,
  phone varchar,
  email varchar,
  total_points integer,
  card_status varchar
)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and role = 'admin') then
    raise exception 'Solo recepción autorizada puede identificar tarjetas';
  end if;
  if nullif(trim(p_token), '') is null then
    raise exception 'El identificador de tarjeta no es válido';
  end if;
  return query
  select c.id, c.name, c.phone, c.email, c.total_points, c.card_status
  from public.customers c
  where c.qr_nfc_token = trim(p_token);
end;
$$;

revoke all on function public.lookup_customer_card(varchar) from public, anon;
grant execute on function public.lookup_customer_card(varchar) to authenticated;

create or replace function public.replace_customer_card(
  p_customer_id uuid,
  p_old_token varchar,
  p_new_token varchar,
  p_reason text
)
returns public.customers
language plpgsql
security definer
set search_path = public
as $$
declare
  customer public.customers;
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and role = 'admin') then
    raise exception 'Solo recepción autorizada puede reemplazar tarjetas';
  end if;
  if nullif(trim(p_reason), '') is null then raise exception 'La razón es obligatoria'; end if;
  select * into customer
  from public.customers
  where id = p_customer_id;
  if not found then raise exception 'Cliente inexistente'; end if;
  if exists (select 1 from public.customers where qr_nfc_token = trim(p_new_token) and id <> p_customer_id) then
    raise exception 'La tarjeta nueva ya está asignada';
  end if;

  insert into public.card_replacements (
    customer_id, old_token, new_token, actor_id, reason
  )
  values (
    p_customer_id, coalesce(p_old_token, customer.qr_nfc_token),
    trim(p_new_token), auth.uid(), trim(p_reason)
  );

  update public.customers
  set qr_nfc_token = trim(p_new_token),
      card_status = 'Activa'
  where id = p_customer_id
  returning * into customer;
  return customer;
end;
$$;

revoke all on function public.replace_customer_card(uuid, varchar, varchar, text) from public, anon;
grant execute on function public.replace_customer_card(uuid, varchar, varchar, text) to authenticated;

alter table public.services
  add column if not exists original_price numeric(10,2),
  add column if not exists discount_percentage numeric(5,2) not null default 0,
  add column if not exists discount_amount numeric(10,2) not null default 0,
  add column if not exists final_amount numeric(10,2),
  add column if not exists promotion_applied boolean not null default false;

update public.services
set original_price = coalesce(original_price, price),
    discount_percentage = coalesce(discount_percentage, 0),
    discount_amount = coalesce(discount_amount, 0),
    final_amount = coalesce(final_amount, price)
where original_price is null or final_amount is null;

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
  eligible_cuts integer;
  promo_already_used boolean;
  selected_staff_name varchar;
  discount_pct numeric := 0;
  discount_value numeric := 0;
  final_value numeric;
begin
  if p_original_price is null or p_original_price < 0 then
    raise exception 'El precio base no es válido';
  end if;

  select name into selected_staff_name from public.staff where id = p_staff_id;
  if p_customer_id is not null then
    select count(*)
    into eligible_cuts
    from public.services s
    join public.staff st on st.id = s.staff_id
    where s.customer_id = p_customer_id
      and st.name = 'Jhon barber'
      and s.service_type in ('Corte', 'Corte + barba');
    select exists (
      select 1
      from public.services s
      join public.staff st on st.id = s.staff_id
      where s.customer_id = p_customer_id
        and st.name = 'Jhon barber'
        and s.promotion_applied = true
    )
    into promo_already_used;

    if selected_staff_name = 'Jhon barber'
       and p_service_type in ('Corte', 'Corte + barba')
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
begin
  resolved_customer := p_customer_id;
  if resolved_customer is null then
    select c.id into resolved_customer
    from public.customers c
    join public.profiles p on p.customer_id = c.id
    where p.id = auth.uid();
  end if;

  if resolved_customer is null then
    raise exception 'Cliente no encontrado';
  end if;
  if not exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and (p.role = 'admin' or p.customer_id = resolved_customer)
  ) then
    raise exception 'No puedes consultar la fidelización de otro cliente';
  end if;

  return query
  select
    c.id,
    c.total_points,
    (
      select count(*)::integer
      from public.services s
      where s.customer_id = c.id
        and s.service_type in ('Corte', 'Corte + barba')
    ),
    (
      select count(*)::integer
      from public.services s
      join public.staff st on st.id = s.staff_id
      where s.customer_id = c.id
        and st.name = 'Jhon barber'
        and s.service_type in ('Corte', 'Corte + barba')
    ),
    exists (
      select 1
      from public.services s
      where s.customer_id = c.id
        and s.promotion_applied = true
    )
  from public.customers c
  where c.id = resolved_customer;
end;
$$;

revoke all on function public.get_customer_loyalty_summary(uuid) from public, anon;
grant execute on function public.get_customer_loyalty_summary(uuid) to authenticated;

create or replace function public.complete_standalone_service(
  p_operation_id uuid,
  p_customer_id uuid,
  p_client_name varchar,
  p_staff_id uuid,
  p_service_type varchar,
  p_original_price numeric,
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
  calculated_original numeric;
  calculated_discount_pct numeric;
  calculated_discount numeric;
  calculated_final numeric;
  calculated_applied boolean;
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and role = 'admin') then
    raise exception 'Solo un administrador puede registrar un servicio';
  end if;
  if p_operation_id is null then raise exception 'Se requiere un identificador estable'; end if;
  if p_payment_method not in ('Efectivo', 'Nequi') then raise exception 'Método de pago no válido'; end if;

  select * into existing_operation
  from public.checkout_operations
  where operation_id = p_operation_id;
  if found then
    select * into existing_service from public.services where id = existing_operation.service_id;
    return existing_service;
  end if;

  select original_price, discount_percentage, discount_amount, final_amount, promotion_applied
  into calculated_original, calculated_discount_pct, calculated_discount,
       calculated_final, calculated_applied
  from public.calculate_service_checkout(
    p_customer_id, p_staff_id, p_service_type, p_original_price
  );

  insert into public.services (
    client_name, customer_id, staff_id, service_type, price,
    payment_method, notes, created_at, original_price,
    discount_percentage, discount_amount, final_amount, promotion_applied
  )
  values (
    trim(p_client_name), p_customer_id, p_staff_id, trim(p_service_type),
    calculated_final, p_payment_method, p_notes, now(),
    calculated_original, calculated_discount_pct,
    calculated_discount, calculated_final,
    calculated_applied
  )
  returning * into created_service;

  insert into public.checkout_operations (
    operation_id, appointment_id, service_id
  )
  values (p_operation_id, null, created_service.id);

  return created_service;
end;
$$;

revoke all on function public.complete_standalone_service(uuid, uuid, varchar, uuid, varchar, numeric, varchar, text) from public, anon;
grant execute on function public.complete_standalone_service(uuid, uuid, varchar, uuid, varchar, numeric, varchar, text) to authenticated;

drop function if exists public.complete_appointment_with_service(uuid, numeric, varchar, text);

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
  calculated_original numeric;
  calculated_discount_pct numeric;
  calculated_discount numeric;
  calculated_final numeric;
  calculated_applied boolean;
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and role = 'admin') then
    raise exception 'Solo un administrador puede cerrar una atención';
  end if;
  if p_operation_id is null then raise exception 'Se requiere un identificador estable de cierre'; end if;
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
  if current_appointment.status = 'Completada' then raise exception 'La atención ya fue cerrada'; end if;
  if current_appointment.status not in ('Confirmada', 'En espera', 'En atención') then
    raise exception 'La atención no está lista para cerrarse';
  end if;
  if current_appointment.appointment_type = 'Reserva' and current_appointment.appointment_date > now() then
    raise exception 'La cita todavía no ha alcanzado su hora programada';
  end if;

  select original_price, discount_percentage, discount_amount, final_amount, promotion_applied
  into calculated_original, calculated_discount_pct, calculated_discount,
       calculated_final, calculated_applied
  from public.calculate_service_checkout(
    current_appointment.customer_id,
    current_appointment.staff_id,
    current_appointment.service_type,
    p_price
  );

  insert into public.services (
    client_name, customer_id, staff_id, service_type, price,
    payment_method, notes, created_at, appointment_id,
    original_price, discount_percentage, discount_amount, final_amount,
    promotion_applied
  )
  values (
    current_appointment.client_name, current_appointment.customer_id,
    current_appointment.staff_id, current_appointment.service_type,
    calculated_final, p_payment_method, p_notes, now(),
    p_appointment_id, calculated_original, calculated_discount_pct,
    calculated_discount, calculated_final,
    calculated_applied
  )
  returning * into created_service;

  update public.appointments
  set status = 'Completada',
      completed_at = now(),
      completed_by = auth.uid()
  where id = p_appointment_id;

  insert into public.checkout_operations (
    operation_id, appointment_id, service_id
  )
  values (p_operation_id, p_appointment_id, created_service.id);

  return created_service;
end;
$$;

revoke all on function public.complete_appointment_with_service(uuid, numeric, varchar, text, uuid) from public, anon;
grant execute on function public.complete_appointment_with_service(uuid, numeric, varchar, text, uuid) to authenticated;
