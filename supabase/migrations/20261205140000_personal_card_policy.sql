-- =====================================================================
-- La tarjeta es personal: los beneficios son de quien se sienta en la silla.
--   1. Un sello por tarjeta por día: los demás cortes de ese día se cobran
--      normal pero no suman sello.
--   2. Puntos con tope: solo los 2 primeros servicios del día dan puntos.
--   3. El 50% solo se aplica si el cliente está en el salón hoy: escaneó el
--      QR/NFC del mostrador, tiene cita hoy o el barbero confirmó "Sí, es él".
--   4. Alertas para la dueña: tarjetas con varios servicios el mismo día.
-- Idempotente.
-- =====================================================================

-- Día del negocio (Colombia) de una fecha.
create or replace function public.business_day(p_at timestamptz)
returns date
language sql
immutable
as $$ select (p_at at time zone 'America/Bogota')::date $$;

-- 1. Sellos: se cuentan días distintos con corte, no cortes.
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
      select count(distinct public.business_day(created_at))::integer from cuts
      where loyalty_reward is distinct from 'sello'
        and created_at > coalesce((select at from last_reward), '-infinity')
        -- el día en que usó su 50% no vuelve a sumar sello
        and public.business_day(created_at) > coalesce(public.business_day((select at from last_reward)), '-infinity'::date)
    )
  end;
$$;
revoke all on function public.customer_stamp_count(uuid) from public, anon, authenticated;

-- 3. ¿El dueño de la tarjeta está hoy en el salón?
alter table public.customer_visits drop constraint if exists customer_visits_source_check;
alter table public.customer_visits add constraint customer_visits_source_check
  check (source in ('NFC', 'QR', 'Enlace', 'Salón'));

create or replace function public.customer_present_today(p_customer_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.customer_visits v
    where v.customer_id = p_customer_id and v.visit_date = public.business_day(now())
  ) or exists (
    select 1 from public.appointments a
    where a.customer_id = p_customer_id
      and public.business_day(a.appointment_date) = public.business_day(now())
      and a.status in ('Confirmada', 'En espera', 'En atención', 'Completada')
  );
$$;
revoke all on function public.customer_present_today(uuid) from public, anon, authenticated;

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
  if public.customer_stamp_count(p_customer_id) >= 4 and public.customer_present_today(p_customer_id) then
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

-- El barbero confirma que el cliente está en la silla (no trae el celular).
create or replace function public.confirm_customer_present(p_customer_id uuid)
returns public.customer_visits
language plpgsql
security definer
set search_path = public
as $$
declare
  v public.customer_visits;
begin
  if not public.is_admin() then raise exception 'Solo el salón puede confirmar la llegada'; end if;
  insert into public.customer_visits (customer_id, visit_date, source)
  values (p_customer_id, public.business_day(now()), 'Salón')
  on conflict (customer_id, visit_date) do nothing;
  select * into v from public.customer_visits
  where customer_id = p_customer_id and visit_date = public.business_day(now());
  if not found then raise exception 'El cliente no existe'; end if;
  return v;
end;
$$;
revoke all on function public.confirm_customer_present(uuid) from public, anon;
grant execute on function public.confirm_customer_present(uuid) to authenticated;

-- 2. Puntos: máximo 2 servicios con puntos por tarjeta por día.
create or replace function public.process_service_points()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  calculated_points int;
  earned_today int;
begin
  if new.customer_id is null then return new; end if;
  perform public.expire_inactive_points(new.customer_id, new.id);
  select count(*) into earned_today
  from public.points_transactions pt
  join public.services s on s.id = pt.service_id
  where pt.customer_id = new.customer_id
    and pt.points_earned > 0
    and s.id <> new.id
    and public.business_day(s.created_at) = public.business_day(coalesce(new.created_at, now()));
  if earned_today >= 2 then
    insert into public.points_transactions (customer_id, service_id, points_earned, description)
    values (new.customer_id, new.id, 0, 'Sin puntos: tope de 2 servicios por día');
    return new;
  end if;
  calculated_points := public.service_points(new.service_type);
  insert into public.points_transactions (customer_id, service_id, points_earned, description)
  values (new.customer_id, new.id, calculated_points, 'Puntos acumulados por ' || new.service_type);
  update public.customers set total_points = total_points + calculated_points where id = new.customer_id;
  return new;
end;
$$;

-- 4. Alertas: tarjetas con 2 o más cortes, o 3 o más servicios, el mismo día (últimos 30 días).
create or replace function public.list_card_alerts()
returns table (customer_id uuid, customer_name varchar, day date, services integer, cuts integer)
language sql
stable
security definer
set search_path = public
as $$
  select s.customer_id, c.name, public.business_day(s.created_at),
    count(*)::integer,
    count(*) filter (where s.service_code in ('haircut', 'haircut_beard'))::integer
  from public.services s
  join public.customers c on c.id = s.customer_id
  where public.is_admin()
    and s.created_at > now() - interval '30 days'
  group by s.customer_id, c.name, public.business_day(s.created_at)
  having count(*) filter (where s.service_code in ('haircut', 'haircut_beard')) >= 2 or count(*) >= 3
  order by 3 desc;
$$;
revoke all on function public.list_card_alerts() from public, anon;
grant execute on function public.list_card_alerts() to authenticated;
