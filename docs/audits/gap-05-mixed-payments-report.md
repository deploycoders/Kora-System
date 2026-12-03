# Kora POS — Informe de Cierre de GAP-05 (Pagos Mixtos en Ventas)

**Fecha:** 2026-12-01  
**Fase:** 3.17 — Cierre de GAP-05 (`createDeliveryNoteAction` + `DeliveryNoteForm` + reconciliación `@kora/domain`)  
**Alcance:** Exclusivamente código local (`packages/domain`, `packages/db`, `apps/web`). **0 cambios en SQL/migraciones, 0 escrituras en Supabase, 0 operaciones Git.**

---

## 1. Archivos modificados y creados

| Acción | Archivo | Resumen del cambio |
| --- | --- | --- |
| **Modificado** | `packages/domain/src/mixed-payments.ts` | Añade tipos/esquemas canónicos SQL (`CanonicalSqlPaymentMethodSchema`, `CanonicalSqlPaymentCurrencySchema`, `CANONICAL_PAYMENT_METHOD_CURRENCY`) y `reconcileCanonicalPayments`, que reutiliza `calculatePaymentBreakdown` y añade la validación exacta de vuelto en efectivo de PostgreSQL (`v_last_cash_usd >= changeUsd` y `changeAmountOriginal > 0`). Conserva intactas todas las exportaciones existentes. |
| **Modificado** | `packages/db/src/queries/inventory.ts` | Añade helper de solo lectura `getProductsByIds(client, tenantId, productIds)` (`SELECT id, name, price_usd, is_active FROM products WHERE tenant_id = ... AND id IN (...)`), evitando acceso directo a tablas desde `apps/web`. |
| **Modificado** | `apps/web/src/app/actions/sales.ts` | Refactoriza `createDeliveryNoteAction` para: (1) autenticar y autorizar primero (`resolveSalesContext(CREATE_SALE_ROLES)`), (2) parsear colecciones de múltiples pagos desde `FormData` (arrays paralelos `payment_*` o `payments_json`), (3) validar estrictamente números, UUIDs, duplicados, métodos y monedas canónicas, (4) recalcular el total autoritativo en servidor a partir de `getProductsByIds` (ignorando cualquier `total` enviado por el cliente), (5) reconciliar los pagos con `reconcileCanonicalPayments` y (6) invocar `createDeliveryNote` RPC con el arreglo `p_payments` en orden exacto. |
| **Modificado** | `apps/web/src/app/(dashboard)/ventas/page.tsx` | Consulta también `getLatestExchangeRates` (cuando el negocio puede vender) para sugerir la tasa `bcv_usd` vigente a `DeliveryNoteForm`. |
| **Modificado** | `apps/web/src/app/(dashboard)/ventas/_components/DeliveryNoteForm.tsx` | Sustituye los métodos legacy inválidos (`CASH_VES`, `USDT_BINANCE`, `TRANSFER_VES`) por los métodos canónicos SQL (`cash_usd`, `cash_bs`, `pago_movil`, `transfer_bs`, `usdt`), añade soporte para agregar/quitar múltiples líneas de pago (con moneda sincronizada, tasa y referencia) y muestra una vista previa informativa con `reconcileCanonicalPayments`. |
| **Modificado** | `apps/web/test/_harness.mjs` | Añade resolución de `@kora/domain` y soporte `.in(...)` / `productsByTenant` / `fromCalls` en `createMockSupabase`. |
| **Modificado** | `packages/db/test/services.test.mjs` | Añade prueba de serialización de 3 pagos mixtos en `createDeliveryNote` verificando orden y contrato JSON exacto hacia PostgreSQL. |
| **Creado** | `apps/web/test/gap05-mixed-payments.test.mjs` | Suite de 10 pruebas cubriendo todos los escenarios exigidos para GAP-05. |
| **Modificado** | `docs/audits/backend-db-closure-review.md` | Marca `GAP-05` como resuelto en código y pruebas locales (con referencia a este informe). |
| **Creado** | `docs/audits/gap-05-mixed-payments-report.md` | Este informe técnico. |

---

## 2. Flujo anterior vs. flujo nuevo

### Flujo anterior
- `DeliveryNoteForm.tsx` ofrecía un solo conjunto de campos (`payment_method`, `payment_currency`, `payment_amount`, `payment_exchange_rate`) con códigos legacy (`CASH_USD`, `CASH_VES`, `PAGO_MOVIL`, `TRANSFER_VES`, `USDT_BINANCE`) rechazados por el backend, permitía enviar `"Sin pago ahora"` y no incluía `payment_reference`.
- `createDeliveryNoteAction` (`apps/web/src/app/actions/sales.ts`) leía `formData.get(...)` una sola vez (máximo 1 pago), usaba `parseFloat` permisivo (aceptaba cadenas como `'10abc'`), validaba `FormData` antes de comprobar autenticación/permisos, permitía enviar `payments: []` y no validaba en servidor el total ni la suficiencia/exceso de los pagos antes de llamar al RPC.

### Flujo nuevo
1. **Autenticación y autorización primero:** `resolveSalesContext(CREATE_SALE_ROLES)` valida sesión, cookie `kora_tenant_id`, membresía activa (`owner`, `admin` o `cajero`), tenant activo y suscripción activa **antes** de leer `products` o invocar cualquier RPC.
2. **Entrada multi-pago:** `DeliveryNoteForm.tsx` permite añadir y quitar múltiples filas de pago (`cash_usd`, `cash_bs`, `pago_movil`, `transfer_bs`, `usdt`) con moneda sincronizada automáticamente (`USD`, `BS`, `USDT`), tasa (`1` fija en USD/USDT; obligatoria `> 0` en BS) y referencia opcional. `createDeliveryNoteAction` acepta tanto arrays paralelos (`payment_method`, `payment_currency`, `payment_amount`, `payment_exchange_rate`, `payment_reference`) como `payments_json`.
3. **Total autoritativo en servidor:** `createDeliveryNoteAction` consulta `getProductsByIds(resolved.supabase, resolved.tenantId, productIds)` (solo lectura vía RLS + `tenant_id`), verifica que todos los productos existan y estén activos, ignora cualquier total proveniente del cliente y calcula `subtotal`, `iva` y `total` con `roundMoney` siguiendo exactamente la fórmula de PostgreSQL `create_delivery_note`.
4. **Reconciliación reutilizando `@kora/domain`:** `reconcileCanonicalPayments` delega en `calculatePaymentBreakdown` y aplica las mismas reglas monetarias y de cambio que `public.create_delivery_note` antes de ejecutar la RPC.
5. **Ejecución transaccional en PostgreSQL:** `createDeliveryNote(resolved.supabase, resolved.tenantId, ...)` invoca `public.create_delivery_note`, que bloquea productos `FOR UPDATE`, vuelve a validar stock, precios, totales, pagos y sesión de caja abierta, y persiste `delivery_notes`, `delivery_note_items`, `inventory_movements`, `payments` y `audit_logs` atómicamente.

---

## 3. Contrato de pagos utilizado

Contrato canónico real de `public.create_delivery_note` (`supabase/migrations/00001_baseline_production_schema.sql:1990-2114, 2248-2297`), preservado sin cambios en la base de datos:

```json
[
  {
    "method": "cash_usd | cash_bs | pago_movil | transfer_bs | usdt",
    "currency": "USD | BS | USDT",
    "amount_original": 10.0,
    "exchange_rate_used": 1,
    "reference_code": "opcional"
  }
]
```

| Método (`method`) | Moneda obligatoria (`currency`) | Tipo | Tasa (`exchange_rate_used`) | Conversión a USD |
| --- | --- | --- | --- | --- |
| `cash_usd` | `USD` | Efectivo | Opcional (default `1`, si se envía `> 0`) | `roundMoney(amount_original, 2)` |
| `cash_bs` | `BS` | Efectivo | **Obligatoria (`> 0`)** | `roundMoney(amount_original / rate, 2)` |
| `pago_movil` | `BS` | Electrónico | **Obligatoria (`> 0`)** | `roundMoney(amount_original / rate, 2)` |
| `transfer_bs` | `BS` | Electrónico | **Obligatoria (`> 0`)** | `roundMoney(amount_original / rate, 2)` |
| `usdt` | `USDT` | Electrónico | Opcional (default `1`, si se envía `> 0`) | `roundMoney(amount_original, 2)` |

### Reglas de reconciliación frente al total de la venta (PostgreSQL + `@kora/domain`)
- **Pago parcial (`totalUsdPaid < saleTotalUsd`):** siempre **rechazado** (`Pago insuficiente`). No se permiten ventas parcialmente pagadas ni arreglos vacíos.
- **Excedente en pagos electrónicos (`totalElectronicUsd > saleTotalUsd`):** siempre **rechazado** (`isValidCombination: false`). Los pagos electrónicos nunca pueden superar el total de la venta.
- **Excedente en efectivo (`changeUsd = totalUsdPaid - saleTotalUsd > 0`):** solo permitido conforme al contrato vigente de PostgreSQL (`00001:2089-2108`) y `@kora/domain/mixed-payments.ts` (`calculatePaymentBreakdown`) cuando el **último pago en efectivo** cubre individualmente `changeUsd` en su misma moneda y el vuelto físico calculado es `> 0`; en caso contrario se **rechaza** antes del RPC. El pago neto aplicado (`totalUsdPaid - changeUsd`) coincide exactamente con `saleTotalUsd` (`remainingUsd === 0`, `overpayment_added_usd === 0`).

---

## 4. Validaciones implementadas

1. **Seguridad y contexto:** autenticación obligatoria, cookie `kora_tenant_id` válida, membresía activa en `owner`/`admin`/`cajero`, negocio activo y suscripción activa comprobados antes de tocar `products` o RPC.
2. **Ítems y cliente:** `customer_id` y `product_id` validados con Zod UUID; rechazo de productos duplicados, líneas huérfanas sin producto, productos inactivos/inexistentes en el tenant, cantidades `<= 0` o precios `< 0` e IVA fuera de `[0, 100]`.
3. **Números estrictos:** validación mediante `/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/` + `Number.isFinite`, rechazando `0`, negativos, `NaN`, `Infinity`, `-Infinity`, `'10abc'`, `'10,50'` y notación científica malformada.
4. **Métodos y monedas:** rechazo de cualquier método fuera de `SQL_PAYMENT_METHODS` (incluidos enums legacy), monedas fuera de `SQL_PAYMENT_CURRENCIES` (`EUR`, `VES`, etc.) y pares método↔moneda inconsistentes.
5. **Tasas y precisión monetaria:** tasa obligatoria `> 0` en `BS`, rechazo de equivalentes en USD que redondean a `0.00`, redondeo financiero a 2 decimales (`roundMoney`).
6. **Datos malformados:** rechazo de `payments_json` inválido/vacío/no-objeto, filas de pago incompletas y manipulación de `total` / `total_usd` en `FormData` (total siempre recalculado desde `public.products` del tenant en servidor).

---

## 5. Pruebas ejecutadas y resultados exactos

### Cobertura específica de GAP-05 (`apps/web/test/gap05-mixed-payments.test.mjs` + `packages/db/test/services.test.mjs`)

| # | Escenario probado | Resultado |
| --- | --- | --- |
| 1 | Venta pagada con un único método (`cash_usd` exacto con IVA 16%) | **PASS** |
| 2 | Venta pagada con dos métodos mixtos (`cash_usd` + `pago_movil` en `BS` con tasa y referencia) | **PASS** |
| 3 | Venta pagada con tres métodos mixtos (`cash_usd` + `pago_movil` + `usdt`, preservando orden para PostgreSQL `WITH ORDINALITY`) | **PASS** |
| 4 | Suma inferior al total (pago parcial y 0 pagos rechazados sin invocar RPC) | **PASS** |
| 5 | Suma superior al total: excedente electrónico rechazado (`0` RPC), efectivo con último pago insuficiente para el vuelto rechazado (`0` RPC) y vuelto válido en efectivo preservado conforme a PostgreSQL + `@kora/domain` | **PASS** |
| 6 | Importe cero, negativo, `NaN`, `Infinity`, `-Infinity` y equivalente USD que redondea a `0.00` | **PASS** |
| 7 | Método de pago inválido (incluyendo enums legacy `CASH_USD`, `USDT_BINANCE`, `zelle`, `customer_credit`, vacío) | **PASS** |
| 8 | Moneda no admitida (`EUR`, `VES`) y desajuste método↔moneda (`cash_usd`/`BS`, `pago_movil`/`USD`, `usdt`/`USD`) | **PASS** |
| 9 | Datos malformados (`'10abc'`, `'10,50'`, `'1e3'`, falta tasa en `BS`, tasa `0`, `payments_json` roto, producto duplicado, producto inactivo y `total_usd` manipulado en `FormData`) | **PASS** |
| 10 | Usuario no autenticado, rol sin permisos (`almacen`), cookie de tenant ajeno y suscripción vencida (`0` consultas a `products` y `0` llamadas RPC) | **PASS** |

### Resultados exactos de los 5 comandos obligatorios

| Comando | Resultado | Detalle |
| --- | --- | --- |
| `pnpm --filter web test` | **PASS** | `40 / 40` pasadas (`0` fallos) — incluye `DEF-01` (`7`), `DEF-02` (`16`), `Fase C` (`5`), `ISO-01` (`2`) y `GAP-05` (`10`). |
| `pnpm --filter @kora/db test` | **PASS** | `20 / 20` pasadas (`0` fallos) — incluye serialización multi-pago de `createDeliveryNote`. |
| `pnpm --filter @kora/domain test` | **PASS** | `7 / 7` pasadas (`0` fallos). |
| `pnpm -r run check-types` | **PASS** | `3 / 3` paquetes (`@kora/domain`, `@kora/db`, `web`), código de salida `0`. |
| `pnpm --filter web build` | **PASS** | Next.js `15.5.29`, compilación exitosa en `5.5s`, `26/26` rutas generadas (`/ventas` `17.4 kB`), código de salida `0`. |

---

## 6. Limitaciones y riesgos pendientes

1. **Validación E2E viva pendiente en staging (`VAL-01`):** las pruebas ejecutadas en Fase 3.17 son unitarias con mocks locales y compilación; resta ejecutar una emisión real con 1, 2 y 3 métodos de pago contra `kora-pos-staging` (`cnezjenbqwmljvnndjhx`) con sesión de caja abierta y productos reales en Fase E.
2. **Precios concurrentes (sin vulnerabilidad TOCTOU):** el pre-cálculo de `createDeliveryNoteAction` realiza una lectura optimista de `products.price_usd` para fallo rápido, pero la autoridad definitiva sigue siendo PostgreSQL `create_delivery_note` (que bloquea `products FOR UPDATE` y recalcula totales y pagos atómicamente). Si un precio cambia entre el pre-cálculo y el RPC, PostgreSQL rechaza la transacción limpiamente sin corrupción de datos.
3. **Deuda preexistente fuera del alcance de GAP-05:** `packages/domain/test/run-tests.mjs` mantiene su estructura previa (`LOW-02`) y `create_delivery_note` mantiene el bucle sobre `p_items` sin `ORDER BY product_id` (`LOW-01`, no modificado por restricción de cero cambios SQL).
4. **Confirmación de restricciones:** no se modificó ninguna migración SQL, no se ejecutó SQL ni escrituras en Supabase (staging ni producción), no se tocaron `.env` ni se ejecutaron operaciones Git.
