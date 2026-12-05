#!/usr/bin/env bash
# Prueba de concurrencia: dos clientes reservan el mismo profesional y la
# misma hora en transacciones simultáneas. Solo una debe confirmarse.
# Uso (solo bases locales o de prueba, nunca producción):
#   DATABASE_URL=postgres://... bash supabase/tests/03b_concurrencia.sh
# Crea datos temporales con el prefijo "concurrencia" y los borra al final.
set -euo pipefail
: "${DATABASE_URL:?Define DATABASE_URL}"
PSQL=(psql "$DATABASE_URL" -X -q -t -A -v ON_ERROR_STOP=1)

SLOT=$("${PSQL[@]}" -c "select (((now() at time zone 'America/Bogota')::date + 7 - extract(isodow from (now() at time zone 'America/Bogota'))::int + 2)::text || ' 15:00')::timestamp at time zone 'America/Bogota'")
STAFF=$("${PSQL[@]}" -c "select id from public.staff where active order by name limit 1")

"${PSQL[@]}" <<SQL
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000cc01','concurrencia1@test.co'),
  ('00000000-0000-0000-0000-00000000cc02','concurrencia2@test.co') on conflict do nothing;
insert into public.customers (id, name, email, qr_nfc_token) values
  ('cccccccc-0000-0000-0000-000000000001','concurrencia 1','concurrencia1@test.co','qr_concurrencia_1'),
  ('cccccccc-0000-0000-0000-000000000002','concurrencia 2','concurrencia2@test.co','qr_concurrencia_2') on conflict do nothing;
insert into public.profiles (id, role, customer_id) values
  ('00000000-0000-0000-0000-00000000cc01','client','cccccccc-0000-0000-0000-000000000001'),
  ('00000000-0000-0000-0000-00000000cc02','client','cccccccc-0000-0000-0000-000000000002') on conflict do nothing;
SQL

book() {
  "${PSQL[@]}" <<SQL 2>&1 || true
begin;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000cc0$1', true);
set local role authenticated;
insert into public.appointments (customer_id, client_name, service_type, appointment_date, staff_id)
values ('cccccccc-0000-0000-0000-00000000000$1', 'concurrencia $1', 'Corte', '$SLOT', '$STAFF');
select pg_sleep(2);
commit;
SQL
}
book 1 > /tmp/concurrencia_1.log & book 2 > /tmp/concurrencia_2.log & wait

COUNT=$("${PSQL[@]}" -c "select count(*) from public.appointments where client_name like 'concurrencia %' and appointment_date = '$SLOT'")
"${PSQL[@]}" <<SQL
delete from public.admin_audit_log where entity_id in (select id from public.appointments where client_name like 'concurrencia %');
delete from public.appointments where client_name like 'concurrencia %';
delete from public.points_transactions where customer_id in ('cccccccc-0000-0000-0000-000000000001','cccccccc-0000-0000-0000-000000000002');
delete from public.profiles where id in ('00000000-0000-0000-0000-00000000cc01','00000000-0000-0000-0000-00000000cc02');
delete from public.customers where id in ('cccccccc-0000-0000-0000-000000000001','cccccccc-0000-0000-0000-000000000002');
delete from auth.users where id in ('00000000-0000-0000-0000-00000000cc01','00000000-0000-0000-0000-00000000cc02');
SQL

if [ "$COUNT" = "1" ]; then
  echo "OK: con dos reservas simultáneas solo una quedó registrada"
else
  echo "FALLO: quedaron $COUNT reservas para el mismo profesional y hora"; exit 1
fi
