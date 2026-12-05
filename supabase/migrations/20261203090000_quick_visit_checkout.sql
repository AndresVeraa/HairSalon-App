-- =====================================================================
-- Registro en dos toques
--   * Cada servicio del catálogo tiene un precio base (service_types.price).
--   * Cada profesional indica qué servicios ofrece (staff.service_types);
--     vacío = ofrece todos.
--   * El cliente escanea el NFC/QR (register_customer_visit) y el salón ve
--     "acaba de llegar". El profesional toca su servicio y el medio de pago:
--     complete_visit_checkout cobra con el precio del catálogo, aplica la
--     promoción vigente y enlaza el servicio a la visita.
--   * Una visita solo se cobra una vez (idempotente por visita y operación).
-- Idempotente.
-- =====================================================================

alter table public.service_types
  add column if not exists price numeric(12, 2) not null default 0;
alter table public.service_types drop constraint if exists service_types_price_check;
alter table public.service_types add constraint service_types_price_check check (price >= 0);

alter table public.staff
  add column if not exists service_types text[] not null default '{}';

alter table public.customer_visits
  add column if not exists service_id uuid references public.services(id) on delete set null;
create index if not exists customer_visits_pending_idx
  on public.customer_visits (visit_date) where service_id is null;

drop policy if exists "admins update visits" on public.customer_visits;
-- Sin políticas de escritura: solo las funciones de abajo modifican visitas.

create or replace function public.complete_visit_checkout(
  p_visit_id uuid,
  p_staff_id uuid,
  p_service_type varchar,
  p_payment_method varchar,
  p_operation_id uuid
)
returns public.services
language plpgsql
security definer
set search_path = public
as $$
declare
  v public.customer_visits;
  existing public.services;
  catalog public.service_types;
  member public.staff;
  customer_name varchar;
  v_final numeric;
  created public.services;
begin
  if not public.is_admin() then
    raise exception 'Solo el salón puede registrar el servicio';
  end if;

  select * into v from public.customer_visits where id = p_visit_id for update;
  if not found then raise exception 'La visita no existe'; end if;

  if v.service_id is not null then
    select * into existing from public.services where id = v.service_id;
    if found then return existing; end if;
  end if;

  select * into member from public.staff where id = p_staff_id and active;
  if not found then raise exception 'Selecciona un profesional activo'; end if;

  select * into catalog from public.service_types where name = p_service_type and active;
  if not found then raise exception 'Ese servicio no está en el catálogo'; end if;
  if coalesce(array_length(member.service_types, 1), 0) > 0
     and not (p_service_type = any (member.service_types)) then
    raise exception '% no ofrece %', member.name, p_service_type;
  end if;
  if catalog.price <= 0 then
    raise exception 'Pon el precio de % en Configuración', p_service_type;
  end if;

  select c.name into customer_name from public.customers c where c.id = v.customer_id;

  select q.final_amount into v_final
  from public.calculate_service_checkout(v.customer_id, p_staff_id, p_service_type, catalog.price) q;

  created := public.complete_standalone_service_checkout(
    p_operation_id, v.customer_id, coalesce(customer_name, 'Cliente'), p_staff_id,
    p_service_type, catalog.price, v_final, p_payment_method, 'Registrado desde la visita'
  );

  update public.customer_visits set service_id = created.id where id = v.id;
  return created;
end;
$$;

revoke all on function public.complete_visit_checkout(uuid, uuid, varchar, varchar, uuid) from public, anon;
grant execute on function public.complete_visit_checkout(uuid, uuid, varchar, varchar, uuid) to authenticated;
