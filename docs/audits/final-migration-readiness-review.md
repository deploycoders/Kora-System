# Kora POS — Fase 3.4: Verificación final previa a la generación de migraciones (`00002`–`00008`)

**Fecha:** 2026-11-30  
**Plan auditado:** [security-remediation-plan.md](file:///J:/Mis%20proyectos/kora/docs/audits/security-remediation-plan.md)  
**Fuentes analizadas:** [00001_baseline_production_schema.sql](file:///J:/Mis%20proyectos/kora/supabase/migrations/00001_baseline_production_schema.sql), [production-schema-audit.md](file:///J:/Mis%20proyectos/kora/docs/audits/production-schema-audit.md), [security-findings-review.md](file:///J:/Mis%20proyectos/kora/docs/audits/security-findings-review.md), [staging-reconstruction-plan.md](file:///J:/Mis%20proyectos/kora/docs/audits/staging-reconstruction-plan.md), [baseline-adversarial-review.md](file:///J:/Mis%20proyectos/kora/docs/audits/baseline-adversarial-review.md), inspección estática completa del repositorio y documentación/código fuente oficial de PostgreSQL 17.

**Restricciones respetadas:** no se modificó ningún archivo existente, no se crearon archivos SQL de migración (`00002`–`00008`), no se ejecutó SQL remoto, no se modificó producción ni staging, no se realizaron operaciones Git de escritura y no se expuso ningún secreto, token ni credencial.

---

## 1. Resultados de las 4 auditorías técnicas

### Auditoría 1 — Grafo completo de bloqueos de ADV-02

Se inspeccionaron todas las funciones y triggers de [00001_baseline_production_schema.sql](file:///J:/Mis%20proyectos/kora/supabase/migrations/00001_baseline_production_schema.sql) que leen, bloquean o escriben directa o indirectamente sobre `delivery_notes`, `delivery_note_items`, `payments`, `delivery_note_refunds`, `products`, `inventory_movements`, `cash_register_sessions` y `tenants`.

#### 1.1 Referencia de conflictos de bloqueos de fila en PostgreSQL 17

Según la tabla oficial de conflictos de bloqueos a nivel de fila de PostgreSQL 17 (*Explicit Locking*, Tabla 13.3 — `postgresql.org/docs/17/explicit-locking.html`):

| Modo adquirido \ Solicitado | `FOR KEY SHARE` *(FK implícita)* | `FOR SHARE` | `FOR NO KEY UPDATE` *(UPDATE no-clave)* | `FOR UPDATE` |
|---|:---:|:---:|:---:|:---:|
| **`FOR KEY SHARE`** | Compatible | Compatible | **Compatible** | **CONFLICTO** |
| **`FOR SHARE`** | Compatible | Compatible | **CONFLICTO** | **CONFLICTO** |
| **`FOR NO KEY UPDATE`** | **Compatible** | **CONFLICTO** | **CONFLICTO** | **CONFLICTO** |
| **`FOR UPDATE`** | **CONFLICTO** | **CONFLICTO** | **CONFLICTO** | **CONFLICTO** |

> **Implicación clave:** Todo `INSERT` en `inventory_movements`, `delivery_notes`, `delivery_note_items`, `payments`, `delivery_note_refunds`, `cash_closures` o `audit_logs` adquiere automáticamente un bloqueo implícito **`FOR KEY SHARE`** sobre la fila referenciada de `public.tenants` (por sus llaves foráneas `tenant_id → tenants(id)`). Ese `FOR KEY SHARE` **entra en conflicto con `FOR UPDATE`**, pero es **compatible con `FOR NO KEY UPDATE` y `FOR SHARE`**.

#### 1.2 Mapa completo de adquisición de bloqueos en `00001_baseline_production_schema.sql`

| Función / Trigger (`00001`) | Secuencia exacta de adquisición de bloqueos (explícitos, triggers y FKs implícitas) | Orden determinista de filas |
|---|---|---|
| **`create_delivery_note`** ([L1829–L2330](file:///J:/Mis%20proyectos/kora/supabase/migrations/00001_baseline_production_schema.sql#L1829-L2330)) | 1. `assert_tenant_feature_access`: `SELECT` MVCC sin lock en `tenants`/`tenant_subscriptions`.<br>2. Loop 1 sobre `p_items` ([L1935–L1965](file:///J:/Mis%20proyectos/kora/supabase/migrations/00001_baseline_production_schema.sql#L1935-L1965)): **`products` (`FOR UPDATE`)**.<br>3. `next_delivery_note_number` ([L923–L941](file:///J:/Mis%20proyectos/kora/supabase/migrations/00001_baseline_production_schema.sql#L923-L941)): `tenant_sequences` (`INSERT ... ON CONFLICT DO UPDATE` + FK `FOR KEY SHARE` en `tenants`).<br>4. `INSERT delivery_notes` → trigger `delivery_notes_assign_cash_session` / `assign_delivery_note_session()` ([L975–L1012](file:///J:/Mis%20proyectos/kora/supabase/migrations/00001_baseline_production_schema.sql#L975-L1012)): **`tenants` (`FOR UPDATE`)** + `SELECT` sin lock en `cash_register_sessions` + FKs `FOR KEY SHARE` (`tenants`, `customers`, `cash_register_sessions`, `profiles`).<br>5. Loop 2 sobre `p_items` ([L2167–L2245](file:///J:/Mis%20proyectos/kora/supabase/migrations/00001_baseline_production_schema.sql#L2167-L2245)): `products` (`FOR UPDATE`, ya retenido), `INSERT delivery_note_items` (triggers `enforce_delivery_note_item_quantity_precision` [L1079–L1108](file:///J:/Mis%20proyectos/kora/supabase/migrations/00001_baseline_production_schema.sql#L1079-L1108) y `set_delivery_note_item_snapshots` [L1186–L1213](file:///J:/Mis%20proyectos/kora/supabase/migrations/00001_baseline_production_schema.sql#L1186-L1213): `products FOR SHARE`), `UPDATE products`, `INSERT inventory_movements` (trigger `enforce_inventory_movement_quantity_precision` [L1110–L1141](file:///J:/Mis%20proyectos/kora/supabase/migrations/00001_baseline_production_schema.sql#L1110-L1141): `products FOR SHARE` + FK `FOR KEY SHARE` en `tenants`/`products`/`profiles`).<br>6. Loop `p_payments`: `INSERT payments` (trigger `payments_assign_cash_session` / `assign_open_cash_session()` [L1023–L1043](file:///J:/Mis%20proyectos/kora/supabase/migrations/00001_baseline_production_schema.sql#L1023-L1043): `SELECT` sin lock en `delivery_notes` + FKs `FOR KEY SHARE` en `tenants`/`delivery_notes`/`cash_register_sessions`).<br>7. `INSERT audit_logs` (FK `FOR KEY SHARE` en `tenants`/`profiles`). | **NO** en `products`: itera `jsonb_array_elements(p_items)` **sin `ORDER BY product_id`**. |
| **`void_delivery_note`** ([L5477–L5623](file:///J:/Mis%20proyectos/kora/supabase/migrations/00001_baseline_production_schema.sql#L5477-L5623)) *(actual)* | 1. **`delivery_notes` (`FOR UPDATE`)** ([L5500–L5504](file:///J:/Mis%20proyectos/kora/supabase/migrations/00001_baseline_production_schema.sql#L5500-L5504)).<br>2. Loop sobre `delivery_note_items` ([L5523–L5575](file:///J:/Mis%20proyectos/kora/supabase/migrations/00001_baseline_production_schema.sql#L5523-L5575)): **`products` (`FOR UPDATE`)** → `UPDATE products` → `INSERT inventory_movements` (trigger `enforce_inventory_movement_quantity_precision`: `products FOR SHARE` + **FK implícita `FOR KEY SHARE` en `tenants`**).<br>3. `UPDATE payments` (`FOR NO KEY UPDATE`; ningún trigger se dispara en `UPDATE`).<br>4. `UPDATE delivery_notes` (ya retenido `FOR UPDATE`).<br>5. `INSERT audit_logs` (FK `FOR KEY SHARE` en `tenants`/`profiles`). | **NO** en `products`: itera `delivery_note_items` **sin `ORDER BY product_id`**. |
| **`register_delivery_note_refund`** ([L4082–L4247](file:///J:/Mis%20proyectos/kora/supabase/migrations/00001_baseline_production_schema.sql#L4082-L4247)) *(actual)* | 1. **`delivery_notes` (`FOR UPDATE`)** ([L4140–L4150](file:///J:/Mis%20proyectos/kora/supabase/migrations/00001_baseline_production_schema.sql#L4140-L4150)).<br>2. `SELECT` MVCC sin lock en `delivery_note_refunds`.<br>3. `INSERT delivery_note_refunds` → trigger `refunds_assign_cash_session` / `assign_open_cash_session()` ([L1047–L1073](file:///J:/Mis%20proyectos/kora/supabase/migrations/00001_baseline_production_schema.sql#L1047-L1073)): **`tenants` (`FOR UPDATE`)** + `SELECT` sin lock en `cash_register_sessions` + FKs `FOR KEY SHARE` (`tenants`, `delivery_notes`, `cash_register_sessions`, `profiles`).<br>4. `INSERT audit_logs` (FK `FOR KEY SHARE` en `tenants`/`profiles`). | Fila única (`delivery_notes`, `tenants`). |
| **`close_cash_register`** ([L1366–L1764](file:///J:/Mis%20proyectos/kora/supabase/migrations/00001_baseline_production_schema.sql#L1366-L1764)) | 1. **`tenants` (`FOR UPDATE`)** ([L1465–L1469](file:///J:/Mis%20proyectos/kora/supabase/migrations/00001_baseline_production_schema.sql#L1465-L1469)).<br>2. **`cash_register_sessions` (`FOR UPDATE`)** ([L1476–L1481](file:///J:/Mis%20proyectos/kora/supabase/migrations/00001_baseline_production_schema.sql#L1476-L1481)).<br>3. `SELECT` MVCC sin lock sobre `payments`, `delivery_notes`, `delivery_note_refunds`.<br>4. `INSERT cash_closures` + `UPDATE cash_register_sessions` + `INSERT audit_logs`. | Fila única (`tenants` → `cash_register_sessions`). |
| **`open_cash_register`** ([L2680–L2771](file:///J:/Mis%20proyectos/kora/supabase/migrations/00001_baseline_production_schema.sql#L2680-L2771)) | 1. **`tenants` (`FOR UPDATE`)** → 2. `INSERT cash_register_sessions` → 3. `INSERT audit_logs`. | Fila única. |
| **`register_inventory_movement`** ([L4334–L4494](file:///J:/Mis%20proyectos/kora/supabase/migrations/00001_baseline_production_schema.sql#L4334-L4494)), **`update_product`** ([L5055–L5170](file:///J:/Mis%20proyectos/kora/supabase/migrations/00001_baseline_production_schema.sql#L5055-L5170)), **`set_product_active`** ([L4565–L4638](file:///J:/Mis%20proyectos/kora/supabase/migrations/00001_baseline_production_schema.sql#L4565-L4638)) | 1. `assert_tenant_feature_access` (`SELECT` sin lock).<br>2. **`products` (`FOR UPDATE`)** → `UPDATE products` (en `update_product`, el trigger `trg_product_precision_history` [L1143–L1184](file:///J:/Mis%20proyectos/kora/supabase/migrations/00001_baseline_production_schema.sql#L1143-L1184) hace `EXISTS` sin lock en `delivery_note_items` e `inventory_movements`).<br>3. `INSERT inventory_movements` / `audit_logs` (**FK implícita `FOR KEY SHARE` en `tenants`**). | Fila única de `products`. |
| **`add_tenant_member`**, **`set_tenant_member_active`**, **`update_tenant_member_role`**, **`transfer_tenant_ownership`**, **`update_tenant_settings`**, **`platform_*_subscription*`** | 1. **`tenants` (`FOR UPDATE`)** → 2. operaciones sobre `tenant_memberships` / `tenant_subscriptions` / `tenants` / `audit_logs`. Ninguna bloquea `products`, `delivery_notes` ni `cash_register_sessions`. | Fila única de `tenants`. |
| **`register_customer_payment`** ([L3999–L4080](file:///J:/Mis%20proyectos/kora/supabase/migrations/00001_baseline_production_schema.sql#L3999-L4080)) *(se revoca en `00005`)* | 1. `customers` (`FOR UPDATE`) → 2. `INSERT payments` (`payment_kind = 'customer_credit_payment'`, el trigger `assign_open_cash_session` retorna de inmediato sin lock; FK `FOR KEY SHARE` en `tenants`/`customers`) → 3. `INSERT audit_logs`. | Fila única. |

#### 1.3 Hallazgo crítico: la propuesta de `00006` en Fase 3.3 introduciría nuevos ciclos de deadlock

La premisa de [security-remediation-plan.md](file:///J:/Mis%20proyectos/kora/docs/audits/security-remediation-plan.md#L36) (*"`close_cash_register`, `assign_delivery_note_session` y `assign_open_cash_session` bloquean primero `public.tenants` y después `delivery_notes`"*) **es incompleta y peligrosa** al aplicarla a `void_delivery_note` y `register_delivery_note_refund`:

1. **Ciclo A (NUEVO — introducido por la propuesta de `void_delivery_note` en Fase 3.3):**
   - **Propuesta anterior de `00006`:** `void_delivery_note` bloquea **`tenants` (`FOR SHARE`)** → `delivery_notes` (`FOR UPDATE`) → **`products` (`FOR UPDATE`)**.
   - **Comportamiento real de `create_delivery_note`:** bloquea **`products` (`FOR UPDATE`)** ([L1959](file:///J:/Mis%20proyectos/kora/supabase/migrations/00001_baseline_production_schema.sql#L1959)) → después dispara `assign_delivery_note_session()`, que bloquea **`tenants` (`FOR UPDATE`)** ([L986](file:///J:/Mis%20proyectos/kora/supabase/migrations/00001_baseline_production_schema.sql#L986)).
   - **Interbloqueo demostrado:** `T1` (`void_delivery_note`) retiene `tenants(X)` en `FOR SHARE` y solicita `products(P1)` en `FOR UPDATE`; simultáneamente `T2` (`create_delivery_note`) retiene `products(P1)` en `FOR UPDATE` y solicita `tenants(X)` en `FOR UPDATE` (conflicto directo `FOR SHARE` vs `FOR UPDATE`). **DEADLOCK nuevo (`tenants(X) ↔ products(P1)`).**
2. **Ciclo B (NUEVO si `register_delivery_note_refund` bloquea `tenants FOR UPDATE` antes que `delivery_notes`, mientras `void_delivery_note` mantiene `delivery_notes` antes que `tenants`):**
   - `T1` (`void_delivery_note`) retiene `delivery_notes(D1)` en `FOR UPDATE` y posteriormente, al insertar en `inventory_movements`/`audit_logs`, solicita **FK `FOR KEY SHARE`** sobre `tenants(X)`.
   - `T2` (`register_delivery_note_refund` con `tenants FOR UPDATE` al inicio) retiene `tenants(X)` en `FOR UPDATE` y solicita `delivery_notes(D1)` en `FOR UPDATE`.
   - Como **`FOR KEY SHARE` entra en conflicto con `FOR UPDATE`**, se produce **DEADLOCK nuevo (`delivery_notes(D1) ↔ tenants(X)`)**.
3. **Ciclo C (si se intentara usar `tenants FOR UPDATE` al inicio de `void_delivery_note`):**
   - `T1` (`void_delivery_note`) retiene `tenants(X)` en `FOR UPDATE` y solicita `products(P1)` en `FOR UPDATE`, mientras `T2` (`register_inventory_movement`, `update_product` o `set_product_active`) retiene `products(P1)` en `FOR UPDATE` y solicita FK `FOR KEY SHARE` sobre `tenants(X)` al insertar `inventory_movements`/`audit_logs`. **DEADLOCK nuevo (`tenants(X) ↔ products(P1)`).**
4. **Ciclo D (PREEXISTENTE en `00001`, NO resuelto si no se ordenan los productos):**
   - Tanto `create_delivery_note` ([L1935–L1965](file:///J:/Mis%20proyectos/kora/supabase/migrations/00001_baseline_production_schema.sql#L1935-L1965)) como `void_delivery_note` ([L5523–L5534](file:///J:/Mis%20proyectos/kora/supabase/migrations/00001_baseline_production_schema.sql#L5523-L5534)) adquieren `FOR UPDATE` sobre múltiples filas de `products` **sin `ORDER BY product_id`**. Dos ventas concurrentes (o una venta y una anulación concurrentes) que incluyan `(P1, P2)` en orden inverso pueden interbloquearse (`products(P1) ↔ products(P2)`).
5. **Aclaración sobre `close_cash_register` vs `register_delivery_note_refund` en `00001`:**
   - En el baseline actual, `close_cash_register` (`tenants FOR UPDATE → cash_register_sessions FOR UPDATE`, solo `SELECT` sin lock sobre `delivery_notes`/`payments`/`delivery_note_refunds`) y `register_delivery_note_refund` (`delivery_notes FOR UPDATE → tenants FOR UPDATE → FK FOR KEY SHARE en cash_register_sessions`) **NO forman ciclo**, porque `close_cash_register` nunca bloquea `delivery_notes` y `register_delivery_note_refund` solo toca `cash_register_sessions` *después* de poseer `tenants FOR UPDATE`. Por tanto, mover `tenants FOR UPDATE` antes de `delivery_notes` en `register_delivery_note_refund` no resolvía ningún deadlock real con `close_cash_register`, y en cambio arriesgaba crear el Ciclo B con `void_delivery_note`.

#### 1.4 Diseño seguro para `00006` (respetando el DAG real de bloqueos)

El grafo real de bloqueos a nivel de tabla de Kora POS hoy sigue una jerarquía acíclica (DAG):

`delivery_notes` → `products` → `tenant_sequences` → `tenants` → `{cash_register_sessions, tenant_memberships, tenant_subscriptions}`

Existen dos opciones técnicamente válidas para corregir [security-remediation-plan.md](file:///J:/Mis%20proyectos/kora/docs/audits/security-remediation-plan.md#L29-L53):

- **Opción 1 (Recomendada para `00006` — respeta el DAG existente sin modificar `create_delivery_note`):**
  1. **`void_delivery_note`:**
     - Mantener `SELECT * INTO v_note FROM public.delivery_notes WHERE id = p_delivery_note_id FOR UPDATE;` primero.
     - Validar inmediatamente `has_tenant_role(...)` y fallo rápido con lectura MVCC sin lock `IF NOT EXISTS (SELECT 1 FROM public.tenants t WHERE t.id = v_note.tenant_id AND t.is_active = true) THEN RAISE EXCEPTION 'El negocio no existe o está inactivo'; END IF;`.
     - Añadir **`ORDER BY product_id`** en el `FOR v_item IN SELECT ... FROM public.delivery_note_items ...` antes de bloquear cada fila de `products FOR UPDATE` (elimina el riesgo intra-tabla `void ↔ void`).
     - Para serializar estrictamente contra una desactivación concurrente del tenant (`UPDATE tenants SET is_active = false`), ejecutar `PERFORM 1 FROM public.tenants WHERE id = v_note.tenant_id AND is_active = true FOR SHARE; IF NOT FOUND THEN RAISE EXCEPTION 'El negocio no existe o está inactivo'; END IF;` **después** de haber adquirido los bloqueos de `delivery_notes` y `products` (es decir, en orden `delivery_notes → products → tenants`, idéntico a `create_delivery_note`, `register_delivery_note_refund` y `register_inventory_movement`, sin introducir ningún ciclo a nivel de tabla).
  2. **`register_delivery_note_refund`:**
     - Añadir tras validar parámetros una comprobación temprana sin lock (`IF NOT EXISTS (SELECT 1 FROM public.tenants t WHERE t.id = p_tenant_id AND t.is_active = true) THEN RAISE EXCEPTION 'El negocio no existe o está inactivo'; END IF;`) para rechazo explícito temprano.
     - **Mantener** `SELECT ... FROM public.delivery_notes ... FOR UPDATE` **antes** del bloqueo `tenants FOR UPDATE` (que ya ejecuta el trigger `assign_open_cash_session`), preservando la dirección `delivery_notes → tenants → cash_register_sessions`.
  3. **Limitación honesta (no se declara el sistema libre de deadlocks):** Con la Opción 1 no se introduce ningún ciclo nuevo a nivel de tabla y se elimina `void ↔ void`, pero **persiste el riesgo preexistente intra-tabla `products(P1) ↔ products(P2)` en `create_delivery_note`** ([L1935–L1965](file:///J:/Mis%20proyectos/kora/supabase/migrations/00001_baseline_production_schema.sql#L1935-L1965)) mientras no se añada `ORDER BY (elem ->> 'product_id')::uuid` a esa función en una migración posterior (o ampliando alcance).

- **Opción 2 (Alternativa de mayor alcance — estandarizar globalmente `tenants` primero):**
  - Solo sería segura si se modificara **también** `create_delivery_note` (bloqueando `tenants` antes del loop de `products` y añadiendo `ORDER BY (elem ->> 'product_id')::uuid`) **y** se cambiara el bloqueo sobre `tenants` a `FOR NO KEY UPDATE` (en lugar de `FOR UPDATE`) para evitar conflictos con las FKs `FOR KEY SHARE` de `register_inventory_movement`, `update_product` y `set_product_active`. Excede el alcance actual de `00006`.

---

### Auditoría 2 — Diseño exacto de `00002_harden_default_privileges`

#### 2.1 Estado verificado de `pg_default_acl` y herencia de roles en producción

Según [production-schema-audit.md](file:///J:/Mis%20proyectos/kora/docs/audits/production-schema-audit.md#L1016-L1037):

- **Entradas `pg_default_acl` para `defaclrole = postgres` en `IN SCHEMA public`:**
  - `objtype = 'r'` (Tablas/Vistas): `postgres=arwdDxtm/postgres; anon=Dxtm/postgres; authenticated=arwdDxtm/postgres; service_role=Dxtm/postgres`
  - `objtype = 'S'` (Secuencias): `postgres=rwU/postgres; authenticated=rU/postgres`
  - `objtype = 'f'` (Funciones): `postgres=X/postgres; authenticated=X/postgres`
- **Entradas `pg_default_acl` globales (`defaclnamespace = 0`) para `postgres`:** ninguna en producción (por lo que aplican los **defaults incorporados de PostgreSQL**).
- **Entradas `pg_default_acl` para `defaclrole = supabase_admin` en `IN SCHEMA public`:** otorgan `ALL` en `r`, `S` y `f` a `postgres`, `anon`, `authenticated` y `service_role`.
- **Herencia de roles (`pg_roles` / `pg_auth_members`):** `anon`, `authenticated` y `service_role` no heredan unos de otros ni de `postgres`, pero **todos los roles heredan implícitamente de `PUBLIC`**. Además, `postgres` en Supabase gestionado es **no-superuser** (`rolsuper = false`).

#### 2.2 Hallazgo crítico de PostgreSQL 17: los defaults por esquema son ADITIVOS respecto a los globales

De acuerdo con la documentación oficial de PostgreSQL 17 (`postgresql.org/docs/17/sql-alterdefaultprivileges.html` y `postgresql.org/docs/17/ddl-priv.html`):

1. **Defaults incorporados de PostgreSQL (`acldefault()`):**
   - **Tablas y vistas (`r`):** `PUBLIC` recibe **ningún privilegio** por defecto (solo el propietario recibe `arwdDxtm`).
   - **Secuencias (`S`):** `PUBLIC` recibe **ningún privilegio** por defecto (solo el propietario recibe `rwU`).
   - **Funciones y procedimientos (`f` / `ROUTINES`):** **`PUBLIC` recibe `EXECUTE` (`=X`) por defecto** en cualquier función nueva creada en cualquier esquema.
2. **Semántica aditiva de `IN SCHEMA public`:**
   - Las reglas de `ALTER DEFAULT PRIVILEGES IN SCHEMA public` **se suman** a las reglas globales (sin `IN SCHEMA`) — o a los defaults incorporados si no existe entrada global.
   - **Consecuencia crítica:** Ejecutar **únicamente** `ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM PUBLIC, anon, authenticated, service_role;` **NO revoca el `EXECUTE` global incorporado para `PUBLIC`**. Cualquier función nueva creada por `postgres` en `public` seguiría naciendo con `PUBLIC=X` (ejecutable por `anon`, `authenticated` y `service_role` vía herencia de `PUBLIC`)!
   - **Corrección obligatoria para `00002`:** Es imprescindible incluir la sentencia **global** (sin `IN SCHEMA`):
     `ALTER DEFAULT PRIVILEGES FOR ROLE postgres REVOKE ALL ON FUNCTIONS FROM PUBLIC, anon, authenticated, service_role;`
     (en PostgreSQL 11+, `ON FUNCTIONS` es sinónimo de `ON ROUTINES` y cubre tanto `FUNCTION` como `PROCEDURE`).
3. **Limitación documentada sobre `supabase_admin`:**
   - Como `postgres` no es superusuario ni miembro de `supabase_admin`, ejecutar `ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin ...` fallaría con `permission denied`.
   - Esto **no afecta** a los objetos creados por las migraciones de Kora (que se ejecutan como `postgres`), pero sí significa que cualquier objeto creado manualmente por `supabase_admin` (extensiones/herramientas internas) seguiría heredando las reglas de `supabase_admin`.

*(Las sentencias SQL exactas recomendadas para `00002` y la matriz completa de privilegios esperados se detallan en la **Sección 4**.)*

---

### Auditoría 3 — Postura definitiva de `service_role`

#### 3.1 Privilegios reales actuales en producción (`00001`)

Verificado en [production-schema-audit.md](file:///J:/Mis%20proyectos/kora/docs/audits/production-schema-audit.md) y [security-findings-review.md](file:///J:/Mis%20proyectos/kora/docs/audits/security-findings-review.md):

| Tipo de objeto en `public` | Cantidad | Privilegios efectivos de `service_role` hoy en producción | ¿Tiene CRUD (`SELECT`/`INSERT`/`UPDATE`/`DELETE`)? | ¿Tiene `EXECUTE`? |
|---|---:|---|:---:|:---:|
| Tablas | 21 | `TRUNCATE, REFERENCES, TRIGGER, MAINTAIN` (`Dxtm`) | **NO (`false` en las 21)** | N/A |
| Vistas | 6 | `TRUNCATE, REFERENCES, TRIGGER, MAINTAIN` (`Dxtm`) | **NO (`false` en las 6)** | N/A |
| Funciones | 49 | **Ninguno** (`NONE`) | N/A | **NO (`false` en las 49)** |

#### 3.2 Uso real verificado en el repositorio

Se inspeccionó el repositorio completo buscando `service_role`, `SUPABASE_SERVICE_ROLE_KEY`, `createAdminClient`, `supabase.functions`, `supabase/functions/`, `pg_cron`, webhooks, scripts y `.github/`:

- **Código de aplicación (`apps/web`, `packages/db`, `packages/domain`, `packages/ui`):** **0 referencias**. El cliente servidor ([packages/db/src/client/server.ts](file:///J:/Mis%20proyectos/kora/packages/db/src/client/server.ts)) utiliza únicamente la clave pública (`NEXT_PUBLIC_SUPABASE_ANON_KEY`) con sesión de usuario (`authenticated`).
- **Edge Functions / automatizaciones / CI en el repositorio:** no existe `supabase/functions/`, no existe `.github/`, no existen scripts de administración ni tareas `pg_cron` registradas en el repositorio ni en producción.
- **Única mención en código versionado:** un comentario explicativo en [supabase/config.toml](file:///J:/Mis%20proyectos/kora/supabase/config.toml#L24). *(Los archivos locales `.env` / `apps/web/.env.local`, ignorados por Git, declaran el nombre de variable `SUPABASE_SERVICE_ROLE_KEY`, pero no es consumida por ningún archivo del monorepo.)*

#### 3.3 Interacción real entre `BYPASSRLS` y los `GRANT` SQL en PostgreSQL

En PostgreSQL 17, `service_role` posee `rolbypassrls = true`. Sin embargo, **`BYPASSRLS` NO omite la comprobación de privilegios SQL (`GRANT`)**:

1. PostgreSQL comprueba primero los privilegios SQL sobre la tabla/vista/función (`SELECT`, `INSERT`, `UPDATE`, `DELETE`, `EXECUTE`). Si no existen, falla inmediatamente con `ERROR: permission denied for table/function ...`, incluso teniendo `BYPASSRLS`.
2. Solo si existen `GRANT` SQL, `BYPASSRLS` omite las políticas RLS.
3. En contraste, **`TRUNCATE` nunca está sujeto a RLS**, por lo que dejar el bit residual `D` (`TRUNCATE`) en `service_role` permite hoy vaciar cualquiera de las 21 tablas de `public` sin siquiera tener `SELECT` ni `DELETE`.

#### 3.4 Comparación de opciones y qué no puede verificarse desde el repositorio

- **Hallazgo de equivalencia:** Dado que en producción `service_role` **ya tiene 0 privilegios DML (`SELECT`/`INSERT`/`UPDATE`/`DELETE`) y 0 `EXECUTE` sobre `public`**, su único acceso actual son los bits residuales `Dxtm`. Por tanto, sobre los objetos auditados de `public`, **la Opción A (eliminar `xtm`/`Dxtm` residuales) y la Opción B (revocar todos los privilegios sobre los objetos auditados de `public`) producen exactamente el mismo estado efectivo: 0 privilegios para `service_role` en las 21 tablas, 6 vistas y 49 funciones de `public`.**
- **Opción C (conceder privilegios explícitos a `service_role`):** solo tendría sentido si existiera un caso de uso administrativo real en backend/Edge Functions; otorgarlos preventivamente sin consumidor incrementaría innecesariamente la superficie de exposición de la `service_role key` (ya que al combinar `GRANT` + `BYPASSRLS` cualquier filtración de la clave daría lectura/escritura multi-tenant irrestricta).
- **Qué NO puede verificarse desde el repositorio (limitación explícita):**
  - Scripts externos no versionados en este repositorio (Postman, cron en servidores externos, Zapier/n8n, utilidades locales del desarrollador) o webhooks/Edge Functions desplegadas manualmente en el Dashboard de Supabase que pudieran autenticarse con `SUPABASE_SERVICE_ROLE_KEY`.
  - No obstante, **incluso si existiera un cliente externo usando `service_role` contra `public` hoy en producción, cualquier `SELECT`/`INSERT`/`UPDATE`/`DELETE`/RPC ya fallaría con `permission denied`** (salvo un eventual `TRUNCATE` o consultas sobre esquemas ajenos a `public` como `auth`/`storage`, que `00003` no toca).

*(La decisión recomendada se resume en la **Sección 5**.)*

---

### Auditoría 4 — Compatibilidad PostgreSQL 17 de ADV-03 y ADV-04

#### 4.1 ADV-03 — `CREATE EXTENSION IF NOT EXISTS` en PostgreSQL 17

- **Documentación oficial de PostgreSQL 17** (`postgresql.org/docs/17/sql-createextension.html`):
  > *"`IF NOT EXISTS`: Do not throw an error if an extension with the same name already exists. A notice is issued in this case. Note that there is no guarantee that the existing extension is anything like the one that would have been created from the currently-available script file."*
- **Comportamiento en código fuente de PostgreSQL 17 (`src/backend/commands/extension.c`, función `CreateExtension()`):**
  1. Al entrar en `CreateExtension()`, PostgreSQL ejecuta `get_extension_oid(stmt->extname, true)`.
  2. Si la extensión ya existe (`OidIsValid(extOid)`) y `stmt->if_not_exists` es verdadero, emite `ereport(NOTICE, errmsg("extension \"%s\" already exists, skipping", stmt->extname))` y **retorna `InvalidObjectAddress` inmediatamente**, **antes** de leer el archivo `.control`, validar permisos de superusuario o comprobar la existencia/permisos del esquema indicado en `WITH SCHEMA`.
- **Veredicto sobre líneas 36–40 de [00001_baseline_production_schema.sql](file:///J:/Mis%20proyectos/kora/supabase/migrations/00001_baseline_production_schema.sql#L36-L40) en staging PG 17.12:**
  - **Si las 5 extensiones (`plpgsql`, `pgcrypto`, `uuid-ossp`, `pg_stat_statements`, `supabase_vault`) ya están instaladas en staging:** las 5 sentencias son **no-ops seguros con `NOTICE` benigno**, incluso ejecutadas bajo el rol no-superuser `postgres`.
  - **Riesgo residual único:** si `supabase_vault` (o su esquema `vault`) **no** estuviera preinstalada en staging, la línea 40 fallaría al no entrar en el retorno temprano. Por ello sigue siendo obligatoria la comprobación previa con `list_extensions` (solo lectura) en `supabase-staging`.

#### 4.2 ADV-04 — `GRANT TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON TABLE public.<vista>` en PostgreSQL 17

- **Código fuente y documentación oficial de PostgreSQL 17:**
  - En `src/include/utils/acl.h` de PostgreSQL 17, `ACL_ALL_RIGHTS_RELATION` comprende los 8 bits `(ACL_INSERT | ACL_SELECT | ACL_UPDATE | ACL_DELETE | ACL_TRUNCATE | ACL_REFERENCES | ACL_TRIGGER | ACL_MAINTAIN)` (`arwdDxtm`), siendo `ACL_MAINTAIN_CHR = 'm'`.
  - En `postgresql.org/docs/17/sql-grant.html` y `postgresql.org/docs/17/ddl-priv.html`, `GRANT ... ON [ TABLE ] table_name` opera sobre el catálogo `pg_class.relacl` tanto para tablas (`relkind = 'r'`) como para vistas regulares (`relkind = 'v'`), lo que explica por qué el propio catálogo `pg_class.relacl` de producción (PostgreSQL 17.12) contiene hoy `service_role=Dxtm/postgres` y `anon=xtm/postgres` sobre las 6 vistas.
- **Diferencia exacta entre PostgreSQL 16 y PostgreSQL 17:**
  - El privilegio **`MAINTAIN` (`m`) fue introducido en PostgreSQL 17** (para delegar `VACUUM`, `ANALYZE`, `REINDEX`, `CLUSTER`, `LOCK TABLE` y `REFRESH MATERIALIZED VIEW`). En **PostgreSQL ≤ 16**, cualquier sentencia con la palabra clave `MAINTAIN` produce **error de sintaxis**.
  - Sobre una vista regular (`relkind = 'v'`), ninguno de los privilegios `TRUNCATE`, `REFERENCES` ni `MAINTAIN` tiene efecto operativo útil (`TRIGGER` solo aplicaría a triggers `INSTEAD OF` sobre vistas, que Kora no usa).
- **Veredicto sobre líneas 6063–6081 de [00001_baseline_production_schema.sql](file:///J:/Mis%20proyectos/kora/supabase/migrations/00001_baseline_production_schema.sql#L6063-L6081) en staging PG 17.12:**
  - **Ejecutables sin error en PostgreSQL 17.12** (y reproducen exactamente las ACLs de producción para la verificación de paridad de `00001`).
  - Se eliminan por completo en `00003_cleanup_residual_grants_and_rates_view.sql` (quedando únicamente `GRANT SELECT TO authenticated` en las 6 vistas).
  - **Incompatibilidad conocida:** `00001` no sería ejecutable en PostgreSQL ≤ 16 mientras conserve `MAINTAIN`.

---

## 2. Hallazgos confirmados y limitaciones explícitas

### Hallazgos confirmados
1. **Error de diseño de bloqueos en `00006` (CRÍTICO para concurrencia):** La propuesta de Fase 3.3 en [security-remediation-plan.md](file:///J:/Mis%20proyectos/kora/docs/audits/security-remediation-plan.md#L36-L49) introduciría nuevos ciclos de deadlock (`tenants ↔ products` contra `create_delivery_note`, y riesgo `delivery_notes ↔ tenants` por conflicto `FOR UPDATE` vs FK `FOR KEY SHARE`). Debe corregirse antes de generar `00006`.
2. **Omisión crítica en `00002` (SEGURIDAD):** Revocar `ON FUNCTIONS` únicamente con `IN SCHEMA public` **no elimina** el permiso global incorporado `PUBLIC=X` de PostgreSQL; `00002` debe incluir la revocación global sin `IN SCHEMA`.
3. **Postura limpia de `service_role`:** El repositorio tiene **0 usos** de `service_role` y producción ya tiene **0 permisos CRUD/EXECUTE** en `public` para `service_role` (solo `Dxtm` residuales).
4. **Compatibilidad PG 17.12 confirmada por especificación oficial:** Tanto `CREATE EXTENSION IF NOT EXISTS` (ADV-03, condicionado a preexistencia de extensiones en staging) como `GRANT TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON TABLE public.<vista>` (ADV-04) son válidos en PostgreSQL 17.12.

### Limitaciones explícitas
1. **Sin ejecución local en motor PostgreSQL 17:** En esta estación no hay `psql` ni `docker`, y por restricción de fase no se ejecutó SQL remoto; las pruebas reales de ejecución DDL (`00001`–`00008`), triggers sobre `auth.users` y verificación de `pg_default_acl` solo podrán confirmarse al aplicarlas en staging.
2. **Catálogo `pg_extension` de staging aún no consultado:** Pendiente confirmar vía `list_extensions` de solo lectura en `supabase-staging` antes de aplicar `00001`.
3. **Integraciones externas fuera del repositorio:** No es posible comprobar estáticamente si existen scripts, webhooks o clientes externos al repositorio que utilicen `SUPABASE_SERVICE_ROLE_KEY`.
4. **Deadlock intra-tabla preexistente en `create_delivery_note`:** Al no modificarse `create_delivery_note` en `00006` (Opción 1), persiste el riesgo preexistente de deadlock multi-producto (`products(P1) ↔ products(P2)`) si dos ventas concurrentes envían los mismos ítems en distinto orden.
5. **`pg_default_acl` de `supabase_admin`:** No puede modificarse bajo el rol no-superuser `postgres` en Supabase gestionado.

---

## 3. Correcciones necesarias a `docs/audits/security-remediation-plan.md`

Antes de redactar los archivos SQL `00002`–`00008`, el plan [security-remediation-plan.md](file:///J:/Mis%20proyectos/kora/docs/audits/security-remediation-plan.md) requiere **3 ajustes concretos**:

1. **Corregir Sección 1.2 y Tabla §2 / §3 para `00006` (ADV-02):**
   - Retirar la afirmación errónea de [L36](file:///J:/Mis%20proyectos/kora/docs/audits/security-remediation-plan.md#L36) y [L103](file:///J:/Mis%20proyectos/kora/docs/audits/security-remediation-plan.md#L103) según la cual bloquear `tenants` primero en `void_delivery_note` y `register_delivery_note_refund` igualaría el orden de `assign_delivery_note_session`.
   - Adoptar la **Opción 1** de la Auditoría 1 (o decidir explícitamente ampliar alcance a `create_delivery_note` según la Opción 2):
     - En `void_delivery_note`: conservar `delivery_notes (FOR UPDATE)` primero + validación temprana sin lock de `tenants.is_active` + añadir `ORDER BY product_id` en el loop de `delivery_note_items` → `products (FOR UPDATE)` + validación serializada `PERFORM 1 FROM public.tenants WHERE id = v_note.tenant_id AND is_active = true FOR SHARE` **después** del loop de `products`.
     - En `register_delivery_note_refund`: añadir validación temprana sin lock de `tenants.is_active` tras validar parámetros, manteniendo `delivery_notes (FOR UPDATE)` antes de `INSERT delivery_note_refunds` (cuyo trigger `assign_open_cash_session` ya bloquea `tenants FOR UPDATE`).
   - Documentar explícitamente que el riesgo intra-tabla `products(P1) ↔ products(P2)` de `create_delivery_note` queda fuera del alcance de `00006` (para backlog de concurrencia posterior).
2. **Corregir Tabla §2 (fila 2) y Sección 4.2 (punto 3) para `00002`:**
   - Especificar que `00002_harden_default_privileges.sql` debe incluir **tanto** la revocación **global** (`ALTER DEFAULT PRIVILEGES FOR ROLE postgres REVOKE ALL ON FUNCTIONS FROM PUBLIC, anon, authenticated, service_role;`) **como** las revocaciones por esquema (`IN SCHEMA public` para `TABLES`, `SEQUENCES` y `FUNCTIONS`), y que la prueba post-migración debe validar **también** creando y descartando en transacción `ROLLBACK` un objeto de prueba (tabla, vista, secuencia y función) para comprobar sus ACL reales efectivas.
3. **Cerrar decisión de `service_role` en Tabla §2 (fila 3) y Sección 3 (L105) para `00003`:**
   - Fijar explícitamente **Opción B** (`REVOKE ALL` para `service_role` sobre las 21 tablas, 6 vistas y 49 funciones de `public`), sujeta a confirmación del usuario de que no existen integraciones externas no versionadas que dependan de `TRUNCATE` o de `service_role` en `public`.

---

## 4. Sentencias SQL propuestas para `00002_harden_default_privileges` *(solo propuesta en informe)*

> **Aviso:** Estas sentencias se proponen **exclusivamente dentro de este informe** para revisión. No se ha creado ningún archivo `.sql` ni se han ejecutado en ningún entorno.

```sql
-- =============================================================================
-- Propuesta para 00002_harden_default_privileges.sql
-- =============================================================================

-- 1. Revocación GLOBAL para el rol ejecutor de migraciones (postgres).
--    OBLIGATORIA en FUNCTIONS/ROUTINES porque el default incorporado de
--    PostgreSQL otorga EXECUTE a PUBLIC globalmente y las reglas
--    "IN SCHEMA public" son exclusivamente aditivas sobre los defaults globales.
--    (Incluye también TABLES y SEQUENCES de forma defensiva para garantizar
--    ausencia de entradas globales heredadas.)
ALTER DEFAULT PRIVILEGES FOR ROLE postgres
  REVOKE ALL ON FUNCTIONS FROM PUBLIC, anon, authenticated, service_role;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres
  REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated, service_role;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres
  REVOKE ALL ON SEQUENCES FROM PUBLIC, anon, authenticated, service_role;

-- 2. Revocación específica en el esquema public para el rol postgres.
--    Elimina las reglas heredadas de Supabase / producción en pg_default_acl
--    (donde anon recibía Dxtm y authenticated recibía arwdDxtm/rU/X).
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated, service_role;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON SEQUENCES FROM PUBLIC, anon, authenticated, service_role;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON FUNCTIONS FROM PUBLIC, anon, authenticated, service_role;
```

### Matriz exacta de privilegios esperados tras aplicar `00002`

Para cualquier objeto nuevo creado por **`postgres`** en el esquema **`public`** en migraciones futuras (sin `GRANT` explícito adicional):

| Tipo de objeto nuevo creado por `postgres` en `public` | `PUBLIC` | `anon` | `authenticated` | `service_role` | `postgres` *(propietario)* |
|---|:---:|:---:|:---:|:---:|:---:|
| **`TABLE`** (`relkind = 'r'`) | Ninguno | Ninguno | Ninguno | Ninguno | `ALL` (`arwdDxtm`) |
| **`VIEW`** (`relkind = 'v'`, cubierta por `TABLES`) | Ninguno | Ninguno | Ninguno | Ninguno | `ALL` (`arwdDxtm`) |
| **`SEQUENCE`** (`relkind = 'S'`) | Ninguno | Ninguno | Ninguno | Ninguno | `ALL` (`rwU`) |
| **`FUNCTION` / `PROCEDURE`** (`objtype = 'f'`) | **Ninguno** *(revocación global)* | Ninguno | Ninguno | Ninguno | `EXECUTE` (`X`) |

*Nota sobre alcance:* `ALTER DEFAULT PRIVILEGES` aplica únicamente a **objetos creados después** de ejecutar `00002` por el rol `postgres`. Los objetos ya creados por `00001` se sanean en `00003`–`00005`. Los objetos creados por `supabase_admin` conservan las reglas de `supabase_admin` (restricción de plataforma no-superuser).

---

## 5. Decisión recomendada para `service_role`

**Recomendación: Opción B — Revocar todos los privilegios de `service_role` sobre las 21 tablas, 6 vistas y 49 funciones de `public` en `00003`** *(funcionalmente equivalente a la Opción A sobre los objetos auditados, al no existir ningún permiso `SELECT`/`INSERT`/`UPDATE`/`DELETE`/`EXECUTE` activo hoy en producción)*.

**Justificación:**
1. Elimina el privilegio peligroso `TRUNCATE` (que ignora RLS) y los bits residuales `REFERENCES`/`TRIGGER`/`MAINTAIN` sobre las 21 tablas y 6 vistas.
2. Preserva exactamente el comportamiento operativo actual de producción (**0 CRUD y 0 RPCs ejecutables** por `service_role` en `public`), sin introducir regresiones en ningún flujo del monorepo.
3. Mantiene el principio de mínimo privilegio: si en el futuro Kora introduce Edge Functions o jobs administrativos que requieran `service_role`, se concederán `GRANT` explícitos y granulares únicamente en la migración que los introduzca.

**Confirmación requerida al usuario antes de generar `00003`:** confirmar que no existe ningún script, webhook o automatización externa fuera de Git que invoque `TRUNCATE` (o dependa de `service_role` en `public`).

---

## 6. Veredicto final

### **`APROBADO CON OBSERVACIONES`**

El plan [security-remediation-plan.md](file:///J:/Mis%20proyectos/kora/docs/audits/security-remediation-plan.md) es sólido en su secuencia (`00001`–`00008`), aislamiento de ADV-01 en `00007` y validación de compatibilidad PG 17, pero **no debe pasarse a generación de migraciones SQL sin incorporar las dos correcciones obligatorias detectadas en esta fase** (revocación global `ON FUNCTIONS FROM PUBLIC` en `00002`, y corrección del orden de bloqueos en `00006` para no introducir nuevos deadlocks).

---

## 7. Condiciones exactas que deben cumplirse antes de generar `00002`–`00008`

1. **Aprobar la corrección de diseño de `00006` (ADV-02):** confirmar explícitamente si se adopta la **Opción 1** (recomendada: respetar el DAG `delivery_notes → products (ORDER BY product_id) → tenants` en `void_delivery_note` y `delivery_notes → tenants` en `register_delivery_note_refund`, dejando `create_delivery_note` fuera de `00006`) o la **Opción 2** (ampliar `00006` para incluir `create_delivery_note` + migración a `FOR NO KEY UPDATE` en `tenants`).
2. **Incorporar la revocación global en `00002`:** incluir `ALTER DEFAULT PRIVILEGES FOR ROLE postgres REVOKE ALL ON FUNCTIONS FROM PUBLIC, anon, authenticated, service_role;` (sin `IN SCHEMA`) junto con las sentencias `IN SCHEMA public` definidas en la Sección 4.
3. **Confirmar la postura de `service_role` para `00003`:** confirmar la **Opción B** (`REVOKE ALL` sobre las 21 tablas, 6 vistas y 49 funciones de `public`) y la ausencia de clientes externos no versionados que dependan de `service_role` en `public`.
4. **Actualizar [security-remediation-plan.md](file:///J:/Mis%20proyectos/kora/docs/audits/security-remediation-plan.md)** (o registrar formalmente estas 3 decisiones) para que los archivos SQL `00002`–`00008` se generen contra una especificación sin contradicciones.
5. **Mantener las compuertas previas a la ejecución en staging (`cnezjenbqwmljvnndjhx`):** antes de aplicar `00001`–`00008` en una fase posterior, verificar en solo lectura con `list_extensions` y `list_tables` en `supabase-staging` que `public` está vacío y que las 5 extensiones gestionadas (`plpgsql`, `pgcrypto`, `uuid-ossp`, `pg_stat_statements`, `supabase_vault`) están presentes, y no abrir staging a tráfico/seeds hasta completar y verificar **`00001` hasta `00007`**.
