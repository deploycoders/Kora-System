# Kora POS — Estado Actual del MVP (Documento Central de Referencia)

**Última actualización:** `2026-12-01` (Consolidación Fase `3.20`, posterior a Fases `3.17`, `3.18` y `3.19`)  
**Alcance del MVP:** POS comercial e inventario multitenant no fiscal (sin facturación fiscal, sin integración tributaria, sin contabilidad formal ni nómina/ERP).  
**Veredicto actual:** **`READY FOR STAGING MIGRATION & LIVE VALIDATION`**

---

## 1. Arquitectura y stack actual

- **Monorepo:** `J:\Mis proyectos\kora` (rama `master`), gestionado con `pnpm` + `Turborepo`:
  - `apps/web`: Next.js `15.5.29` (App Router, Server Actions, Route Handlers, Middleware SSR) · React `19` · TypeScript · Zod · Tailwind CSS.
  - `packages/db`: cliente SSR `@supabase/ssr` y wrappers tipados contra `supabase/database.types.generated.ts`.
  - `packages/domain`: reglas puras de dinero, pagos mixtos canónicos y cierre de caja.
  - `supabase/migrations`: migraciones SQL versionadas (`00001`–`00015`).
- **Base de datos y Auth:** Supabase / PostgreSQL `17.12` + Supabase Auth (`GoTrue`).
- **Modelo de seguridad vigente:**
  - Cero escrituras directas a tablas desde clientes; toda mutación pasa por funciones `SECURITY DEFINER` con `SET search_path TO 'pg_catalog', 'public'`.
  - RLS activado en todas las tablas; aislamiento estricto por `tenant_id` validado en servidor y PostgreSQL (`ISO-01` incluido).
  - `PUBLIC` y `service_role` con `0` privilegios en `public`; `SUPABASE_SERVICE_ROLE_KEY` encapsulada exclusivamente en servidor (`apps/web/src/lib/supabase/auth-admin.ts`) para GoTrue `auth.admin.createUser`/`deleteUser` dentro del flujo autorizado de `GAP-04`.
  - Separación desacoplada entre identidad global (`auth.users` / `profiles`), membresías por negocio (`tenant_memberships`) y canal de entrega de códigos de activación (`tenant_invitations.delivery_channel`), preparada para Kora Local futuro.

---

## 2. Estado de producción y staging

| Entorno | Proyecto Supabase | Estado | Migraciones aplicadas | Política de protección |
|---|---|---|---|---|
| **Producción** | `fbcbdbsmvufgucptdmna` | **Protegida y sin modificaciones** | Solo baseline auditado inicialmente (`00001`); **ninguna migración de staging (`00002`–`00015`) se presenta como aplicada en producción**. | `0` conexiones y `0` escrituras durante todo el ciclo de reconstrucción y cierre. |
| **Staging** | `kora-pos-staging` (`cnezjenbqwmljvnndjhx`) | **Operativo y listo para recibir `00011`–`00015` previa autorización** | **`10` aplicadas y verificadas (`00001`–`00010`)**. | `qa-platform-admin@kora-staging.example.com` bootstrappeado y confirmado; `0` datos comerciales creados todavía. |

---

## 3. Migraciones aplicadas y pendientes

### Aplicadas y verificadas en staging (`cnezjenbqwmljvnndjhx` — 10 migraciones)
- `00001_baseline_production_schema.sql` — Baseline fiel del esquema de producción.
- `00002_harden_default_privileges.sql` — Endurecimiento de `pg_default_acl`.
- `00003_cleanup_residual_grants_and_rates_view.sql` — Limpieza de privilegios residuales y vista de tasas.
- `00004_normalize_rls_policies_to_authenticated.sql` — Normalización de políticas RLS a `authenticated` y retiro de `profiles_update_own`.
- `00005_revoke_unused_register_customer_payment.sql` — Revocación de RPC de crédito en desuso.
- `00006_harden_void_refund_and_cash_close_rpcs.sql` — Endurecimiento de anulaciones, reembolsos y cierre de caja.
- `00007_harden_tenant_active_state.sql` — Validación estricta de `tenants.is_active` en RPCs.
- `00008_selective_fk_indexes.sql` — Índices selectivos de llaves foráneas.
- `00009_allow_platform_admin_select_tenants.sql` — Política de lectura de tenants para `platform_admin`.
- `00010_add_tenant_scope_to_void_delivery_note.sql` — Remediación `ISO-01` (`p_tenant_id` obligatorio en `void_delivery_note`, aplicada y verificada en Fase 3.16).

### Pendientes — exclusivamente locales (`supabase/migrations/` — 5 migraciones, NO aplicadas remotamente)
- `00011_add_product_categories.sql` (`GAP-01`) — Tabla `product_categories`, FK compuesta `(tenant_id, category_id) ON DELETE RESTRICT`, RLS y RPCs CRUD + `p_category_id` en productos.
- `00012_add_commercial_reports_rpc.sql` (`GAP-02`) — Índice de reembolsos y RPC `get_commercial_report`.
- `00013_add_platform_set_tenant_active.sql` (`GAP-07`) — RPC `platform_set_tenant_active` con auditoría global.
- `00014_add_tenant_invitations.sql` (`GAP-04`, endurecida en Fase 3.19) — `tenant_invitations` (códigos de 160 bits íntegros con `gen_random_bytes(20)`, `token_hash` excluido de `GRANT SELECT`), `activation_rate_limits` (rate limiting distribuido deny-all) y 6 RPCs (`create`, `inspect` sin `auth.users`, `get_my_invitation_activation_status`, `revoke`, `accept` idempotente, `reject`).
- `00015_add_update_my_profile_rpc.sql` (`GAP-04` / Perfil) — RPC `update_my_profile(p_full_name text)` para actualización segura del propio nombre.

---

## 4. Estado de los módulos comerciales del MVP

*(Se distingue siempre implementación local verificada con pruebas/mocks frente a validación real en staging.)*

| Módulo del MVP | Backend y BD (local) | Interfaz UI (`apps/web`) | Validación real en staging |
|---|---|---|---|
| **Autenticación, sesiones y perfil** | Completo (`00015` local) | `/login`, `/perfil` | Parcial: login/recarga/logout de `qa-platform-admin` comprobados manualmente (Fase 3.13); `/perfil` pendiente (`VAL-01`). |
| **Contexto y selección de tenant** | Completo (`DEF-01`/`DEF-02`) | `/select-tenant`, `DashboardLayout` | Pendiente multi-tenant real (`VAL-01`). |
| **Panel global `platform_admin` y suscripciones** | Completo (`00013` local) | `/platform/*` (incluyendo activar/desactivar negocio) | Parcial: lectura de `/platform/*` comprobada manualmente (Fase 3.13); mutaciones y `00013` pendientes (`VAL-01`). |
| **Configuración del negocio** | Completo (`GAP-03`) | `/configuracion` | Pendiente (`VAL-01`). |
| **Equipo, roles y activación sin correo** | Completo y auditado (`00014`–`00015` locales) | `/equipo`, `/activar-acceso` (sin secretos en URL) | Pendiente (`VAL-01`). |
| **Productos, categorías e inventario** | Completo (`00011` local) | `/inventario` (`CategoryManager`, `ProductForm`, filtro) | Pendiente (`VAL-01`). |
| **Ventas, pagos mixtos y anulaciones** | Completo (`GAP-05`, `00010` en staging) | `/ventas` (`DeliveryNoteForm` canónico; falta UI de reembolsos y comprobante interno `LOW-03`) | Pendiente (`VAL-01`). |
| **Caja (apertura, vista previa y cierre)** | Completo (`GAP-06` alineado con SQL) | `/caja` aún placeholder (`LOW-03`) | Pendiente (`VAL-01`). |
| **Clientes e historial** | Completo en backend | `/clientes` aún placeholder (`LOW-03`) | Pendiente (`VAL-01`). |
| **Proveedores** | Completo en backend | Sin página `/proveedores` (`LOW-03`) | Pendiente (`VAL-01`). |
| **Tasas de cambio** | Completo en backend | `/tasas` (`RateForm.tsx` con presets legacy `LOW-03`) | Pendiente (`VAL-01`). |
| **Auditoría y bitácora del negocio** | Completo (`GAP-08`) | `/bitacora` con filtros y paginación | Pendiente (`VAL-01`). |
| **Reportes comerciales básicos** | Completo (`00012` local) | `/reportes` | Pendiente (`VAL-01`). |
| **Entitlements y errores comerciales** | Completo (`GAP-09`) | Integrado en todas las Server Actions / APIs | Pendiente (`VAL-01`). |

---

## 5. Estado de GAP-01 a GAP-09 y remediaciones previas

| ID | Estado local | Migración asociada | Informe de referencia |
|---|---|---|---|
| **`DEF-01` / `DEF-02`** | **Resuelto** | — | [`defect-remediation-report.md`](file:///J:/Mis%20proyectos/kora/docs/audits/defect-remediation-report.md) |
| **`ISO-01`** | **Resuelto y aplicado en staging** | `00010` (aplicada en staging) | [`iso-01-staging-application-report.md`](file:///J:/Mis%20proyectos/kora/docs/audits/iso-01-staging-application-report.md) |
| **`GAP-01`** | **Resuelto localmente** | `00011` (local pendiente) | [`backend-closure-implementation-report.md`](file:///J:/Mis%20proyectos/kora/docs/audits/backend-closure-implementation-report.md) |
| **`GAP-02`** | **Resuelto localmente** | `00012` (local pendiente) | [`backend-closure-implementation-report.md`](file:///J:/Mis%20proyectos/kora/docs/audits/backend-closure-implementation-report.md) |
| **`GAP-03`** | **Resuelto localmente** | Ninguna | [`backend-closure-implementation-report.md`](file:///J:/Mis%20proyectos/kora/docs/audits/backend-closure-implementation-report.md) |
| **`GAP-04`** | **Resuelto y auditado localmente** | `00014`–`00015` (locales pendientes) | [`gap-04-no-email-activation-report.md`](file:///J:/Mis%20proyectos/kora/docs/audits/gap-04-no-email-activation-report.md) · [`gap-04-security-review-report.md`](file:///J:/Mis%20proyectos/kora/docs/audits/gap-04-security-review-report.md) |
| **`GAP-05`** | **Resuelto localmente** | Ninguna | [`gap-05-mixed-payments-report.md`](file:///J:/Mis%20proyectos/kora/docs/audits/gap-05-mixed-payments-report.md) |
| **`GAP-06`** | **Resuelto localmente** | Ninguna | [`backend-closure-implementation-report.md`](file:///J:/Mis%20proyectos/kora/docs/audits/backend-closure-implementation-report.md) |
| **`GAP-07`** | **Resuelto localmente** | `00013` (local pendiente) | [`backend-closure-implementation-report.md`](file:///J:/Mis%20proyectos/kora/docs/audits/backend-closure-implementation-report.md) |
| **`GAP-08`** | **Resuelto localmente** | Ninguna | [`backend-closure-implementation-report.md`](file:///J:/Mis%20proyectos/kora/docs/audits/backend-closure-implementation-report.md) |
| **`GAP-09`** | **Resuelto localmente** | Ninguna | [`backend-closure-implementation-report.md`](file:///J:/Mis%20proyectos/kora/docs/audits/backend-closure-implementation-report.md) |

---

## 6. Resultados de validación local más recientes (Fase 3.19)

| Suite / Comando | Resultado | Detalle |
|---|---|---|
| `pnpm --filter @kora/domain test` | **`PASS`** | `7 / 7` pruebas aprobadas, `0` fallos. |
| `pnpm --filter @kora/db test` | **`PASS`** | `21 / 21` pruebas aprobadas (mocks de cliente Supabase), `0` fallos. |
| `pnpm --filter web test` | **`PASS`** | `59 / 59` pruebas aprobadas (unitarias, mocks y auditoría estática SQL/cliente), `0` fallos *(ejecuciones previas de Fase 3.18 reportaron `61 / 61`; corresponden a ejecuciones de fases distintas)*. |
| `pnpm -r run check-types` | **`PASS`** | `3 / 3` paquetes (`@kora/domain`, `@kora/db`, `web`) sin errores. |
| `pnpm --filter web build` | **`PASS`** | Next.js `15.5.29`, `34 / 34` rutas compiladas (`Middleware 95.9 kB`). |

---

## 7. Validaciones reales de staging pendientes (`VAL-01`)

Aunque la conectividad (`BLK-01`), el bootstrap de `platform_admin` (`BLK-02`), el acceso autenticado inicial (`BLK-03`) y la comprobación manual en lectura de B+D ya se completaron, sigue pendiente la **validación integral real en `kora-pos-staging` (`VAL-01`)**:

1. Aplicación y auditoría post-migración de `00011`–`00015` (catálogo, RLS, privilegios mínimos y `Supabase Security Advisors`).
2. Aprovisionamiento de Tenant A y Tenant B con roles reales (`owner`, `admin`, `cajero`, `almacen`) y validación de aislamiento multi-tenant / RBAC con JWTs reales (incluyendo `ISO-01` y llamadas directas a PostgREST/RPC).
3. Validación de mutaciones reales en `/platform` (planes, opciones de facturación, alta de tenants, suscripciones y `platform_set_tenant_active`).
4. Validación real de operaciones POS completas: categorías (`00011`), inventario, ventas con pagos mixtos (`GAP-05`), anulaciones y reembolsos, cierre de caja con ventas anuladas y con suscripción vencida vs. tenant inactivo (`GAP-06`, `DEF-01`), configuración (`GAP-03`), bitácora (`GAP-08`) y reportes (`00012`).
5. Validación real de `GAP-04` (`00014`–`00015`): generación de código en `/equipo`, activación de usuario nuevo y existente en `/activar-acceso` contra GoTrue real (`auth.admin.createUser`/`deleteUser`), `activation_rate_limits`, concurrencia en `max_users` y gestión de nombre/contraseña en `/perfil`.
6. Prueba transaccional `ROLLBACK` de `00002` en PostgreSQL `17.12`.

---

## 8. Defectos menores y limitaciones residuales pendientes

*(No reabren `GAP-01`–`GAP-09`, ya cerrados localmente.)*

- **`LOW-01`:** añadir `ORDER BY product_id` al bloqueo `FOR UPDATE` en `create_delivery_note` en una futura migración de mantenimiento.
- **`LOW-02`:** importar directamente `src/` desde `packages/domain/test/run-tests.mjs` en lugar de duplicar `calculatePaymentBreakdown` y limpiar enums legacy de `mixed-payments.ts` cuando corresponda.
- **`LOW-03` (fase frontend):** completar pantallas placeholder `/caja`, `/clientes`, `/`, crear `/proveedores`, añadir formulario UI de reembolsos en `/ventas`, comprobante interno no fiscal y actualizar presets de `RateForm.tsx`.
- **`LOW-04`:** redirigir `platform_admin` autenticado en `/login` hacia `/platform` en lugar de `/select-tenant`; configurar ESLint CLI en `apps/web` (`pnpm --filter web lint`).
- **`INFO-01` / residuales Fase 3.19:**
  - Instalar explícitamente el paquete npm `server-only` en `apps/web/package.json` en una futura actualización de dependencias (hoy mitigado con `import 'next/headers'` + `assertServerOnly()` + test estático).
  - Revisar performance advisors preexistentes y vista duplicada `current_exchange_rates` vs `v_latest_exchange_rates`.
  - Consolidar commits en `master` cuando el propietario apruebe el diff local.
  - Diseñar en una fase futura independiente la recuperación controlada de contraseña sin correo.
  - Casos extremos no resolubles automáticamente en fallo simultáneo Auth/BD (`uncertainState` o fallo de `deleteUser` en compensación) ya documentados con alertas estructuradas.

---

## 9. Próximas etapas de desarrollo

1. **Etapa inmediata siguiente — Revisión final de migraciones `00011`–`00015` y aplicación autorizada en staging:**
   - Revisión técnica/adversarial final del diff local y de las 5 migraciones `00011`–`00015`.
   - Aplicación explícitamente autorizada en `kora-pos-staging` (`cnezjenbqwmljvnndjhx`) y verificación post-migración (`pg_proc`, RLS, privilegios, `Supabase Security Advisors`, paridad CLI).
2. **Validación funcional y de seguridad real en staging (`VAL-01`):**
   - Ejecución completa de escenarios multi-tenant, `/platform`, POS, `GAP-04` con GoTrue real y concurrencia sobre `kora-pos-staging`.
3. **Cierre de interfaz operativa (fase frontend `LOW-03`):**
   - Implementar las pantallas pendientes (`/caja`, `/clientes`, `/proveedores`, dashboard `/`, formulario de reembolsos, ticket no fiscal y actualización de `RateForm.tsx`).
4. **Consolidación Git y preparación controlada hacia producción (`fbcbdbsmvufgucptdmna`):**
   - Consolidar commits limpios en `master`, preparar runbook de despliegue de migraciones y validar criterios de paso a producción únicamente cuando `VAL-01` esté aprobada sin hallazgos críticos ni altos.
