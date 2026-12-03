# Kora POS — Informe de Revisión Técnica Pre-Staging (Fases 4.1–4.5)

**Fecha:** 2026-12-02  
**Alcance:** Revisión independiente local de la migración `00017`, la integración BCV centralizada, el endpoint interno de sincronización y las Fases 4.1–4.5 antes de promover a staging.  
**Restricciones respetadas:** Trabajo 100% en repositorio local; cero SQL remoto, cero migraciones aplicadas, cero cambios en staging/producción, cero modificaciones de `.env`, cero operaciones Git, cero creación de datos o usuarios.

---

## Veredicto Ejecutivo Pre-Staging

| Pregunta obligatoria | Dictamen | Detalle objetivo |
|---|---|---|
| **¿La migración `00017` está lista para staging?** | **SÍ (tras corregir `HIGH-01`, `HIGH-02` y `HIGH-03`)** | Lista para aplicación controlada en **staging** (no validada todavía contra un motor PostgreSQL 17 real; verificar sintaxis/permisos en staging inmediatamente después de aplicarla). |
| **¿El endpoint `/api/internal/official-rates/sync` es seguro?** | **SÍ (tras corregir `MEDIUM-02`)** | Protegido mediante `timingSafeEqual` contra `KORA_RATES_SYNC_SECRET`/`CRON_SECRET` o sesión autenticada `platform_admin`; rechaza anónimos y usuarios tenant con `401`; sanitiza errores de BD en `500`. |
| **¿La integración BCV está lista para activarse?** | **PARCIAL — lista en código, PENDIENTE de infraestructura** | Lista para activación controlada en staging una vez aplicada `00017`, definido `KORA_RATES_SYNC_SECRET` y configurado un scheduler HTTP `POST` en el proveedor de despliegue que se elija. **No está ejecutándose automáticamente todavía.** |
| **¿Existe alguna regresión detectada?** | **NO (0 regresiones en pruebas locales)** | Las 147 pruebas unitarias (`@kora/domain` 9/9, `@kora/db` 22/22, `web` 116/116), `check-types` y `web build` (35 rutas) pasan sin errores tras las correcciones. No se ha ejecutado todavía prueba E2E en navegador contra staging con `00017` aplicada. |
| **¿Qué falta antes de realizar pruebas reales?** | **4 pasos obligatorios** | 1) Commit/push del propietario, 2) despliegue de `00017` en staging + verificación de permisos/objetos en PostgreSQL, 3) configuración de `KORA_RATES_SYNC_SECRET` en el servidor de staging, 4) prueba real del endpoint contra `bcv.today` desde staging. |
| **¿Qué acciones requieren intervención del propietario?** | **Todas las acciones Git, despliegue, SQL remoto y secretos** | Commit/branch en Git, autorización y ejecución de `00017` en staging, selección del proveedor de hosting/cron, configuración de variables secretas y validación E2E en navegador. |

---

## Resumen de Hallazgos y Remediación Aplicada

Durante la revisión independiente se detectaron **6 defectos concretos** (`3 HIGH`, `3 MEDIUM`) y **3 observaciones residuales (`LOW`)**. Los 6 defectos concretos contaban con solución segura y clara, fueron corregidos en el repositorio local y revalidados con toda la suite de pruebas, `check-types` y `next build`.

### CRITICAL
- **Ninguno detectado.**

### HIGH (todos corregidos durante esta revisión)

1. **`HIGH-01` — Fuga de `last_error` de sincronización a usuarios tenant en `00017` [CORREGIDO]**
   - **Problema:** `00017` concedía `GRANT SELECT ON TABLE public.official_rate_sync_state TO authenticated`, lo que permitía a cualquier usuario autenticado consultar `SELECT *` y leer `last_error` (mensajes de error HTTP/red de infraestructura). Además, las sentencias `REVOKE ALL ON TABLE` no incluían explícitamente a `service_role`.
   - **Corrección:**
     - En [00017_global_official_rates_and_inventory_audit.sql](file:///j:/Mis proyectos/kora/supabase/migrations/00017_global_official_rates_and_inventory_audit.sql): se revocaron todos los privilegios de `PUBLIC, anon, authenticated, service_role` sobre todas las tablas y vistas nuevas; en `official_rate_sync_state` se otorgó `GRANT SELECT` únicamente a nivel de columna excluyendo `last_error`, y se creó la vista `public.v_official_rate_sync_status WITH (security_invoker = true)` con solo las 7 columnas no sensibles.
     - En [rates.ts](file:///j:/Mis proyectos/kora/packages/db/src/queries/rates.ts) y [database.types.generated.ts](file:///j:/Mis proyectos/kora/supabase/database.types.generated.ts): `getOfficialRateSyncState` ahora consulta `v_official_rate_sync_status` y excluye `last_error` del tipo expuesto a tenants.

2. **`HIGH-02` — Riesgo de envenenamiento por fechas futuras lejanas / backdating arbitrario y valores anómalos de tasa [CORREGIDO]**
   - **Problema:** Si `bcv.today` devolvía una fecha futura errónea (p. ej. `2030-01-01`), `sync_official_exchange_rates` la insertaba y luego ignoraba (`older_ignored`) todas las tasas reales durante años. Tampoco existía `CHECK` de finitud (`NaN`/`Infinity`) en `official_exchange_rates`, ni techo superior ni validación de coherencia cruzada `EUR/USD` para frenar corrimientos decimales antes de llegar a `/ventas` o `/caja`.
   - **Corrección:**
     - En [00017_global_official_rates_and_inventory_audit.sql](file:///j:/Mis proyectos/kora/supabase/migrations/00017_global_official_rates_and_inventory_audit.sql): se añadió `official_exchange_rates_rate_value_finite_check` + techo `< 10000000`, validación en `sync_official_exchange_rates` de ventana operativa `p_effective_date BETWEEN (today_caracas - 14) AND (today_caracas + 7)` y guarda de ratio `EUR/USD BETWEEN 0.5 AND 2.5`.
     - En [official-rate-provider.ts](file:///j:/Mis proyectos/kora/apps/web/src/lib/rates/official-rate-provider.ts): se replicaron las mismas validaciones de ventana `[-14d, +7d]`, techo `< 10_000_000` y ratio `EUR/USD ∈ [0.5, 2.5]` en `parseBcvTodayPayload`, respaldadas con pruebas en [exchange-rates-bcv.test.mjs](file:///j:/Mis proyectos/kora/apps/web/test/exchange-rates-bcv.test.mjs).

3. **`HIGH-03` — Falta de `REVOKE`/`GRANT` explícitos y guardia `auth.uid() IS NULL` en `register_inventory_movement` dentro de `00017` [CORREGIDO]**
   - **Problema:** `00017` reemplazaba `public.register_inventory_movement` sin reafirmar explícitamente `REVOKE ALL ... FROM PUBLIC, anon, authenticated, service_role` + `GRANT EXECUTE ... TO authenticated` y sin verificación explícita `IF v_actor_id IS NULL`.
   - **Corrección:** Se agregaron ambas guardas en [00017_global_official_rates_and_inventory_audit.sql](file:///j:/Mis proyectos/kora/supabase/migrations/00017_global_official_rates_and_inventory_audit.sql) y su verificación en la prueba estática `4.2-11`.

### MEDIUM (todos corregidos durante esta revisión)

4. **`MEDIUM-01` — Discrepancia de cupos en `/equipo` frente a la regla SQL de `00014` [CORREGIDO]**
   - **Problema:** `public.create_tenant_invitation` (`00014:357`) cuenta `miembros activos + invitaciones pendientes vigentes >= max_users`, mientras que `computeTeamSeatQuota` solo restaba miembros activos. Un negocio con 1 miembro activo y 1 invitación pendiente en plan de 2 usuarios veía "1 cupo disponible" aunque PostgreSQL bloqueaba la invitación.
   - **Corrección:** Se actualizó [seat-quota.ts](file:///j:/Mis proyectos/kora/apps/web/src/lib/team/seat-quota.ts) para calcular `occupiedSeats = activeMembersCount + pendingInvitationsCount` y `TeamManagementPanel.tsx` para desglosar activos/pendientes y sugerir también revocar códigos pendientes vigentes.

5. **`MEDIUM-02` — Posible fuga de detalle SQL crudo en respuesta HTTP `500` de `/api/internal/official-rates/sync` [CORREGIDO]**
   - **Problema:** Ante `store_error`, `route.ts` devolvía `result.error` (el mensaje crudo de error del RPC) en el cuerpo JSON de respuesta.
   - **Corrección:** En [route.ts](file:///j:/Mis proyectos/kora/apps/web/src/app/api/internal/official-rates/sync/route.ts) se registra el error técnico con `console.error` en servidor y se devuelve un mensaje público sanitizado al cliente HTTP.

6. **`MEDIUM-03` — Doble consulta redundante en `/inventario` y formateo de fechas sin zona horaria `America/Caracas` en Server Components [CORREGIDO]**
   - **Problema:** `inventario/page.tsx` ejecutaba dos consultas completas a `getProducts` incluso sin filtros o cuando el usuario no tenía permisos de escritura. Además, `toLocaleString('es-VE', ...)` en Server Components (`/` y `/tasas`) sin `timeZone: 'America/Caracas'` formatea en UTC en servidores cloud.
   - **Corrección:** Se eliminó la consulta redundante en [inventario/page.tsx](file:///j:/Mis proyectos/kora/apps/web/src/app/(dashboard)/inventario/page.tsx) y se fijó `timeZone: 'America/Caracas'` en [page.tsx](file:///j:/Mis proyectos/kora/apps/web/src/app/(dashboard)/page.tsx), [dashboard-helpers.ts](file:///j:/Mis proyectos/kora/apps/web/src/app/(dashboard)/_lib/dashboard-helpers.ts) y [tasas/page.tsx](file:///j:/Mis proyectos/kora/apps/web/src/app/(dashboard)/tasas/page.tsx).

### LOW (observaciones informativas, sin bloqueo para staging)

7. **`LOW-01` — `00017` agrupa dos dominios (tasas oficiales globales + `purchase_in` en inventario)**
   - **Evaluación:** Dividir en `00017` (tasas globales) y `00018` (auditoría `purchase_in`) habría dado mayor granularidad de rollback, pero ambos cambios son cortos, idempotentes, sin dependencias cruzadas y sin alteraciones destructivas. **Recomendación:** mantener la numeración actual `00017` sin dividirla ni renumerar para evitar ruido en el historial de migraciones, ya que no añade riesgo transaccional en PostgreSQL 17.
8. **`LOW-02` — Formularios heredados `ProductForm.tsx` y `MovementForm.tsx` aún usan `<form action={formAction}>`**
   - No estaban reportados como defecto en QA-01 (`DEF-QA-04` afectaba específicamente a `DeliveryNoteForm.tsx` por sus filas dinámicas y `<select>` controlados), pero en una iteración futura convendría migrarlos al mismo patrón controlado si se desea preservar valores tras error de validación en inventario.
9. **`LOW-03` — Endpoint de sincronización expone solo `POST` (no `GET`)**
   - Es una buena decisión de seguridad (evita mutaciones por `GET`/prefetch). Solo implica que, si en el futuro se eligiera **Vercel Cron** (que invoca `GET` nativamente), habría que usar un scheduler capaz de enviar `POST` (p. ej. GitHub Actions, cron del servidor, Cloudflare Worker, Upstash QStash) o añadir un handler `GET` exclusivamente autenticado por `CRON_SECRET`.

---

## 1. Auditoría detallada de la migración `00017`

Archivo revisado: [00017_global_official_rates_and_inventory_audit.sql](file:///j:/Mis proyectos/kora/supabase/migrations/00017_global_official_rates_and_inventory_audit.sql)

| Elemento | Verificación | Estado |
|---|---|---|
| `official_exchange_rates` | `PK uuid`, `CHECK currency_code IN ('bcv_usd','euro')`, `CHECK rate_value > 0 AND rate_value < 10000000`, `CHECK finite`, `UNIQUE (currency_code, effective_date, revision)`, índice `idx_official_exchange_rates_latest`. | **OK** |
| `official_rate_sync_state` | Fila única por `provider_id`, `CHECK last_status IN ('updated','corrected','unchanged','error')`, sin logs HTTP. | **OK** |
| `v_latest_official_exchange_rates` | `WITH (security_invoker = true)`, `DISTINCT ON (currency_code)` ordenado por `effective_date DESC, revision DESC, created_at DESC`. | **OK** |
| `v_official_rate_sync_status` | `WITH (security_invoker = true)`, excluye `last_error`; `GRANT SELECT` a `authenticated` únicamente sobre columnas no sensibles. | **OK** *(corregido `HIGH-01`)* |
| `sync_official_exchange_rates` | `SECURITY DEFINER`, `SET search_path TO 'pg_catalog', 'public'`, guardia `auth.role() <> 'service_role' AND NOT public.is_platform_admin()` (`42501`), `pg_advisory_xact_lock`, ventana `[-14d, +7d]` Caracas, ratio `EUR/USD ∈ [0.5, 2.5]`, `0` inserciones cuando no cambia, revisión trazable en correcciones, ignora fechas anteriores. | **OK** *(corregido `HIGH-02`)* |
| `record_official_rate_sync_failure` | `SECURITY DEFINER`, `SET search_path TO 'pg_catalog', 'public'`, misma guardia `42501`, nunca toca `official_exchange_rates`, trunca `last_error` a 300 caracteres. | **OK** |
| `register_inventory_movement` | `SECURITY DEFINER`, `SET search_path TO 'pg_catalog', 'public'`, añade `'purchase_in'` al `IF` atómico de `audit_logs` sin duplicar `inventory.waste`, conserva firma exacta, valida `auth.uid() IS NULL`, `assert_tenant_feature_access`, `has_tenant_role`, `FOR UPDATE`, y reafirma `REVOKE ALL` / `GRANT EXECUTE TO authenticated`. | **OK** *(corregido `HIGH-03`)* |
| Grants y postura `service_role` | `0` privilegios de tabla/vista para `anon` y `service_role`. Única excepción deliberada y acotada: `GRANT EXECUTE` a `service_role` únicamente en los 2 RPC globales de tasas oficiales (ningún acceso a tablas de tenants). | **OK** |
| RLS | Habilitado en ambas tablas; políticas `SELECT` estrictas `TO authenticated USING (auth.uid() IS NOT NULL)`; cero políticas de escritura directa. | **OK** |
| Idempotencia y PostgreSQL 17 / Supabase | `CREATE TABLE IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`, `CREATE OR REPLACE VIEW`, `DROP POLICY IF EXISTS`, `CREATE OR REPLACE FUNCTION`, `AT TIME ZONE 'America/Caracas'`, `hashtext(...)` en `pg_catalog`. Sintaxis compatible con PostgreSQL 17 (verificación final pendiente de ejecución real en staging). | **OK (local)** |

---

## 2. Auditoría de la integración BCV y riesgos hacia `/ventas`

- **Autenticación y secretos ([route.ts](file:///j:/Mis proyectos/kora/apps/web/src/app/api/internal/official-rates/sync/route.ts)):**
  - `middleware.ts` excluye `/api` de redirecciones de login sin debilitar la seguridad porque `route.ts` exige explícitamente `KORA_RATES_SYNC_SECRET` / `CRON_SECRET` comparado con `timingSafeEqual` (controlando longitud previa de buffers) o sesión autenticada con `is_platform_admin() === true`.
  - `SUPABASE_SERVICE_ROLE_KEY` nunca se importa en componentes cliente ni en el navegador; solo se instancia dentro del handler de servidor cuando se autentica mediante secreto de cron para invocar únicamente los 2 RPC globales.
- **Concurrencia e idempotencia:** Doble capa — `single-flight` intra-proceso en `official-rate-sync-service.ts` + `pg_advisory_xact_lock` transaccional en PostgreSQL + constraint `UNIQUE (currency_code, effective_date, revision)`.
- **Timeout y resiliencia ante caída:** `AbortController` a `8000 ms`, `cache: 'no-store'`; ante timeout, error de red o HTTP no-2xx, registra fallo en `official_rate_sync_state` y preserva intactas las últimas tasas válidas.
- **Degradación sin `00017`:** `getLatestOfficialExchangeRates` y `getOfficialRateSyncState` detectan `42P01`/`PGRST205` y devuelven `schemaPending: true` sin romper `/tasas`, `/`, `/ventas`, `/caja` ni `layout.tsx`.
- **Snapshots comerciales:** `createDeliveryNoteAction` captura las tasas vigentes al emitir y `create_delivery_note` persiste `rate_bcv_usd`, `rate_euro`, `rate_usdt` y `payments.exchange_rate_used` de forma inmutable.
- **Evaluación de riesgo de tasa incorrecta llegando a `/ventas`:**
  - **Riesgo residual moderado-bajo (mitigado por diseño):** `bcv.today` es un espejo externo no oficial. Si llegara un valor corrupto por orden de magnitud, negativo, cero, no numérico, fuera de fecha `[-14d, +7d]` o con ratio `EUR/USD` fuera de `[0.5, 2.5]`, tanto `parseBcvTodayPayload` como `sync_official_exchange_rates` lo rechazan.
  - Si `bcv.today` devolviera un error pequeño pero plausible (p. ej. 2% desviado en USD y EUR simultáneamente), el sistema lo mostraría como tasa sugerida en `/ventas` y `/caja`, pero: (a) el cajero siempre ve el campo `Tasa (Bs/USD)` editable antes de emitir la venta/abrir caja, y (b) el dueño/admin/cajero puede registrar un **ajuste manual excepcional** en `/tasas` que sobrescribe inmediatamente la tasa operativa del negocio sin afectar a otros tenants.

---

## 3. Auditoría de las Fases 4.1 y 4.3–4.5

- **Caja (Fase 4.1):** `caja/page.tsx`, `OpenCashRegisterForm.tsx` y `CloseCashRegisterForm.tsx` heredan `ratesBundle.bcvUsdRate?.rate_value` sin alterar contratos de apertura, movimientos ni cierre. Cero regresiones (10/10 pruebas en `cash-register.test.mjs`).
- **Dashboard (Fase 4.3):** Todas las consultas (`getCommercialReport`, `getOpenCashRegister`, `getCashRegisterHistory`, `loadTenantEffectiveRates`, `getProductStockAlerts`, `getDeliveryNotes`) ejecutan en paralelo con `activeTenantId` derivado de `resolveTenantNavigationContext`. La ventana de "hoy" usa `America/Caracas` (UTC-4). Distingue `0` real vs `No disponible`.
- **Inventario (Fase 4.4):** Búsqueda en servidor por `name` y `sku` con sanitización (`sanitizeSearchTerm`), debounce de `300 ms`, filtros combinables (`q` + `category` + `stock`), `stock_qty` estrictamente solo lectura en `ProductEditModal` e ignorado en `updateProductAction`/`update_product`, roles limitados a `owner`/`admin`/`almacen`. Se eliminó la doble consulta redundante (`MEDIUM-03`).
- **Ventas (`DEF-QA-04`):** `DeliveryNoteForm.tsx` controla todos los inputs (`customerId`, `notes`, `ivaRate`, `items`, `payments`), usa `onSubmit` con `event.preventDefault()`, guarda contra doble envío con `submittingRef` + `isPending`, y resetea únicamente cuando `state.success === true`.
- **Auditoría (`DEF-QA-07`) y mensajes de inventario (`DEF-QA-08`):** `register_inventory_movement` en `00017` audita `purchase_in` atómicamente en la misma transacción; `mapSupabaseError` separa el mensaje de stock insuficiente de inventario del de ventas tanto con `00001` como con `00017`.
- **Equipo (`DEF-QA-09`) y módulos bloqueados:** Cupo sincronizado con la regla SQL de `00014` (`MEDIUM-01`), validación backend intacta en `createTenantInvitationAction`/`create_tenant_invitation`; `/clientes` y sidebar comunican bloqueo por plan cuando `features_snapshot.customers === false`.
- **Bitácora (`DEF-QA-10`):** `resolveAuditActorLabel` evita UUIDs crudos y nombres ficticios; sin hacks de hidratación en el árbol DOM.

---

## 4. Scheduler e infraestructura compatible

### Inspección objetiva del repositorio
- **Archivos presentes:** `package.json` (`pnpm@11.16.0`, `turbo`), `apps/web/next.config.ts` (Next.js 15 App Router estándar), `supabase/migrations/`.
- **Archivos ausentes:** no existen `vercel.json`, `.github/workflows/`, `supabase/functions/`, `supabase/config.toml`, `Dockerfile`, `fly.toml`, `railway.json` ni `render.yaml`. Por lo tanto, **la plataforma de despliegue aún no está definida en el repositorio**.

### Opciones de scheduler compatibles con `POST /api/internal/official-rates/sync`
Cualquier plataforma capaz de ejecutar una petición HTTP `POST` programada con cabecera de autorización es directamente compatible sin modificar código:
1. **GitHub Actions (`schedule` cron)** ejecutando `curl -f -X POST ...` contra la URL desplegada de Next.js.
2. **Cron externo gestionado** (p. ej. Cron-job / Upstash QStash / Cloudflare Cron Trigger / Railway Cron / Render Cron Job) apuntando a `POST https://<dominio>/api/internal/official-rates/sync`.
3. **Vercel Cron** (solo si se despliega en Vercel): requiere tener presente que Vercel Cron envía `GET` con `Authorization: Bearer $CRON_SECRET`, por lo que exigiría o bien disparar el `POST` desde un cron externo o bien añadir un handler `GET` dedicado restringido exclusivamente a `CRON_SECRET`.
4. **Supabase `pg_cron` + `pg_net`:** alternativa dentro de Supabase, habilitando ambas extensiones e invocando `POST https://<dominio>/api/internal/official-rates/sync` con el secreto almacenado en Vault (no activado ni requerido todavía).

### Configuración técnica requerida cuando se elija plataforma
- **Variable secreta de servidor (Next.js):** `KORA_RATES_SYNC_SECRET` (mínimo 32 bytes aleatorios CSPRNG; el endpoint también acepta `CRON_SECRET` como respaldo). Opcional: `KORA_BCV_EXTRA_HOLIDAYS` (`YYYY-MM-DD,YYYY-MM-DD`) para feriados bancarios móviles venezolanos.
- **Variable de servidor Supabase requerida por el cron:** `SUPABASE_URL` (o `NEXT_PUBLIC_SUPABASE_URL`) y `SUPABASE_SERVICE_ROLE_KEY` (ya usada en servidor para Auth Admin).
- **Expresión cron y horario Caracas (`America/Caracas` = UTC-4 fijo todo el año):**
  - Ventana operativa del código: **lunes a viernes, 16:00 a 19:59 hora de Caracas**.
  - Equivalencia exacta en **UTC**: **`0 20-23 * * 1-5`** (ejecuta a las 20:00, 21:00, 22:00 y 23:00 UTC = **16:00, 17:00, 18:00 y 19:00 Caracas**, lunes a viernes).
- **Cabecera HTTP:** `Authorization: Bearer <KORA_RATES_SYNC_SECRET>` (o `X-Cron-Secret: <KORA_RATES_SYNC_SECRET>`), `Content-Type: application/json`.
- **Prevención de ejecuciones duplicadas:**
  - En aplicación: `single-flight` por proceso + verificación de horario/feriados.
  - En PostgreSQL (`00017`): `pg_advisory_xact_lock(hashtext('kora:official_exchange_rates_sync'))` + `UNIQUE (currency_code, effective_date, revision)` + comparación exacta de `(effective_date, rate_value)` con `0` inserciones si no hay cambio.
- **Cómo verificar que realmente está ejecutándose:**
  1. Revisar código HTTP `200` y JSON `{ ok: true, outcome: "updated" | "corrected" | "unchanged" | "skipped_schedule", insertedRows, effectiveDate }` en logs del scheduler.
  2. Consultar en SQL (como `postgres` o `platform_admin`): `SELECT * FROM public.official_rate_sync_state;` verificando `last_attempt_at`, `last_success_at`, `last_status` y `last_error IS NULL`.
  3. Consultar `SELECT * FROM public.v_latest_official_exchange_rates;` y validar en `/tasas` que se muestre el badge `Vigente` y la fecha valor esperada.

---

## 5. Secuencia exacta y ordenada de promoción a staging

> **No ejecutar ningún paso remoto hasta autorización explícita del propietario.**

1. **Cierre en Git (acción del propietario):**
   - Revisar `git status` y `git diff` localmente (verificar que `.env` y `.env.local` no estén incluidos).
   - Crear commit(s) ordenados con Fases 4.1–4.5, la migración local `00017` y los informes de auditoría en `docs/audits/`.
2. **Revisión final de la migración `00017`:**
   - Inspeccionar [00017_global_official_rates_and_inventory_audit.sql](file:///j:/Mis proyectos/kora/supabase/migrations/00017_global_official_rates_and_inventory_audit.sql) confirmando numeración correlativa tras `00016` y ausencia de operaciones destructivas.
3. **Aplicación exclusiva en staging (cuando se autorice):**
   - Ejecutar `00017_global_official_rates_and_inventory_audit.sql` únicamente contra el proyecto Supabase **STAGING** (nunca producción).
4. **Verificación de objetos y permisos en PostgreSQL staging:**
   - Confirmar existencia de `official_exchange_rates`, `official_rate_sync_state`, `v_latest_official_exchange_rates`, `v_official_rate_sync_status`, `sync_official_exchange_rates`, `record_official_rate_sync_failure` y `register_inventory_movement`.
   - Verificar matriz de privilegios:
     - `anon`: `false` en todas las tablas, vistas y funciones de `00017`.
     - `service_role`: `false` en tablas/vistas; `true` únicamente en `EXECUTE` de `sync_official_exchange_rates` y `record_official_rate_sync_failure`.
     - `authenticated`: `SELECT` en `official_exchange_rates`, `v_latest_official_exchange_rates` y `v_official_rate_sync_status`; **sin** `SELECT` en `official_rate_sync_state.last_error`; **sin** `INSERT`/`UPDATE`/`DELETE` en ninguna tabla de `00017`; `EXECUTE` en los RPC pero rechazado con `42501` para usuarios no `platform_admin`.
5. **Configuración de secreto y scheduler (cuando se defina el proveedor de despliegue):**
   - Configurar `KORA_RATES_SYNC_SECRET` (y opcionalmente `KORA_BCV_EXTRA_HOLIDAYS`) en las variables de entorno de servidor de staging.
   - Configurar el cron `0 20-23 * * 1-5` (UTC) invocando `POST /api/internal/official-rates/sync`.
6. **Pruebas específicas de tasas en staging:**
   - Probar `POST /api/internal/official-rates/sync` sin credenciales → verificar `401`.
   - Probar con usuario tenant regular → verificar `401`.
   - Probar con `platform_admin` (`{"force": true}`) o `KORA_RATES_SYNC_SECRET` en ventana → verificar `200`, inserción de exactamente 2 filas (`bcv_usd` y `euro`) y re-ejecución inmediata devolviendo `outcome: "unchanged"`, `insertedRows: 0`.
   - Verificar que `/tasas`, calculadora del header, `/`, `/ventas` y `/caja` muestran la referencia oficial BCV y que un override manual en Tenant A no altera la tasa de Tenant B.
7. **QA integral E2E en navegador sobre staging:**
   - Re-ejecutar el recorrido completo de QA-01 verificando cierre definitivo de `DEF-QA-01`, `DEF-QA-02`, `DEF-QA-04`, `DEF-QA-05`, `DEF-QA-06`, `DEF-QA-07` (`inventory.purchase_in` visible en `/bitacora`), `DEF-QA-08`, `DEF-QA-09` y `DEF-QA-10`.

---

## Evidencia de validación local post-correcciones

- `pnpm --filter @kora/domain test` → **PASS (9/9)**
- `pnpm --filter @kora/db test` → **PASS (22/22)**
- `pnpm --filter web test` → **PASS (116/116)**
- `pnpm -r run check-types` → **PASS (exit 0)**
- `pnpm --filter web build` → **PASS (35/35 rutas compiladas, exit 0)**
