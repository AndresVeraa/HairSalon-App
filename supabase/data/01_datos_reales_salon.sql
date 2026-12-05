-- =====================================================================
-- Datos reales del salón (pasa la configuración de prueba a la real)
--   * Equipo: Eberson (100%), Luz Marina (dueña, 100%), Nelly (40%; el
--     60% restante es para la dueña). Se renombran las filas existentes
--     para conservar su historial; si no existen, se crean.
--   * Catálogo: se agregan Barba, Cejas, Decoloración y Tintura; Keratina
--     pasa a llamarse Queratina. Los precios quedan en 0 para que el salón
--     los ponga en Configuración (no se inventan).
--   * Servicios que ofrece cada persona.
--   * Los clientes, citas y servicios que ya existen no se tocan.
-- Idempotente.
-- =====================================================================

-- Códigos de servicio para los nombres nuevos (puntos, sellos y reportes).
create or replace function public.resolve_service_code(p_service_type varchar)
returns text
language sql
immutable
set search_path = public
as $$
  select case lower(trim(coalesce(p_service_type, '')))
    when 'corte' then 'haircut'
    when 'corte + barba' then 'haircut_beard'
    when 'barba' then 'beard'
    when 'cejas' then 'eyebrows'
    when 'peinado' then 'hairstyle'
    when 'cepillado' then 'blowdry'
    when 'coloración' then 'color'
    when 'tintura' then 'color'
    when 'decoloración' then 'bleach'
    when 'tratamiento' then 'treatment'
    when 'keratina' then 'keratin'
    when 'queratina' then 'keratin'
    when 'alisado' then 'straightening'
    else 'other'
  end;
$$;

-- --------------------------------------------------------------- Equipo
update public.staff set name = 'Eberson' where name in ('Eberson Vera', 'Jhon barber', 'Jhon B.')
  and not exists (select 1 from public.staff where name = 'Eberson');
update public.staff set name = 'Luz Marina' where name in ('Luz peluquera', 'Luz')
  and not exists (select 1 from public.staff where name = 'Luz Marina');
update public.staff set name = 'Nelly' where name in ('Nelly peluquera')
  and not exists (select 1 from public.staff where name = 'Nelly');

insert into public.staff (name, role, commission_percentage, is_owner, active)
select v.name, v.role, v.pct, v.owner, true
from (values ('Eberson', 'Barbería', 100::numeric, false), ('Luz Marina', 'Peluquería', 100::numeric, true), ('Nelly', 'Peluquería', 40::numeric, false))
  as v(name, role, pct, owner)
where not exists (select 1 from public.staff s where s.name = v.name);

update public.staff set role = 'Barbería', commission_percentage = 100, is_owner = false, active = true,
  service_types = '{Corte,"Corte + barba",Barba,Cejas,Decoloración}'
where name = 'Eberson';
update public.staff set role = 'Peluquería', commission_percentage = 100, is_owner = true, active = true,
  service_types = '{Cepillado,Queratina,Tintura,Decoloración,Tratamiento,Alisado}'
where name = 'Luz Marina';
update public.staff set role = 'Peluquería', commission_percentage = 40, is_owner = false, active = true,
  service_types = '{Peinado,Cepillado}'
where name = 'Nelly';

-- ------------------------------------------------------------- Catálogo
update public.service_types set name = 'Queratina' where name = 'Keratina'
  and not exists (select 1 from public.service_types where name = 'Queratina');
update public.services set service_type = 'Queratina' where service_type = 'Keratina';
update public.appointments set service_type = 'Queratina' where service_type = 'Keratina';

insert into public.service_types (name, duration_minutes, points, sort_order) values
  ('Barba', 30, 5, 22),
  ('Cejas', 15, 5, 24),
  ('Tintura', 120, 20, 52),
  ('Decoloración', 120, 20, 54)
on conflict (name) do nothing;

-- "Coloración" queda como sinónimo antiguo: se oculta para no duplicar Tintura.
update public.service_types set active = false where name = 'Coloración';

select name, commission_percentage, is_owner, service_types from public.staff where active order by name;
