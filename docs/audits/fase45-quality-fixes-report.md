# Informe Técnico — Fase 4.5: Correcciones de Calidad Funcional

**Fecha:** 2026-12-02  
**Defectos resueltos:** `DEF-QA-04`, `DEF-QA-07`, `DEF-QA-08`, `DEF-QA-09` y `DEF-QA-10`.  
**Entorno intervenido:** Repositorio local exclusivamente.

---

## 1. `DEF-QA-04` — Coherencia del formulario de ventas (`/ventas`)

- **Causa raíz:** En React 19, `<form action={formAction}>` ejecuta un reset nativo del formulario al completarse la Server Action incluso cuando devuelve `state.error`, desincronizando los `<select>` y campos no controlados (`customer_id`, `notes`) respecto al estado React (`items`, `payments`).
- **Solución (`apps/web/src/app/(dashboard)/ventas/_components/DeliveryNoteForm.tsx`):**
  - Se convirtieron `customerId` y `notes` en estados controlados de React junto a `ivaRate`, `items` y `payments`.
  - Se sustituyó `action={formAction}` por `onSubmit` con `event.preventDefault()`, construcción explícita de `FormData` y `startTransition(() => formAction(formData))`.
  - Se agregó guardia contra doble envío (`submittingRef` + `isPending`) y reseteo explícito únicamente cuando `state.success === true`.
  - En errores (caja cerrada, pago insuficiente, stock insuficiente), todos los selectores, pagos y observaciones permanecen exactamente sincronizados para reintentar sin pérdida de datos.

---

## 2. `DEF-QA-07` — Auditoría consistente de movimientos de inventario (`purchase_in`)

- **Causa raíz:** En `supabase/migrations/00001_baseline_production_schema.sql` (línea 4467), `public.register_inventory_movement` condicionaba la inserción en `public.audit_logs` a `IF p_movement_type IN ('internal_use', 'waste', 'adjustment')`, omitiendo `'purchase_in'`.
- **Solución:**
  - En la migración local `supabase/migrations/00017_global_official_rates_and_inventory_audit.sql`, se actualiza `public.register_inventory_movement` para incluir `'purchase_in'` en el mismo bloque atómico (`'inventory.' || p_movement_type` → `inventory.purchase_in`), preservando sin cambios ni duplicados `inventory.waste`, `inventory.internal_use` e `inventory.adjustment`, e incorporando `unit_cost_usd` y `supplier_id` en el `metadata` cuando estén presentes.
  - Se actualizaron las acciones sugeridas (`KNOWN_ACTIONS`) en `/bitacora` para incluir los 4 eventos de inventario y `exchange_rate.created`.
  - **Nota:** La migración `00017` se preparó localmente y no se ejecutó contra staging; requiere despliegue controlado para activar la auditoría de `purchase_in` en BD.

---

## 3. `DEF-QA-08` — Mensajes específicos de stock insuficiente en inventario vs venta

- **Causa raíz:** `mapSupabaseError` en `apps/web/src/lib/errors/backend-error.ts` capturaba cualquier error `P0001` que contuviera `stock insuficiente` con el mensaje fijo `"No hay stock suficiente para completar la venta."`, incluso cuando provenía de `register_inventory_movement` (mermas/salidas).
- **Solución:**
  - Se diferenció el patrón de `register_inventory_movement` (tanto del mensaje existente en `00001`: `"Stock insuficiente. Stock actual: ..., delta solicitado: ..."` como del actualizado en `00017`) para retornar **`"No hay stock suficiente para registrar este movimiento de inventario."`**, conservando `"No hay stock suficiente para completar la venta."` exclusivamente para ventas.

---

## 4. `DEF-QA-09` — Claridad de límites de plan en `/equipo` y módulos bloqueados por plan

- **Solución en `/equipo`:**
  - Se creó `apps/web/src/lib/team/seat-quota.ts` (`computeTeamSeatQuota`) y se integró en `equipo/page.tsx` y `TeamManagementPanel.tsx`.
  - Ahora se muestra claramente el cupo de usuarios del plan (`X de Y usuarios activos utilizados · Z cupos disponibles`), códigos pendientes vigentes, y cuando el cupo está lleno se deshabilita el alta con explicación explícita y alternativas concretas (desactivar un miembro existente o solicitar mejora de plan al administrador de plataforma), manteniendo intacta la validación en backend/PostgreSQL.
- **Solución en módulos no incluidos en el plan (`/clientes` y sidebar en `layout.tsx`):**
  - El sidebar identifica con etiqueta `Plan` los módulos deshabilitados en `subscription.features_snapshot`.
  - `/clientes` detecta en servidor cuando `features_snapshot.customers === false` y presenta un aviso claro de módulo bloqueado por el plan vigente, sin implementar CRUD fuera de alcance.

---

## 5. `DEF-QA-10` — Legibilidad de actores en `/bitacora` (sin UUIDs crudos ni hacks de hidratación)

- **Solución:**
  - Se creó `apps/web/src/lib/audit/actor-display.ts` (`resolveAuditActorLabel`, `resolveMemberFilterLabel`) e integró en `apps/web/src/app/(dashboard)/bitacora/page.tsx` (y se aplicó respaldo equivalente en `TeamManagementPanel.tsx`).
  - Prioriza `profiles.full_name` → `profiles.email` → membresía del negocio → `Sistema` (si `actor_id` es nulo) → `Administrador de plataforma` (cuando corresponde por metadatos/acción) → `Usuario del sistema`.
  - Nunca expone UUIDs crudos de 36 caracteres en la columna Actor ni inventa nombres personales ficticios.
  - **Hidratación:** No se agregó ningún hack (como `suppressHydrationWarning`) para avisos externos de extensiones de navegador.

---

## 6. Cobertura de pruebas

- Suite: `apps/web/test/mvp-closure-43-45.test.mjs` (`4.5-01` a `4.5-04`) + auditoría estática de `00017` en `exchange-rates-bcv.test.mjs` (`4.2-11`).
- Resultado: **PASS**.
