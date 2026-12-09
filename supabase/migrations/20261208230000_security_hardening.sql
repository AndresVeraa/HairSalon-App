-- =====================================================================
-- Endurecimiento antes del lanzamiento.
-- 1) Freno contra bots en el registro: máximo 3 invitaciones por correo
--    cada hora y 20 en total cada 10 minutos (cuida la cuota de correos).
-- 2) La plata de cada uno: un barbero o estilista solo puede leer y
--    editar sus propios servicios. La dueña (y el admin general) ven todo.
-- Idempotente.
-- =====================================================================

create or replace function public.throttle_enrollment_invitations()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (select count(*) from public.enrollment_invitations
      where lower(email) = lower(new.email) and created_at > now() - interval '1 hour') >= 3 then
    raise exception 'Ya pediste varios enlaces para este correo. Revisa tu bandeja (y Spam) o intenta en una hora.';
  end if;
  if (select count(*) from public.enrollment_invitations
      where created_at > now() - interval '10 minutes') >= 20 then
    raise exception 'Hay muchas solicitudes en este momento. Intenta de nuevo en unos minutos.';
  end if;
  return new;
end;
$$;
drop trigger if exists trg_throttle_enrollment_invitations on public.enrollment_invitations;
create trigger trg_throttle_enrollment_invitations
  before insert on public.enrollment_invitations
  for each row execute function public.throttle_enrollment_invitations();

-- Servicios: cada miembro del equipo ve y corrige solo lo suyo.
create or replace function public.my_staff_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select staff_id from public.profiles where id = auth.uid() and role = 'admin';
$$;
revoke all on function public.my_staff_id() from public, anon;
grant execute on function public.my_staff_id() to authenticated;

drop policy if exists "admins manage services" on public.services;
drop policy if exists "salon reads services" on public.services;
drop policy if exists "salon adds services" on public.services;
drop policy if exists "salon edits own services" on public.services;
drop policy if exists "salon deletes own services" on public.services;

create policy "salon reads services" on public.services for select to authenticated
  using (public.is_salon_manager() or (public.is_admin() and staff_id = public.my_staff_id()));
create policy "salon adds services" on public.services for insert to authenticated
  with check (public.is_admin());
create policy "salon edits own services" on public.services for update to authenticated
  using (public.is_salon_manager() or (public.is_admin() and staff_id = public.my_staff_id()))
  with check (public.is_salon_manager() or (public.is_admin() and staff_id = public.my_staff_id()));
create policy "salon deletes own services" on public.services for delete to authenticated
  using (public.is_salon_manager() or (public.is_admin() and staff_id = public.my_staff_id()));

-- Las operaciones de cobro guardan montos: solo la dueña las consulta.
drop policy if exists "admins read checkout operations" on public.checkout_operations;
create policy "admins read checkout operations" on public.checkout_operations for select to authenticated
  using (public.is_salon_manager());
