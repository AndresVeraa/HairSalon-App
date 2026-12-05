-- Cuentas del equipo: enlazar correo con persona, solo admins, sin clientes.
begin;
create or replace function pg_temp.as_user(p_uid uuid) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', p_uid::text, true); execute 'set local role authenticated'; end; $$;
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000008a1','dueña8@salon.co'),
  ('00000000-0000-0000-0000-0000000008b1','barbero8@salon.co'),
  ('00000000-0000-0000-0000-0000000008c1','cliente8@correo.co');
insert into public.customers (id, name, email, qr_nfc_token) values ('88888888-0000-0000-0000-000000000001','C8','cliente8@correo.co','qr_f8');
insert into public.profiles (id, role, customer_id) values
  ('00000000-0000-0000-0000-0000000008a1','admin',null),
  ('00000000-0000-0000-0000-0000000008c1','client','88888888-0000-0000-0000-000000000001');
insert into public.staff (id, name, role, commission_percentage, is_owner, active) values
  ('88888888-0000-0000-0000-0000000000b1','Barbero8','Barbería',100,false,true);

select pg_temp.as_user('00000000-0000-0000-0000-0000000008c1');
do $$ begin
  perform public.link_staff_account('88888888-0000-0000-0000-0000000000b1', 'barbero8@salon.co');
  raise exception 'FALLO: un cliente enlazó una cuenta';
exception when others then if sqlerrm like 'FALLO%' then raise; end if; end $$;
reset role;

select pg_temp.as_user('00000000-0000-0000-0000-0000000008a1');
do $$ begin
  -- Sin perfil previo: lo crea como admin enlazado.
  if public.link_staff_account('88888888-0000-0000-0000-0000000000b1', ' Barbero8@salon.co ') <> 'barbero8@salon.co' then raise exception 'FALLO: correo'; end if;
  if (select count(*) from public.list_staff_accounts()) <> 1 then raise exception 'FALLO: listado'; end if;
  begin perform public.link_staff_account('88888888-0000-0000-0000-0000000000b1', 'cliente8@correo.co');
    raise exception 'FALLO: enlazó la cuenta de un cliente';
  exception when others then if sqlerrm like 'FALLO%' then raise; end if; end;
  begin perform public.link_staff_account('88888888-0000-0000-0000-0000000000b1', 'nadie@x.co');
    raise exception 'FALLO: enlazó un correo inexistente';
  exception when others then if sqlerrm like 'FALLO%' then raise; end if; end;
  perform public.link_staff_account('88888888-0000-0000-0000-0000000000b1', '');
  if (select count(*) from public.list_staff_accounts()) <> 0 then raise exception 'FALLO: no desenlazó'; end if;
end $$;
reset role;
do $$ begin
  if (select role from public.profiles where id = '00000000-0000-0000-0000-0000000008b1') <> 'admin' then raise exception 'FALLO: la cuenta no quedó admin'; end if;
end $$;
-- Un barbero enlazado (no dueño) no puede activar cuentas.
select pg_temp.as_user('00000000-0000-0000-0000-0000000008a1');
select public.link_staff_account('88888888-0000-0000-0000-0000000000b1', 'barbero8@salon.co');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-0000000008b1');
do $$ begin
  perform public.link_staff_account('88888888-0000-0000-0000-0000000000b1', '');
  raise exception 'FALLO: un barbero activó cuentas';
exception when others then if sqlerrm like 'FALLO%' then raise; end if; end $$;
reset role;
rollback;
select 'OK: cuentas del equipo enlazadas' as resultado;
