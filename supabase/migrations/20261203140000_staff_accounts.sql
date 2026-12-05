-- =====================================================================
-- Cuentas del equipo
--   * Cada cuenta de administración puede enlazarse con una persona del
--     equipo (profiles.staff_id). Así la app sabe quién atiende sin
--     preguntarlo en cada celular y muestra a cada uno su propia vista.
--   * El salón enlaza una cuenta escribiendo su correo en Ajustes:
--     link_staff_account(staff, correo). La cuenta debe existir ya en
--     Supabase (Authentication > Users). Queda con rol admin.
--   * list_staff_accounts() devuelve qué correo tiene cada persona.
-- Idempotente.
-- =====================================================================

alter table public.profiles
  add column if not exists staff_id uuid references public.staff(id) on delete set null;
create unique index if not exists profiles_staff_id_unique on public.profiles (staff_id) where staff_id is not null;

create or replace function public.link_staff_account(p_staff_id uuid, p_email text)
returns text
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  account_id uuid;
begin
  if not public.is_admin() then raise exception 'Solo el salón puede enlazar cuentas'; end if;
  if not exists (select 1 from public.staff where id = p_staff_id) then
    raise exception 'Esa persona no existe en el equipo';
  end if;

  if nullif(trim(coalesce(p_email, '')), '') is null then
    update public.profiles set staff_id = null where staff_id = p_staff_id;
    return null;
  end if;

  select u.id into account_id from auth.users u where lower(u.email) = lower(trim(p_email));
  if account_id is null then
    raise exception 'No existe una cuenta con ese correo. Créala primero en Supabase › Authentication › Users';
  end if;
  if exists (select 1 from public.profiles p where p.id = account_id and p.role = 'client') then
    raise exception 'Ese correo es de un cliente. Usa otra cuenta para el equipo';
  end if;

  update public.profiles set staff_id = null where staff_id = p_staff_id and id <> account_id;
  insert into public.profiles (id, role, staff_id) values (account_id, 'admin', p_staff_id)
  on conflict (id) do update set role = 'admin', staff_id = excluded.staff_id;
  return lower(trim(p_email));
end;
$$;
revoke all on function public.link_staff_account(uuid, text) from public, anon;
grant execute on function public.link_staff_account(uuid, text) to authenticated;

create or replace function public.list_staff_accounts()
returns table (staff_id uuid, email text)
language sql
stable
security definer
set search_path = public, auth
as $$
  select p.staff_id, u.email::text
  from public.profiles p
  join auth.users u on u.id = p.id
  where p.staff_id is not null and public.is_admin();
$$;
revoke all on function public.list_staff_accounts() from public, anon;
grant execute on function public.list_staff_accounts() to authenticated;
