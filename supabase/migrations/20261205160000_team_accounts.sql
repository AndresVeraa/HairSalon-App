-- =====================================================================
-- Cuentas del equipo: cada barbero o estilista crea su cuenta desde el acceso
-- del equipo y la dueña la activa en Ajustes › Equipo. Solo la dueña (o la
-- cuenta general del salón, sin persona asignada) puede activar cuentas.
-- Idempotente.
-- =====================================================================
create or replace function public.is_salon_manager()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    left join public.staff s on s.id = p.staff_id
    where p.id = auth.uid() and p.role = 'admin' and (p.staff_id is null or s.is_owner)
  );
$$;
revoke all on function public.is_salon_manager() from public, anon;
grant execute on function public.is_salon_manager() to authenticated;

create or replace function public.link_staff_account(p_staff_id uuid, p_email text)
returns text
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  account_id uuid;
begin
  if not public.is_salon_manager() then raise exception 'Solo la dueña puede activar cuentas del equipo'; end if;
  if not exists (select 1 from public.staff where id = p_staff_id) then
    raise exception 'Esa persona no existe en el equipo';
  end if;

  if nullif(trim(coalesce(p_email, '')), '') is null then
    update public.profiles set staff_id = null where staff_id = p_staff_id;
    return null;
  end if;

  select u.id into account_id from auth.users u where lower(u.email) = lower(trim(p_email));
  if account_id is null then
    raise exception 'Todavía no hay una cuenta con ese correo. Pídele que la cree en el acceso del equipo (4 toques en la tarjeta de la pantalla de inicio › "Soy nuevo en el equipo")';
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
