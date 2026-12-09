-- Seguridad: freno de invitaciones y cada barbero ve solo su plata.
begin;
create or replace function pg_temp.as_user(p_uid uuid) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', p_uid::text, true); execute 'set local role authenticated'; end; $$;

-- 1) Freno: 3 por correo en una hora.
do $$ declare i int; begin
  for i in 1..3 loop
    perform public.create_enrollment_invitation('bot15@correo.co', 'qr_bot15_' || i, 'Bot', 'Self-enrollment', '30015000' || i, null);
  end loop;
  begin
    perform public.create_enrollment_invitation('bot15@correo.co', 'qr_bot15_9', 'Bot', 'Self-enrollment', '3001500099', null);
    raise exception 'FALLO';
  exception when others then assert sqlerrm like 'Ya pediste varios enlaces%', sqlerrm; end;
end $$;

-- 2) Servicios por miembro.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000015a1','duena15@salon.co'),
  ('00000000-0000-0000-0000-0000000015a2','barbero15@salon.co');
insert into public.staff (id, name, role, commission_percentage, is_owner, active) values
  ('15151515-0000-0000-0000-0000000000b1','Duena15','Barbería',100,true,true),
  ('15151515-0000-0000-0000-0000000000b2','Barbero15','Barbería',100,false,true);
insert into public.profiles (id, role, staff_id) values
  ('00000000-0000-0000-0000-0000000015a1','admin','15151515-0000-0000-0000-0000000000b1'),
  ('00000000-0000-0000-0000-0000000015a2','admin','15151515-0000-0000-0000-0000000000b2');
alter table public.services disable trigger user;
insert into public.services (id, client_name, service_type, staff_id, price, payment_method) values
  ('15151515-0000-0000-0000-0000000000e1','A','Corte','15151515-0000-0000-0000-0000000000b1',20000,'Efectivo'),
  ('15151515-0000-0000-0000-0000000000e2','B','Corte','15151515-0000-0000-0000-0000000000b2',20000,'Efectivo');
alter table public.services enable trigger user;

select pg_temp.as_user('00000000-0000-0000-0000-0000000015a2');
do $$ begin
  assert (select count(*) from public.services where id::text like '15151515%') = 1, 'el barbero ve solo lo suyo';
  assert (select staff_id from public.services where id::text like '15151515%') = '15151515-0000-0000-0000-0000000000b2', 'y es lo suyo';
  update public.services set notes = 'x' where id = '15151515-0000-0000-0000-0000000000e1';
end $$;
reset role;
do $$ begin
  assert (select notes from public.services where id = '15151515-0000-0000-0000-0000000000e1') is null, 'no edita lo ajeno';
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-0000000015a1');
do $$ begin
  assert (select count(*) from public.services where id::text like '15151515%') = 2, 'la dueña ve todo';
end $$;
reset role;
select 'OK 15_seguridad';
rollback;
