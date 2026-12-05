-- =====================================================================
-- Celular obligatorio y alias del cliente.
--   * El celular identifica a cada cliente (dos personas pueden llamarse
--     igual). Se guarda solo con dígitos y no se repite.
--   * El alias es como le dicen en el salón ("Pipe", "La Mona"). Es opcional,
--     no se repite y sirve para saludarlo y distinguirlo de otro con el
--     mismo nombre.
-- Idempotente.
-- =====================================================================

alter table public.customers add column if not exists alias varchar(20);
alter table public.enrollment_invitations
  add column if not exists phone varchar(20),
  add column if not exists alias varchar(20);

-- Normaliza celular (solo dígitos) y alias (sin espacios de más) en cada guardado.
create or replace function public.normalize_customer_contact()
returns trigger
language plpgsql
as $$
begin
  new.phone := nullif(regexp_replace(coalesce(new.phone, ''), '\D', '', 'g'), '');
  new.alias := nullif(regexp_replace(trim(coalesce(new.alias, '')), '\s+', ' ', 'g'), '');
  return new;
end;
$$;
drop trigger if exists trg_normalize_customer_contact on public.customers;
create trigger trg_normalize_customer_contact
  before insert or update of phone, alias on public.customers
  for each row execute function public.normalize_customer_contact();

create unique index if not exists customers_alias_unique_idx
  on public.customers (lower(alias)) where alias is not null;

-- Validaciones compartidas.
create or replace function public.check_phone(p_phone text)
returns text
language plpgsql
immutable
as $$
declare
  digits text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
begin
  if length(digits) < 7 or length(digits) > 15 then
    raise exception 'Escribe un número de celular válido';
  end if;
  return digits;
end;
$$;

create or replace function public.check_alias(p_alias text)
returns text
language plpgsql
immutable
as $$
declare
  cleaned text := nullif(regexp_replace(trim(coalesce(p_alias, '')), '\s+', ' ', 'g'), '');
begin
  if cleaned is null then return null; end if;
  if length(cleaned) < 2 or length(cleaned) > 20 then
    raise exception 'El alias debe tener entre 2 y 20 letras';
  end if;
  if cleaned !~ '^[[:alnum:] .''áéíóúÁÉÍÓÚñÑüÜ-]+$' then
    raise exception 'El alias solo puede tener letras, números y espacios';
  end if;
  return cleaned;
end;
$$;

-- Invitación de registro: ahora pide celular (y alias opcional) al crear tarjeta.
drop function if exists public.create_enrollment_invitation(varchar, varchar, varchar, varchar);
create or replace function public.create_enrollment_invitation(
  p_email varchar,
  p_qr_nfc_token varchar,
  p_name varchar default null,
  p_purpose varchar default 'Self-enrollment',
  p_phone varchar default null,
  p_alias varchar default null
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
  v_phone text;
  v_alias text;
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
  if p_purpose = 'Self-enrollment' then
    v_phone := public.check_phone(p_phone);
    v_alias := public.check_alias(p_alias);
    if exists (select 1 from public.customers c where c.phone = v_phone) then
      raise exception 'Ese celular ya tiene una tarjeta. Usa la opción "Ya tengo cuenta".';
    end if;
    if v_alias is not null and exists (select 1 from public.customers c where lower(c.alias) = lower(v_alias)) then
      raise exception 'El alias "%" ya lo usa otro cliente. Prueba con otro.', v_alias;
    end if;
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

  insert into public.enrollment_invitations (email, qr_nfc_token, name, purpose, expires_at, phone, alias)
  values (normalized_email, normalized_token, nullif(trim(p_name), ''), p_purpose,
          now() + interval '30 minutes', v_phone, v_alias)
  returning * into invitation;
  return invitation;
end;
$$;
revoke all on function public.create_enrollment_invitation(varchar, varchar, varchar, varchar, varchar, varchar) from public;
grant execute on function public.create_enrollment_invitation(varchar, varchar, varchar, varchar, varchar, varchar) to anon, authenticated;

-- Al confirmar el correo, la tarjeta nueva se crea con celular y alias.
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
    if lower(coalesce(customer.email, '')) <> authenticated_email then
      raise exception 'El correo no coincide con el registrado en la tarjeta. Pide en recepción que lo actualicen.';
    end if;
  else
    if found then
      raise exception 'Este identificador ya pertenece a una tarjeta. Usa la opción "Entra con tu tarjeta".';
    end if;
    if nullif(trim(invitation.name), '') is null then
      raise exception 'El nombre es obligatorio para crear la cuenta';
    end if;
    if exists (select 1 from public.customers c where lower(c.email) = authenticated_email) then
      raise exception 'Ya existe una Wallet con este correo. Usa la opción "Entra con tu tarjeta".';
    end if;
    begin
      insert into public.customers (name, email, qr_nfc_token, total_points, phone, alias)
      values (trim(invitation.name), authenticated_email, invitation.qr_nfc_token, 10,
              invitation.phone, invitation.alias)
      returning * into customer;
    exception when unique_violation then
      raise exception 'Ese celular o alias ya lo tiene otro cliente. Pide ayuda en el salón.';
    end;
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

-- El cliente completa su celular (obligatorio) y su alias desde la app.
create or replace function public.set_my_contact(p_phone text, p_alias text default null)
returns public.customers
language plpgsql
security definer
set search_path = public
as $$
declare
  v_phone text := public.check_phone(p_phone);
  v_alias text := public.check_alias(p_alias);
  me uuid := (select customer_id from public.profiles where id = auth.uid() and role = 'client');
  c public.customers;
begin
  if me is null then raise exception 'No encontramos tu tarjeta'; end if;
  if exists (select 1 from public.customers x where x.phone = v_phone and x.id <> me) then
    raise exception 'Ese celular ya está registrado en otra tarjeta';
  end if;
  if v_alias is not null and exists (select 1 from public.customers x where lower(x.alias) = lower(v_alias) and x.id <> me) then
    raise exception 'El alias "%" ya lo usa otro cliente. Prueba con otro.', v_alias;
  end if;
  update public.customers set phone = v_phone, alias = v_alias where id = me returning * into c;
  return c;
end;
$$;
revoke all on function public.set_my_contact(text, text) from public, anon;
grant execute on function public.set_my_contact(text, text) to authenticated;
