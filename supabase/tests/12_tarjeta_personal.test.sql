-- Tarjeta personal: un sello por día, tope de puntos, 50% solo con el cliente presente y alertas.
begin;
create or replace function pg_temp.as_user(p_uid uuid) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', p_uid::text, true); execute 'set local role authenticated'; end; $$;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000012a1','admin12@salon.co');
insert into public.customers (id, name, phone, qr_nfc_token, total_points) values
  ('12121212-0000-0000-0000-000000000001','Ana Doce','3001212121','qr_f12', 10);
insert into public.profiles (id, role) values ('00000000-0000-0000-0000-0000000012a1','admin');
insert into public.staff (id, name, role, commission_percentage, is_owner, active, service_types) values
  ('12121212-0000-0000-0000-0000000000b1','Barbero12','Barbería',100,false,true,'{}');
update public.service_types set price = 20000 where name = 'Corte';

select pg_temp.as_user('00000000-0000-0000-0000-0000000012a1');
do $$ declare c uuid := '12121212-0000-0000-0000-000000000001'; b uuid := '12121212-0000-0000-0000-0000000000b1'; pts int; begin
  -- Paga 3 cortes el mismo día (el suyo y el de dos amigos).
  for i in 1..3 loop
    perform public.complete_standalone_service_checkout(gen_random_uuid(), c, 'Ana Doce', b, 'Corte', 20000, 20000, 'Efectivo');
  end loop;
  if (select promotion_visits from public.get_customer_loyalty_summary(c)) <> 1 then
    raise exception 'FALLO: 3 cortes el mismo día dieron % sellos', (select promotion_visits from public.get_customer_loyalty_summary(c));
  end if;
  select total_points into pts from public.customers where id = c;
  -- 10 iniciales + 15 + 15 (el tercer corte del día ya no da puntos)
  if pts <> 40 then
    raise exception 'FALLO: el tope de puntos no se aplicó (%)', pts;
  end if;
  if not exists (select 1 from public.list_card_alerts() a where a.customer_id = c and a.cuts = 3) then
    raise exception 'FALLO: la dueña no ve la alerta de 3 cortes el mismo día';
  end if;
end $$;
reset role;
select 'OK 12_tarjeta_personal';
rollback;
