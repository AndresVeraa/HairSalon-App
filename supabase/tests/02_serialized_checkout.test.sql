-- Regresiones del ciclo Walk-in, cierre idempotente y promoción.
-- Requiere la cadena completa de migraciones en una base local de pruebas.
-- Ejecutar con psql -v ON_ERROR_STOP=1 -f supabase/tests/02_serialized_checkout.test.sql.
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

insert into auth.users (id, email)
values ('00000000-0000-0000-0000-0000000000f1', 'checkout.test@salon.co');

insert into public.customers (id, name, phone, email, qr_nfc_token, total_points)
values (
  '11111111-0000-0000-0000-0000000000f1',
  'Cliente Checkout',
  '+570000000001',
  'checkout.test@salon.co',
  'qr_checkout_test',
  100
);

insert into public.profiles (id, role, customer_id)
values (
  '00000000-0000-0000-0000-0000000000f1',
  'admin',
  null
);

do $$
declare
  admin_id uuid := '00000000-0000-0000-0000-0000000000f1';
  customer_id uuid := '11111111-0000-0000-0000-0000000000f1';
  jhon_id uuid;
  nelly_id uuid;
  walk_in public.appointments;
  completed_service public.services;
  repeated_service public.services;
  operation_id uuid := '22222222-0000-0000-0000-0000000000f1';
  standalone_operation_id uuid := '22222222-0000-0000-0000-0000000000f2';
  promo_operation_id uuid := '22222222-0000-0000-0000-0000000000f3';
  color_operation_id uuid := '22222222-0000-0000-0000-0000000000f4';
  quote record;
  total_points_before integer;
  total_points_after integer;
  total_cuts integer;
  promotion_visits integer;
  promotion_used boolean;
  scheduled_start timestamptz;
  next_monday date;
  started_reservation public.appointments;
begin
  perform set_config('request.jwt.claim.sub', admin_id::text, true);

  select target_staff_id into jhon_id from public.loyalty_promotion_rules
  where rule_key = 'fourth_eligible_cut';
  select id into nelly_id from public.staff
  where lower(trim(name)) = 'nelly peluquera'
  order by created_at, id limit 1;
  if jhon_id is null or nelly_id is null then
    raise exception 'FALLO: faltan profesionales de prueba';
  end if;

  walk_in := public.create_walk_in_appointment(
    customer_id, 'Cliente Checkout', 'Corte', jhon_id, 60
  );
  if walk_in.status <> 'En espera' or walk_in.appointment_type <> 'Walk-in' then
    raise exception 'FALLO: el Walk-in no inició En espera';
  end if;

  walk_in := public.start_appointment(walk_in.id);
  if walk_in.status <> 'En atención' or walk_in.started_at is null then
    raise exception 'FALLO: no se pudo iniciar el Walk-in';
  end if;

  select * into quote
  from public.calculate_service_checkout(customer_id, jhon_id, 'Corte', 20000);
  completed_service := public.complete_appointment_checkout(
    walk_in.id, 20000, quote.final_amount, 'Efectivo', 'Prueba Walk-in', operation_id
  );
  repeated_service := public.complete_appointment_checkout(
    walk_in.id, 20000, quote.final_amount, 'Efectivo', 'Reintento', operation_id
  );
  if completed_service.id <> repeated_service.id then
    raise exception 'FALLO: el reintento de checkout creó otro servicio';
  end if;
  if (select count(*) from public.services where appointment_id = walk_in.id) <> 1
     or (select count(*) from public.points_transactions where service_id = completed_service.id) <> 1 then
    raise exception 'FALLO: el cierre repetido duplicó servicio o puntos';
  end if;
  if (select status from public.appointments where id = walk_in.id) <> 'Completada' then
    raise exception 'FALLO: el Walk-in no se cerró';
  end if;

  select * into quote
  from public.calculate_service_checkout(customer_id, jhon_id, 'Corte', 20000);
  completed_service := public.complete_standalone_service_checkout(
    standalone_operation_id, customer_id, 'Cliente Checkout', jhon_id,
    'Corte', 20000, quote.final_amount, 'Efectivo', 'Checkout independiente'
  );
  repeated_service := public.complete_standalone_service_checkout(
    standalone_operation_id, customer_id, 'Cliente Checkout', jhon_id,
    'Corte', 20000, quote.final_amount, 'Efectivo', 'Reintento independiente'
  );
  if completed_service.id <> repeated_service.id
     or (select count(*) from public.points_transactions where service_id = completed_service.id) <> 1 then
    raise exception 'FALLO: el checkout independiente no fue idempotente';
  end if;

  -- Tres servicios válidos de Jhon más uno de otro profesional deben mostrar
  -- 3/4 y aplicar el descuento solamente en el cuarto servicio elegible.
  insert into public.services (
    client_name, customer_id, staff_id, service_type, price, payment_method
  )
  values ('Cliente Checkout', customer_id, jhon_id, 'Corte', 18000, 'Efectivo');
  insert into public.services (
    client_name, customer_id, staff_id, service_type, price, payment_method
  )
  values ('Cliente Checkout', customer_id, nelly_id, 'Corte', 18000, 'Efectivo');
  perform pg_temp.spread_cut_days(customer_id);
  perform pg_temp.mark_present(customer_id);

  select * into quote
  from public.calculate_service_checkout(customer_id, jhon_id, 'Corte + barba', 23000);
  if quote.discount_percentage <> 50 or quote.final_amount <> 11500 then
    raise exception 'FALLO: con 4 sellos el siguiente corte no salió a mitad de precio';
  end if;

  begin
    perform public.complete_standalone_service_checkout(
      promo_operation_id, customer_id, 'Cliente Checkout', jhon_id,
      'Corte + barba', 23000, 23000, 'Efectivo', 'Importe previo obsoleto'
    );
    raise exception 'FALLO: se aceptó un importe anterior al recálculo';
  exception when others then
    if sqlerrm like 'FALLO:%' then raise; end if;
    if sqlerrm not like 'El precio cambió.%' then raise; end if;
  end;

  completed_service := public.complete_standalone_service_checkout(
    promo_operation_id, customer_id, 'Cliente Checkout', jhon_id,
    'Corte + barba', 23000, quote.final_amount, 'Efectivo', 'Cuarta visita elegible'
  );
  if not completed_service.promotion_applied or completed_service.final_amount <> 11500 then
    raise exception 'FALLO: el descuento no quedó guardado en el servicio';
  end if;

  select total_points into total_points_before from public.customers where id = customer_id;
  select * into quote
  from public.calculate_service_checkout(customer_id, jhon_id, 'Coloración', 40000);
  if quote.promotion_applied or quote.discount_percentage <> 0 then
    raise exception 'FALLO: coloración recibió el descuento de corte';
  end if;
  completed_service := public.complete_standalone_service_checkout(
    color_operation_id, customer_id, 'Cliente Checkout', jhon_id,
    'Coloración', 40000, quote.final_amount, 'Efectivo', 'Servicio de color'
  );
  select total_points into total_points_after from public.customers where id = customer_id;
  if completed_service.service_code <> 'color' or total_points_after - total_points_before <> 40 then
    raise exception 'FALLO: coloración no conservó su código/puntos propios';
  end if;

  select * into quote from public.get_customer_loyalty_summary(customer_id);
  total_cuts := quote.total_cuts;
  promotion_visits := quote.promotion_visits;
  promotion_used := quote.promotion_used;
  if total_cuts <> 5 or promotion_visits <> 0 or promotion_used then
    raise exception 'FALLO: resumen de cortes/promoción incorrecto (%/%/%)',
      total_cuts, promotion_visits, promotion_used;
  end if;

  -- La fecha de una reserva válida ya iniciada puede quedar en el pasado; su
  -- cierre operativo no debe volver a aplicar la regla de fecha futura.
  next_monday := current_date + ((8 - extract(isodow from current_date)::integer) % 7) + 7;
  scheduled_start := (next_monday + time '10:00') at time zone 'America/Bogota';
  insert into public.appointments (
    customer_id, client_name, service_type, appointment_date, source,
    status, staff_id, duration_minutes, appointment_type
  )
  values (
    customer_id, 'Cliente Checkout', 'Corte', scheduled_start, 'Web',
    'Confirmada', jhon_id, 60, 'Reserva'
  )
  returning * into started_reservation;

  alter table public.appointments disable trigger trg_prevent_appointment_conflict;
  update public.appointments
  set appointment_date = now() - interval '1 hour'
  where id = started_reservation.id;
  alter table public.appointments enable trigger trg_prevent_appointment_conflict;

  perform public.start_appointment(started_reservation.id);
  select * into quote
  from public.calculate_service_checkout(customer_id, jhon_id, 'Corte', 18000);
  completed_service := public.complete_appointment_checkout(
    started_reservation.id, 18000, quote.final_amount, 'Efectivo',
    'Cita después de la hora programada', '22222222-0000-0000-0000-0000000000f5'
  );
  if completed_service.id is null or
     (select status from public.appointments where id = started_reservation.id) <> 'Completada' then
    raise exception 'FALLO: no se cerró una cita después de su hora programada';
  end if;
end;
$$;

\echo 'OK: ciclo Walk-in, idempotencia, precio, fidelización y cierre tardío'
rollback;
