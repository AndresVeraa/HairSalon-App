-- =====================================================================
-- Pedir cita más claro:
-- 1) Servicios con público (hombre / mujer / todos), descripción corta y
--    modo de precio («fijo» o «según el cabello», p. ej. queratina).
-- 2) customers.gender: hombre | mujer | sin_dato. Solo ordena la lista de
--    servicios («Para ti» primero); nunca oculta ninguno.
-- 3) appointments.hair_length (corto | medio | largo) y client_note
--    (lo que el cliente escribe, p. ej. en «Otro»).
-- Idempotente.
-- =====================================================================
alter table public.service_types
  add column if not exists audience text not null default 'todos',
  add column if not exists price_mode text not null default 'fijo',
  add column if not exists description text;
alter table public.service_types drop constraint if exists service_types_audience_check;
alter table public.service_types add constraint service_types_audience_check check (audience in ('hombre', 'mujer', 'todos'));
alter table public.service_types drop constraint if exists service_types_price_mode_check;
alter table public.service_types add constraint service_types_price_mode_check check (price_mode in ('fijo', 'segun_cabello'));
alter table public.service_types drop constraint if exists service_types_description_check;
alter table public.service_types add constraint service_types_description_check check (description is null or char_length(description) <= 140);

-- Valores iniciales (la dueña los puede cambiar en Ajustes › Servicios). Solo si no se han tocado.
update public.service_types s set audience = v.audience, price_mode = v.price_mode,
  description = coalesce(s.description, v.description)
from (values
  ('Corte', 'todos', 'fijo', 'Corte de cabello a tu gusto.'),
  ('Corte + barba', 'hombre', 'fijo', 'Corte de cabello y arreglo de barba en la misma cita.'),
  ('Barba', 'hombre', 'fijo', 'Perfilado y arreglo de barba.'),
  ('Cejas', 'todos', 'fijo', 'Arreglo y perfilado de cejas.'),
  ('Peinado', 'mujer', 'fijo', 'Peinado para eventos, fiestas o una ocasión especial.'),
  ('Cepillado', 'mujer', 'fijo', 'Cabello liso y con brillo, con secador y cepillo.'),
  ('Tintura', 'mujer', 'fijo', 'Color para todo el cabello o para cubrir canas.'),
  ('Coloración', 'mujer', 'fijo', 'Cambio de color del cabello.'),
  ('Decoloración', 'todos', 'fijo', 'Aclarar el cabello antes de un color claro o fantasía.'),
  ('Tratamiento', 'mujer', 'segun_cabello', 'Hidratación y reparación para cabello seco o maltratado.'),
  ('Queratina', 'mujer', 'segun_cabello', 'Alisa, quita el frizz y deja el cabello suave por semanas.'),
  ('Alisado', 'mujer', 'segun_cabello', 'Alisado duradero para un cabello liso y manejable.'),
  ('Otro', 'todos', 'fijo', 'Algo que no está en la lista. Cuéntanos qué quieres.')
) as v(name, audience, price_mode, description)
where s.name = v.name and s.audience = 'todos' and s.price_mode = 'fijo' and s.description is null;

alter table public.customers add column if not exists gender text;
alter table public.customers drop constraint if exists customers_gender_check;
alter table public.customers add constraint customers_gender_check check (gender is null or gender in ('hombre', 'mujer', 'sin_dato'));

create or replace function public.set_my_gender(p_gender text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  my_customer uuid;
begin
  if p_gender not in ('hombre', 'mujer', 'sin_dato') then raise exception 'Opción no válida'; end if;
  select customer_id into my_customer from public.profiles where id = auth.uid() and role = 'client';
  if my_customer is null then raise exception 'Solo para clientes con tarjeta'; end if;
  update public.customers set gender = p_gender where id = my_customer;
  return p_gender;
end;
$$;
revoke all on function public.set_my_gender(text) from public, anon;
grant execute on function public.set_my_gender(text) to authenticated;

alter table public.appointments
  add column if not exists hair_length text,
  add column if not exists client_note text;
alter table public.appointments drop constraint if exists appointments_hair_length_check;
alter table public.appointments add constraint appointments_hair_length_check check (hair_length is null or hair_length in ('corto', 'medio', 'largo'));
alter table public.appointments drop constraint if exists appointments_client_note_check;
alter table public.appointments add constraint appointments_client_note_check check (client_note is null or char_length(client_note) <= 300);

-- El aviso de Telegram incluye el largo del cabello y la nota del cliente.
create or replace function public.whatsapp_new_appointment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  a public.appointments;
  staff_name text;
  customer_phone text;
begin
  if new.appointment_type <> 'Reserva'
     or not exists (select 1 from public.profiles where id = auth.uid() and role = 'client') then
    return null;
  end if;
  select * into a from public.appointments where id = new.id;
  select name into staff_name from public.staff where id = a.staff_id;
  select phone into customer_phone from public.customers where id = a.customer_id;
  perform public.send_salon_whatsapp(
    '💈 Nueva cita - Hair Style' || chr(10)
    || '👤 ' || coalesce(a.client_name, 'Cliente') || chr(10)
    || '✂️ ' || a.service_type || coalesce(' con ' || staff_name, '') || chr(10)
    || '🕐 ' || public.format_appointment_when(a.appointment_date) || chr(10)
    || coalesce('💇 Cabello ' || case a.hair_length when 'corto' then 'corto' when 'medio' then 'a los hombros' when 'largo' then 'largo' end || chr(10), '')
    || coalesce('📝 «' || a.client_note || '»' || chr(10), '')
    || case when a.status = 'Confirmada' then '✅ Se confirmó sola (cliente cumplido).'
            else '⏳ Por confirmar: entra a la app.' end
    || coalesce(chr(10) || '📱 ' || customer_phone, ''));
  return null;
end;
$$;
