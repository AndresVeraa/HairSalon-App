-- =====================================================================
-- Tarjeta personalizable: el cliente elige el acabado de su tarjeta.
-- Los acabados son de la misma línea gráfica (negro y oro, champán,
-- marfil, esmeralda, borgoña, grafito). La racha se calcula en la app a
-- partir del historial de cortes, así que no necesita columnas.
-- Idempotente.
-- =====================================================================
alter table public.customers
  add column if not exists card_finish varchar(20) not null default 'oro';
alter table public.customers drop constraint if exists customers_card_finish_check;
alter table public.customers add constraint customers_card_finish_check
  check (card_finish in ('oro', 'champan', 'marfil', 'esmeralda', 'borgona', 'grafito'));

create or replace function public.set_my_card_finish(p_finish text)
returns public.customers
language plpgsql
security definer
set search_path = public
as $$
declare
  c public.customers;
begin
  if p_finish not in ('oro', 'champan', 'marfil', 'esmeralda', 'borgona', 'grafito') then
    raise exception 'Ese acabado no existe';
  end if;
  update public.customers set card_finish = p_finish
  where id = (select customer_id from public.profiles where id = auth.uid() and role = 'client')
  returning * into c;
  if not found then raise exception 'No encontramos tu tarjeta'; end if;
  return c;
end;
$$;
revoke all on function public.set_my_card_finish(text) from public, anon;
grant execute on function public.set_my_card_finish(text) to authenticated;
