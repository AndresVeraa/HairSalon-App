-- Solicitudes sobre citas y avisos: cancelación con aprobación, cambio de hora, vencimiento, WhatsApp.
begin;
-- Esta prueba cubre el modo manual (sin confirmación automática).
update public.booking_rules set auto_confirm = false where id = 1;
create or replace function pg_temp.as_user(p_uid uuid) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', p_uid::text, true); execute 'set local role authenticated'; end; $$;
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000009a1','admin9@salon.co'),
  ('00000000-0000-0000-0000-0000000009b1','barbero9@salon.co'),
  ('00000000-0000-0000-0000-0000000009c1','c9@correo.co');
insert into public.customers (id, name, email, qr_nfc_token) values ('99999999-0000-0000-0000-000000000001','C9','c9@correo.co','qr_f9');
insert into public.staff (id, name, role, commission_percentage, is_owner, active) values
  ('99999999-0000-0000-0000-0000000000b1','Barbero9','Barbería',100,false,true),
  ('99999999-0000-0000-0000-0000000000b2','Otro9','Barbería',100,false,true);
insert into public.profiles (id, role, customer_id, staff_id) values
  ('00000000-0000-0000-0000-0000000009a1','admin',null,null),
  ('00000000-0000-0000-0000-0000000009b1','admin',null,'99999999-0000-0000-0000-0000000000b2'),
  ('00000000-0000-0000-0000-0000000009c1','client','99999999-0000-0000-0000-000000000001',null);
create temp table d as
  select ((current_date + ((9 - extract(isodow from current_date)::int) % 7) + 7) + time '10:00') at time zone 'America/Bogota' as at;
grant select on d to authenticated;

-- El cliente pide cita: aviso para el profesional.
select pg_temp.as_user('00000000-0000-0000-0000-0000000009c1');
insert into public.appointments (id, customer_id, client_name, service_type, appointment_date, staff_id, duration_minutes, status, appointment_type, source)
select '99999999-0000-0000-0000-0000000000a1','99999999-0000-0000-0000-000000000001','C9','Corte', (select at from d), '99999999-0000-0000-0000-0000000000b1', 45, 'Pendiente', 'Reserva', 'Web';
do $$ begin
  perform public.set_my_phone('300 437 1955');
  if (select phone from public.customers where id = '99999999-0000-0000-0000-000000000001') <> '3004371955' then raise exception 'FALLO: teléfono'; end if;
end $$;
reset role;
do $$ begin
  if not exists (select 1 from public.notifications where kind = 'nueva' and staff_id = '99999999-0000-0000-0000-0000000000b1' and body like 'C9 · Corte · %') then
    raise exception 'FALLO: no avisó al profesional de la cita nueva'; end if;
end $$;
-- Otro profesional enlazado no ve el aviso ajeno; el admin sin enlace sí.
select pg_temp.as_user('00000000-0000-0000-0000-0000000009b1');
do $$ begin if exists (select 1 from public.get_my_notifications() where kind = 'nueva') then raise exception 'FALLO: aviso ajeno visible'; end if; end $$;
reset role;

select pg_temp.as_user('00000000-0000-0000-0000-0000000009a1');
do $$ begin
  if not exists (select 1 from public.get_my_notifications() where kind = 'nueva') then raise exception 'FALLO: el admin no ve el aviso'; end if;
  update public.appointments set status = 'Confirmada' where id = '99999999-0000-0000-0000-0000000000a1';
  -- El salón propone otra hora (11:30) y queda apartada.
  perform public.propose_appointment_time('99999999-0000-0000-0000-0000000000a1', (select at from d) + interval '90 minutes', 'Salgo temprano');
  if exists (select 1 from public.get_appointment_slot_grid(((select at from d) at time zone 'America/Bogota')::date, 45, '99999999-0000-0000-0000-0000000000b1') g
             where g.available and (g.slot at time zone 'America/Bogota')::time = '11:30') then
    raise exception 'FALLO: la hora propuesta no quedó apartada'; end if;
end $$;
reset role;

select pg_temp.as_user('00000000-0000-0000-0000-0000000009c1');
do $$ declare a public.appointments; begin
  if not exists (select 1 from public.get_my_notifications() where kind = 'cambio') then raise exception 'FALLO: el cliente no recibió la propuesta'; end if;
  -- Contrapropuesta del cliente (13:00) y luego el salón acepta.
  perform public.propose_appointment_time('99999999-0000-0000-0000-0000000000a1', (select at from d) + interval '3 hours', null);
  begin perform public.accept_appointment_proposal('99999999-0000-0000-0000-0000000000a1');
    raise exception 'FALLO: el cliente aceptó su propia propuesta';
  exception when others then if sqlerrm like 'FALLO%' then raise; end if; end;
end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-0000000009a1');
do $$ declare a public.appointments; begin
  a := public.accept_appointment_proposal('99999999-0000-0000-0000-0000000000a1');
  if a.appointment_date <> (select at from d) + interval '3 hours' or a.status <> 'Confirmada' or a.request_state is not null then
    raise exception 'FALLO: aceptar no movió la cita: %', row_to_json(a); end if;
end $$;
reset role;

-- Cancelación: se pide, el salón la mantiene, se pide otra vez y se acepta.
select pg_temp.as_user('00000000-0000-0000-0000-0000000009c1');
do $$ begin
  perform public.request_appointment_cancellation('99999999-0000-0000-0000-0000000000a1', 'Viaje');
  if (select request_state from public.appointments where id = '99999999-0000-0000-0000-0000000000a1') <> 'cancelacion' then raise exception 'FALLO: no quedó pedida'; end if;
end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-0000000009a1');
do $$ begin
  perform public.resolve_appointment_cancellation('99999999-0000-0000-0000-0000000000a1', false);
  if (select status from public.appointments where id = '99999999-0000-0000-0000-0000000000a1') <> 'Confirmada' then raise exception 'FALLO: no mantuvo'; end if;
end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-0000000009c1');
do $$ begin perform public.request_appointment_cancellation('99999999-0000-0000-0000-0000000000a1', null); end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-0000000009a1');
do $$ begin
  perform public.resolve_appointment_cancellation('99999999-0000-0000-0000-0000000000a1', true);
  if (select status from public.appointments where id = '99999999-0000-0000-0000-0000000000a1') <> 'Cancelada' then raise exception 'FALLO: no canceló'; end if;
end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-0000000009c1');
do $$ begin
  if (select count(*) from public.get_my_notifications() where kind in ('mantenida', 'cancelada', 'confirmada', 'aceptada')) < 4 then raise exception 'FALLO: faltan avisos al cliente'; end if;
  perform public.mark_notifications_read(array(select id from public.get_my_notifications()));
  if exists (select 1 from public.get_my_notifications() where read_at is null) then raise exception 'FALLO: no marcó leídos'; end if;
end $$;
reset role;

-- Vencimiento: propuesta a menos de 2 h se libera.
insert into public.appointments (id, customer_id, client_name, service_type, appointment_date, staff_id, duration_minutes, status, appointment_type, source)
values ('99999999-0000-0000-0000-0000000000a2','99999999-0000-0000-0000-000000000001','C9','Corte', (select at from d) + interval '1 day', '99999999-0000-0000-0000-0000000000b1', 45, 'Confirmada', 'Reserva', 'Web');
update public.appointments set request_state = 'cambio', proposed_by = 'salon', proposed_date = now() + interval '1 hour' where id = '99999999-0000-0000-0000-0000000000a2';
select pg_temp.as_user('00000000-0000-0000-0000-0000000009a1');
do $$ begin
  perform public.get_my_notifications();
  if (select request_state from public.appointments where id = '99999999-0000-0000-0000-0000000000a2') <> 'sin_respuesta' then raise exception 'FALLO: no venció la propuesta'; end if;
end $$;
reset role;
rollback;
select 'OK: solicitudes de cita (cancelación, cambio de hora, vencimiento) y avisos' as resultado;
