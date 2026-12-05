-- Acabado de la tarjeta: el cliente solo cambia el suyo y solo a valores válidos.
begin;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000a101', 'acabado@test.co');
insert into public.customers (id, name, phone, qr_nfc_token)
values ('00000000-0000-0000-0000-00000000c101', 'Ana Acabado', '3009990101', 'tok-acabado');
insert into public.profiles (id, role, customer_id)
values ('00000000-0000-0000-0000-00000000a101', 'client', '00000000-0000-0000-0000-00000000c101');

do $$ begin
  assert (select card_finish from public.customers where id = '00000000-0000-0000-0000-00000000c101') = 'oro', 'por defecto oro';
end $$;

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000a101';
select public.set_my_card_finish('esmeralda');
do $$ begin
  begin
    perform public.set_my_card_finish('rosado');
    raise exception 'debió fallar';
  exception when others then
    assert sqlerrm = 'Ese acabado no existe', sqlerrm;
  end;
end $$;
reset role;
do $$ begin
  assert (select card_finish from public.customers where id = '00000000-0000-0000-0000-00000000c101') = 'esmeralda', 'guardó esmeralda';
end $$;
select 'OK 10_tarjeta_acabado';
rollback;
