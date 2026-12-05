-- =====================================================================
-- Fidelización v2 (acordada con el salón el 3 de diciembre)
--   Sellos:
--     * Cuentan Corte y Corte + barba, con cualquier profesional.
--     * Con 4 sellos, el siguiente corte sale a MITAD DE PRECIO (50%).
--       Al usarlo, la cuenta vuelve a cero.
--     * Si el cliente no viene en 6 meses, los sellos se pierden.
--     * El descuento sale del servicio de quien lo hace.
--   Puntos:
--     * Siguen sumando por servicio (catálogo). Vencen si el cliente pasa
--       6 meses sin venir.
--     * Catálogo de premios por niveles (40, 80, 150, 250 pts).
--     * "5% en tu corte" se aplica solo en el siguiente corte; los demás
--       premios los entrega el salón y los marca como entregados.
--   Un solo beneficio por visita: primero el de sellos; si no aplica, el
--   canje de descuento pendiente.
--   Visitas con cita: al escanear, la cita de hoy pasa a "En espera"; al
--   cobrar la visita, la cita queda "Completada" y enlazada al servicio.
--   El cliente puede cancelar su cita hasta 2 horas antes.
-- Idempotente.
-- =====================================================================

alter table public.services
  add column if not exists loyalty_reward varchar(20),
  add column if not exists reward_redemption_id uuid references public.reward_redemptions(id) on delete set null;

alter table public.rewards
  add column if not exists discount_percentage numeric(5, 2) not null default 0,
  add column if not exists sort_order integer not null default 100;
alter table public.rewards drop constraint if exists rewards_discount_percentage_check;
alter table public.rewards add constraint rewards_discount_percentage_check
  check (discount_percentage >= 0 and discount_percentage <= 100);

alter table public.reward_redemptions
  add column if not exists resolved_at timestamptz,
  add column if not exists resolved_by uuid references auth.users(id) on delete set null;

-- Premios iniciales: solo si el salón no tiene ninguno.
insert into public.rewards (name, description, points_cost, discount_percentage, sort_order)
select v.name, v.description, v.points_cost, v.discount_percentage, v.sort_order
from (values
  ('5% en tu corte', 'Se aplica solo en tu siguiente corte', 40, 5::numeric, 10),
  ('Cejas gratis', 'Arreglo de cejas sin costo', 80, 0, 20),
  ('Lavado con mascarilla', 'Lavado e hidratación con tu servicio', 80, 0, 30),
  ('10% en un producto Marcel France', 'Para barba o cabello', 80, 0, 40),
  ('Producto pequeño de barba o cabello', 'A elegir en el salón', 150, 0, 50),
  ('20% en cualquier producto', 'Un producto del salón', 150, 0, 60),
  ('Producto grande o tratamiento capilar', 'A elegir en el salón', 250, 0, 70)
) as v(name, description, points_cost, discount_percentage, sort_order)
where not exists (select 1 from public.rewards);

-- ----------------------------------------------------------------- Sellos
create or replace function public.customer_stamp_count(p_customer_id uuid)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  with cuts as (
    select s.created_at, s.loyalty_reward
    from public.services s
    where s.customer_id = p_customer_id
      and s.service_code in ('haircut', 'haircut_beard')
  ),
  last_reward as (
    select max(created_at) as at from cuts where loyalty_reward = 'sello'
  )
  select case
    when p_customer_id is null then 0
    when coalesce((select max(created_at) from cuts), '-infinity') < now() - interval '180 days' then 0
    else (
      select count(*)::integer from cuts
      where loyalty_reward is distinct from 'sello'
        and created_at > coalesce((select at from last_reward), '-infinity')
    )
  end;
$$;
revoke all on function public.customer_stamp_count(uuid) from public, anon, authenticated;

-- Beneficio que corresponde HOY a ese cliente para ese servicio.
create or replace function public.loyalty_benefit(p_customer_id uuid, p_service_type varchar)
returns table (kind text, pct numeric, redemption_id uuid)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  code text := public.resolve_service_code(p_service_type);
  pending record;
begin
  if p_customer_id is null or code not in ('haircut', 'haircut_beard') then
    return;
  end if;
  if public.customer_stamp_count(p_customer_id) >= 4 then
    return query select 'sello'::text, 50::numeric, null::uuid;
    return;
  end if;
  select rr.id, r.discount_percentage into pending
  from public.reward_redemptions rr
  join public.rewards r on r.id = rr.reward_id
  where rr.customer_id = p_customer_id and rr.status = 'Pendiente' and r.discount_percentage > 0
  order by rr.created_at
  limit 1;
  if found then
    return query select 'canje'::text, pending.discount_percentage, pending.id;
  end if;
end;
$$;
revoke all on function public.loyalty_benefit(uuid, varchar) from public, anon, authenticated;

-- Misma firma y columnas de siempre: todos los cobros pasan por aquí.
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
  discount_pct numeric := 0;
  discount_value numeric := 0;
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
    where p.id = auth.uid() and (p.role = 'admin' or p.customer_id = p_customer_id)
  ) then
    raise exception 'No puedes calcular la fidelización de otro cliente';
  end if;

  select b.pct into discount_pct from public.loyalty_benefit(p_customer_id, p_service_type) b;
  discount_pct := coalesce(discount_pct, 0);
  discount_value := round(p_original_price * discount_pct / 100.0, 2);
  return query select p_original_price, discount_pct, discount_value,
    p_original_price - discount_value, discount_pct > 0;
end;
$$;

-- Etiqueta el beneficio usado y entrega el canje de descuento.
create or replace function public.label_service_loyalty_reward()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  b record;
begin
  if new.customer_id is null or coalesce(new.discount_percentage, 0) <= 0 then
    return new;
  end if;
  select * into b from public.loyalty_benefit(new.customer_id, new.service_type) limit 1;
  if found and b.pct = new.discount_percentage then
    new.loyalty_reward := b.kind;
    new.reward_redemption_id := b.redemption_id;
    if b.redemption_id is not null then
      update public.reward_redemptions
      set status = 'Entregado', resolved_at = now(), resolved_by = auth.uid()
      where id = b.redemption_id and status = 'Pendiente';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists trg_label_service_loyalty_reward on public.services;
create trigger trg_label_service_loyalty_reward
  before insert on public.services
  for each row execute function public.label_service_loyalty_reward();

-- ----------------------------------------------------------------- Puntos
create or replace function public.expire_inactive_points(p_customer_id uuid, p_ignore_service uuid default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  last_visit timestamptz;
  pts integer;
begin
  select max(s.created_at) into last_visit
  from public.services s
  where s.customer_id = p_customer_id and s.id is distinct from p_ignore_service;
  if last_visit is null or last_visit >= now() - interval '180 days' then return; end if;
  select total_points into pts from public.customers where id = p_customer_id for update;
  if coalesce(pts, 0) <= 0 then return; end if;
  update public.customers set total_points = 0 where id = p_customer_id;
  insert into public.points_transactions (customer_id, points_redeemed, description)
  values (p_customer_id, pts, 'Puntos vencidos: 6 meses sin visita');
end;
$$;
revoke all on function public.expire_inactive_points(uuid, uuid) from public, anon, authenticated;

create or replace function public.process_service_points()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  calculated_points int;
begin
  if new.customer_id is null then return new; end if;
  perform public.expire_inactive_points(new.customer_id, new.id);
  calculated_points := public.service_points(new.service_type);
  insert into public.points_transactions (customer_id, service_id, points_earned, description)
  values (new.customer_id, new.id, calculated_points, 'Puntos acumulados por ' || new.service_type);
  update public.customers set total_points = total_points + calculated_points where id = new.customer_id;
  return new;
end;
$$;

create or replace function public.redeem_reward(p_reward_id uuid)
returns public.reward_redemptions
language plpgsql
security definer
set search_path = public
as $$
declare
  current_customer_id uuid;
  selected_reward public.rewards;
  redemption public.reward_redemptions;
begin
  select customer_id into current_customer_id from public.profiles where id = auth.uid();
  if current_customer_id is null then raise exception 'El usuario no tiene un cliente asociado'; end if;
  perform public.expire_inactive_points(current_customer_id);
  select * into selected_reward from public.rewards where id = p_reward_id and active;
  if not found then raise exception 'La recompensa no está disponible'; end if;
  if selected_reward.discount_percentage > 0 and exists (
    select 1 from public.reward_redemptions rr join public.rewards r on r.id = rr.reward_id
    where rr.customer_id = current_customer_id and rr.status = 'Pendiente' and r.discount_percentage > 0
  ) then
    raise exception 'Ya tienes un descuento esperando tu próximo corte';
  end if;
  update public.customers
  set total_points = total_points - selected_reward.points_cost
  where id = current_customer_id and total_points >= selected_reward.points_cost;
  if not found then raise exception 'Puntos insuficientes'; end if;
  insert into public.reward_redemptions (customer_id, reward_id, points_cost)
  values (current_customer_id, selected_reward.id, selected_reward.points_cost)
  returning * into redemption;
  insert into public.points_transactions (customer_id, points_redeemed, description)
  values (current_customer_id, selected_reward.points_cost, 'Canje: ' || selected_reward.name);
  return redemption;
end;
$$;

-- El salón entrega o cancela un canje (cancelar devuelve los puntos).
create or replace function public.resolve_reward_redemption(p_redemption_id uuid, p_action text)
returns public.reward_redemptions
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.reward_redemptions;
begin
  if not public.is_admin() then raise exception 'Solo el salón puede entregar premios'; end if;
  select * into r from public.reward_redemptions where id = p_redemption_id for update;
  if not found then raise exception 'El canje no existe'; end if;
  if r.status <> 'Pendiente' then return r; end if;
  if p_action = 'entregar' then
    update public.reward_redemptions set status = 'Entregado', resolved_at = now(), resolved_by = auth.uid()
    where id = r.id returning * into r;
  elsif p_action = 'cancelar' then
    update public.reward_redemptions set status = 'Cancelado', resolved_at = now(), resolved_by = auth.uid()
    where id = r.id returning * into r;
    update public.customers set total_points = total_points + r.points_cost where id = r.customer_id;
    insert into public.points_transactions (customer_id, points_earned, description)
    values (r.customer_id, r.points_cost, 'Canje cancelado: puntos devueltos');
  else
    raise exception 'Acción no válida';
  end if;
  return r;
end;
$$;
revoke all on function public.resolve_reward_redemption(uuid, text) from public, anon;
grant execute on function public.resolve_reward_redemption(uuid, text) to authenticated;

-- ------------------------------------------------------ Resumen del cliente
-- promotion_visits = sellos actuales (0 a 4); promotion_used = le toca la mitad de precio.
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
  admin_user boolean := public.is_admin();
begin
  if p_customer_id is null and admin_user then
    return query
    select c.id, c.total_points,
      (select count(*)::integer from public.services s
       where s.customer_id = c.id and s.service_code in ('haircut', 'haircut_beard')),
      least(public.customer_stamp_count(c.id), 4),
      public.customer_stamp_count(c.id) >= 4
    from public.customers c;
    return;
  end if;

  resolved_customer := p_customer_id;
  if resolved_customer is null then
    select p.customer_id into resolved_customer from public.profiles p where p.id = auth.uid();
  end if;
  if resolved_customer is null then raise exception 'Cliente no encontrado'; end if;
  if not admin_user and not exists (
    select 1 from public.profiles p where p.id = auth.uid() and p.customer_id = resolved_customer
  ) then
    raise exception 'No puedes consultar la fidelización de otro cliente';
  end if;
  perform public.expire_inactive_points(resolved_customer);

  return query
  select c.id, c.total_points,
    (select count(*)::integer from public.services s
     where s.customer_id = c.id and s.service_code in ('haircut', 'haircut_beard')),
    least(public.customer_stamp_count(c.id), 4),
    public.customer_stamp_count(c.id) >= 4
  from public.customers c
  where c.id = resolved_customer;
end;
$$;

-- ------------------------------------------------- Visita enlazada a la cita
create or replace function public.link_visit_to_appointment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.appointments a
  set status = 'En espera', checked_in_at = coalesce(a.checked_in_at, now())
  where a.id = (
    select x.id from public.appointments x
    where x.customer_id = new.customer_id
      and x.status = 'Confirmada'
      and (x.appointment_date at time zone 'America/Bogota')::date = new.visit_date
    order by x.appointment_date
    limit 1
  );
  return new;
end;
$$;
drop trigger if exists trg_link_visit_to_appointment on public.customer_visits;
create trigger trg_link_visit_to_appointment
  after insert on public.customer_visits
  for each row execute function public.link_visit_to_appointment();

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
  appt_id uuid;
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

  -- Si tenía cita hoy, la cita queda atendida con este servicio.
  select a.id into appt_id from public.appointments a
  where a.customer_id = v.customer_id
    and a.status in ('Confirmada', 'En espera', 'En atención')
    and (a.appointment_date at time zone 'America/Bogota')::date = v.visit_date
    and not exists (select 1 from public.services s where s.appointment_id = a.id)
  order by a.appointment_date
  limit 1;
  if appt_id is not null then
    update public.services set appointment_id = appt_id where id = created.id
    returning * into created;
    update public.appointments
    set status = 'Completada', completed_at = now(), completed_by = auth.uid()
    where id = appt_id;
  end if;

  return created;
end;
$$;
revoke all on function public.complete_visit_checkout(uuid, uuid, varchar, varchar, uuid) from public, anon;
grant execute on function public.complete_visit_checkout(uuid, uuid, varchar, varchar, uuid) to authenticated;

-- ------------------------------------------------ El cliente cancela su cita
create or replace function public.cancel_my_appointment(p_appointment_id uuid)
returns public.appointments
language plpgsql
security definer
set search_path = public
as $$
declare
  a public.appointments;
begin
  select ap.* into a
  from public.appointments ap
  join public.profiles p on p.customer_id = ap.customer_id and p.id = auth.uid()
  where ap.id = p_appointment_id
  for update of ap;
  if not found then raise exception 'No encontramos esa cita'; end if;
  if a.status not in ('Pendiente', 'Confirmada') then
    raise exception 'Esta cita ya no se puede cancelar';
  end if;
  if a.appointment_date < now() + interval '2 hours' then
    raise exception 'Solo puedes cancelar hasta 2 horas antes. Llama al salón';
  end if;
  update public.appointments set status = 'Cancelada' where id = a.id returning * into a;
  return a;
end;
$$;
revoke all on function public.cancel_my_appointment(uuid) from public, anon;
grant execute on function public.cancel_my_appointment(uuid) to authenticated;
