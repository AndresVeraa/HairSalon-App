-- Foto y pines de la tarjeta: el cliente solo cambia los suyos, con valores válidos.
begin;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000a131', 'pines@test.co');
insert into public.customers (id, name, phone, qr_nfc_token)
values ('00000000-0000-0000-0000-00000000c131', 'Pía Pines', '3009990131', 'tok-pines');
insert into public.profiles (id, role, customer_id)
values ('00000000-0000-0000-0000-00000000a131', 'client', '00000000-0000-0000-0000-00000000c131');

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000a131';
select public.set_my_card_pins('[{"s":"tijeras","c":"oro"},{"s":"estrella","c":"rubi","x":9}]');
select public.set_my_card_photo('00000000-0000-0000-0000-00000000a131/card-1.jpg');
do $$ begin
  begin
    perform public.set_my_card_pins('[{"s":"calavera","c":"oro"}]');
    raise exception 'debió fallar';
  exception when others then assert sqlerrm = 'Ese pin no existe', sqlerrm; end;
  begin
    perform public.set_my_card_pins('[{"s":"luna","c":"oro"},{"s":"luna","c":"oro"},{"s":"luna","c":"oro"},{"s":"luna","c":"oro"},{"s":"luna","c":"oro"}]');
    raise exception 'debió fallar';
  exception when others then assert sqlerrm = 'Puedes poner hasta 4 pines', sqlerrm; end;
  begin
    perform public.set_my_card_photo('otro-usuario/card.jpg');
    raise exception 'debió fallar';
  exception when others then assert sqlerrm = 'Foto no válida', sqlerrm; end;
end $$;
reset role;
do $$ begin
  assert (select card_pins from public.customers where id = '00000000-0000-0000-0000-00000000c131')
    = '[{"s":"tijeras","c":"oro"},{"s":"estrella","c":"rubi"}]'::jsonb, 'guardó solo forma y color';
  assert (select photo_path from public.customers where id = '00000000-0000-0000-0000-00000000c131')
    = '00000000-0000-0000-0000-00000000a131/card-1.jpg', 'guardó la foto';
end $$;
select 'OK 13_tarjeta_foto_pines';
rollback;
