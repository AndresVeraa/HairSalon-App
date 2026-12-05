-- Registro en dos toques: cobrar una visita desde el salón.
begin;
create or replace function pg_temp.as_user(p_uid uuid) returns void language plpgsql as $$
begin
  if p_uid is null then perform set_config('request.jwt.claim.sub', '', true); execute 'set local role anon';
  else perform set_config('request.jwt.claim.sub', p_uid::text, true); execute 'set local role authenticated'; end if;
end; $$;
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000005a1','admin5@salon.co'),
  ('00000000-0000-0000-0000-0000000005c1','c5a@correo.co');
insert into public.customers (id, name, email, qr_nfc_token) values
  ('55555555-0000-0000-0000-000000000001','C5A','c5a@correo.co','qr_f5_a');
insert into public.profiles (id, role, customer_id) values
  ('00000000-0000-0000-0000-0000000005a1','admin',null),
  ('00000000-0000-0000-0000-0000000005c1','client','55555555-0000-0000-0000-000000000001');
insert into public.staff (id, name, role, commission_percentage, is_owner, active, service_types) values
  ('55555555-0000-0000-0000-0000000000b1','Barbero 5','Barbería',100,false,true,'{Corte}');
update public.service_types set price = 20000 where name = 'Corte';
update public.service_types set price = 0 where name = 'Peinado';
create temp table ctx as select code from public.checkin_points where active limit 1;
grant select on ctx to authenticated, anon;

select pg_temp.as_user('00000000-0000-0000-0000-0000000005c1');
do $$ begin perform public.register_customer_visit((select code from ctx), 'NFC'); end $$;
reset role;
create temp table v as select id from public.customer_visits where customer_id = '55555555-0000-0000-0000-000000000001';
grant select on v to authenticated;

-- Un cliente no puede cobrar.
select pg_temp.as_user('00000000-0000-0000-0000-0000000005c1');
do $$ begin
  perform public.complete_visit_checkout((select id from v), '55555555-0000-0000-0000-0000000000b1', 'Corte', 'Efectivo', gen_random_uuid());
  raise exception 'FALLO: un cliente cobró una visita';
exception when others then if sqlerrm like 'FALLO%' then raise; end if; end $$;
reset role;

select pg_temp.as_user('00000000-0000-0000-0000-0000000005a1');
do $$ declare s public.services; s2 public.services; op uuid := gen_random_uuid(); begin
  -- El profesional no ofrece ese servicio.
  begin perform public.complete_visit_checkout((select id from v), '55555555-0000-0000-0000-0000000000b1', 'Peinado', 'Nequi', gen_random_uuid());
    raise exception 'FALLO: cobró un servicio que el profesional no ofrece';
  exception when others then if sqlerrm like 'FALLO%' then raise; end if; end;
  s := public.complete_visit_checkout((select id from v), '55555555-0000-0000-0000-0000000000b1', 'Corte', 'Nequi', op);
  if s.id is null or s.original_price <> 20000 or s.payment_method <> 'Nequi' then
    raise exception 'FALLO: servicio mal registrado %', row_to_json(s); end if;
  if (select service_id from public.customer_visits where id = (select id from v)) <> s.id then
    raise exception 'FALLO: la visita no quedó enlazada'; end if;
  -- Doble toque: no duplica.
  s2 := public.complete_visit_checkout((select id from v), '55555555-0000-0000-0000-0000000000b1', 'Corte', 'Nequi', gen_random_uuid());
  if s2.id <> s.id then raise exception 'FALLO: cobró dos veces la misma visita'; end if;
  if (select count(*) from public.services where customer_id = '55555555-0000-0000-0000-000000000001') <> 1 then
    raise exception 'FALLO: hay servicios duplicados'; end if;
end $$;
reset role;
rollback;
select 'OK: cobro de visita en dos toques' as resultado;
