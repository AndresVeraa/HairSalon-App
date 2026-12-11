-- «Llegó»/«Empezar» solo desde 1 hora antes; un cliente no puede estar en atención dos veces.
begin;
alter table public.appointments disable trigger user;
alter table public.appointments enable trigger trg_guard_attendance_transition;
insert into public.staff (id, name, role, commission_percentage, is_owner, active) values
  ('18181818-0000-0000-0000-0000000000b1','Barbero18','Barbería',100,false,true);
insert into public.customers (id, name, email, qr_nfc_token) values
  ('18181818-0000-0000-0000-0000000000c1','Cliente18','cliente18@correo.co','qr_18_1');
insert into public.appointments (id, customer_id, client_name, service_type, appointment_date, staff_id, duration_minutes, status, appointment_type, source) values
  ('18181818-0000-0000-0000-0000000000a1','18181818-0000-0000-0000-0000000000c1','Cliente18','Corte', now() + interval '4 hours','18181818-0000-0000-0000-0000000000b1',45,'Confirmada','Reserva','Web'),
  ('18181818-0000-0000-0000-0000000000a2','18181818-0000-0000-0000-0000000000c1','Cliente18','Corte', now() + interval '30 minutes','18181818-0000-0000-0000-0000000000b1',45,'Confirmada','Reserva','Web'),
  ('18181818-0000-0000-0000-0000000000a3','18181818-0000-0000-0000-0000000000c1','Cliente18','Barba', now() - interval '10 minutes','18181818-0000-0000-0000-0000000000b1',45,'Confirmada','Reserva','Web');
do $$ begin
  begin
    update public.appointments set status = 'En espera' where id = '18181818-0000-0000-0000-0000000000a1';
    raise exception 'FALLO';
  exception when others then assert sqlerrm like '%desde una hora antes%', sqlerrm; end;
  update public.appointments set status = 'En espera' where id = '18181818-0000-0000-0000-0000000000a2';
  update public.appointments set status = 'En atención' where id = '18181818-0000-0000-0000-0000000000a2';
  begin
    update public.appointments set status = 'En atención' where id = '18181818-0000-0000-0000-0000000000a3';
    raise exception 'FALLO';
  exception when others then assert sqlerrm like 'Este cliente ya está en atención%', sqlerrm; end;
end $$;
select 'OK 18_asistencia_horario';
rollback;
