# Kora POS — Fase 3.23: Administración Comercial de Planes y Facturación

**Fecha:** 2026-12-01  
**Alcance:** Exclusivamente código local y pruebas (`packages/domain`, `packages/db` y `apps/web`). Sin SQL remoto, sin migraciones, sin modificaciones en staging/producción, sin creación de planes reales, sin alteración de `features_snapshot` ni operaciones Git.

---

## 1. Causa del error original y corrección aplicada

### 1.1 Causa raíz detectada
Al intentar registrar una opción de facturación en `/platform/plans` con **Plan activo + Periodo: `Mensual` + Moneda: `USDT` + Precio: `30`**, la aplicación devolvía `"Los datos de la opción de facturación no son válidos"` por los siguientes motivos encadenados:

1. **Campo `billing_period` como texto libre con placeholder engañoso:** `CreateBillingOptionForm` renderizaba `<input name="billing_period" required placeholder="Mensual" />`, induciendo a escribir `"Mensual"`.
2. **Rechazo en Zod antes de llegar a PostgreSQL:** tanto `createBillingOptionAction` como `POST /api/platform/billing-options` y la restricción `plan_billing_period_check` de PostgreSQL exigen exactamente `'monthly' | 'quarterly' | 'semiannual' | 'annual'`. Por el contrario, `USDT` y `30` eran completamente válidos tanto en Zod como en PostgreSQL (`currency_code ~ '^[A-Z0-9]{3,10}$'` y `numeric(18,2) >= 0`).
3. **Mensajes de error genéricos y pérdida de contexto:** cualquier fallo de validación o error de RPC se colapsaba en un mensaje único genérico sin indicar qué campo fallaba ni si el periodo ya estaba registrado o el plan estaba inactivo.
4. **Revalidación incompleta tras guardar:** `completePlatformRpc` invocaba únicamente `revalidatePath('/platform')` sin `'layout'` ni `/platform/plans`, dejando vistas desactualizadas tras mutaciones exitosas.
5. **Edición manual de JSON en funcionalidades (`features`):** los formularios de creación y edición de planes usaban un `<textarea name="features" defaultValue="{}" />`, propenso a errores humanos (p. ej. crear planes con `{}` que bloquean todos los módulos POS con `K0003`, o escribir `"true"` como texto en vez de booleano JSON).

### 1.2 Cómo quedó corregido
- **`CreateBillingOptionForm`:** reemplazado el input libre por `<select name="billing_period">` con los 4 valores canónicos (`monthly`, `quarterly`, `semiannual`, `annual`) y sus etiquetas/duraciones en español; filtrado de planes exclusivamente activos; detección visual de periodos ya registrados para el plan elegido (`UNIQUE (plan_id, billing_period)`); selector de monedas soportadas (`USD`, `USDT`, `EUR`, `VES`) y validación estricta de precios no negativos con hasta 2 decimales.
- **`PlanFeaturesFieldset`:** eliminado por completo el `<textarea>` de JSON manual en `CreatePlanForm` y `EditPlanForm`, sustituido por casillas tipadas, agrupadas y con preajustes rápidos, construyendo y validando el objeto JSON exclusivamente en el servidor con booleanos reales.
- **Validación autoritativa y errores específicos:** validación por campo en `@kora/domain`, pre-chequeo de plan activo y duplicidad de periodo en `createBillingOptionAction`, y mapeo seguro de códigos PostgreSQL (`23505` y `P0001`) en `backend-error.ts` sin exponer detalles internos de SQL.
- **Revalidación completa:** `revalidatePlatformViews()` invalida `/platform` (`layout`), `/platform/plans`, `/platform/tenants` y `/platform/subscriptions`.

---

## 2. Catálogo centralizado de funcionalidades y correspondencia con PostgreSQL

Definido en `packages/domain/src/platform-plans.ts` (`PLAN_FEATURE_CATALOG`), alineado 1:1 con las funciones `public.assert_tenant_feature_access`, `public.tenant_has_feature`, `public.add_tenant_member` y `public.set_tenant_member_active` (`v_features -> '<key>' = 'true'::jsonb`):

| Clave canónica | Grupo UI | Etiqueta | Descripción | RPCs en PostgreSQL que la exigen | Estado de interfaz en Kora |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `sales` | POS principal | Ventas | Ventas, notas de entrega y pagos | `create_delivery_note` *(anulación y devolución se permiten como operaciones correctivas)* | **Completa** (`/ventas`) |
| `inventory` | POS principal | Inventario | Productos, categorías y movimientos | `create_product`, `update_product`, `set_product_active`, `register_inventory_movement`, `create_product_category`, `update_product_category`, `delete_product_category` | **Completa** (`/inventario`) |
| `cash_register` | POS principal | Caja | Apertura y gestión de sesiones de caja | `open_cash_register` *(el cierre `close_cash_register` se permite siempre que el negocio esté activo)* | **Completa** (`/caja`) |
| `exchange_rates` | POS principal | Tasas de cambio | Registro de tasas BCV, Euro y USDT | `register_exchange_rate` | **Completa** (`/tasas` y calculadora rápida) |
| `customers` | POS principal | Clientes | Gestión de clientes | `create_customer`, `update_customer`, `set_customer_active` | **Completa** (`/clientes` y selector en `/ventas`) |
| `team` | Complementaria | Equipo | Administración de miembros del negocio | `add_tenant_member`, `set_tenant_member_active` | **Interfaz completa en `/equipo` / gating parcial en BD** *(invitaciones `00014` y cambio de rol validan `max_users` y suscripción vigente)* |
| `suppliers` | Complementaria | Proveedores | Gestión de proveedores (backend parcialmente integrado, sin pantalla dedicada) | `create_supplier`, `update_supplier`, `set_supplier_active` | **Parcial (solo backend)** *(existen tabla, RPCs y `actions/suppliers.ts`, pero no existe pantalla `/proveedores` dedicada)* |

> **Módulos que no utilizan clave en `features`:** Configuración (`/configuracion` → `assert_tenant_feature_access(p_tenant_id, NULL)`), Reportes (`/reportes`), Bitácora (`/bitacora`) y Mi Perfil (`/perfil`) dependen de autenticación, rol y estado activo del negocio/suscripción, no de claves individuales en `plans.features`.

---

## 3. Diseño final de los formularios y tarjetas en `/platform/plans`

### 3.1 `PlanFeaturesFieldset` (`CreatePlanForm` y `EditPlanForm`)
- **Agrupación visual:** separa **Funcionalidades POS principales** (`Ventas`, `Inventario`, `Caja`, `Tasas de cambio`, `Clientes`) de **Funcionalidades complementarias** (`Equipo`, `Proveedores`).
- **Preajustes de un clic:**
  - **«POS Básico»**: habilita los 5 módulos POS principales (`sales`, `inventory`, `cash_register`, `exchange_rates`, `customers` = `true`; `team`, `suppliers` = `false`).
  - **«Todas las funcionalidades»**: habilita las 7 claves canónicas (`true`).
- **Estados iniciales:**
  - Al crear un plan (`CreatePlanForm`): inicia con `max_users = 1` y las 5 funcionalidades de «POS Básico» activas (evitando planes vacíos `{}`).
  - Al editar un plan (`EditPlanForm`): hidrata cada casilla desde `plan.features` evaluando estrictamente `=== true`.
- **Avisos preventivos dinámicos:**
  - Advierte cuando cualquiera de los 5 módulos esenciales POS queda desmarcado.
  - Advierte cuando `max_users > 1` y `Equipo` (`team`) está deshabilitado.
  - Muestra la insignia `Sin pantalla dedicada` y nota aclaratoria en `Proveedores` (`suppliers`).
- **Seguridad e integridad en servidor:**
  - El navegador solo envía campos `feature_<key>`. `parsePlanFeaturesFromFormEntries` rechaza cualquier campo `features` manual, cualquier `feature_*` ajeno a las 7 claves canónicas y cualquier valor no booleano.
  - Al editar (`updatePlatformPlanAction`), el servidor consulta `plans.features` actual en BD mediante `getPlatformPlanById` y ejecuta `mergeCanonicalPlanFeatures`, preservando eventuales claves desconocidas preexistentes en BD sin permitir jamás que sobrescriban las 7 claves canónicas ni que provengan del navegador.
  - En `/platform/plans`, cada tarjeta de plan muestra chips legibles con el conteo `(X/7)` de módulos incluidos, sin JSON crudo.

### 3.2 `CreateBillingOptionForm` y `EditBillingOptionForm`
- **Selector de plan activo:** muestra únicamente planes con `is_active = true` (`getActiveSelectablePlans`). Si no hay planes activos, presenta un aviso claro.
- **Selector de periodo:** mapea `Mensual — 1 mes` (`monthly`), `Trimestral — 3 meses` (`quarterly`), `Semestral — 6 meses` (`semiannual`) y `Anual — 12 meses` (`annual`). Deshabilita e identifica como `(Ya registrado)` los periodos existentes para el plan seleccionado y resume debajo las modalidades ya creadas.
- **Selector de moneda:** ofrece `USD`, `USDT`, `EUR` y `VES` (y en edición conserva visibilidad si existiera algún código histórico distinto).
- **Precio:** numérico finito `>= 0` con máximo dos decimales (`parseBillingPrice` rechaza vacíos, negativos, notación inválida y `> 2` decimales).

---

## 4. Archivos creados y modificados

### Creados
- `packages/domain/src/platform-plans.ts` — Catálogo tipado de las 7 funcionalidades, preajustes, constructores/validadores Zod, preservación segura de claves desconocidas, catálogo de periodos/monedas y validación exacta de precios.
- `apps/web/src/app/platform/_components/PlanFeaturesFieldset.tsx` — Selector visual reutilizable de funcionalidades con preajustes y advertencias dinámicas.
- `apps/web/test/platform-plans-billing.test.mjs` — Suite de pruebas de integración para planes, funcionalidades, opciones de facturación y mensajes de error.
- `docs/audits/platform-plans-billing-remediation.md` — Este informe.

### Modificados
- `packages/domain/src/index.ts` — Exportación pública de `./platform-plans`.
- `packages/db/src/queries/platform.ts` — Nuevo helper `getPlatformPlanById`.
- `apps/web/src/app/actions/platform.ts` — Validación autoritativa por campo, construcción segura de `features`, preservación de claves desconocidas en edición, pre-chequeo de plan activo/periodo duplicado y revalidación integral de rutas `/platform/*`.
- `apps/web/src/app/api/platform/plans/route.ts` — Esquema estricto `canonicalPlanFeaturesInputSchema` (booleanos reales y rechazo de claves arbitrarias).
- `apps/web/src/app/api/platform/billing-options/route.ts` — Validación unificada con `validateCreateBillingOptionInput` y mensajes específicos.
- `apps/web/src/lib/errors/backend-error.ts` — Mapeo seguro de errores `23505` (`plan_billing_plan_period_unique`, `plans_code_unique_idx`) y `P0001` de RPCs de plataforma sin exponer detalles internos de PostgreSQL.
- `apps/web/src/app/platform/_components/PlatformForms.tsx` — Integración de `PlanFeaturesFieldset`, selectores de periodo y moneda, filtrado de planes activos y etiquetas en español.
- `apps/web/src/app/platform/plans/page.tsx` — Resumen visual de funcionalidades por tarjeta, etiquetas de periodo/duración en español y paso de `existingOptions` a `CreateBillingOptionForm`.
- `packages/domain/test/run-tests.mjs` — Pruebas unitarias del catálogo y validaciones en `@kora/domain`.
- `packages/db/test/services.test.mjs` — Cobertura de `getPlatformPlanById`.
- `apps/web/test/_harness.mjs` — Soporte en mock Supabase para `plans` y `plan_billing_options`.

---

## 5. Resultados exactos de pruebas y validaciones

| Comando ejecutado | Estado | Resultado exacto |
| :--- | :---: | :--- |
| `pnpm --filter @kora/domain test` | **PASS** | `9 / 9` tests aprobados, `0` fallos |
| `pnpm --filter @kora/db test` | **PASS** | `22 / 22` tests aprobados, `0` fallos |
| `pnpm --filter web test` | **PASS** | `66 / 66` tests aprobados, `0` fallos |
| `pnpm -r run check-types` | **PASS** | Exit code `0` (`@kora/domain`, `@kora/db`, `web`) |
| `pnpm --filter web build` | **PASS** | Exit code `0` (Next.js 15.5.29, `34 / 34` rutas compiladas) |

---

## 6. Limitaciones pendientes y notas de arquitectura

1. **Pantalla dedicada de Proveedores (`suppliers`):** el backend (`public.suppliers`, RPCs y `apps/web/src/app/actions/suppliers.ts`) está implementado, pero aún no existe una ruta `/proveedores` en el panel del negocio. Esto se indica explícitamente en `PlanFeaturesFieldset` y en las tarjetas de `/platform/plans`.
2. **Unicidad `(plan_id, billing_period)` en PostgreSQL:** por diseño de esquema (`plan_billing_plan_period_unique`), cada plan admite una sola opción por modalidad temporal (`monthly`, `quarterly`, `semiannual`, `annual`). Para cambiar la moneda o el precio de un periodo ya existente en el mismo plan se utiliza el formulario de edición de la opción; si se desea comercializar simultáneamente dos monedas distintas para el mismo periodo, deben registrarse como planes separados.
3. **Snapshots de suscripciones vigentes (`features_snapshot`):** conforme al diseño contable/contractual de Kora POS, actualizar `plans.features` aplica a nuevas suscripciones o renovaciones/sustituciones (`platform_assign_subscription` / `platform_replace_subscription`) y no altera retroactivamente los `features_snapshot` de suscripciones ya emitidas.
4. **Asimetría menor en RPCs de equipo en PostgreSQL:** `add_tenant_member` y `set_tenant_member_active` exigen `features.team = true`, mientras que el flujo de invitaciones sin correo (`00014`) valida `max_users` y vigencia de suscripción. Por ello la interfaz advierte automáticamente cuando `max_users > 1` y `team` está desmarcado.
