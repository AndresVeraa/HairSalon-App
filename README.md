# HairSalon-App

Aplicación web para Hair Style - Salón & Barbería. Centraliza servicios,
clientes, fidelización, wallet, citas, liquidaciones y reportes.

## Requisitos

- Node.js 20 o superior.
- npm.
- Un proyecto de Supabase para el modo productivo.

## Instalación

```bash
npm ci
```

## Variables de entorno

Copia `.env.example` como `.env` y completa:

```env
VITE_SUPABASE_URL=https://tu-proyecto.supabase.co
VITE_SUPABASE_ANON_KEY=tu-clave-anon
VITE_ENABLE_LOCAL_DEMO=false
```

`VITE_SUPABASE_ANON_KEY` es la única clave permitida en el frontend. Nunca
uses una clave `service_role` ni una clave secreta.

El modo local de demostración solo se habilita explícitamente con
`VITE_ENABLE_LOCAL_DEMO=true`. No lo uses en producción: no proporciona
autenticación real ni persistencia centralizada.

Después de modificar `.env`, reinicia Vite.

## Base de datos

Ejecuta en el SQL Editor de Supabase, en este orden:

1. `supabase/migrations/20261001200000_hair_style_initial_schema.sql`
2. `supabase/migrations/20261002090500_customer_email_magic_link.sql`
3. `supabase/migrations/20261002094000_seed_default_staff.sql`
4. `supabase/migrations/20261002100000_harden_appointments.sql`
5. `supabase/migrations/20261002120000_production_operations.sql`
6. `supabase/migrations/20261019190000_booking_availability.sql`
7. `supabase/migrations/20261019200000_walk_in_service_completion.sql`
8. `supabase/migrations/20261019203000_reconcile_appointment_columns.sql`
9. `supabase/migrations/20261122170000_restore_walkin_lifecycle.sql`
10. `supabase/migrations/20261122173000_auth_card_enrollment_and_loyalty.sql`
11. `supabase/migrations/20261126190000_fix_blockers_enrollment_lookup_points.sql`
12. `supabase/migrations/20261127100000_serialized_checkout_stable_loyalty.sql`
13. `supabase/migrations/20261127120000_phase2_catalog_staff_booking_rules.sql`
14. `supabase/migrations/20261202230000_shop_checkin_visits.sql` (NFC/QR de la barbería: una visita por cliente al día)
15. `supabase/migrations/20261203090000_quick_visit_checkout.sql` (registro en dos toques: precio por servicio, servicios por profesional y cobro desde la visita)
16. `supabase/migrations/20261203100000_appointment_slot_grid.sql` (el cliente elige la hora; las horas ocupadas se muestran deshabilitadas según la duración)
17. `supabase/migrations/20261203120000_loyalty_v2_stamps_rewards.sql` (sellos: 5.º corte a mitad de precio; premios por puntos; vencimiento a 6 meses; visita enlazada a la cita; el cliente cancela hasta 2 h antes)
18. `supabase/migrations/20261203140000_staff_accounts.sql` (cada cuenta de administración se enlaza con una persona del equipo desde Ajustes)
19. `supabase/migrations/20261203150000_appointment_requests_notifications.sql` (cancelación pedida y aprobada por el salón, cambio de hora con respuesta del cliente, avisos y WhatsApp del cliente)
20. `supabase/migrations/20261203160000_realtime_notifications.sql` (avisos y agenda al instante con Supabase Realtime)
21. `supabase/migrations/20261205090000_card_finish.sql` (acabado personalizable de la tarjeta del cliente)
22. `supabase/migrations/20261205120000_phone_required_alias.sql` (celular obligatorio y alias único del cliente)
23. `supabase/migrations/20261205140000_personal_card_policy.sql` (tarjeta personal: un sello por día, tope de puntos, 50% con el cliente presente y alertas)
24. `supabase/migrations/20261205160000_team_accounts.sql` (cuentas del equipo: solo la dueña activa cuentas)
25. `supabase/migrations/20261206120000_card_photo_pins.sql` (foto del cliente en bucket privado y pines de la tarjeta)
26. `supabase/migrations/20261206150000_reputation_auto_confirm.sql` (reputación del cliente, citas que se confirman solas, asistencia)
27. `supabase/migrations/20261208230000_security_hardening.sql` (freno contra bots en el registro y servicios visibles solo para su dueño)
28. `supabase/migrations/20261211170000_whatsapp_alerts_duplicate_guard.sql` (aviso por WhatsApp a la dueña y freno de citas duplicadas)
29. `supabase/migrations/20261211200000_telegram_alerts.sql` (avisos de citas nuevas por Telegram; reemplaza a CallMeBot)
30. `supabase/migrations/20261211210000_attendance_guards.sql` («Llegó»/«Empezar» desde 1 hora antes; un cliente no puede estar en atención dos veces)
31. `supabase/migrations/20261211220000_close_stale_appointments.sql` (citas abiertas de días anteriores: «No vino» o «Cerrar sin cobrar»)
32. `supabase/migrations/20261212160000_services_audience_hair_notes.sql` (servicios por público, precio según el cabello, sexo del cliente, cabello y nota en la cita)
33. `supabase/migrations/20261213210000_security_lint_hardening.sql` (ajustes del Security Advisor: funciones de disparadores cerradas y search_path fijo)

### Datos reales del salón

Después de las migraciones, ejecuta una vez `supabase/data/01_datos_reales_salon.sql`. Pasa la configuración de prueba a la real (Eberson 100%, Luz Marina dueña 100%, Nelly 40%), agrega Barba, Cejas, Tintura y Decoloración al catálogo y asigna los servicios de cada persona. Conserva clientes, citas y servicios existentes. Los precios se ponen en Configuración.

Las migraciones 9 a 13 son obligatorias: restauran el ciclo Walk-in, protegen
el enrolamiento por correo verificado, corrigen la identificación QR/NFC y
serializan las reservas y checkouts con validación del importe final.
La 13 es imprescindible si se ejecuta la 12: corrige sus dos funciones de
cobro (`complete_standalone_service_checkout` y `complete_appointment_checkout`),
que fallaban siempre, y añade el catálogo de servicios, el personal
activo/inactivo, la asignación automática de profesional, las reglas de lo que
un cliente puede reservar y el bono de bienvenida en el historial.

Ejecuta cada migración completa de una vez (el SQL Editor de Supabase y
`supabase db push` ya lo hacen así): la 12 usa `LOCK TABLE`, que solo funciona
dentro de una transacción. Con `psql` usa `--single-transaction`.

La migración `20261001214500_customer_qr_otp.sql` pertenece al flujo anterior
basado en teléfono/OTP. El flujo vigente utiliza correo y magic link; no
ejecutes ambas alternativas en una instalación nueva.

Después de ejecutar las migraciones:

- Configura la URL de redirección de Supabase Auth.
- Crea o invita los usuarios administrativos.
- Asocia cada usuario con una fila en `profiles` con rol `admin`.
- Verifica las políticas RLS usando usuarios cliente y administrador.

## Ejecución

```bash
npm run dev
```

Rutas principales:

- `/`: acceso y Wallet del cliente.
- Acceso administrativo: oculto; se abre tocando 4 veces seguidas la tarjeta de la pantalla de inicio.
- `/?registro=1`: onboarding público mediante QR/NFC.
- `/wireframe`: prototipo navegable de baja fidelidad para validar los flujos
  de cliente y administrador sin tocar datos productivos.

## Verificación local

Ejecuta antes de crear un Pull Request:

```bash
npm run lint
npm test -- --run
npm run build
```

El pipeline de GitHub Actions ejecuta automáticamente los mismos pasos en
cada push a `main` y en cada Pull Request.

## Seguridad operativa

- No subas `.env` al repositorio.
- No compartas claves `service_role`.
- Usa RLS como control de autorización real; ocultar botones no es seguridad.
- El administrador abre el acceso del salón tocando 4 veces la tarjeta de inicio.
- Los tokens QR/NFC identifican una tarjeta, pero no reemplazan la
  autenticación del cliente.
- Revisa los logs y errores de Supabase sin incluir datos sensibles.
- Ejecuta las migraciones en un entorno de prueba antes de producción.
- Docker Desktop debe estar instalado para validar la imagen localmente.

## Reglas de negocio críticas

- El bono de bienvenida es de 10 puntos y queda registrado en el historial.
- Los estados de cita válidos incluyen `Pendiente`, `Confirmada`, `En espera`,
  `En atención`, `Rechazada`, `Cancelada`, `No asistió` y `Completada`.
- Las reservas deben ser futuras, de lunes a sábado, empezar desde las 08:00
  y terminar a más tardar a las 20:00, hora de Colombia.
- El personal (porcentajes, dueña, activo/inactivo), el profesional de la
  promoción de barbería y el catálogo de servicios (duración y puntos) se
  administran en Configuración y viven en Supabase (`staff`,
  `loyalty_promotion_rules`, `service_types`). Quitar a alguien = desactivarlo.
- Si el cliente no elige profesional, la base asigna uno activo y libre.
- Un cliente solo puede crear solicitudes `Pendiente` de tipo `Reserva`; la
  duración la fija el catálogo.
- PostgreSQL valida la fecha, el horario y los conflictos de citas.
- Las citas incluyen duración y estilista opcional; PostgreSQL evita
  solapamientos de citas activas.
- La disponibilidad se consulta mediante un RPC autenticado que no expone
  citas existentes.
- Una atención sin cita se registra como `Walk-in` y pasa por la cola
  `En espera` -> `En atención` -> `Completada`.
- El cierre de una atención crea el servicio, registra el precio y el pago,
  vincula `appointment_id` y activa los puntos una sola vez.
- El NFC/QR identifica al cliente; el servicio se selecciona en la
  aplicación para permitir repetir el último servicio o elegir otro.
- Los ajustes de puntos solo se realizan mediante la función administrativa
  auditada `adjust_customer_points`.
- Los cambios de servicios y citas quedan registrados en
  `admin_audit_log`.
- Los puntos de servicios productivos deben provenir del flujo centralizado
  de Supabase; el frontend no debe considerarse una fuente de verdad.
- Las atenciones sin cita usan `Walk-in`, cola operativa y cierre transaccional.
- El cierre vincula `services.appointment_id` y evita registrar dos veces una
  misma atención.
- Supuesto de promoción vigente: el descuento único del 5 % aplica en la
  cuarta visita elegible de `Corte` o `Corte + barba` con el profesional
  configurado inicialmente como Jhon. La quinta visita no reinicia la
  promoción. La regla se vincula a identificadores estables en Supabase.

## Contenerización

El frontend puede empaquetarse con `Dockerfile` y ejecutarse mediante
`docker-compose.yml` en el puerto `8080`. La imagen usa una construcción
multi-stage y un runtime Nginx sin privilegios de root. Supabase sigue siendo
la base de datos administrada externa; no se agrega una base local falsa que
pueda divergir de producción.

Las variables `VITE_*` se incrustan durante la compilación y `.env` no se
copia a la imagen. Docker Compose las lee del `.env` de la carpeta y las pasa
como build args; si faltan, la construcción se detiene con un error claro.

```powershell
docker compose build
docker compose up -d
```

Construcción manual sin Compose:

```powershell
docker build --build-arg VITE_SUPABASE_URL=https://tu-proyecto.supabase.co `
  --build-arg VITE_SUPABASE_ANON_KEY=tu-clave-anon -t hairsalon-web .
```

Healthcheck disponible en `http://localhost:8080/healthz`.

## Seguridad del pipeline

`.github/workflows/ci-security.yml` ejecuta `npm audit` sobre dependencias de
producción y CodeQL para JavaScript. Los reportes permanecen en GitHub
Security; no se publican en servidores externos. Dependabot propone
actualizaciones semanales del manifiesto npm.

## Estructura principal

```text
src/components/       Componentes visuales por módulo
src/services/         Integraciones con Supabase y Auth
src/utils/            Reglas de dominio, cálculos y persistencia de demo
supabase/migrations/  Migraciones reproducibles de base de datos
.github/workflows/    Integración continua
```

## Limitaciones conocidas del MVP

- Web NFC no está disponible en todos los navegadores, especialmente en
  iPhone; QR es la alternativa compatible.
- La disponibilidad no modela todavía horarios por profesional (días libres,
  almuerzo) ni varias sucursales.

## Pruebas de base de datos

`supabase/tests/` contiene pruebas de regresión en SQL que reproducen ataques y
fallos reales (robo de cuenta, búsqueda de tarjetas, puntos). Se ejecutan
dentro de una transacción que se revierte, sobre un PostgreSQL local:

```bash
psql "$DATABASE_URL" -f supabase/tests/00_local_supabase_shim.sql   # solo en PostgreSQL local, nunca en Supabase
for f in supabase/migrations/*.sql; do psql "$DATABASE_URL" -v ON_ERROR_STOP=1 --single-transaction -f "$f"; done
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/01_bloqueantes.test.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/02_serialized_checkout.test.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/03_catalogo_citas.test.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/04_visitas.test.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/05_cobro_visita.test.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/06_horarios.test.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/07_fidelizacion_v2.test.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/08_cuentas_equipo.test.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/09_solicitudes_avisos.test.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/10_tarjeta_acabado.test.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/11_celular_alias.test.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/12_tarjeta_personal.test.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/13_tarjeta_foto_pines.test.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/14_reputacion_autoconfirmacion.test.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/15_seguridad.test.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/16_whatsapp_duplicados.test.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/17_avisos_telegram.test.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/18_asistencia_horario.test.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/19_cerrar_citas_abiertas.test.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/20_servicios_publico_cabello.test.sql
bash supabase/tests/03b_concurrencia.sh   # dos reservas simultáneas; solo bases locales o de prueba
```

Omite `20261001214500_customer_qr_otp.sql` en el bucle de una instalación
nueva. Cada archivo termina con una línea `OK: ...` cuando todas sus pruebas pasan.

## Pruebas de integración con Supabase

Las pruebas unitarias no necesitan credenciales. Las pruebas reales de
Supabase se ejecutan solo cuando se solicitan explícitamente:

```powershell
$env:RUN_SUPABASE_INTEGRATION='true'
$env:VITE_SUPABASE_URL='https://tu-proyecto.supabase.co'
$env:VITE_SUPABASE_ANON_KEY='tu-clave-anon'
npm test -- --run src/services/supabase.integration.test.js
```

Estas pruebas usan únicamente la clave anon y verifican que un cliente
anónimo no lea servicios ni cree citas. No uses una `service_role` key en
pruebas del frontend.
- Apple Wallet y Google Wallet nativos requieren backend, certificados y
  credenciales de emisor.

## Definition of Done

Una tarea no se considera terminada hasta que:

1. Cumple los criterios de aceptación.
2. No expone secretos.
3. Tiene pruebas para sus reglas críticas.
4. Pasa lint, tests y build.
5. Mantiene o actualiza la documentación relacionada.
6. Ha sido revisada antes de fusionarse a `main`.
