-- =====================================================================
-- Tarjeta con foto y pines.
-- * Foto del cliente: se guarda en el bucket privado "card-photos",
--   en la carpeta <uid del usuario>/. Solo el dueño la sube, la ve o la
--   borra. La tarjeta guarda la ruta en customers.photo_path.
-- * Pines: hasta 4 adornos (forma + color) en el frente de la tarjeta,
--   guardados en customers.card_pins como [{"s":"star","c":"rubi"}, ...].
-- Idempotente.
-- =====================================================================
alter table public.customers add column if not exists photo_path text;
alter table public.customers add column if not exists card_pins jsonb not null default '[]'::jsonb;
alter table public.customers drop constraint if exists customers_card_pins_check;
alter table public.customers add constraint customers_card_pins_check
  check (jsonb_typeof(card_pins) = 'array' and jsonb_array_length(card_pins) <= 4);

create or replace function public.set_my_card_pins(p_pins jsonb)
returns public.customers
language plpgsql
security definer
set search_path = public
as $$
declare
  c public.customers;
  pin jsonb;
  clean jsonb := '[]'::jsonb;
begin
  if p_pins is null or jsonb_typeof(p_pins) <> 'array' then
    raise exception 'Pines no válidos';
  end if;
  if jsonb_array_length(p_pins) > 4 then
    raise exception 'Puedes poner hasta 4 pines';
  end if;
  for pin in select value from jsonb_array_elements(p_pins) loop
    if coalesce(pin->>'s', '') not in ('tijeras', 'peine', 'navaja', 'estrella', 'corazon', 'corona', 'rayo', 'llama', 'diamante', 'luna')
      or coalesce(pin->>'c', '') not in ('oro', 'plata', 'rubi', 'zafiro', 'esmeralda', 'rosa', 'amatista', 'onix') then
      raise exception 'Ese pin no existe';
    end if;
    clean := clean || jsonb_build_array(jsonb_build_object('s', pin->>'s', 'c', pin->>'c'));
  end loop;
  update public.customers set card_pins = clean
  where id = (select customer_id from public.profiles where id = auth.uid() and role = 'client')
  returning * into c;
  if not found then raise exception 'No encontramos tu tarjeta'; end if;
  return c;
end;
$$;
revoke all on function public.set_my_card_pins(jsonb) from public, anon;
grant execute on function public.set_my_card_pins(jsonb) to authenticated;

create or replace function public.set_my_card_photo(p_path text)
returns public.customers
language plpgsql
security definer
set search_path = public
as $$
declare
  c public.customers;
begin
  if p_path is not null and (p_path not like auth.uid()::text || '/%' or length(p_path) > 200) then
    raise exception 'Foto no válida';
  end if;
  update public.customers set photo_path = p_path
  where id = (select customer_id from public.profiles where id = auth.uid() and role = 'client')
  returning * into c;
  if not found then raise exception 'No encontramos tu tarjeta'; end if;
  return c;
end;
$$;
revoke all on function public.set_my_card_photo(text) from public, anon;
grant execute on function public.set_my_card_photo(text) to authenticated;

-- Bucket privado, 2 MB, solo imágenes. Solo existe en Supabase (esquema storage).
do $$
begin
  if to_regclass('storage.buckets') is null then
    return;
  end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('card-photos', 'card-photos', false, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
  on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

  drop policy if exists "card photos: el dueño lee" on storage.objects;
  drop policy if exists "card photos: el dueño sube" on storage.objects;
  drop policy if exists "card photos: el dueño cambia" on storage.objects;
  drop policy if exists "card photos: el dueño borra" on storage.objects;
  create policy "card photos: el dueño lee" on storage.objects for select to authenticated
    using (bucket_id = 'card-photos' and (storage.foldername(name))[1] = auth.uid()::text);
  create policy "card photos: el dueño sube" on storage.objects for insert to authenticated
    with check (bucket_id = 'card-photos' and (storage.foldername(name))[1] = auth.uid()::text);
  create policy "card photos: el dueño cambia" on storage.objects for update to authenticated
    using (bucket_id = 'card-photos' and (storage.foldername(name))[1] = auth.uid()::text);
  create policy "card photos: el dueño borra" on storage.objects for delete to authenticated
    using (bucket_id = 'card-photos' and (storage.foldername(name))[1] = auth.uid()::text);
end;
$$;
