-- Pruebas de regresión de la Fase 1 (bloqueantes).
-- Ejecutar sobre una base con TODAS las migraciones aplicadas:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/01_bloqueantes.test.sql
-- Todo ocurre dentro de una transacción que se revierte al final.
-- Si una prueba falla, el script se detiene con "FALLO: ...".

begin;
-- El freno contra bots se prueba aparte (15_seguridad).
alter table public.enrollment_invitations disable trigger trg_throttle_enrollment_invitations;

create or replace function pg_temp.as_user(p_uid uuid) returns void language plpgsql as $$
begin
  if p_uid is null then
    perform set_config('request.jwt.claim.sub', '', true);
    execute 'set local role anon';
  else
    perform set_config('request.jwt.claim.sub', p_uid::text, true);
    execute 'set local role authenticated';
  end if;
end;
$$;

-- Datos de prueba (superusuario)
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin.test@salon.co'),
  ('00000000-0000-0000-0000-0000000000b1', 'victima.test@correo.co'),
  ('00000000-0000-0000-0000-0000000000c1', 'atacante.test@correo.co'),
  ('00000000-0000-0000-0000-0000000000d1', 'recurrente.test@correo.co'),
  ('00000000-0000-0000-0000-0000000000e1', 'nuevo.test@correo.co');
insert into public.customers (id, name, email, qr_nfc_token, total_points) values
  ('11111111-0000-0000-0000-000000000001', 'Victima', 'victima.test@correo.co', 'qr_test_victima', 250),
  ('11111111-0000-0000-0000-000000000002', 'Recurrente', 'recurrente.test@correo.co', 'qr_test_recurrente', 40);
insert into public.profiles (id, role, customer_id) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin', null),
  ('00000000-0000-0000-0000-0000000000b1', 'client', '11111111-0000-0000-0000-000000000001');

-- ---------------------------------------------------------------- B1
-- Un atacante no puede apoderarse de una tarjeta ajena.
select pg_temp.as_user(null);
select public.create_enrollment_invitation('atacante.test@correo.co', 'qr_test_victima', 'X', 'Self-enrollment', '3001112233');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
do $$
begin
  perform public.claim_pending_enrollment();
  raise exception 'FALLO B1: el atacante reclamó la tarjeta de la víctima (Self-enrollment)';
exception when others then
  if sqlerrm like 'FALLO%' then raise; end if;
end;
$$;
reset role;

select pg_temp.as_user(null);
select public.create_enrollment_invitation('atacante.test@correo.co', 'qr_test_victima', null, 'Link-existing-card');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
do $$
begin
  perform public.claim_pending_enrollment();
  raise exception 'FALLO B1: el atacante reclamó la tarjeta de la víctima (Link-existing-card)';
exception when others then
  if sqlerrm like 'FALLO%' then raise; end if;
end;
$$;
reset role;

do $$
begin
  if (select email from public.customers where id = '11111111-0000-0000-0000-000000000001') <> 'victima.test@correo.co' then
    raise exception 'FALLO B1: el correo de la víctima fue modificado';
  end if;
  if exists (select 1 from public.profiles where id = '00000000-0000-0000-0000-0000000000c1') then
    raise exception 'FALLO B1: se creó un perfil para el atacante';
  end if;
end;
$$;

-- ---------------------------------------------------------------- B3
-- Un cliente recurrente (tarjeta creada en recepción con su correo) puede
-- pedir el enlace sin sesión y vincular su tarjeta.
select pg_temp.as_user(null);
select public.create_enrollment_invitation('recurrente.test@correo.co', 'qr_test_recurrente', null, 'Link-existing-card');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d1');
do $$
declare c public.customers;
begin
  c := public.claim_pending_enrollment();
  if c.id <> '11111111-0000-0000-0000-000000000002' or c.total_points <> 40 then
    raise exception 'FALLO B3: el cliente recurrente no recuperó su tarjeta y puntos';
  end if;
end;
$$;
reset role;

-- El auto-registro de un cliente nuevo sigue funcionando.
select pg_temp.as_user(null);
select public.create_enrollment_invitation('nuevo.test@correo.co', 'qr_test_nuevo_unico', 'Cliente Nuevo', 'Self-enrollment', '3002223344');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e1');
do $$
declare c public.customers;
begin
  c := public.claim_pending_enrollment();
  if c.name <> 'Cliente Nuevo' or c.total_points <> 10 then
    raise exception 'FALLO B3: el auto-registro no creó la Wallet';
  end if;
end;
$$;
reset role;

-- Un cliente con Wallet no puede ser re-vinculado a otra tarjeta.
select pg_temp.as_user(null);
select public.create_enrollment_invitation('nuevo.test@correo.co', 'qr_test_otra', 'Cliente Nuevo', 'Self-enrollment', '3003334455');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e1');
do $$
declare c public.customers;
begin
  c := public.claim_pending_enrollment();
  if c.qr_nfc_token <> 'qr_test_nuevo_unico' then
    raise exception 'FALLO B3: la Wallet existente fue reemplazada';
  end if;
end;
$$;
reset role;

-- Límite anti-abuso: máximo 5 invitaciones activas por correo.
select pg_temp.as_user(null);
do $$
begin
  for i in 1..5 loop
    perform public.create_enrollment_invitation('spam.test@correo.co', 'qr_spam_' || i, 'S', 'Self-enrollment', '3004445566');
  end loop;
  begin
    perform public.create_enrollment_invitation('spam.test@correo.co', 'qr_spam_6', 'S', 'Self-enrollment', '3004445566');
    raise exception 'FALLO B3: no se aplicó el límite de invitaciones';
  exception when others then
    if sqlerrm like 'FALLO%' then raise; end if;
  end;
end;
$$;
reset role;

-- ---------------------------------------------------------------- B2
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
do $$
begin
  if (select count(*) from public.lookup_customer_card('qr_test_victima')) <> 1 then
    raise exception 'FALLO B2: lookup_customer_card no identifica una tarjeta activa';
  end if;
end;
$$;
reset role;
update public.customers set card_status = 'Revocada' where id = '11111111-0000-0000-0000-000000000001';
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
do $$
begin
  if (select count(*) from public.lookup_customer_card('qr_test_victima')) <> 0 then
    raise exception 'FALLO B2: una tarjeta revocada sigue identificando al cliente';
  end if;
end;
$$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
do $$
begin
  perform public.lookup_customer_card('qr_test_recurrente');
  raise exception 'FALLO B2: un cliente pudo buscar tarjetas ajenas';
exception when others then
  if sqlerrm like 'FALLO%' then raise; end if;
end;
$$;
reset role;

-- ---------------------------------------------------------------- B4
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
do $$
declare
  s public.services;
  before_points int;
  after_points int;
begin
  select total_points into before_points from public.customers where id = '11111111-0000-0000-0000-000000000002';
  s := public.complete_standalone_service_checkout(
    gen_random_uuid(), '11111111-0000-0000-0000-000000000002', 'Recurrente',
    (select st.id from public.staff st order by st.name limit 1), 'Otro', 20000, 20000, 'Efectivo');
  select total_points into after_points from public.customers where id = '11111111-0000-0000-0000-000000000002';
  if after_points - before_points <> 10 then
    raise exception 'FALLO B4: un servicio "Otro" debería sumar 10 puntos (sumó %)', after_points - before_points;
  end if;
end;
$$;
reset role;

\echo 'OK: todas las pruebas de bloqueantes pasaron'
rollback;
