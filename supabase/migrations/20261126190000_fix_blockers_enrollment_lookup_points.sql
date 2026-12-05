-- =====================================================================
-- Fase 1 - Corrección de bloqueantes
--   B1. Robo de cuenta mediante invitaciones de auto-registro.
--   B2. lookup_customer_card fallaba siempre ("column reference id is ambiguous")
--       y no respetaba el estado de la tarjeta.
--   B3. Los clientes recurrentes no podían vincular su tarjeta desde "/".
--   B4. process_service_points fallaba con servicios no listados ("case not found").
-- Migración idempotente: puede ejecutarse más de una vez.
-- =====================================================================

-- ---------------------------------------------------------------------
-- B1 + B3. Invitaciones de inscripción
--   * Cualquier visitante (anon) puede pedir una invitación de cualquiera de
--     los dos tipos; la seguridad se aplica al reclamarla, cuando el correo
--     ya fue verificado por el magic link.
--   * Límite de 5 invitaciones activas por correo para evitar abuso.
-- ---------------------------------------------------------------------
create index if not exists enrollment_invitations_email_idx
  on public.enrollment_invitations (lower(email), created_at desc);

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
  normalized_email varchar := lower(trim(coalesce(p_email, '')));
  normalized_token varchar := trim(coalesce(p_qr_nfc_token, ''));
begin
  if normalized_email = '' or normalized_token = '' then
    raise exception 'Correo e identificador de tarjeta son obligatorios';
  end if;
  if normalized_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'El correo no es válido';
  end if;
  if length(normalized_token) > 100 then
    raise exception 'El identificador de tarjeta no es válido';
  end if;
  if p_purpose not in ('Self-enrollment', 'Link-existing-card') then
    raise exception 'Tipo de invitación no válido';
  end if;
  if (
    select count(*)
    from public.enrollment_invitations i
    where lower(i.email) = normalized_email
      and i.used_at is null
      and i.expires_at > now()
  ) >= 5 then
    raise exception 'Demasiadas solicitudes para este correo. Intenta de nuevo en 30 minutos.';
  end if;

  -- No se revela si la tarjeta existe o a quién pertenece: la validación real
  -- ocurre en claim_pending_enrollment con el correo ya verificado.
  insert into public.enrollment_invitations (email, qr_nfc_token, name, purpose, expires_at)
  values (normalized_email, normalized_token, nullif(trim(p_name), ''), p_purpose, now() + interval '30 minutes')
  returning * into invitation;
  return invitation;
end;
$$;

revoke all on function public.create_enrollment_invitation(varchar, varchar, varchar, varchar) from public;
grant execute on function public.create_enrollment_invitation(varchar, varchar, varchar, varchar) to anon, authenticated;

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
  existing_profile public.profiles;
begin
  if auth.uid() is null then raise exception 'Se requiere una sesión verificada'; end if;

  select lower(u.email) into authenticated_email from auth.users u where u.id = auth.uid();
  if authenticated_email is null then raise exception 'La sesión no tiene correo verificado'; end if;

  -- Un usuario que ya tiene Wallet nunca se re-vincula a otra tarjeta.
  select * into existing_profile from public.profiles p where p.id = auth.uid();
  if found then
    if existing_profile.role = 'admin' then
      raise exception 'Una cuenta administrativa no puede vincularse como cliente';
    end if;
    if existing_profile.customer_id is not null then
      select * into customer from public.customers c where c.id = existing_profile.customer_id;
      return customer;
    end if;
  end if;

  select * into invitation
  from public.enrollment_invitations i
  where lower(i.email) = authenticated_email
    and i.used_at is null
    and i.expires_at > now()
  order by i.created_at desc
  limit 1
  for update;
  if not found then raise exception 'La invitación expiró o ya fue utilizada'; end if;

  select * into customer from public.customers c where c.qr_nfc_token = invitation.qr_nfc_token;

  if invitation.purpose = 'Link-existing-card' then
    if not found then
      raise exception 'La tarjeta no está registrada. Verifica el código o pide ayuda en recepción.';
    end if;
    if customer.card_status <> 'Activa' then
      raise exception 'Esta tarjeta no está activa. Solicita una nueva en recepción.';
    end if;
    -- La tarjeta solo se entrega a quien demuestra el correo registrado en ella.
    if lower(coalesce(customer.email, '')) <> authenticated_email then
      raise exception 'El correo no coincide con el registrado en la tarjeta. Pide en recepción que lo actualicen.';
    end if;
  else
    -- Auto-registro: el token lo genera el navegador y debe ser nuevo.
    if found then
      raise exception 'Este identificador ya pertenece a una tarjeta. Usa la opción "Entra con tu tarjeta".';
    end if;
    if nullif(trim(invitation.name), '') is null then
      raise exception 'El nombre es obligatorio para crear la cuenta';
    end if;
    if exists (select 1 from public.customers c where lower(c.email) = authenticated_email) then
      raise exception 'Ya existe una Wallet con este correo. Usa la opción "Entra con tu tarjeta".';
    end if;
    insert into public.customers (name, email, qr_nfc_token, total_points)
    values (trim(invitation.name), authenticated_email, invitation.qr_nfc_token, 10)
    returning * into customer;
  end if;

  insert into public.profiles (id, role, customer_id)
  values (auth.uid(), 'client', customer.id)
  on conflict (id) do update set customer_id = excluded.customer_id
  where public.profiles.customer_id is null and public.profiles.role = 'client';

  update public.enrollment_invitations set used_at = now() where id = invitation.id;

  return customer;
end;
$$;

revoke all on function public.claim_pending_enrollment() from public, anon;
grant execute on function public.claim_pending_enrollment() to authenticated;

-- La función antigua permitía crear/vincular clientes sin invitación. Ya no la
-- usa el frontend; se retira el permiso de ejecución.
do $$
begin
  if exists (select 1 from pg_proc where proname = 'claim_customer_account' and pronamespace = 'public'::regnamespace) then
    execute 'revoke all on function public.claim_customer_account(varchar, varchar, varchar) from public, anon, authenticated';
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- B2. lookup_customer_card
--   * Columnas calificadas para evitar el choque con el parámetro OUT "id".
--   * Solo identifica tarjetas activas.
-- ---------------------------------------------------------------------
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
  if not exists (
    select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'
  ) then
    raise exception 'Solo recepción autorizada puede identificar tarjetas';
  end if;
  if nullif(trim(p_token), '') is null then
    raise exception 'El identificador de tarjeta no es válido';
  end if;
  return query
  select c.id, c.name, c.phone, c.email, c.total_points, c.card_status
  from public.customers c
  where c.qr_nfc_token = trim(p_token)
    and c.card_status = 'Activa';
end;
$$;

revoke all on function public.lookup_customer_card(varchar) from public, anon;
grant execute on function public.lookup_customer_card(varchar) to authenticated;

-- ---------------------------------------------------------------------
-- B4. Puntos por servicio: cualquier tipo no listado otorga 10 puntos.
-- ---------------------------------------------------------------------
create or replace function public.process_service_points()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  calculated_points int;
begin
  if new.customer_id is null then
    return new;
  end if;

  calculated_points := case lower(trim(new.service_type))
    when 'corte' then 15
    when 'corte + barba' then 15
    when 'peinado' then 15
    when 'cepillado' then 15
    when 'coloración' then 40
    when 'tinturación' then 40
    when 'rayitos' then 40
    when 'tratamiento' then 40
    when 'keratina' then 85
    when 'alisado' then 85
    else 10
  end;

  insert into public.points_transactions (customer_id, service_id, points_earned, description)
  values (new.customer_id, new.id, calculated_points, 'Puntos acumulados por ' || new.service_type);

  update public.customers
  set total_points = total_points + calculated_points
  where id = new.customer_id;
  return new;
end;
$$;
