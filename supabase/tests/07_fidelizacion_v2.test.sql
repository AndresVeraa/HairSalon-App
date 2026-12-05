-- Fidelización v2: sellos (5.º corte a mitad), canjes, vencimiento, visita con cita y cancelación.
begin;

-- Ayudas de prueba: repartir cortes en días distintos (un sello por día) y
-- marcar al cliente como presente hoy (requisito del 50%).
create or replace function pg_temp.spread_cut_days(p_customer uuid) returns void language sql security definer as $h$
  update public.services s set created_at = now() - make_interval(days => x.rn::int)
  from (select id, row_number() over (order by created_at desc, id) rn from public.services where customer_id = p_customer) x
  where x.id = s.id;
$h$;
create or replace function pg_temp.mark_present(p_customer uuid) returns void language sql security definer as $h$
  insert into public.customer_visits (customer_id, visit_date, source)
  values (p_customer, public.business_day(now()), 'Salón') on conflict do nothing;
$h$;
create or replace function pg_temp.as_user(p_uid uuid) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', p_uid::text, true); execute 'set local role authenticated'; end; $$;
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000007a1','admin7@salon.co'),
  ('00000000-0000-0000-0000-0000000007c1','c7@correo.co');
insert into public.customers (id, name, email, qr_nfc_token) values
  ('77777777-0000-0000-0000-000000000001','C7','c7@correo.co','qr_f7');
insert into public.profiles (id, role, customer_id) values
  ('00000000-0000-0000-0000-0000000007a1','admin',null),
  ('00000000-0000-0000-0000-0000000007c1','client','77777777-0000-0000-0000-000000000001');
insert into public.staff (id, name, role, commission_percentage, is_owner, active, service_types) values
  ('77777777-0000-0000-0000-0000000000b1','Barbero7','Barbería',100,false,true,'{}');
update public.service_types set price = 20000 where name = 'Corte';
create temp table ctx as select code from public.checkin_points where active limit 1;
grant select on ctx to authenticated;

select pg_temp.as_user('00000000-0000-0000-0000-0000000007a1');
do $$ declare s public.services; q record; i int; begin
  for i in 1..4 loop
    select * into q from public.calculate_service_checkout('77777777-0000-0000-0000-000000000001','77777777-0000-0000-0000-0000000000b1','Corte',20000);
    if q.discount_percentage <> 0 then raise exception 'FALLO: descuento antes de tiempo en el corte %', i; end if;
    s := public.complete_standalone_service_checkout(gen_random_uuid(),'77777777-0000-0000-0000-000000000001','C7','77777777-0000-0000-0000-0000000000b1','Corte',20000,20000,'Efectivo');
    perform pg_temp.spread_cut_days('77777777-0000-0000-0000-000000000001');
  end loop;
  if (select promotion_visits from public.get_customer_loyalty_summary('77777777-0000-0000-0000-000000000001')) <> 4 then raise exception 'FALLO: no muestra 4 sellos'; end if;
  -- Tarjeta personal: sin estar en el salón hoy, el 50% no se aplica.
  select * into q from public.calculate_service_checkout('77777777-0000-0000-0000-000000000001','77777777-0000-0000-0000-0000000000b1','Corte',20000);
  if q.discount_percentage <> 0 then raise exception 'FALLO: 50%% sin que el cliente esté presente'; end if;
  perform public.confirm_customer_present('77777777-0000-0000-0000-000000000001');
  select * into q from public.calculate_service_checkout('77777777-0000-0000-0000-000000000001','77777777-0000-0000-0000-0000000000b1','Corte',20000);
  if q.discount_percentage <> 50 or q.final_amount <> 10000 then raise exception 'FALLO: el 5.º no sale a mitad: %', row_to_json(q); end if;
  s := public.complete_standalone_service_checkout(gen_random_uuid(),'77777777-0000-0000-0000-000000000001','C7','77777777-0000-0000-0000-0000000000b1','Corte',20000,10000,'Nequi');
  if s.loyalty_reward <> 'sello' then raise exception 'FALLO: no marcó el sello usado'; end if;
  if (select promotion_visits from public.get_customer_loyalty_summary('77777777-0000-0000-0000-000000000001')) <> 0 then raise exception 'FALLO: los sellos no volvieron a cero'; end if;
  -- Cejas no cuentan como sello.
  select * into q from public.calculate_service_checkout('77777777-0000-0000-0000-000000000001','77777777-0000-0000-0000-0000000000b1','Peinado',20000);
  if q.discount_percentage <> 0 then raise exception 'FALLO: descuento en un servicio que no es corte'; end if;
end $$;
reset role;
-- La confirmación de hoy era solo para el 50%; más abajo el cliente escanea de verdad.
delete from public.customer_visits where customer_id = '77777777-0000-0000-0000-000000000001' and source = 'Salón';

-- Canje del 5%: se aplica solo en el siguiente corte y queda entregado.
update public.customers set total_points = 100 where id = '77777777-0000-0000-0000-000000000001';
select pg_temp.as_user('00000000-0000-0000-0000-0000000007c1');
do $$ declare rr public.reward_redemptions; begin
  rr := public.redeem_reward((select id from public.rewards where discount_percentage = 5 limit 1));
  begin perform public.redeem_reward((select id from public.rewards where discount_percentage = 5 limit 1));
    raise exception 'FALLO: dejó acumular dos descuentos';
  exception when others then if sqlerrm like 'FALLO%' then raise; end if; end;
end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-0000000007a1');
do $$ declare q record; s public.services; begin
  select * into q from public.calculate_service_checkout('77777777-0000-0000-0000-000000000001','77777777-0000-0000-0000-0000000000b1','Corte',20000);
  if q.discount_percentage <> 5 then raise exception 'FALLO: no aplicó el canje del 5%%'; end if;
  s := public.complete_standalone_service_checkout(gen_random_uuid(),'77777777-0000-0000-0000-000000000001','C7','77777777-0000-0000-0000-0000000000b1','Corte',20000,19000,'Efectivo');
  if s.loyalty_reward <> 'canje' or (select status from public.reward_redemptions where id = s.reward_redemption_id) <> 'Entregado' then
    raise exception 'FALLO: el canje no quedó entregado'; end if;
end $$;
reset role;

-- Cancelar un canje devuelve los puntos.
update public.customers set total_points = 200 where id = '77777777-0000-0000-0000-000000000001';
select pg_temp.as_user('00000000-0000-0000-0000-0000000007c1');
do $$ begin perform public.redeem_reward((select id from public.rewards where points_cost = 80 limit 1)); end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-0000000007a1');
do $$ declare before int; begin
  before := (select total_points from public.customers where id = '77777777-0000-0000-0000-000000000001');
  perform public.resolve_reward_redemption((select id from public.reward_redemptions where status = 'Pendiente' and customer_id = '77777777-0000-0000-0000-000000000001' limit 1), 'cancelar');
  if (select total_points from public.customers where id = '77777777-0000-0000-0000-000000000001') <> before + 80 then raise exception 'FALLO: no devolvió los puntos'; end if;
end $$;
reset role;

-- Vencimiento: 7 meses sin venir.
update public.services set created_at = now() - interval '210 days' where customer_id = '77777777-0000-0000-0000-000000000001';
select pg_temp.as_user('00000000-0000-0000-0000-0000000007c1');
do $$ declare r record; begin
  select * into r from public.get_customer_loyalty_summary();
  if r.total_points <> 0 then raise exception 'FALLO: los puntos no vencieron'; end if;
  if r.promotion_visits <> 0 then raise exception 'FALLO: los sellos no vencieron'; end if;
end $$;
reset role;

-- Visita con cita: escanear la pasa a "En espera" y cobrar la completa.
alter table public.appointments disable trigger trg_prevent_appointment_conflict;
insert into public.appointments (customer_id, client_name, service_type, appointment_date, staff_id, duration_minutes, status, appointment_type, source)
values ('77777777-0000-0000-0000-000000000001','C7','Corte', now() - interval '10 minutes', '77777777-0000-0000-0000-0000000000b1', 45, 'Confirmada', 'Reserva', 'Web');
alter table public.appointments enable trigger trg_prevent_appointment_conflict;
select pg_temp.as_user('00000000-0000-0000-0000-0000000007c1');
do $$ begin perform public.register_customer_visit((select code from ctx), 'NFC'); end $$;
reset role;
do $$ begin
  if (select status from public.appointments where customer_id = '77777777-0000-0000-0000-000000000001' order by created_at desc limit 1) <> 'En espera' then
    raise exception 'FALLO: la cita no pasó a En espera al escanear'; end if;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-0000000007a1');
do $$ declare s public.services; begin
  s := public.complete_visit_checkout((select id from public.customer_visits where customer_id = '77777777-0000-0000-0000-000000000001' limit 1),
       '77777777-0000-0000-0000-0000000000b1', 'Corte', 'Efectivo', gen_random_uuid());
  if s.appointment_id is null then raise exception 'FALLO: el servicio no quedó enlazado a la cita'; end if;
  if (select status from public.appointments where id = s.appointment_id) <> 'Completada' then raise exception 'FALLO: la cita no quedó completada'; end if;
end $$;
reset role;

-- Cancelación pedida por el cliente.
insert into public.appointments (id, customer_id, client_name, service_type, appointment_date, staff_id, duration_minutes, status, appointment_type, source) values
  ('77777777-0000-0000-0000-0000000000a1','77777777-0000-0000-0000-000000000001','C7','Corte', ((current_date + ((9 - extract(isodow from current_date)::int) % 7) + 7) + time '10:00') at time zone 'America/Bogota', '77777777-0000-0000-0000-0000000000b1', 45, 'Pendiente', 'Reserva', 'Web');
select pg_temp.as_user('00000000-0000-0000-0000-0000000007c1');
do $$ declare a public.appointments; begin
  -- Desde fidelización v3 el cliente pide la cancelación y el salón la aprueba.
  a := public.request_appointment_cancellation('77777777-0000-0000-0000-0000000000a1', null);
  if a.request_state <> 'cancelacion' then raise exception 'FALLO: no quedó la cancelación pedida'; end if;
end $$;
reset role;
rollback;
select 'OK: fidelización v2 (sellos, canjes, vencimiento, visita con cita, cancelación)' as resultado;
