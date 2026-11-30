# Kora POS — Fase 2: Plan de reconstrucción reproducible en staging

**Fecha:** 2026-11-30 · **Referencia (solo lectura):** producción `fbcbdbsmvufgucptdmna` · **Destino futuro:** staging `cnezjenbqwmljvnndjhx` · **Estado:** Plan actualizado con decisiones aprobadas (pendiente de autorización para Fase 3)

**Fuentes verificadas:**
- [production-schema-audit.md](file:///J:/Mis%20proyectos/kora/docs/audits/production-schema-audit.md)
- [security-findings-review.md](file:///J:/Mis%20proyectos/kora/docs/audits/security-findings-review.md)
- Inspección directa del monorepo (`packages/db`, `packages/domain`, `apps/web`, `package.json`, `supabase/config.toml`, `supabase/database.types.generated.ts`)

> **Alcance de esta fase:** documento de diseño y arquitectura. No se ejecutó SQL, no se modificó producción ni staging y no se generaron archivos `.sql`.

> **Regla obligatoria de aislamiento de staging:** El proyecto staging (`cnezjenbqwmljvnndjhx`) **no recibirá tráfico de la aplicación, usuarios operativos ni credenciales reales** hasta haber aplicado y verificado el baseline (`00001`) y **todas** las migraciones de seguridad (`00002`–`00006`), junto con las comprobaciones de catálogos, RLS, permisos y advisors.

---

## 1. Estrategia general y principio de separación

Para garantizar reproducibilidad auditada sin enmascarar diferencias entre producción y staging, la reconstrucción se divide en **tres capas estrictamente separadas**:

1. **Capa 1 — Baseline fiel (`00001`):** reproduce **exactamente** la estructura real actualmente viva en producción (`21` tablas, `223` columnas, `155` restricciones con nombres exactos, `73` índices, `49` funciones, `8` triggers incluido `auth.users`, `6` vistas `security_invoker = true`, `22` políticas RLS, extensiones y grants). Permite verificar la paridad estructural completa contra catálogos PostgreSQL antes de aplicar cambios.
2. **Capa 2 — Migraciones incrementales independientes (`00002`–`00006` de seguridad + `00008` opcional de índices):** cada endurecimiento o mejora va en su **propia migración independiente**, revisable y trazable por separado. No se mezclan múltiples objetivos en un solo archivo SQL.
3. **Capa 3 — Seeds ficticios de staging y correcciones de código (`apps/web`, `packages/db`, `packages/domain`):** los datos mínimos de prueba viven fuera de las migraciones estructurales, y las correcciones TypeScript (retiro del wrapper `getTenantEffectiveEntitlements` decidido en punto `00007`, contrato `PaymentMethod`/`CurrencyCode`, roles en `actions/sales.ts` y `resolveTenantContext`) se ejecutan de forma desacoplada del SQL.

```mermaid
flowchart TD
    P0["0. Pre-requisitos: Commit Git + Re-enlazar CLI a staging"] --> M1["00001 Baseline fiel de producción"]
    M1 --> V1["Checkpoint 1: Paridad por catálogos PG + comprobación de tipos"]
    V1 --> M2["00002 Normalizar pg_default_acl"]
    M2 --> M3["00003 Limpiar grants residuales y v_latest_exchange_rates"]
    M3 --> M4["00004 Normalizar 15 políticas RLS a authenticated + retirar profiles_update_own"]
    M4 --> M5["00005 Revocar EXECUTE a authenticated en register_customer_payment"]
    M5 --> M6["00006 Validar tenants.is_active en void y refund (mantener operaciones correctivas)"]
    M6 --> V2["Compuerta de seguridad obligatoria (RLS, grants, default_acl, advisors)"]
    V2 --> M8["00008 Índices FK justificados (tenant_subscriptions.billing_option_id, audit_logs.actor_id)"]
    M8 --> C["Ajustes de código TS (00007 Opción A + PaymentMethod/CurrencyCode + sales roles)"]
    C --> S["Seeds ficticios de staging (solo tras compuerta de seguridad)"]
    S --> V3["Checkpoint 2: Pruebas funcionales + Tests/Check-types/Lint/Build"]
```

---

## 2. Diseño del Baseline (`00001_baseline_production_schema.sql`)

### 2.1 Objetivo
Reconstruir desde cero en una base de datos Supabase limpia (`PostgreSQL 17`) la totalidad de los **179 objetos estructurales principales** verificados en producción (`fbcbdbsmvufgucptdmna`), preservando **nombres exactos de tablas, columnas, restricciones FK, índices, vistas, funciones, triggers y políticas**.

### 2.2 Orden interno estricto de bloques dentro del baseline

Para evitar errores de dependencia al ejecutar el baseline en una base vacía, el SQL debe estructurarse exactamente en este orden:

| Bloque | Objetos incluidos | Dependencias previas | Notas críticas de reconstrucción |
|---|---|---|---|
| **B1. Extensiones** | `pgcrypto` (1.3), `uuid-ossp` (1.1) en esquema `extensions` (`CREATE EXTENSION IF NOT EXISTS ... WITH SCHEMA extensions`). (`plpgsql`, `pg_stat_statements` y `supabase_vault` ya vienen provistos por Supabase). | Esquema `extensions` provisto por Supabase. | No crear tipos personalizados, enums, dominios ni secuencias en `public` (confirmado: **0** en producción). |
| **B2. Tablas, columnas, defaults, PK, UNIQUE, CHECK, FK y comentarios** | **21 tablas**, **223 columnas**, **155 restricciones** (`21 PK`, `46 FK`, `8 UNIQUE`, `80 CHECK`) y **4 `COMMENT ON COLUMN`** en `delivery_notes` (`change_usd`, `change_amount_original`, `change_currency`, `change_exchange_rate_used`). Crea automáticamente **29 índices** respaldados por restricciones (`21 PK` + `8 UNIQUE`). | Esquema `auth` (`auth.users(id)`) y `pg_catalog.gen_random_uuid()`. | Respetar orden topológico de 4 niveles FK (ver sección 2.3) y conservar **literalmente** los nombres de todas las restricciones (en especial los 7 nombres usados como hints de PostgREST). |
| **B3. Índices explícitos adicionales** | **44 índices explícitos** (`CREATE [UNIQUE] INDEX`) no respaldados por restricciones `PK`/`UNIQUE`, completando exactamente los **73 índices** de producción (ver conciliación exacta en sección 2.4). | Tablas de B2. | Usar definiciones literales de `pg_get_indexdef` documentadas en [production-schema-audit.md](file:///J:/Mis%20proyectos/kora/docs/audits/production-schema-audit.md). |
| **B4. Funciones base, helpers y utilidades (8)** | `is_platform_admin()`, `is_tenant_member(uuid)`, `has_tenant_role(uuid, text[])`, `_get_tenant_effective_entitlements(uuid)`, `assert_tenant_feature_access(uuid, text)`, `tenant_has_feature(uuid, text)`, `next_delivery_note_number(uuid)`, `jsonb_object_length(jsonb)`. | Tablas de B2 y `auth.uid()`. | Todas con `SET search_path TO 'pg_catalog', 'public'` (salvo `jsonb_object_length`, `SECURITY INVOKER IMMUTABLE` con `SET search_path TO 'pg_catalog'`). |
| **B5. Funciones de trigger (7) y RPCs de negocio/plataforma (34)** | Total **41 funciones adicionales** (49 funciones en `public` en total), usando `pg_get_functiondef` literal de producción: 7 triggers (`handle_new_user`, `assign_delivery_note_session`, `assign_open_cash_session`, `enforce_delivery_note_item_quantity_precision`, `enforce_inventory_movement_quantity_precision`, `prevent_incompatible_product_precision_change`, `set_delivery_note_item_snapshots`), 10 RPCs `platform_*`, 23 RPCs operativas de tenant y `create_tenant` heredada. | Tablas de B2, funciones de B4 y `auth.users` (leída en `platform_create_tenant`). | Verificar propietario `postgres`, `SECURITY DEFINER` y `SET search_path TO 'pg_catalog', 'public'` en las 41 funciones. |
| **B6. Triggers (8)** | **7 triggers en `public`** (`delivery_note_items` ×2, `delivery_note_refunds` ×1, `delivery_notes` ×1, `inventory_movements` ×1, `payments` ×1, `products` ×1) + **1 trigger en `auth.users`** (`on_auth_user_created` → `public.handle_new_user()`). | Tablas de B2 + funciones de trigger de B5 + privilegios sobre `auth.users`. | Verificar que la ejecución en staging tenga permiso para `CREATE TRIGGER ... ON auth.users` (rol `postgres` en Supabase lo permite). |
| **B7. Vistas (6)** | `current_exchange_rates`, `v_latest_exchange_rates`, `product_stock_alerts`, `customer_product_purchase_summary`, `customer_purchase_summary`, `customer_purchase_history`. | Tablas de B2. | Declarar explícitamente `WITH (security_invoker = true)` en las 6 vistas. (0 vistas materializadas). |
| **B8. RLS y políticas (21 tablas + 22 políticas)** | `ALTER TABLE public.<tabla> ENABLE ROW LEVEL SECURITY;` en las **21 tablas** (`FORCE ROW LEVEL SECURITY` queda `false` igual que en producción; `platform_admins` queda sin políticas = deny-all) + las **22 políticas** literales de producción. | Tablas de B2 y helpers RLS de B4 (`is_tenant_member`, `has_tenant_role`, `is_platform_admin`). | En el baseline fiel se reproducen las 22 políticas exactas; la normalización a `TO authenticated` y el retiro de `profiles_update_own` se aplican de forma trazable en `00004`. |
| **B9. Grants y revocaciones de línea base** | `REVOKE ALL` / `GRANT` sobre las 21 tablas, 6 vistas y 49 funciones replicando la postura operativa de producción (`SELECT` para `authenticated` en 20 tablas y 6 vistas; sin acceso en `platform_admins`; `EXECUTE` solo a `authenticated` en las 37 RPCs activas y revocado en las 12 funciones internas/triggers/`create_tenant`). | B2, B4, B5, B7. | Las normalizaciones de `pg_default_acl`, limpieza explícita de `xtm`/`Dxtm`/`v_latest_exchange_rates` y revocación de `register_customer_payment` se documentan y aplican inmediatamente después en `00002`, `00003` y `00005`. |

### 2.3 Orden topológico exacto de creación de las 21 tablas (Bloque B2)

| Nivel | Tablas | Dependencias FK |
|---:|---|---|
| **Nivel 0** | `plans`, `tenants`, `profiles`, `platform_admins`, `platform_audit_logs` | Ninguna en `public` (`profiles`, `platform_admins`, `platform_audit_logs` referencian `auth.users(id)`). |
| **Nivel 1** | `plan_billing_options`, `tenant_memberships`, `tenant_sequences`, `audit_logs`, `exchange_rates`, `suppliers`, `customers`, `products`, `cash_register_sessions` | Solo Nivel 0 (`plans`, `tenants`, `profiles`). |
| **Nivel 2** | `tenant_subscriptions`, `inventory_movements`, `delivery_notes`, `cash_closures` | Niveles 0–1 (`tenants`, `plans`, `plan_billing_options`, `profiles`, `products`, `suppliers`, `customers`, `cash_register_sessions`, `auth.users`). |
| **Nivel 3** | `delivery_note_items`, `payments`, `delivery_note_refunds` | Niveles 0–2 (`tenants`, `delivery_notes`, `products`, `customers`, `profiles`, `cash_register_sessions`). |

### 2.4 Conciliación exacta del inventario de índices (73 totales = 29 de restricciones + 44 explícitos)

Los **73 índices** verificados en `pg_indexes` de producción se particionan sin solapamientos de la siguiente manera:

| Origen en el baseline | Subtipo de índice | Cantidad | Subtotal |
|---|---|---:|---:|
| **Bloque B2** (creados automáticamente por restricciones en `CREATE TABLE`) | Respaldados por `PRIMARY KEY` | 21 | **29** |
| **Bloque B2** (creados automáticamente por restricciones en `CREATE TABLE`) | Respaldados por restricción `UNIQUE` | 8 | |
| **Bloque B3** (`CREATE UNIQUE INDEX` explícito, sin restricción `UNIQUE`) | Único completo (`indpred IS NULL`) | 1 | **44** |
| **Bloque B3** (`CREATE UNIQUE INDEX ... WHERE ...`) | Único parcial (`indpred IS NOT NULL`) | 7 | |
| **Bloque B3** (`CREATE INDEX` explícito) | Regular no-único completo (`indpred IS NULL`) | 31 | |
| **Bloque B3** (`CREATE INDEX ... WHERE ...`) | Regular no-único parcial (`indpred IS NOT NULL`) | 5 | |
| **Total conciliado** | | **73** | **73** |

**Comprobaciones cruzadas contra [production-schema-audit.md](file:///J:/Mis%20proyectos/kora/docs/audits/production-schema-audit.md):**
- **PK:** `21` ✅
- **UNIQUE no-PK:** `8 (restricciones UNIQUE) + 1 (único explícito completo) + 7 (únicos parciales) = 16` ✅
- **Parciales (`WHERE`):** `7 (únicos parciales) + 5 (regulares parciales) = 12` ✅
- **No-únicos regulares:** `31 (completos) + 5 (parciales) = 36` ✅
- **Suma total:** `21 + 16 + 36 = 73` y `29 + 44 = 73` ✅

### 2.5 Riesgos del baseline
- **Creación de trigger en `auth.users`:** si se aplica desde un rol sin privilegio sobre `auth.users`, `on_auth_user_created` fallará; debe aplicarse con la conexión administrativa estándar de migraciones de Supabase (`postgres`).
- **Renombrado accidental de FKs:** cualquier cambio de nombre en las 7 FKs usadas por PostgREST rompería consultas embebidas en `packages/db`.
- **Diferencias de `default_acl` por defecto en un proyecto Supabase nuevo:** un proyecto recién creado trae `supabase_admin` / `postgres` con grants amplios por defecto; por eso el baseline debe cerrar explícitamente todos los grants y ejecutarse inmediatamente seguido de `00002` y `00003` antes de habilitar cualquier uso de staging.

---

## 3. Secuencia ordenada de migraciones posteriores y decisiones cerradas

Cada migración tiene un único propósito verificable, dependencias claras y criterios de aprobación independientes. **No se mezclan múltiples objetivos en un solo archivo SQL.**

### 3.1 Registro de decisiones aprobadas

| Punto | Decisión aprobada |
|---|---|
| **`00004`** | Normalizar las 16 políticas dirigidas a `{public}` hacia `TO authenticated` y **retirar la política huérfana `profiles_update_own`**, documentando expresamente el cambio (quedan 21 políticas RLS, 100 % `TO authenticated`). |
| **`00005`** | **Conservar la definición SQL** de `public.register_customer_payment`, pero **revocar `EXECUTE` a `authenticated`** (y `PUBLIC`, `anon`, `service_role`). |
| **`00006`** | **Permitir** cerrar cajas (`close_cash_register`) y realizar anulaciones (`void_delivery_note`) y devoluciones correctivas (`register_delivery_note_refund`) incluso con suscripción vencida o suspendida, **siempre que `tenants.is_active = true`** y se respeten roles, propiedad y estado de registros. **Añadir validación de `tenants.is_active = true`** en `void_delivery_note` y `register_delivery_note_refund` (`close_cash_register` ya la tiene). **No imponer `assert_tenant_feature_access` / entitlements** a estas operaciones correctivas sin justificación funcional. |
| **`00007`** | **Elegir Opción A:** retirar el wrapper sin uso `getTenantEffectiveEntitlements` de `packages/db/src/queries/tenants.ts` y **NO conceder `EXECUTE` directo** sobre `public._get_tenant_effective_entitlements`. *(Es un cambio exclusivo de código TypeScript; no requiere migración SQL).* |
| **`00008`** | Conservar **únicamente los índices cuya utilidad esté justificada** (`tenant_subscriptions(billing_option_id)` y `audit_logs(actor_id)`); descartar los otros 10 índices FK no justificados. |
| **Paridad** | Comparar catálogos PostgreSQL, RLS, funciones, triggers, grants, vistas e índices **por separado**. La generación de tipos TypeScript será únicamente una comprobación adicional, no la prueba de paridad total. |
| **Aislamiento de staging** | Staging **no recibirá tráfico ni credenciales reales** hasta completar el baseline (`00001`) y todas las migraciones de seguridad (`00002`–`00006`). |

### 3.2 Tabla de migraciones SQL (orden exacto)

| Orden | Identificador propuesto | Tipo | Objetivo | Objetos incluidos | Dependencias | Riesgo / Impacto |
|---:|---|---|---|---|---|---|
| **1** | `00001_baseline_production_schema` | SQL (Baseline) | Reconstruir 1:1 la estructura real de producción | 21 tablas, 223 columnas, 155 constraints, 73 índices (29+44), 49 funciones, 8 triggers, 6 vistas, 22 políticas RLS, grants base | Staging vacío + `auth`/`extensions` | **Bajo** si se respeta el orden topológico |
| **2** | `00002_harden_default_privileges` | SQL (Seguridad) | Normalizar `pg_default_acl` de `postgres` en `public` (*secure-by-default*) | `ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON TABLES, SEQUENCES, FUNCTIONS FROM PUBLIC, anon, authenticated, service_role` | `00001` | **Nulo** sobre objetos existentes; elimina el riesgo **Alto** de heredar `TRUNCATE` en `anon` y `ALL` en `authenticated` en objetos futuros |
| **3** | `00003_cleanup_residual_grants_and_rates_view` | SQL (Seguridad) | Eliminar privilegios residuales `xtm`/`Dxtm` en las 21 tablas (incluyendo retiro de `TRUNCATE` suelto en `service_role`) y restringir `v_latest_exchange_rates` a solo `SELECT` para `authenticated` | 21 tablas + 6 vistas (`v_latest_exchange_rates` se conserva intacta en definición; solo se limpian grants) | `00001`, `00002` | **Bajo** (sin impacto funcional; el repo no usa `service_role` y `v_latest_exchange_rates` conserva `SELECT` para `authenticated`) |
| **4** | `00004_normalize_rls_policies_to_authenticated` | SQL (Seguridad) | Convertir a `TO authenticated` las 15 políticas activas hoy dirigidas a `{public}` y **retirar la política huérfana `profiles_update_own`** (`UPDATE` sobre `public.profiles` sin `GRANT UPDATE` ni uso en el código) | 16 políticas originales `{public}` en 14 tablas → resultado final: **21 políticas RLS**, todas `TO authenticated` (6 ya existentes + 15 normalizadas; 1 retirada) | `00001`, `00003` | **Nulo** en funcionalidad actual; mejora defensa en profundidad y elimina una política muerta engañosa. *(Nota: el retiro de `profiles_update_own` queda trazado en esta migración; si en el futuro se habilita edición de perfil, se hará vía RPC dedicada o nueva política + grant explícito de columna)* |
| **5** | `00005_revoke_unused_register_customer_payment` | SQL (Seguridad) | **Conservar la definición** de `public.register_customer_payment`, pero **revocar `EXECUTE`** a `PUBLIC`, `anon`, `authenticated` y `service_role` | `public.register_customer_payment(uuid, uuid, text, text, numeric, numeric, text)` (misma postura que `create_tenant`) | `00001` | **Nulo** en la app actual (0 referencias en el repo); cierra una superficie expuesta de riesgo **Alto** sin perder la definición SQL ni alterar tipos |
| **6** | `00006_harden_void_refund_and_cash_close_rpcs` | SQL (Seguridad) | Añadir validación explícita de **`tenants.is_active = true`** en `void_delivery_note` y `register_delivery_note_refund` (conservando el permiso de operar con suscripción vencida/suspendida). Mantener `close_cash_register` permitiendo cerrar sesiones abiertas con `tenants.is_active = true`, sin imponer `assert_tenant_feature_access` a ninguna de las tres operaciones correctivas/cierre | `public.void_delivery_note(uuid, text)` y `public.register_delivery_note_refund(uuid, uuid, text, text, numeric, numeric, text)` *(sin cambios en `close_cash_register`, que ya bloquea `tenants` con `FOR UPDATE` y exige `t.is_active IS TRUE`)* | `00001`, `00005` | **Bajo:** cierra la brecha de mutación sobre negocios desactivados manteniendo exactamente las mismas firmas RPC y sin bloquear cierres de caja ni correcciones por vencimiento de plan |
| — | *(Decisión `00007` — Solo código TS)* | **Código (NO SQL)** | **Opción A aprobada:** mantener `public._get_tenant_effective_entitlements` privada/revocada (sin conceder `EXECUTE` directo, ya que no valida `auth.uid()` ni membresía) y retirar el wrapper sin uso `getTenantEffectiveEntitlements` de `packages/db/src/queries/tenants.ts` (y su exportación/test mock) | `packages/db/src/queries/tenants.ts`, `packages/db/src/index.ts`, `packages/db/test/services.test.mjs` | Ninguna dependencia SQL (ya está revocada en `00001`) | **Nulo** en runtime (0 consumidores en `apps/web`); elimina un wrapper roto que fallaría con `permission denied` |
| **7** | `00008_selective_fk_indexes` *(conserva etiqueta `00008` por trazabilidad con Fase 1.1)* | SQL (Rendimiento) | Crear **únicamente los 2 índices FK con utilidad justificada** y descartar los otros 10 | 1) `tenant_subscriptions(billing_option_id)` — justificado por `ON DELETE RESTRICT` sobre `plan_billing_options` y consultas administrativas por opción de facturación.<br>2) `audit_logs(actor_id)` — justificado por ser tabla de alto crecimiento continuo con `ON DELETE SET NULL` desde `profiles` y futuras búsquedas de auditoría por actor. | `00001` | **Nulo** en funcionalidad; evita sobre-indexación innecesaria en las otras 10 columnas de bajo volumen o cubiertas por índices con `tenant_id` líder |

### 3.3 Justificación explícita de los 10 índices FK descartados en `00008`
- `cash_register_sessions(opened_by)`, `cash_register_sessions(closed_by)`, `cash_closures(closed_by)`, `delivery_note_refunds(created_by)`, `exchange_rates(created_by)`, `tenant_subscriptions(assigned_by)`: tablas de bajo volumen relativo cuyas consultas activas ya están indexadas por `tenant_id` / `session_id` / `created_at`.
- `delivery_notes(voided_by)`: columna mayoritariamente `NULL` y sin consultas por `voided_by` en el código actual.
- `delivery_notes(created_by)`, `payments(created_by)`, `inventory_movements(created_by)`: sin consultas filtradas por operador en el código actual y el borrado físico de `profiles` no forma parte de los flujos operativos (se re-evaluarán solo si se incorporan reportes por cajero/operador).

### 3.4 Correcciones de código desacopladas (fuera de las migraciones SQL)
1. **Resolución `00007` (Opción A):** retirar `getTenantEffectiveEntitlements` (y su tipo/exportación/test) de [packages/db/src/queries/tenants.ts](file:///J:/Mis%20proyectos/kora/packages/db/src/queries/tenants.ts#L7-L8,L148-L155); mantener `checkTenantFeature()` (`tenant_has_feature`) como único wrapper de entitlements expuesto a `authenticated`.
2. **Contrato de métodos de pago/devolución y monedas (`apps/web`, `packages/db`, `packages/domain`):**
   - El esquema de producción (validado en `payments_method_check`, `delivery_note_refunds_method_check`, `delivery_note_refunds_currency_check`, `create_delivery_note` y `register_delivery_note_refund`) utiliza consistentemente:
     - Métodos: `'cash_usd'`, `'cash_bs'`, `'pago_movil'`, `'transfer_bs'`, `'usdt'`
     - Monedas de pago/reembolso/cambio: `'USD'`, `'BS'`, `'USDT'`
     - Códigos de tasa (`exchange_rates`): `'bcv_usd'`, `'euro'`, `'usdt'`
   - Sin embargo, [mixed-payments.ts](file:///J:/Mis%20proyectos/kora/packages/domain/src/mixed-payments.ts#L14-L20), [money.ts](file:///J:/Mis%20proyectos/kora/packages/domain/src/money.ts#L3), [database.ts](file:///J:/Mis%20proyectos/kora/packages/db/src/types/database.ts#L7-L14) y [actions/sales.ts](file:///J:/Mis%20proyectos/kora/apps/web/src/app/actions/sales.ts#L25-L31) utilizan `'CASH_USD'`, `'CASH_VES'`, `'PAGO_MOVIL'`, `'TRANSFER_VES'`, `'USDT_BINANCE'` y `'VES'`.
   - **Acción recomendada en código:** mantener intacto el contrato SQL de producción y alinear/mapear la capa TypeScript en un commit dedicado, junto con:
     - Ajustar `SALES_ROLES` en `voidDeliveryNoteAction` y `registerDeliveryNoteRefundAction` a `['owner', 'admin']` (coincidiendo con BD).
     - Revisar `resolveTenantContext` en [context.ts](file:///J:/Mis%20proyectos/kora/apps/web/src/lib/tenant/context.ts#L30-L39,L64-L79) para documentar o alinear el comportamiento ante suscripción vencida/suspendida en roles `cajero`/`almacen` y coherencia con la decisión `00006` (permitir acceso a cierre de caja y operaciones correctivas mientras el tenant siga activo).

---

## 4. Estrategia de Seeds para staging (`cnezjenbqwmljvnndjhx`)

### Reglas estrictas
- **Prohibido** copiar usuarios, correos reales, contraseñas, negocios, clientes, proveedores, productos, ventas, pagos, cierres, tasas ni auditorías de producción.
- **Compuerta de seguridad:** los seeds y usuarios de prueba **solo se cargan después** de haber aplicado y verificado el baseline (`00001`) y todas las migraciones de seguridad (`00002`–`00006`).
- `supabase/config.toml` declara `[db.seed] enabled = true` y `sql_paths = ["./seed.sql"]`, por lo que `supabase/seed.sql` debe existir e idealmente ser idempotente (`ON CONFLICT DO NOTHING`) para entornos locales, sin contraseñas ni credenciales reales en Git.

### 4.1 Análisis separado de planes y opciones de facturación (sin inventar precios ni límites)

La creación de cualquier negocio en Kora exige un plan activo (`public.plans`) y una opción de facturación activa (`public.plan_billing_options`) para poder invocar `platform_create_tenant`.

**Restricciones estructurales verificadas que el catálogo ficticio de staging deberá cumplir:**
- `public.plans`:
  - `code`: minúsculas, regex `^[a-z0-9][a-z0-9_-]*$` (único).
  - `name`: texto no vacío.
  - `max_users`: entero positivo (`> 0`).
  - `features`: objeto JSONB (`jsonb_typeof(features) = 'object'`) con las **7 claves reales verificadas en las funciones SQL**:
    - `cash_register` (`open_cash_register`)
    - `customers` (`create_customer`, `update_customer`, `set_customer_active`)
    - `exchange_rates` (`register_exchange_rate`)
    - `inventory` (`create_product`, `update_product`, `set_product_active`, `register_inventory_movement`)
    - `sales` (`create_delivery_note`)
    - `suppliers` (`create_supplier`, `update_supplier`, `set_supplier_active`)
    - `team` (`add_tenant_member`, `set_tenant_member_active`)
- `public.plan_billing_options`:
  - `billing_period` + `duration_months`: combinaciones válidas según `plan_billing_duration_check`: `('monthly', 1)`, `('quarterly', 3)`, `('semiannual', 6)`, `('annual', 12)`.
  - `currency_code`: mayúsculas `^[A-Z0-9]{3,10}$`.
  - `price_amount`: numérico `>= 0`.

> **Pendiente de definición explícita del usuario:** los valores concretos de `code`, `name`, `max_users`, `price_amount`, `currency_code`, períodos y matriz de `features` de los planes ficticios para staging **no se inventan aquí** y deben ser confirmados antes de redactar el seed.

### 4.2 Datos mínimos ficticios recomendados para que staging sea utilizable

| Paso | Entidad | Mecanismo recomendado en staging | Propósito de validación |
|---|---|---|---|
| **1** | **Usuarios de prueba en `auth.users`** (3 cuentas ficticias de staging: admin de plataforma, propietario y cajero; opcionalmente un 2.º propietario para pruebas cross-tenant) | Creación vía **Supabase Auth (Dashboard o Admin API de staging)** — nunca contraseñas reales en Git ni `INSERT` manual crudo en `auth.users`. | Valida automáticamente `on_auth_user_created` → inserción en `public.profiles`. |
| **2** | **Bootstrap de `platform_admins`** (1 fila apuntando al usuario admin ficticio de staging) | Inserción controlada única vinculando el `user_id` ficticio de staging. | Habilita `is_platform_admin()` y todo el panel `/platform`. |
| **3** | **Catálogo de planes y opciones ficticias** (con valores definidos por el usuario) | Invocando `platform_create_plan` y `platform_create_billing_option` como `platform_admin` de staging (o en `seed.sql` aprobado). | Valida el flujo SaaS real y los `CHECK` constraints. |
| **4** | **1 negocio ficticio + suscripción activa** (y opcionalmente un 2.º negocio aislado para pruebas de RLS) | Invocando `platform_create_tenant` (y `add_tenant_member` para el cajero ficticio). | Valida resolución de `auth.users` por email, `tenant_subscriptions`, `tenant_memberships`, `tenant_sequences` y `platform_audit_logs`. |
| **5** | **Datos operativos mínimos ficticios** | Invocando RPCs como `owner` de staging: 3 tasas ficticias (`bcv_usd`, `euro`, `usdt`) vía `register_exchange_rate`; 2 productos ficticios (`quantity_decimals = 0` y `2`) vía `create_product` + stock inicial vía `register_inventory_movement`; 1 cliente ficticio vía `create_customer`; 1 proveedor ficticio vía `create_supplier`. | Deja operativos `/tasas`, `/inventario`, `/clientes`, `/proveedores`, `/caja` y `/ventas` para pruebas end-to-end sin ningún dato real. |

---

## 5. Análisis de compatibilidad (`packages/db`, `packages/domain`, `apps/web`)

### 5.1 Dependencias estructurales críticas que romperían el código si se alteran en el baseline

| Objeto / contrato en BD | Consumidor exacto en el repositorio | Riesgo si cambia |
|---|---|---|
| **7 nombres literales de FK** en hints PostgREST: `fk_inventory_movements_tenant_product`, `fk_inventory_movements_tenant_supplier`, `tenant_subscriptions_tenant_id_fkey`, `fk_delivery_notes_tenant_customer`, `fk_delivery_note_items_tenant_note`, `fk_payments_tenant_delivery_note`, `fk_delivery_note_refunds_tenant_note` | [inventory.ts](file:///J:/Mis%20proyectos/kora/packages/db/src/queries/inventory.ts#L145-L152), [platform.ts](file:///J:/Mis%20proyectos/kora/packages/db/src/queries/platform.ts#L232), [sales.ts](file:///J:/Mis%20proyectos/kora/packages/db/src/queries/sales.ts#L79-L92) | **Rotura inmediata** (`PGRST200` relación no encontrada) en listados de inventario, ventas y negocios de plataforma. |
| Vista **`public.v_latest_exchange_rates`** | [rates.ts](file:///J:/Mis%20proyectos/kora/packages/db/src/queries/rates.ts#L5-L19), [layout.tsx](file:///J:/Mis%20proyectos/kora/apps/web/src/app/(dashboard)/layout.tsx#L50), [tasas/page.tsx](file:///J:/Mis%20proyectos/kora/apps/web/src/app/(dashboard)/tasas/page.tsx#L27) | Si se elimina la vista, falla la consulta primaria y rompe `database.types.generated.ts`. |
| **34 RPCs** invocadas con `.rpc()` y sus nombres exactos de parámetros `p_*` | `packages/db/src/queries/*.ts` (`cash-register`, `customers`, `inventory`, `members`, `platform`, `rates`, `sales`, `suppliers`, `tenants`) | Cualquier cambio de firma, orden de defaults o tipo de retorno rompe `tsc --noEmit` y las llamadas PostgREST. |
| **18 tablas y 6 vistas** consultadas con `.from()` | `packages/db/src/queries/*.ts` | Cualquier cambio de columna o falta de `GRANT SELECT` a `authenticated` rompe lecturas del dashboard. |
| Trigger **`auth.users.on_auth_user_created`** | [api/auth/me/route.ts](file:///J:/Mis%20proyectos/kora/apps/web/src/app/api/auth/me/route.ts#L11), `get_tenant_members` y FKs a `public.profiles(id)` | Sin este trigger, los usuarios nuevos en staging no tendrán fila en `profiles` y fallará `add_tenant_member` y toda RPC que inserte `created_by`/`actor_id`. |
| **`supabase/.temp/linked-project.json`** | CLI local de Supabase | Actualmente apunta a **producción (`fbcbdbsmvufgucptdmna`)**. Ejecutar `supabase db push` sin re-enlazar primero pondría en riesgo producción. |

### 5.2 Incompatibilidades ya existentes entre código y esquema (a resolver en código, no alterando el baseline)

1. **`PaymentMethod` (`packages/domain`, `packages/db`, `apps/web`) vs BD:** código usa `CASH_USD | CASH_VES | PAGO_MOVIL | TRANSFER_VES | USDT_BINANCE`, mientras PostgreSQL exige `cash_usd | cash_bs | pago_movil | transfer_bs | usdt`.
2. **`CurrencyCode` (`packages/domain`, `packages/db`) vs BD:** código usa `'VES'`, mientras PostgreSQL usa `'BS'` en pagos/reembolsos/vuelto y `'bcv_usd' | 'euro' | 'usdt'` en `exchange_rates`.
3. **`getTenantEffectiveEntitlements()` en [tenants.ts](file:///J:/Mis%20proyectos/kora/packages/db/src/queries/tenants.ts#L148-L155):** será retirado conforme a la decisión `00007` (Opción A).
4. **`resolveTenantContext()` en [context.ts](file:///J:/Mis%20proyectos/kora/apps/web/src/lib/tenant/context.ts#L30-L39,L64-L79):** para `cajero`/`almacen`, RLS devuelve `subscription = null` y `isSubscriptionBlocked(null)` retorna `false`; además, al permitir cierre de caja y operaciones correctivas con suscripción vencida/suspendida (decisión `00006`), la capa web no debe bloquear innecesariamente esas acciones cuando el tenant sigue activo.
5. **Desfase de roles en [actions/sales.ts](file:///J:/Mis%20proyectos/kora/apps/web/src/app/actions/sales.ts#L23,L174,L213):** `voidDeliveryNoteAction` y `registerDeliveryNoteRefundAction` permiten `cajero` en Next.js mientras la BD exige `['owner', 'admin']`.
6. **`packages/db/test/services.test.mjs` usa cliente mock:** no sustituye las pruebas contra PostgreSQL real en staging.

---

## 6. Plan de validación y pruebas de aceptación en staging

### 6.1 Criterio de paridad estructural (verificación independiente por catálogo PostgreSQL)

> **Principio rector:** La paridad entre producción y staging se demuestra **comparando directamente los catálogos de PostgreSQL por categoría independiente** contra [production-schema-audit.md](file:///J:/Mis%20proyectos/kora/docs/audits/production-schema-audit.md). La generación de tipos TypeScript (`database.types.generated.ts`) es únicamente una **comprobación adicional de contrato de aplicación**, **nunca** la prueba de paridad total (pues no captura RLS, políticas, grants, `pg_default_acl`, triggers, índices, `search_path`, `SECURITY DEFINER`, `security_invoker` ni cuerpos SQL).

**Matriz de verificación obligatoria por categoría:**

| # | Categoría de catálogo PostgreSQL | Consulta / fuente de verificación en staging | Criterio tras `00001` (Baseline) | Criterio tras `00002`–`00008` (Endurecido) |
|---:|---|---|---|---|
| **1** | **Tablas, columnas, defaults, comentarios y restricciones** | `pg_class`, `pg_attribute`, `pg_attrdef`, `pg_constraint`, `col_description` | 21 tablas, 223 columnas con tipos/defaults/nulabilidad exactos, 4 comentarios en `delivery_notes`, 155 restricciones (`21 PK`, `46 FK`, `8 UNIQUE`, `80 CHECK`), incluidos los 7 nombres exactos de FK PostgREST. | Idéntico. |
| **2** | **Índices** | `pg_index`, `pg_constraint`, `pg_get_indexdef` | **73 índices** exactos conciliados: `29` de restricciones (`21 PK` + `8 UNIQUE`) + `44` explícitos (`1` único completo, `7` únicos parciales, `31` regulares completos, `5` regulares parciales). | **75 índices** (73 base + 2 justificados de `00008`: `tenant_subscriptions(billing_option_id)` y `audit_logs(actor_id)`). |
| **3** | **Funciones y procedimientos** | `pg_proc`, `pg_get_functiondef`, `has_function_privilege` | **49 funciones** en `public` (48 `SECURITY DEFINER`, 1 `INVOKER`, 49/49 con `search_path` fijado), cuerpos SQL y firmas exactas; 0 ejecutables por `anon`/`PUBLIC`; 37 ejecutables por `authenticated`. | **49 funciones**; `void_delivery_note` y `register_delivery_note_refund` con validación `tenants.is_active = true`; **36** ejecutables por `authenticated` (`register_customer_payment` revocada en `00005`; `_get_tenant_effective_entitlements` sigue privada). |
| **4** | **Triggers** | `pg_trigger`, `pg_get_triggerdef` en `public` y `auth.users` | **8 triggers** exactos habilitados (`tgenabled = 'O'`): 7 en `public` + `on_auth_user_created` en `auth.users`. | Idéntico. |
| **5** | **Vistas** | `pg_class`, `pg_get_viewdef`, `information_schema.views` | **6 vistas** normales (0 materializadas), todas con `reloptions = ['security_invoker=true']`, definiciones literales y `is_updatable = 'NO'`. | Idéntico. |
| **6** | **RLS y políticas** | `pg_class` (`relrowsecurity`, `relforcerowsecurity`) y `pg_policies` | 21/21 tablas con RLS activo (`force_rls = false`); **22 políticas** literales (`platform_admins` con 0 políticas = deny-all). | 21/21 tablas con RLS activo; **21 políticas** exactas (100 % `TO authenticated`, `profiles_update_own` retirada en `00004`). |
| **7** | **Grants, privilegios efectivos y `pg_default_acl`** | `has_table_privilege`, `has_function_privilege`, `pg_default_acl` (`aclexplode`) | Postura operativa base verificada por rol (`PUBLIC`, `anon`, `authenticated`, `service_role`, `postgres`). | `pg_default_acl` de `postgres` vacío para `PUBLIC`/`anon`/`authenticated`/`service_role`; 0 `xtm`/`Dxtm` residuales; `anon` con 0 privilegios en las 21 tablas y 6 vistas; `service_role` sin `TRUNCATE` suelto; `v_latest_exchange_rates` solo `SELECT` para `authenticated`. |
| **8** | **Extensiones e historial de migraciones** | `pg_extension`, `supabase_migrations.schema_migrations` | `pgcrypto`, `uuid-ossp`, `plpgsql`, `pg_stat_statements`, `supabase_vault` instaladas; `00001` registrada en `schema_migrations`. | `00001`–`00006` (y `00008`) registradas en orden en `schema_migrations`. |

### 6.2 Comprobación adicional de tipos generados (no sustitutiva de 6.1)
- [ ] Generar tipos desde staging (`cnezjenbqwmljvnndjhx`) tras `00001` y comparar contra `supabase/database.types.generated.ts`: **0 diferencias** en tablas, vistas, relaciones y firmas RPC.
- [ ] Re-verificar tipos tras `00002`–`00008`: confirmar que ninguna firma de RPC ni columna esperada cambió (ya que `00005` conserva la definición de `register_customer_payment`, `00006` conserva las firmas y `00007` aplica Opción A en código).

### 6.3 Compuerta de seguridad obligatoria (previa a seeds y tráfico)
- [ ] Ejecutar `get_advisors` (`security` y `performance`) en `supabase-staging`: 0 hallazgos críticos/altos.
- [ ] Pruebas de aislamiento RLS con 2 negocios ficticios: usuario del tenant A no ve filas del tenant B en tablas ni vistas (`security_invoker`); usuario no-admin no puede consultar `plans`, `plan_billing_options`, `platform_audit_logs`, `platform_admins` ni ejecutar RPCs `platform_*`; `anon` es rechazado en todas las tablas, vistas y funciones.
- [ ] Verificar que `register_customer_payment` y `_get_tenant_effective_entitlements` devuelven `permission denied` al ser invocadas como `authenticated`.

### 6.4 Integridad referencial, funciones y triggers (pruebas funcionales end-to-end en staging)
- [ ] **Trigger `auth.users`:** crear usuario ficticio en Auth de staging → confirmar creación automática de fila en `public.profiles`.
- [ ] **Flujo SaaS (`platform_admin`):** `platform_create_plan` → `platform_create_billing_option` → `platform_create_tenant` → verificar creación atómica de `tenants`, `tenant_memberships (owner)`, `tenant_subscriptions (active)`, `tenant_sequences` y `platform_audit_logs`.
- [ ] **Flujo operativo normal:** `register_exchange_rate` (`bcv_usd`, `euro`, `usdt`) → lectura de `v_latest_exchange_rates` → `create_product` → `register_inventory_movement` (`purchase_in`) → `open_cash_register` → `create_delivery_note` → verificar stock, snapshots (`trg_delivery_note_item_snapshots`), correlativo (`next_delivery_note_number`) y sesión asignada (`delivery_notes_assign_cash_session`) → `void_delivery_note` → `register_delivery_note_refund` → `close_cash_register`.
- [ ] **Verificación de decisión `00006`:**
  - Con tenant activo y suscripción suspendida/vencida: `create_delivery_note` y `open_cash_register` fallan con `K0002`, pero **`close_cash_register`, `void_delivery_note` y `register_delivery_note_refund` SÍ están permitidas** (respetando roles, propiedad y estado).
  - Con tenant **inactivo** (`tenants.is_active = false`): `close_cash_register`, `void_delivery_note` y `register_delivery_note_refund` **son rechazadas** en PostgreSQL.
- [ ] **Triggers de precisión decimal:** comprobar que `trg_delivery_note_item_quantity_precision`, `trg_inventory_movement_quantity_precision` y `trg_product_precision_history` rechazan decimales incompatibles con `quantity_decimals`.
- [ ] **Límite de usuarios y módulos:** probar módulo deshabilitado (`K0003`) y límite `max_users` en `add_tenant_member`.

### 6.5 Servicios, tests existentes, lint, check-types y build del monorepo
- [ ] `pnpm --filter @kora/domain test` (`node test/run-tests.mjs`) — 100 % verde.
- [ ] `pnpm --filter @kora/db test` (`node --test test/*.test.mjs` sobre [services.test.mjs](file:///J:/Mis%20proyectos/kora/packages/db/test/services.test.mjs)) — 100 % verde (tras retirar `getTenantEffectiveEntitlements` conforme a `00007` Opción A).
- [ ] `pnpm check-types` (`turbo run check-types` en `@kora/db`, `@kora/domain`, `web`) — 0 errores.
- [ ] `pnpm lint` (`turbo run lint`) — 0 errores.
- [ ] `pnpm build` (`turbo run build`) — compilación exitosa.
- [ ] **Solo tras superar las secciones 6.1–6.5 y autorización explícita:** conectar `apps/web` contra staging (`cnezjenbqwmljvnndjhx`) para pruebas de humo controladas.

---

## 7. Pendientes y operaciones que requieren autorización explícita

### 7.1 Decisiones ya resueltas vs. pendientes abiertos

- **Resueltas:** `00004` (normalizar 15 políticas + retirar `profiles_update_own`), `00005` (conservar definición + revocar `EXECUTE` a `authenticated`), `00006` (permitir cierre/anulación/devolución con suscripción vencida/suspendida exigiendo `tenants.is_active = true`, sin entitlements), `00007` (Opción A: retirar wrapper de `packages/db`, no abrir `_get_tenant_effective_entitlements`), `00008` (solo 2 índices justificados: `tenant_subscriptions(billing_option_id)` y `audit_logs(actor_id)`), criterio de paridad por catálogos independientes y compuerta de aislamiento de staging.
- **Pendientes abiertos antes de ejecutar:**
  1. **Valores ficticios del catálogo de staging:** confirmar `code`, `name`, `max_users`, `price_amount`, `currency_code`, períodos y matriz de las 7 claves de `features` para los planes de prueba de staging (sin inventar valores comerciales).
  2. **Postura de `service_role` en `00003`:** confirmar si `service_role` queda sin privilegios en tablas/vistas de `public` (recomendado hoy, ya que el código no lo utiliza y elimina el `TRUNCATE` residual).

### 7.2 Operaciones que requieren autorización explícita

1. **Commit inicial en Git:** crear el primer commit en `master` (verificando `.gitignore` para `.env*` y secretos) antes de generar migraciones.
2. **Re-enlace seguro de Supabase CLI:** desvincular `supabase/.temp/linked-project.json` de producción (`fbcbdbsmvufgucptdmna`) y enlazarlo exclusivamente a staging (`cnezjenbqwmljvnndjhx`).
3. **Inspección previa de staging (`cnezjenbqwmljvnndjhx`):** verificar en solo lectura que staging está limpio antes de aplicar `00001`.
4. **Generación de archivos SQL** en `supabase/migrations/` (`00001`–`00006` y `00008`) y `supabase/seed.sql` (además de actualizar `supabase/migrations/README.md`).
5. **Aplicación paso a paso en staging (`cnezjenbqwmljvnndjhx`)** respetando las compuertas 6.1, 6.2 y 6.3.
6. **Creación de usuarios ficticios de staging en Supabase Auth** y bootstrap del `platform_admin` ficticio (solo tras pasar la compuerta de seguridad 6.3).
7. **Cambios de código TypeScript** (`00007` Opción A en `packages/db`, alineación `PaymentMethod`/`CurrencyCode`, roles en `actions/sales.ts` y `context.ts`).
8. **Conexión de la aplicación web a staging** (prohibida hasta completar baseline + todas las migraciones de seguridad).
9. **Producción (`fbcbdbsmvufgucptdmna`):** permanece estrictamente en solo lectura; cualquier aplicación futura allí está fuera de este plan.

---

## 8. Recomendación sobre cómo ejecutar la reconstrucción

Ejecutar en **4 etapas secuenciales con compuertas obligatorias**, manteniendo staging aislado de tráfico y credenciales reales hasta superar la Etapa C:

1. **Etapa A — Preparación local segura (sin tocar bases de datos):**
   - Realizar el commit inicial en Git.
   - Re-enlazar la CLI de Supabase a staging (`cnezjenbqwmljvnndjhx`) y cerrar los 2 pendientes de la sección 7.1 (valores ficticios de planes de staging y confirmación de `service_role`).
2. **Etapa B — Baseline fiel (`00001`) + Compuerta de paridad por catálogos:**
   - Generar `00001_baseline_production_schema.sql` estrictamente desde [production-schema-audit.md](file:///J:/Mis%20proyectos/kora/docs/audits/production-schema-audit.md).
   - Aplicarlo sobre staging vacío y ejecutar la matriz completa de verificación por catálogos PostgreSQL (Sección 6.1) + comprobación adicional de tipos (Sección 6.2).
3. **Etapa C — Migraciones de seguridad independientes (`00002`–`00006`) + `00008` + Compuerta de seguridad:**
   - Generar y aplicar una a una: `00002` (`pg_default_acl`), `00003` (grants residuales y `v_latest_exchange_rates`), `00004` (15 políticas a `authenticated` + retiro de `profiles_update_own`), `00005` (revocar `EXECUTE` en `register_customer_payment`), `00006` (añadir `tenants.is_active` en `void_delivery_note` y `register_delivery_note_refund`) y `00008` (2 índices FK justificados).
   - Ejecutar `get_advisors`, auditoría de `pg_default_acl`, `has_table_privilege`, `has_function_privilege` y pruebas de aislamiento RLS (Sección 6.3). **Solo al superar esta compuerta se habilita staging para seeds y pruebas.**
4. **Etapa D — Ajustes de código TS, seeds ficticios y pruebas de aceptación:**
   - Aplicar `00007` Opción A (retiro de `getTenantEffectiveEntitlements` en `packages/db`) y corregir el contrato `PaymentMethod`/`CurrencyCode`, `actions/sales.ts` y `context.ts`.
   - Crear usuarios ficticios de staging, ejecutar seeds aprobados y correr las pruebas end-to-end (Sección 6.4) y la suite completa `test` / `check-types` / `lint` / `build` (Sección 6.5).
