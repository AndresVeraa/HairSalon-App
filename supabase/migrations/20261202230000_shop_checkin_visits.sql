-- =====================================================================
-- Registro de visitas con el NFC/QR de la barbería
--   * La barbería tiene UN código (en una etiqueta NFC y en un QR impreso).
--     El enlace es https://<dominio>/?visita=<codigo>.
--   * Un cliente con sesión que abre ese enlace registra su visita del día.
--     Si no tiene sesión, la app le pide entrar o crear su tarjeta y registra
--     la visita después.
--   * Máximo una visita por cliente y por día (hora de Bogotá).
--   * La visita no otorga puntos: los puntos llegan cuando la barbería
--     registra el servicio cobrado. Así, compartir el enlace no regala puntos.
--   * El salón puede cambiar el código; el anterior deja de funcionar.
-- Idempotente.
-- =====================================================================

create table if not exists public.checkin_points (
  code varchar(64) primary key,
  name varchar(100) not null default 'Hair Style',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  retired_at timestamptz
);
alter table public.checkin_points enable row level security;
drop policy if exists "admins manage checkin points" on public.checkin_points;
create policy "admins manage checkin points" on public.checkin_points
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

insert into public.checkin_points (code)
select 'hs_' || substr(md5(random()::text || clock_timestamp()::text), 1, 20)
where not exists (select 1 from public.checkin_points where active);

create table if not exists public.customer_visits (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers(id) on delete cascade,
  visit_date date not null,
  source varchar(20) not null default 'Enlace' check (source in ('NFC', 'QR', 'Enlace')),
  checkin_code varchar(64),
  created_at timestamptz not null default now(),
  unique (customer_id, visit_date)
);
create index if not exists customer_visits_date_idx on public.customer_visits (visit_date desc);

alter table public.customer_visits enable row level security;
drop policy if exists "customers read own visits" on public.customer_visits;
create policy "customers read own visits" on public.customer_visits
  for select to authenticated
  using (customer_id = (select p.customer_id from public.profiles p where p.id = auth.uid()));
drop policy if exists "admins read visits" on public.customer_visits;
create policy "admins read visits" on public.customer_visits
  for select to authenticated using (public.is_admin());
-- Nadie inserta directamente: solo register_customer_visit.

create or replace function public.register_customer_visit(
  p_code varchar,
  p_source varchar default 'Enlace'
)
returns table (
  visit_id uuid,
  visit_date date,
  already_registered boolean,
  total_visits integer
)
language plpgsql
security definer
set search_path = public
as $$
declare
  current_customer public.customers;
  today date := (now() at time zone 'America/Bogota')::date;
  inserted public.customer_visits;
begin
  if auth.uid() is null then
    raise exception 'Inicia sesión para registrar tu visita';
  end if;
  select c.* into current_customer
  from public.profiles p
  join public.customers c on c.id = p.customer_id
  where p.id = auth.uid() and p.role = 'client';
  if not found then
    raise exception 'Solo los clientes con Wallet pueden registrar visitas';
  end if;
  if current_customer.card_status <> 'Activa' then
    raise exception 'Tu tarjeta no está activa. Pide ayuda en recepción.';
  end if;
  if not exists (select 1 from public.checkin_points cp where cp.code = trim(p_code) and cp.active) then
    raise exception 'Este código de la barbería ya no es válido. Escanea el NFC o el QR del local.';
  end if;

  insert into public.customer_visits (customer_id, visit_date, source, checkin_code)
  values (
    current_customer.id, today,
    case when p_source in ('NFC', 'QR', 'Enlace') then p_source else 'Enlace' end,
    trim(p_code)
  )
  on conflict on constraint customer_visits_customer_id_visit_date_key do nothing
  returning * into inserted;

  return query
  select v.id, v.visit_date, inserted.id is null,
         (select count(*)::integer from public.customer_visits x where x.customer_id = current_customer.id)
  from public.customer_visits v
  where v.customer_id = current_customer.id and v.visit_date = today;
end;
$$;
revoke all on function public.register_customer_visit(varchar, varchar) from public, anon;
grant execute on function public.register_customer_visit(varchar, varchar) to authenticated;

create or replace function public.get_checkin_code()
returns varchar
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'Solo el salón puede ver el código de la barbería'; end if;
  return (select cp.code from public.checkin_points cp where cp.active order by cp.created_at desc limit 1);
end;
$$;
revoke all on function public.get_checkin_code() from public, anon;
grant execute on function public.get_checkin_code() to authenticated;

create or replace function public.rotate_checkin_code()
returns varchar
language plpgsql
security definer
set search_path = public
as $$
declare
  new_code varchar := 'hs_' || substr(md5(random()::text || clock_timestamp()::text), 1, 20);
begin
  if not public.is_admin() then raise exception 'Solo el salón puede cambiar el código'; end if;
  update public.checkin_points set active = false, retired_at = now() where active;
  insert into public.checkin_points (code) values (new_code);
  insert into public.admin_audit_log (actor_id, action, entity_type, entity_id, new_data)
  values (auth.uid(), 'UPDATE', 'checkin_points', null, jsonb_build_object('rotated', true));
  return new_code;
end;
$$;
revoke all on function public.rotate_checkin_code() from public, anon;
grant execute on function public.rotate_checkin_code() to authenticated;
