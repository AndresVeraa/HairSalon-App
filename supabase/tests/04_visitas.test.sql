-- Visitas con el NFC/QR de la barbería: una por cliente y por día.
begin;
create or replace function pg_temp.as_user(p_uid uuid) returns void language plpgsql as $$
begin
  if p_uid is null then perform set_config('request.jwt.claim.sub', '', true); execute 'set local role anon';
  else perform set_config('request.jwt.claim.sub', p_uid::text, true); execute 'set local role authenticated'; end if;
end; $$;
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000004a1','admin4@salon.co'),
  ('00000000-0000-0000-0000-0000000004c1','c4a@correo.co'),
  ('00000000-0000-0000-0000-0000000004c2','c4b@correo.co');
insert into public.customers (id, name, email, qr_nfc_token) values
  ('44444444-0000-0000-0000-000000000001','C4A','c4a@correo.co','qr_f4_a'),
  ('44444444-0000-0000-0000-000000000002','C4B','c4b@correo.co','qr_f4_b');
insert into public.profiles (id, role, customer_id) values
  ('00000000-0000-0000-0000-0000000004a1','admin',null),
  ('00000000-0000-0000-0000-0000000004c1','client','44444444-0000-0000-0000-000000000001'),
  ('00000000-0000-0000-0000-0000000004c2','client','44444444-0000-0000-0000-000000000002');
create temp table ctx as select code from public.checkin_points where active limit 1;
grant select on ctx to authenticated, anon;

select pg_temp.as_user('00000000-0000-0000-0000-0000000004c1');
do $$ declare r record; c varchar := (select code from ctx);
begin
  select * into r from public.register_customer_visit(c, 'NFC');
  if r.already_registered or r.total_visits <> 1 then raise exception 'FALLO: primera visita no registrada'; end if;
  select * into r from public.register_customer_visit(c, 'QR');
  if not r.already_registered or r.total_visits <> 1 then raise exception 'FALLO: se registró dos veces el mismo día'; end if;
  begin perform public.register_customer_visit('codigo_falso');
    raise exception 'FALLO: aceptó un código falso';
  exception when others then if sqlerrm like 'FALLO%' then raise; end if; end;
  begin insert into public.customer_visits (customer_id, visit_date) values ('44444444-0000-0000-0000-000000000001', current_date + 1);
    raise exception 'FALLO: el cliente insertó una visita directamente';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

select pg_temp.as_user('00000000-0000-0000-0000-0000000004c2');
do $$ begin
  if exists (select 1 from public.customer_visits where customer_id = '44444444-0000-0000-0000-000000000001') then
    raise exception 'FALLO: un cliente ve las visitas de otro'; end if;
end $$;
reset role;

select pg_temp.as_user(null);
do $$ begin perform public.register_customer_visit((select code from ctx));
  raise exception 'FALLO: registró visita sin sesión';
exception when others then if sqlerrm like 'FALLO%' then raise; end if; end $$;
reset role;

select pg_temp.as_user('00000000-0000-0000-0000-0000000004a1');
do $$ declare nuevo varchar; begin
  begin perform public.register_customer_visit((select code from ctx));
    raise exception 'FALLO: un admin registró visita como cliente';
  exception when others then if sqlerrm like 'FALLO%' then raise; end if; end;
  nuevo := public.rotate_checkin_code();
  if public.get_checkin_code() <> nuevo then raise exception 'FALLO: no cambió el código'; end if;
end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-0000000004c2');
do $$ begin perform public.register_customer_visit((select code from ctx));
  raise exception 'FALLO: el código antiguo sigue funcionando';
exception when others then if sqlerrm like 'FALLO%' then raise; end if; end $$;
reset role;
\echo 'OK: visitas con NFC/QR de la barbería'
rollback;
