-- Celular obligatorio y alias único al registrarse y al completar datos.
begin;
-- Registro sin celular: rechazado.
do $$ begin
  begin
    perform public.create_enrollment_invitation('nuevo.test@correo.co', 'qr_test_nuevo', 'Juan Pérez', 'Self-enrollment');
    raise exception 'debió pedir celular';
  exception when others then assert sqlerrm = 'Escribe un número de celular válido', sqlerrm; end;
end $$;

-- Dos Juan Pérez con celulares distintos y alias distintos.
insert into public.customers (id, name, phone, qr_nfc_token, alias)
values ('00000000-0000-0000-0000-00000000c201', 'Juan Pérez', '300 111 2233', 'tok-juan1', ' Pipe ');
do $$ begin
  assert (select phone from public.customers where id = '00000000-0000-0000-0000-00000000c201') = '3001112233', 'celular normalizado';
  assert (select alias from public.customers where id = '00000000-0000-0000-0000-00000000c201') = 'Pipe', 'alias limpio';
end $$;

-- Celular repetido o alias repetido (sin importar mayúsculas): rechazados.
do $$ begin
  begin
    perform public.create_enrollment_invitation('otro.test@correo.co', 'qr_test_otro', 'Juan Pérez', 'Self-enrollment', '3001112233');
    raise exception 'debió rechazar celular repetido';
  exception when others then assert sqlerrm like 'Ese celular ya tiene una tarjeta%', sqlerrm; end;
  begin
    perform public.create_enrollment_invitation('otro.test@correo.co', 'qr_test_otro', 'Juan Pérez', 'Self-enrollment', '3009998877', 'pipe');
    raise exception 'debió rechazar alias repetido';
  exception when others then assert sqlerrm like 'El alias "pipe" ya lo usa otro cliente%', sqlerrm; end;
end $$;

-- Segundo Juan Pérez se registra bien con su celular y otro alias.
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000a202', 'juan2.test@correo.co');
select public.create_enrollment_invitation('juan2.test@correo.co', 'qr_test_juan2', 'Juan Pérez', 'Self-enrollment', '310-555-0101', 'El Mono');
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000a202';
select public.claim_pending_enrollment();
-- Completa/cambia sus datos: alias de otro no se puede.
do $$ begin
  begin
    perform public.set_my_contact('3105550101', 'PIPE');
    raise exception 'debió rechazar';
  exception when others then assert sqlerrm like 'El alias "PIPE" ya lo usa otro cliente%', sqlerrm; end;
end $$;
select public.set_my_contact('3105550101', 'Monito');
reset role;
do $$ begin
  assert (select count(*) from public.customers where name = 'Juan Pérez') = 2, 'dos Juan Pérez';
  assert (select alias from public.customers where phone = '3105550101') = 'Monito', 'alias actualizado';
end $$;
select 'OK 11_celular_alias';
rollback;
