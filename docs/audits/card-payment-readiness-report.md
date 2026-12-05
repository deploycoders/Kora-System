# Kora POS — Diagnóstico Previo: Incorporación del Método de Pago Tarjeta (`card`)

**Fecha:** 2026-12-03  
**Estado:** Diagnóstico previo (solo lectura sobre código y esquema; sin modificaciones aplicadas ni operaciones sobre staging o producción).  
**Método propuesto:** `card` con moneda independiente `BS` o `USD` (sin duplicar el método en `card_bs`/`card_usd` en `payments.method`).

---

## 1. Diagnóstico de Base de Datos

Inspección completa de las migraciones `00001` a `00017` en `supabase/migrations/`.

### 1.1 Definición de `payments.method` y restricciones vigentes

- **Columna:** `public.payments.method` es `text NOT NULL` ([00001_baseline_production_schema.sql](file:///J:/Mis%20proyectos/kora/supabase/migrations/00001_baseline_production_schema.sql#L409-L432)). **No utiliza un `ENUM` de PostgreSQL**; utiliza restricciones `CHECK`.
- **Restricciones en `public.payments`:**
  - `payments_method_check`:
    ```sql
    CHECK (method = ANY (ARRAY[
      'cash_usd'::text, 'cash_bs'::text, 'pago_movil'::text,
      'transfer_bs'::text, 'usdt'::text, 'customer_credit'::text
    ]))
    ```
  - `payments_currency_check`:
    ```sql
    CHECK (currency = ANY (ARRAY['USD'::text, 'BS'::text, 'USDT'::text]))
    ```
    *(Ya admite `'BS'` y `'USD'`; no requiere cambios.)*
  - `payments_payment_kind_check`: `CHECK (payment_kind = ANY (ARRAY['sale_payment', 'customer_credit_payment']))`.
  - Nota: `public.payments` **no** tiene actualmente una restricción `CHECK` combinada `method + currency` a nivel de tabla; la correspondencia se valida dentro de `public.create_delivery_note`.
- **Restricciones en `public.delivery_note_refunds`** ([00001_baseline_production_schema.sql](file:///J:/Mis%20proyectos/kora/supabase/migrations/00001_baseline_production_schema.sql#L434-L455)):
  - `delivery_note_refunds_method_check`:
    ```sql
    CHECK (method = ANY (ARRAY[
      'cash_usd'::text, 'cash_bs'::text, 'pago_movil'::text,
      'transfer_bs'::text, 'usdt'::text
    ]))
    ```
  - `delivery_note_refunds_method_currency_check`:
    ```sql
    CHECK (
      method = 'cash_usd' AND currency = 'USD'
      OR method = 'cash_bs' AND currency = 'BS'
      OR method = 'pago_movil' AND currency = 'BS'
      OR method = 'transfer_bs' AND currency = 'BS'
      OR method = 'usdt' AND currency = 'USDT'
    )
    ```

### 1.2 Implementación actual de `public.create_delivery_note`

Definida en [00001_baseline_production_schema.sql](file:///J:/Mis%20proyectos/kora/supabase/migrations/00001_baseline_production_schema.sql#L1829-L2330) (sin modificaciones en `00002`–`00017`):

1. **Validación de lista de métodos** (líneas 2008–2016): rechaza cualquier `v_pay.method` que no esté en `('cash_usd', 'cash_bs', 'pago_movil', 'transfer_bs', 'usdt')`.
2. **Validación de par método–moneda** (líneas 2022–2033): exige mapeo 1:1 exacto (`cash_usd/USD`, `cash_bs/BS`, `pago_movil/BS`, `transfer_bs/BS`, `usdt/USDT`). Para `card` debe aceptar `(v_pay.method = 'card' AND v_pay.currency IN ('USD', 'BS'))`.
3. **Conversión y snapshots** (líneas 1996–2002, 2039–2051 y 2265–2296):
   - Si `currency IN ('USD', 'USDT')`: `rate_used` toma `1` por defecto y `v_pay_usd := round(amount_original, 2)`.
   - Si `currency = 'BS'`: exige `rate_used > 0` y calcula `v_pay_usd := round(amount_original / rate_used, 2)`.
   - Persiste `method`, `currency`, `amount_original`, `exchange_rate_used`, `amount_usd_equivalent` y `reference_code` (`nullif(elem ->> 'reference_code', '')`) en `public.payments`. **Esta lógica ya soporta `card` en `BS` y `USD` sin alterar fórmulas.**
4. **Clasificación efectivo vs. electrónico y cálculo de vuelto** (líneas 2055–2114):
   - Efectivo físico: únicamente `IF v_pay.method IN ('cash_usd', 'cash_bs')` → acumula `v_cash_usd` y registra `v_last_cash_usd`, `v_change_currency`, `v_change_rate`.
   - Electrónico: la rama `ELSE` acumula `v_electronic_usd`. Al habilitar `'card'`, cae **automáticamente** en `v_electronic_usd`.
   - Regla de vuelto:
     - `IF v_electronic_usd > v_total THEN RAISE EXCEPTION 'Los pagos electrónicos superan el total de la venta...'`.
     - `v_change_usd := round(v_paid_usd - v_total, 2)`.
     - Si `v_change_usd > 0`, exige que `v_cash_usd >= v_change_usd` y que el último pago en efectivo cubra individualmente `v_change_usd` en su misma moneda.
   - En consecuencia, **`card` nunca genera vuelto** y puede combinarse libremente con efectivo u otros métodos electrónicos en ventas mixtas.

### 1.3 Otras funciones RPC que validan, insertan o procesan pagos

| Función RPC | Migración activa | Impacto por incorporar `card` |
| :--- | :--- | :--- |
| `public.create_delivery_note` | [00001](file:///J:/Mis%20proyectos/kora/supabase/migrations/00001_baseline_production_schema.sql#L1829-L2330) | **AFECTADA (obligatoria).** Ampliar lista `v_pay.method` y regla método–moneda (`card` con `'BS'` o `'USD'`). |
| `public.close_cash_register` | [00001](file:///J:/Mis%20proyectos/kora/supabase/migrations/00001_baseline_production_schema.sql#L1366-L1764) | **AFECTADA (CRÍTICA).** Ver §1.4: hoy exige exactamente 5 claves en `p_counted_summary` y no incluye `card` en `expected_summary`, `counted_summary`, `diff_summary` ni `v_total_counted_usd`, mientras que `v_total_expected_usd` sí suma todos los `payments` (`sale_payment`). |
| `public.register_delivery_note_refund` | [00006](file:///J:/Mis%20proyectos/kora/supabase/migrations/00006_harden_void_refund_and_cash_close_rpcs.sql#L231-L414) | **AFECTADA (recomendada por simetría).** Valida `p_method` y par `p_method`/`p_currency` con la lista de 5 métodos. Si se permiten reversos/devoluciones a tarjeta (`card` en `BS` o `USD`), debe actualizarse junto con los `CHECK` de `delivery_note_refunds`. |
| `public.get_commercial_report` | [00012](file:///J:/Mis%20proyectos/kora/supabase/migrations/00012_add_commercial_reports_rpc.sql#L20-L271) | **NO requiere cambios SQL.** Agrupa dinámicamente con `GROUP BY p.method, p.currency` y `GROUP BY r.method, r.currency` (`FULL OUTER JOIN`). Emitirá filas separadas `('card', 'BS')` y `('card', 'USD')` automáticamente. |
| `public.void_delivery_note` | [00010](file:///J:/Mis%20proyectos/kora/supabase/migrations/00010_add_tenant_scope_to_void_delivery_note.sql#L25-L216) | **NO afectada.** Marca `is_voided = true` en `public.payments` sin filtrar por `method`. |
| `public.open_cash_register` | [00001](file:///J:/Mis%20proyectos/kora/supabase/migrations/00001_baseline_production_schema.sql#L2680-L2772) | **NO afectada.** Solo registra efectivo inicial físico (`opening_cash_usd`, `opening_cash_bs`). |
| `public.register_customer_payment` | [00001](file:///J:/Mis%20proyectos/kora/supabase/migrations/00001_baseline_production_schema.sql#L3999-L4080) / [00005](file:///J:/Mis%20proyectos/kora/supabase/migrations/00005_revoke_unused_register_customer_payment.sql) | **NO afectada.** Revocada (`REVOKE ALL`) en `00005` y fuera de alcance operativo. |

### 1.4 Hallazgo crítico en `public.close_cash_register`

En [00001_baseline_production_schema.sql](file:///J:/Mis%20proyectos/kora/supabase/migrations/00001_baseline_production_schema.sql#L1434-L1687):

1. `p_counted_summary` exige actualmente **exactamente 5 claves**:
   `cash_usd`, `cash_bs`, `pago_movil_bs`, `transfer_bs`, `usdt` (`jsonb_object_length(p_counted_summary) <> 5`).
2. `v_total_expected_usd` (líneas 1641–1670) suma `SUM(p.amount_usd_equivalent)` de **todos** los pagos `sale_payment` de la sesión (lo que **incluiría automáticamente** cualquier pago `card`).
3. Sin embargo, `v_total_counted_usd` (líneas 1673–1682) solo suma las 5 claves anteriores.
4. **Consecuencia si no se actualiza `close_cash_register`:** cada venta cobrada con `card` produciría un **faltante falso en el cierre de caja** equivalente al 100% de los cobros con tarjeta.
5. **Cómo modelar `card` en `cash_closures` sin mezclar monedas ni exigir conteo de billetes:**
   - Porque `card` admite `BS` y `USD`, los objetos JSONB `expected_summary`, `counted_summary` y `diff_summary` necesitan canales con moneda inequívoca: **`card_usd`** (en USD) y **`card_bs`** (en Bs.), en coherencia exacta con `cash_usd`/`cash_bs` y `pago_movil_bs`/`transfer_bs`.
   - En la caja, `card_usd` y `card_bs` se clasifican como **canales digitales / punto de venta** (separados del efectivo físico `cash_usd`/`cash_bs`). El arqueo físico de billetes nunca exige contar tarjetas como efectivo; en el cierre, el comercio solo confirma el cierre de lote del punto de venta (prellenado con el esperado, igual que `pago_movil_bs` y `transfer_bs`).

### 1.5 Triggers y vistas existentes

- **Triggers (0 afectados):**
  - `payments_assign_cash_session` → `public.assign_open_cash_session()` ([00001](file:///J:/Mis%20proyectos/kora/supabase/migrations/00001_baseline_production_schema.sql#L1014-L1077)): inspecciona `NEW.payment_kind`, no `NEW.method`.
  - `refunds_assign_cash_session` → `public.assign_open_cash_session()`: no depende de `method`.
  - `delivery_notes_assign_cash_session` → `public.assign_delivery_note_session()`: no depende de `method`.
- **Vistas (0 afectadas):**
  - `customer_purchase_history` ([00001](file:///J:/Mis%20proyectos/kora/supabase/migrations/00001_baseline_production_schema.sql#L5752-L5784)) proyecta `rf.method` y `rf.currency` dinámicamente.
  - `customer_purchase_summary`, `customer_product_purchase_summary`, `product_stock_alerts`, `current_exchange_rates`, `v_latest_exchange_rates`, `v_latest_official_exchange_rates`, `v_official_rate_sync_status`: ninguna filtra ni lista métodos de pago.

---

## 2. Diagnóstico de Aplicación (Recorrido Completo)

Se trazó el flujo de pagos completo desde el formulario POS hasta la base de datos y su posterior presentación en ventas, caja, dashboard, reportes y pruebas.

### 2.1 Ruptura arquitectónica principal detectada: suposición 1:1 `método → moneda`

Hasta hoy, los 5 métodos existentes tenían una única moneda fija (`cash_usd → USD`, `cash_bs → BS`, `pago_movil → BS`, `transfer_bs → BS`, `usdt → USDT`). Esa suposición 1:1 está codificada en **6 puntos críticos**:

1. `packages/domain/src/mixed-payments.ts`: `CANONICAL_PAYMENT_METHOD_CURRENCY` (`Record<CanonicalSqlPaymentMethod, CanonicalSqlPaymentCurrency>`) y `reconcileCanonicalPayments` (líneas 16–25, 190–193).
2. `packages/db/src/types/database.ts`: `SQL_PAYMENT_METHOD_CURRENCY` (`Record<SqlPaymentMethod, SqlPaymentCurrency>`) (líneas 19–25).
3. `apps/web/src/app/actions/sales.ts`: `validateAndBuildPayment` (línea 115) y `registerDeliveryNoteRefundAction` (línea 484).
4. `apps/web/src/app/(dashboard)/ventas/_lib/sales-helpers.ts`: `PAYMENT_METHOD_OPTIONS` (campo único `currency`) y `computeRemainingForPaymentMethod` (líneas 22–64, 272–285).
5. `apps/web/src/app/(dashboard)/ventas/_components/DeliveryNoteForm.tsx`: `PaymentDraft` (no almacena `currency`; la deriva siempre desde `SQL_PAYMENT_METHOD_CURRENCY[payment.method]` en líneas 82, 354, 412, 437, 515 y 780).
6. `apps/web/src/app/(dashboard)/ventas/_components/RegisterRefundDialog.tsx`: deriva `currency` únicamente desde `SQL_PAYMENT_METHOD_CURRENCY[method]` (líneas 43 y 48).

Al incorporar `card` con soporte para `BS` y `USD`, estos 6 puntos deben migrar a una relación **1:N** (`allowedCurrencies` + moneda explícita en el borrador de pago cuando el método admite múltiples monedas).

### 2.2 Recorrido capa por capa

1. **`packages/domain`:**
   - [mixed-payments.ts](file:///J:/Mis%20proyectos/kora/packages/domain/src/mixed-payments.ts): añadir `'card'` a `CanonicalSqlPaymentMethodSchema`, `'CARD'` a `ElectronicPaymentMethodSchema` y `PaymentMethodSchema`, `card: 'CARD'` a `SQL_TO_DOMAIN_PAYMENT_METHOD`, introducir `CANONICAL_PAYMENT_METHOD_ALLOWED_CURRENCIES` + `isAllowedPaymentMethodCurrency(method, currency)`, y actualizar `reconcileCanonicalPayments`. `isCashPaymentMethod` permanece exclusivamente en `['CASH_USD', 'CASH_VES']`, garantizando que `CARD` sea electrónico y no genere vuelto.
   - [cash-closure.ts](file:///J:/Mis%20proyectos/kora/packages/domain/src/cash-closure.ts): **no requiere cambios** (itera genéricamente sobre `MethodBalanceItem[]` usando `item.currency`).
2. **`packages/db`:**
   - [types/database.ts](file:///J:/Mis%20proyectos/kora/packages/db/src/types/database.ts): añadir `'card'` a `SQL_PAYMENT_METHODS`, `'CARD'` a `PaymentMethod`, y añadir `SQL_PAYMENT_METHOD_ALLOWED_CURRENCIES` + `isAllowedSqlPaymentCurrency(method, currency)` (manteniendo retrocompatibilidad controlada si algún consumidor lee la moneda por defecto).
   - [queries/cash-register.ts](file:///J:/Mis%20proyectos/kora/packages/db/src/queries/cash-register.ts): ampliar `ExpectedCashSummary` con `card_usd: number` y `card_bs: number`; en `getCashRegisterSessionSummary` (líneas 140–196) sumar `payment.method === 'card' && payment.currency === 'USD'` → `payCardUsd`, `payment.method === 'card' && payment.currency === 'BS'` → `payCardBs`, y restar los reembolsos correspondientes (`refundCardUsd`, `refundCardBs`) en `expectedSummary.card_usd` y `expectedSummary.card_bs`. `paymentsByMethodCurrency` y `refundsByMethodCurrency` ya agrupan dinámicamente por `method + currency`.
   - [queries/sales.ts](file:///J:/Mis%20proyectos/kora/packages/db/src/queries/sales.ts): ya serializa `method`, `currency`, `amount_original`, `exchange_rate_used`, `reference_code` genéricamente usando `SqlPaymentMethod` y `SqlPaymentCurrency`. Sin cambios de lógica.
   - [queries/reports.ts](file:///J:/Mis%20proyectos/kora/packages/db/src/queries/reports.ts): `buildCommercialReportFromRows` ya agrupa dinámicamente por `${method}\u0000${currency}`. Sin cambios.
3. **`apps/web` — Server Actions y errores:**
   - [actions/sales.ts](file:///J:/Mis%20proyectos/kora/apps/web/src/app/actions/sales.ts): actualizar `validateAndBuildPayment` y `registerDeliveryNoteRefundAction` para validar `isAllowedSqlPaymentCurrency(methodRaw, currencyRaw)` y actualizar mensajes de error de métodos permitidos (`cash_usd, cash_bs, pago_movil, transfer_bs, usdt o card`).
   - [actions/cash-register.ts](file:///J:/Mis%20proyectos/kora/apps/web/src/app/actions/cash-register.ts): actualizar `parseCountedSummary` (líneas 69–92) para aceptar `card_usd` y `card_bs` (`Tarjeta USD` y `Tarjeta Bs.`, validados como números finitos `>= 0`).
   - [lib/errors/backend-error.ts](file:///J:/Mis%20proyectos/kora/apps/web/src/lib/errors/backend-error.ts): línea 370 ya captura `/el conteo debe incluir exactamente/i`; conviene añadir también mapeo explícito para errores de validación de pagos de `create_delivery_note` si llegan del servidor (`/método de pago no permitido|la moneda .* no corresponde|pagos electrónicos superan/i`).
4. **`apps/web` — Ventas POS, detalle y reembolsos:**
   - [ventas/_lib/sales-helpers.ts](file:///J:/Mis%20proyectos/kora/apps/web/src/app/(dashboard)/ventas/_lib/sales-helpers.ts): añadir opción `card` (`label: 'Tarjeta'`, `shortLabel: 'Tarjeta'`, `allowedCurrencies: ['BS', 'USD']`, `defaultCurrency: 'BS'`, `supportsReference: true`); actualizar `computeRemainingForPaymentMethod` para recibir `currency` explícita (en vez de inferirla solo desde `method`).
   - [ventas/_components/DeliveryNoteForm.tsx](file:///J:/Mis%20proyectos/kora/apps/web/src/app/(dashboard)/ventas/_components/DeliveryNoteForm.tsx): añadir `currency: SqlPaymentCurrency` a `PaymentDraft`; cuando `method === 'card'`, mostrar selector compacto de moneda (`BS` / `USD`) junto al método, pedir tasa BCV solo cuando `currency === 'BS'`, habilitar campo de referencia de operación (lote/voucher/aprobación, opcional, nunca PAN/CVV), y enviar `payment_currency` desde `payment.currency`.
   - [ventas/_components/RegisterRefundDialog.tsx](file:///J:/Mis%20proyectos/kora/apps/web/src/app/(dashboard)/ventas/_components/RegisterRefundDialog.tsx): si se habilitan reembolsos con `card`, añadir estado `currency` y selector `BS`/`USD` cuando `method === 'card'`.
   - [ventas/[id]/page.tsx](file:///J:/Mis%20proyectos/kora/apps/web/src/app/(dashboard)/ventas/%5Bid%5D/page.tsx): ya renderiza `formatPaymentMethodLabel(payment.method)` + `<Badge>{payment.currency}</Badge>` + `Tasa aplicada` (si `BS`) + `Ref: {payment.reference_code}`. Al añadir `card` en `PAYMENT_METHOD_OPTIONS`, funcionará automáticamente tanto para pagos como para reembolsos.
5. **`apps/web` — Caja y Arqueo:**
   - [caja/_lib/cash-helpers.ts](file:///J:/Mis%20proyectos/kora/apps/web/src/app/(dashboard)/caja/_lib/cash-helpers.ts):
     - Añadir `card_usd` (`Tarjeta USD`, `currency: 'USD'`, `isCash: false`, `group: 'digital'`) y `card_bs` (`Tarjeta Bs.`, `currency: 'BS'`, `isCash: false`, `group: 'digital'`) a `CASH_CHANNELS`.
     - Añadir `card: 'Tarjeta'` a `PAYMENT_METHOD_LABELS`.
     - Actualizar `parseCashSummaryJson` (con default `0` para `card_usd` y `card_bs` en cierres históricos anteriores a la migración!).
     - Actualizar `computeClosingPreview` para incluir `card_usd` y `card_bs` en `diff` y `totalCountedUsd` (`counted.cash_usd + counted.card_usd + (counted.cash_bs + counted.pago_movil_bs + counted.transfer_bs + counted.card_bs) / closingRateBcvUsd + counted.usdt`).
     - Actualizar `computeSessionFinancialOverview`: separar explícitamente **efectivo USD** (`cash_usd`) vs. **tarjeta USD** (`card_usd`), y sumar `card_bs` en `digitalBs` / `totalBs` sin mezclarlo con el efectivo físico `cash_bs`.
   - [caja/_components/CashWorkspace.tsx](file:///J:/Mis%20proyectos/kora/apps/web/src/app/(dashboard)/caja/_components/CashWorkspace.tsx): la grilla de canales pasará de 5 a 7 canales (2 de efectivo físico + 5 digitales/punto de venta); conviene agrupar visualmente la banda de canales en **Efectivo físico (2)** y **Canales digitales y tarjeta (5)** (o grilla adaptable sin comprimir 7 columnas en una sola fila) y mostrar en la tarjeta hero de `Saldo esperado actual` la distinción `Efectivo USD` vs. `Tarjeta USD` (cuando `card_usd > 0`).
   - [caja/_components/CloseCashRegisterForm.tsx](file:///J:/Mis%20proyectos/kora/apps/web/src/app/(dashboard)/caja/_components/CloseCashRegisterForm.tsx): inicializar `counted` con `card_usd` y `card_bs` (prellenados con el esperado en la sección **"Verificación de medios digitales y punto de venta"**, nunca dentro de "Conteo de efectivo físico en caja"); actualizar `currencyRollup` para sumar `cash_usd + card_usd` (o mostrar `Efectivo USD` y `Tarjeta USD` separados) y `cash_bs + pago_movil_bs + transfer_bs + card_bs`.
   - [caja/_components/ClosureDetailCard.tsx](file:///J:/Mis%20proyectos/kora/apps/web/src/app/(dashboard)/caja/_components/ClosureDetailCard.tsx): itera sobre `CASH_CHANNELS`; considerar ocultar filas `card_usd`/`card_bs` en cierres históricos antiguos solo si no existen en el JSONB original (o mostrarlas en `0,00` de forma consistente con `parseCashSummaryJson`).
   - [caja/_components/CashMovementsPanel.tsx](file:///J:/Mis%20proyectos/kora/apps/web/src/app/(dashboard)/caja/_components/CashMovementsPanel.tsx): ya lee `PAYMENT_METHOD_LABELS[method]` y filtra dinámicamente los métodos presentes en la sesión. Funcionará automáticamente.
6. **`apps/web` — Dashboard y Reportes:**
   - [app/(dashboard)/_lib/dashboard-helpers.ts](file:///J:/Mis%20proyectos/kora/apps/web/src/app/(dashboard)/_lib/dashboard-helpers.ts): línea 153 ya tiene `if (normalizedMethod === 'card' || normalizedMethod === 'pos') return 'Punto de venta';` — **ajustar para incluir la moneda** (`Tarjeta Bs.` cuando `BS`/`VES`, `Tarjeta USD` cuando `USD`) porque ahora `card` puede producir dos filas simultáneas en `DashboardInsightsCard` (`card + BS` y `card + USD`), evitando dos barras con exactamente la misma etiqueta `"Punto de venta"`.
   - [app/(dashboard)/_components/DashboardInsightsCard.tsx](file:///J:/Mis%20proyectos/kora/apps/web/src/app/(dashboard)/_components/DashboardInsightsCard.tsx): ya usa `key={`${row.method}-${row.currency}`}`; considerar elevar `positiveMethods.slice(0, 5)` a `slice(0, 7)` o agrupar menores en "Otros" si el negocio usa 6–7 combinaciones canal/moneda.
   - [app/(dashboard)/reportes/page.tsx](file:///J:/Mis%20proyectos/kora/apps/web/src/app/(dashboard)/reportes/page.tsx): actualmente renderiza el código crudo `row.method` (`card`, `pago_movil`, etc.) junto a `row.currency`. Ya funciona con `card + BS` y `card + USD`, y opcionalmente puede mostrar la etiqueta amigable (`Tarjeta`) manteniendo la columna `Moneda`.
   - [app/(dashboard)/page.tsx](file:///J:/Mis%20proyectos/kora/apps/web/src/app/(dashboard)/page.tsx): el widget de caja muestra `Efectivo USD`, `Efectivo Bs.` y `Total esperado (USD eq.)`; sigue siendo 100% correcto (no mezcla `card_usd` dentro de `Efectivo USD` y sí lo incluye en `Total esperado (USD eq.)`).

---

## 3. Lista Exacta de Archivos Afectados

### Nueva migración SQL
1. `supabase/migrations/00018_add_card_payment_method.sql` *(a crear)*

### Paquete `@kora/domain`
2. [packages/domain/src/mixed-payments.ts](file:///J:/Mis%20proyectos/kora/packages/domain/src/mixed-payments.ts)
3. [packages/domain/test/run-tests.mjs](file:///J:/Mis%20proyectos/kora/packages/domain/test/run-tests.mjs)

### Paquete `@kora/db`
4. [packages/db/src/types/database.ts](file:///J:/Mis%20proyectos/kora/packages/db/src/types/database.ts)
5. [packages/db/src/queries/cash-register.ts](file:///J:/Mis%20proyectos/kora/packages/db/src/queries/cash-register.ts)
6. [packages/db/test/services.test.mjs](file:///J:/Mis%20proyectos/kora/packages/db/test/services.test.mjs)

### Aplicación `apps/web`
7. [apps/web/src/app/actions/sales.ts](file:///J:/Mis%20proyectos/kora/apps/web/src/app/actions/sales.ts)
8. [apps/web/src/app/actions/cash-register.ts](file:///J:/Mis%20proyectos/kora/apps/web/src/app/actions/cash-register.ts)
9. [apps/web/src/lib/errors/backend-error.ts](file:///J:/Mis%20proyectos/kora/apps/web/src/lib/errors/backend-error.ts) *(mejora opcional de mapeo P0001 de pagos)*
10. [apps/web/src/app/(dashboard)/ventas/_lib/sales-helpers.ts](file:///J:/Mis%20proyectos/kora/apps/web/src/app/(dashboard)/ventas/_lib/sales-helpers.ts)
11. [apps/web/src/app/(dashboard)/ventas/_components/DeliveryNoteForm.tsx](file:///J:/Mis%20proyectos/kora/apps/web/src/app/(dashboard)/ventas/_components/DeliveryNoteForm.tsx)
12. [apps/web/src/app/(dashboard)/ventas/_components/RegisterRefundDialog.tsx](file:///J:/Mis%20proyectos/kora/apps/web/src/app/(dashboard)/ventas/_components/RegisterRefundDialog.tsx)
13. [apps/web/src/app/(dashboard)/caja/_lib/cash-helpers.ts](file:///J:/Mis%20proyectos/kora/apps/web/src/app/(dashboard)/caja/_lib/cash-helpers.ts)
14. [apps/web/src/app/(dashboard)/caja/_components/CashWorkspace.tsx](file:///J:/Mis%20proyectos/kora/apps/web/src/app/(dashboard)/caja/_components/CashWorkspace.tsx)
15. [apps/web/src/app/(dashboard)/caja/_components/CloseCashRegisterForm.tsx](file:///J:/Mis%20proyectos/kora/apps/web/src/app/(dashboard)/caja/_components/CloseCashRegisterForm.tsx)
16. [apps/web/src/app/(dashboard)/_lib/dashboard-helpers.ts](file:///J:/Mis%20proyectos/kora/apps/web/src/app/(dashboard)/_lib/dashboard-helpers.ts)
17. [apps/web/src/app/(dashboard)/_components/DashboardInsightsCard.tsx](file:///J:/Mis%20proyectos/kora/apps/web/src/app/(dashboard)/_components/DashboardInsightsCard.tsx) *(ajuste menor de límite `slice` si > 5 canales)*
18. [apps/web/src/app/(dashboard)/reportes/page.tsx](file:///J:/Mis%20proyectos/kora/apps/web/src/app/(dashboard)/reportes/page.tsx) *(opcional: etiqueta legible de método)*

### Pruebas `apps/web/test`
19. [apps/web/test/gap05-mixed-payments.test.mjs](file:///J:/Mis%20proyectos/kora/apps/web/test/gap05-mixed-payments.test.mjs)
20. [apps/web/test/cash-register.test.mjs](file:///J:/Mis%20proyectos/kora/apps/web/test/cash-register.test.mjs)
21. [apps/web/test/ui-sales-02.test.mjs](file:///J:/Mis%20proyectos/kora/apps/web/test/ui-sales-02.test.mjs)
22. [apps/web/test/ui-cash-03.test.mjs](file:///J:/Mis%20proyectos/kora/apps/web/test/ui-cash-03.test.mjs)
23. [apps/web/test/ui-foundation-01.test.mjs](file:///J:/Mis%20proyectos/kora/apps/web/test/ui-foundation-01.test.mjs)
24. [apps/web/test/backend-closure-gaps.test.mjs](file:///J:/Mis%20proyectos/kora/apps/web/test/backend-closure-gaps.test.mjs) *(verificar coherencia de `buildCommercialReportFromRows` con `card` en `BS` y `USD`)*

---

## 4. Lista Exacta de Objetos de Base de Datos Afectados

### Objetos a modificar en la migración
1. **Constraint:** `public.payments` → `payments_method_check` (añadir `'card'`).
2. **Constraint:** `public.delivery_note_refunds` → `delivery_note_refunds_method_check` (añadir `'card'`).
3. **Constraint:** `public.delivery_note_refunds` → `delivery_note_refunds_method_currency_check` (añadir `OR (method = 'card' AND currency IN ('USD', 'BS'))`).
4. **Función RPC:** `public.create_delivery_note(uuid, uuid, numeric, numeric, numeric, numeric, text, jsonb, jsonb)` (permitir `'card'` con `'USD'` o `'BS'`, clasificada como pago electrónico sin vuelto).
5. **Función RPC:** `public.register_delivery_note_refund(uuid, uuid, text, text, numeric, numeric, text)` (permitir `'card'` con `'USD'` o `'BS'`, conservando exactamente el orden de locks de `00006` y las validaciones de `tenants.is_active` y `has_tenant_role`).
6. **Función RPC:** `public.close_cash_register(uuid, uuid, jsonb, numeric, text)` (agregar `card_usd` y `card_bs` en agregación de pagos/reembolsos, saldos esperados, conteo validado, `expected_summary`, `counted_summary`, `diff_summary` y `v_total_counted_usd`).

### Objetos verificados SIN impacto
- **Tablas/columnas:** `payments.currency`, `payments.reference_code`, `delivery_notes.*`, `cash_register_sessions.*`, `cash_closures.*` (almacenan resúmenes en `jsonb`).
- **Triggers:** `payments_assign_cash_session`, `refunds_assign_cash_session`, `delivery_notes_assign_cash_session` (ninguno depende de `method`).
- **Funciones:** `void_delivery_note`, `open_cash_register`, `get_commercial_report`, `assign_open_cash_session`, `assign_delivery_note_session`.
- **Vistas:** todas las vistas existentes (0 dependencias de valores fijos de `method`).
- **Políticas RLS y privilegios:** se preservan exactamente los `REVOKE ALL ... FROM PUBLIC, anon, authenticated, service_role` y `GRANT EXECUTE ... TO authenticated` de cada RPC modificado.

---

## 5. Diseño Propuesto de la Migración SQL

**Archivo propuesto:** `supabase/migrations/00018_add_card_payment_method.sql`  
*(No creado todavía; borrador técnico de diseño para revisión previa.)*

### 5.1 Actualización de constraints (`ALTER TABLE`)

```sql
-- 1. public.payments: permitir 'card' en payments_method_check
ALTER TABLE public.payments
  DROP CONSTRAINT payments_method_check,
  ADD CONSTRAINT payments_method_check CHECK (
    method = ANY (ARRAY[
      'cash_usd'::text,
      'cash_bs'::text,
      'pago_movil'::text,
      'transfer_bs'::text,
      'usdt'::text,
      'card'::text,
      'customer_credit'::text
    ])
  );

-- 2. public.delivery_note_refunds: permitir 'card' en BS o USD
ALTER TABLE public.delivery_note_refunds
  DROP CONSTRAINT delivery_note_refunds_method_check,
  ADD CONSTRAINT delivery_note_refunds_method_check CHECK (
    method = ANY (ARRAY[
      'cash_usd'::text,
      'cash_bs'::text,
      'pago_movil'::text,
      'transfer_bs'::text,
      'usdt'::text,
      'card'::text
    ])
  );

ALTER TABLE public.delivery_note_refunds
  DROP CONSTRAINT delivery_note_refunds_method_currency_check,
  ADD CONSTRAINT delivery_note_refunds_method_currency_check CHECK (
    (method = 'cash_usd'::text AND currency = 'USD'::text)
    OR (method = 'cash_bs'::text AND currency = 'BS'::text)
    OR (method = 'pago_movil'::text AND currency = 'BS'::text)
    OR (method = 'transfer_bs'::text AND currency = 'BS'::text)
    OR (method = 'usdt'::text AND currency = 'USDT'::text)
    OR (method = 'card'::text AND currency = ANY (ARRAY['USD'::text, 'BS'::text]))
  );
```

### 5.2 Cambios en `public.create_delivery_note`

Preservando firma, `SECURITY DEFINER`, `SET search_path TO 'pg_catalog', 'public'`, `assert_tenant_feature_access(p_tenant_id, 'sales')`, orden de validación y auditoría:

- En validación de `v_pay.method`:
  ```sql
  IF v_pay.method IS NULL OR v_pay.method NOT IN (
    'cash_usd', 'cash_bs', 'pago_movil', 'transfer_bs', 'usdt', 'card'
  ) THEN
    RAISE EXCEPTION 'Método de pago no permitido: %', v_pay.method;
  END IF;
  ```
- En validación método–moneda:
  ```sql
  IF NOT (
    (v_pay.method = 'cash_usd' AND v_pay.currency = 'USD')
    OR (v_pay.method = 'cash_bs' AND v_pay.currency = 'BS')
    OR (v_pay.method = 'pago_movil' AND v_pay.currency = 'BS')
    OR (v_pay.method = 'transfer_bs' AND v_pay.currency = 'BS')
    OR (v_pay.method = 'usdt' AND v_pay.currency = 'USDT')
    OR (v_pay.method = 'card' AND v_pay.currency IN ('USD', 'BS'))
  ) THEN
    RAISE EXCEPTION 'La moneda % no corresponde al método de pago %', v_pay.currency, v_pay.method;
  END IF;
  ```
- Clasificación sin cambios: `IF v_pay.method IN ('cash_usd', 'cash_bs')` mantiene a `'card'` en `v_electronic_usd` (sin vuelto).
- `REVOKE ALL ...; GRANT EXECUTE ... TO authenticated;`.

### 5.3 Cambios en `public.register_delivery_note_refund`

Partiendo exactamente de la definición endurecida en `00006` (conservando el orden de locks `delivery_notes FOR UPDATE → INSERT delivery_note_refunds` y el acceso permitido con suscripción inactiva):

- Añadir `'card'` a la validación `p_method NOT IN (...)`.
- Añadir `OR (p_method = 'card' AND p_currency IN ('USD', 'BS'))` a la validación de par método–moneda.
- `REVOKE ALL ...; GRANT EXECUTE ... TO authenticated;`.

### 5.4 Cambios en `public.close_cash_register` (decisión de compatibilidad recomendada)

- **Agregación de pagos y reembolsos de tarjeta separados por moneda:**
  - `v_pay_card_usd`: `FILTER (WHERE p.method = 'card' AND p.currency = 'USD')`
  - `v_pay_card_bs`: `FILTER (WHERE p.method = 'card' AND p.currency = 'BS')`
  - `v_refund_card_usd`: `FILTER (WHERE r.method = 'card' AND r.currency = 'USD')`
  - `v_refund_card_bs`: `FILTER (WHERE r.method = 'card' AND r.currency = 'BS')`
  - `v_expected_card_usd := v_pay_card_usd - v_refund_card_usd`
  - `v_expected_card_bs := v_pay_card_bs - v_refund_card_bs`
- **Validación de `p_counted_summary` (retrocompatible durante despliegue):**
  - Exigir siempre las 5 claves base (`cash_usd`, `cash_bs`, `pago_movil_bs`, `transfer_bs`, `usdt`) y permitir opcionalmente `card_usd` y `card_bs` (rechazando cualquier clave desconocida fuera de esas 7), tomando `0` si el cliente aún no envía `card_usd`/`card_bs` **o** exigiendo explícitamente `card_usd`/`card_bs` si el despliegue de BD y web es coordinado.
  - **Recomendación:** aceptar las 5 claves obligatorias + `card_usd` y `card_bs` opcionales (default `0`, y exigir que no existan claves desconocidas mediante `NOT EXISTS (SELECT 1 FROM jsonb_object_keys(p_counted_summary) k WHERE k NOT IN (...))`). Ventaja: cero rotura si el backend SQL se aplica minutos antes que el frontend en staging/producción, y desde que la UI envía las 7 claves se validan y guardan todas.
- **Totales y JSONB persistidos:**
  - Incluir `'card_usd'` y `'card_bs'` en `v_expected_summary`, `v_counted_summary` y `v_diff_summary`.
  - Actualizar `v_total_counted_usd`:
    ```sql
    v_total_counted_usd := ROUND(
      v_counted_cash_usd
      + v_counted_card_usd
      + (
        v_counted_cash_bs
        + v_counted_pago_movil
        + v_counted_transfer_bs
        + v_counted_card_bs
      ) / p_closing_rate_bcv_usd
      + v_counted_usdt,
      2
    );
    ```
- `REVOKE ALL ...; GRANT EXECUTE ... TO authenticated;`.

---

## 6. Cambios Necesarios en TypeScript y UI

1. **Contratos multi-moneda (`@kora/domain` y `@kora/db`):**
   - Definir `SQL_PAYMENT_METHOD_ALLOWED_CURRENCIES` / `CANONICAL_PAYMENT_METHOD_ALLOWED_CURRENCIES`:
     - `cash_usd: ['USD']`
     - `cash_bs: ['BS']`
     - `pago_movil: ['BS']`
     - `transfer_bs: ['BS']`
     - `usdt: ['USDT']`
     - `card: ['BS', 'USD']`
   - Mantener `SQL_PAYMENT_METHOD_CURRENCY` / `CANONICAL_PAYMENT_METHOD_CURRENCY` únicamente como moneda por defecto (o reemplazar todos sus usos internos por `isAllowedSqlPaymentCurrency(method, currency)` y `getDefaultCurrencyForPaymentMethod(method)`).
2. **POS — `DeliveryNoteForm.tsx`:**
   - Añadir `currency: SqlPaymentCurrency` a cada fila de `PaymentDraft`.
   - Cuando el usuario elige **Tarjeta (`card`)**, mostrar un selector compacto de moneda (`Bs.` / `USD`, por defecto `BS`).
   - Al alternar `BS ↔ USD` en Tarjeta:
     - En `BS`: habilita campo de tasa (precargado con `defaultBcvRate`) y calcula equivalente en USD.
     - En `USD`: fija tasa en `1` y oculta campo de tasa (igual que `cash_usd`).
   - Mostrar campo `Referencia / lote (opcional)` con placeholder claro (ej. `"Referencia / nro. de aprobación (opcional)"`) y **nunca** solicitar ni almacenar PAN, CVV, fecha de vencimiento ni datos de tarjeta.
   - Botón `Completar` calcula el monto exacto pendiente en la moneda elegida (`BS` o `USD`).
   - Si el total pagado con `card` (o la suma de pagos electrónicos) supera el total de la venta, la vista previa muestra el error inmediato de `reconcileCanonicalPayments` (sin vuelto).
3. **Reembolsos — `RegisterRefundDialog.tsx`:**
   - Si se habilita `card` en devoluciones, mostrar el mismo selector `Bs.` / `USD` cuando `method === 'card'`, actualizando `exchangeRate` automáticamente al cambiar moneda.
4. **Caja — `CashWorkspace.tsx` y `CloseCashRegisterForm.tsx`:**
   - En `Saldo esperado por canal y moneda`, separar claramente el bloque de **Efectivo físico** (`Efectivo USD`, `Efectivo Bs.`) del bloque de **Medios digitales y tarjeta** (`Pago móvil`, `Transferencia Bs.`, `Tarjeta Bs.`, `Tarjeta USD`, `USDT`).
   - En `CloseCashRegisterForm.tsx`, colocar `Tarjeta Bs.` y `Tarjeta USD` exclusivamente dentro de **"Verificación de medios digitales y punto de venta"** (nunca en "Conteo de efectivo físico en caja"), prellenados con el saldo esperado para confirmación rápida del cierre de lote del POS bancario.
   - En `computeSessionFinancialOverview`, mantener `Efectivo USD` (`cash_usd`) claramente distinguido de `Tarjeta USD` (`card_usd`) para que el cajero nunca confunda efectivo físico en gaveta con liquidaciones bancarias en USD.
5. **Dashboard y Reportes:**
   - En `dashboard-helpers.ts`, actualizar `formatDashboardPaymentMethod('card', currency)` para devolver `'Tarjeta Bs.'` cuando `currency === 'BS' | 'VES'` y `'Tarjeta USD'` cuando `currency === 'USD'`.
   - En `DashboardInsightsCard.tsx`, ampliar el slice visible para no recortar canales cuando coexistan más de 5 combinaciones método/moneda.

---

## 7. Riesgos de Compatibilidad

| Área | Nivel de riesgo | Análisis y mitigación |
| :--- | :---: | :--- |
| **Aperturas y cierres de caja (`close_cash_register`)** | **ALTO** | **Principal riesgo.** Si se activa `card` en ventas sin actualizar `close_cash_register` y `getCashRegisterSessionSummary`, `total_expected_usd` incluiría tarjetas pero `counted_summary` no, provocando faltantes falsos en todos los cierres. **Mitigación:** actualizar ambos en la misma migración `00018` y hacer retrocompatible la lectura de `cash_closures` históricos (donde `card_usd`/`card_bs` no existían en JSONB → `parseCashSummaryJson` los normaliza a `0`). |
| **Pagos mixtos y vuelto** | **MEDIO** | Cualquier código que derive `currency` exclusivamente desde `method` (6 sitios identificados en §2.1) fallaría al recibir `card` en `USD` vs `BS`. **Mitigación:** migrar los 6 puntos a validación `allowedCurrencies` y moneda explícita por línea de pago. El cálculo de vuelto no se ve afectado porque `card` es electrónico. |
| **Reembolsos y anulaciones** | **MEDIO** | `void_delivery_note` funciona sin cambios. Para `register_delivery_note_refund`, si no se actualiza junto con `payments`, no se podría registrar una devolución/reverso por tarjeta en una venta anulada pagada con tarjeta (aunque sí podría devolverse por efectivo/transferencia). **Mitigación:** incluir `card` (`BS`/`USD`) en `delivery_note_refunds` y `register_delivery_note_refund` en la misma migración `00018`. |
| **Ventas históricas** | **BAJO / NULO** | Ningún registro histórico cambia. Los snapshots `method`, `currency`, `amount_original`, `exchange_rate_used` y `amount_usd_equivalent` permanecen inmutables. |
| **Reportes existentes (`get_commercial_report`)** | **BAJO** | SQL ya agrupa dinámicamente por `(method, currency)`. Solo requiere etiquetado diferenciado en UI (`Tarjeta Bs.` vs `Tarjeta USD`) para evitar etiquetas duplicadas en el Dashboard. |
| **Suscripciones y permisos (RBAC / RLS)** | **NULO** | Ninguna política RLS ni entitlement depende de `payments.method`. Se preservan exactamente `assert_tenant_feature_access(..., 'sales')`, roles `owner`/`admin`/`cajero` (ventas/caja) y `owner`/`admin` (reembolsos), y el cierre permitido con suscripción vencida. |
| **`supabase/database.types.generated.ts`** | **NULO (verificación recomendada)** | **No es estrictamente necesario modificarlo** porque la migración solo modifica `CHECK` constraints y cuerpos de funciones existentes (`payments.method` sigue siendo `string`, `p_payments` y `p_counted_summary` siguen siendo `Json`, sin columnas ni `ENUM` nuevos). Sin embargo, se recomienda ejecutar `supabase gen types` tras aplicar la migración en staging para confirmar 0 drift. |

---

## 8. Orden Recomendado de Implementación

1. **Confirmar decisiones de alcance con el propietario:**
   - Confirmar que `card` también se habilita en reembolsos (`delivery_note_refunds` / `register_delivery_note_refund`).
   - Confirmar los nombres de clave JSONB en `cash_closures` (`card_usd` y `card_bs`) y su manejo retrocompatible opcional en `close_cash_register`.
2. **Migración SQL local:** crear `supabase/migrations/00018_add_card_payment_method.sql` (solo local; sin aplicar a staging aún) con las actualizaciones de constraints + `create_delivery_note` + `register_delivery_note_refund` + `close_cash_register`, más verificación estática de privilegios y lock ordering.
3. **Capa `@kora/domain`:** actualizar `mixed-payments.ts` (soporte `card` / `CARD` multi-moneda `BS`/`USD`, electrónico sin vuelto) y ampliar `packages/domain/test/run-tests.mjs`.
4. **Capa `@kora/db`:** actualizar `types/database.ts` y `queries/cash-register.ts` (`ExpectedCashSummary` con `card_usd`/`card_bs`), y ampliar `packages/db/test/services.test.mjs`.
5. **Server Actions (`apps/web`):** actualizar `actions/sales.ts`, `actions/cash-register.ts` y mapeo de errores en `backend-error.ts`.
6. **UI de Ventas, Caja, Dashboard y Reportes:** actualizar `sales-helpers.ts`, `DeliveryNoteForm.tsx`, `RegisterRefundDialog.tsx`, `cash-helpers.ts`, `CashWorkspace.tsx`, `CloseCashRegisterForm.tsx`, `dashboard-helpers.ts`, `DashboardInsightsCard.tsx` y `reportes/page.tsx`.
7. **Suite de pruebas y validación local:** añadir pruebas en `apps/web/test/*`, ejecutar tests de los 3 paquetes, `check-types`, `web build`, verificación Tailwind v4 e `impeccable detect`.
8. **Preflight y aplicación controlada en staging:** aplicar `00018` en staging tras preflight dedicado, verificar tipos generados (`database.types.generated.ts`) y ejecutar prueba E2E de venta mixta con tarjeta (`BS` y `USD`), movimientos en caja, arqueo/cierre y reporte comercial.

---

## 9. Tests que Deberán Añadirse

### 9.1 `@kora/domain` (`packages/domain/test/run-tests.mjs`)
- Pago exacto con `card` en `BS` (conversión con tasa) y `card` en `USD` (tasa 1).
- Pago con `card` rechazado con moneda `USDT`.
- `card` > total de venta → `isValidCombination: false` (nunca genera vuelto).
- Venta mixta `card` (`BS` o `USD`) + `cash_usd` / `cash_bs` con vuelto calculado exclusivamente desde el efectivo.
- Venta mixta combinando dos líneas `card` (`card` en `BS` + `card` en `USD`) en la misma nota.

### 9.2 `@kora/db` (`packages/db/test/services.test.mjs`)
- `createDeliveryNote` serializando `card` en `BS` (con `exchange_rate_used` y `reference_code`) y `card` en `USD`.
- `registerDeliveryNoteRefund` con `card` en `BS` y `USD`.
- `getCashRegisterSessionSummary` con pagos y reembolsos `card` en `BS` y `USD`: verifica que `expectedSummary.card_usd` y `expectedSummary.card_bs` se separan del efectivo físico (`cash_usd`, `cash_bs`) y cuadran exactamente con `totalExpectedUsd`.
- `closeCashRegister` enviando `card_usd` y `card_bs` en `countedSummary`.

### 9.3 `apps/web` (`apps/web/test/`)
- **`gap05-mixed-payments.test.mjs`:**
  - `createDeliveryNoteAction` con `card` en `BS` (exige tasa > 0), `card` en `USD` (tasa 1), rechazo de `card` en `USDT`, venta mixta `card + efectivo` con vuelto válido, bloqueo cuando `card` supera el total, preservación de `reference_code`.
  - `registerDeliveryNoteRefundAction` con `card` en `BS` y `USD`, y rechazo con `USDT`.
- **`cash-register.test.mjs`:**
  - `closeCashRegisterAction` con los 7 canales (`cash_usd`, `cash_bs`, `pago_movil_bs`, `transfer_bs`, `usdt`, `card_usd`, `card_bs`) y validación de valores negativos/vacíos en `card_usd`/`card_bs`.
  - `parseCashSummaryJson` sobre cierres históricos antiguos (solo 5 claves) normalizando `card_usd: 0` y `card_bs: 0` sin error.
  - `computeClosingPreview` verificando conversión de `card_usd` y `card_bs` a `totalCountedUsd` y cálculo de diferencias.
- **`ui-sales-02.test.mjs` y `ui-cash-03.test.mjs`:**
  - `computeRemainingForPaymentMethod` con `card` en `BS` y `USD`.
  - `computeSessionFinancialOverview` manteniendo `Efectivo USD` separado de `Tarjeta USD`.
  - `buildSessionMovements` y `filterSessionMovements` buscando `"tarjeta"` en `BS` y `USD`.
- **`ui-foundation-01.test.mjs` y `backend-closure-gaps.test.mjs`:**
  - `formatDashboardPaymentMethod('card', 'BS')` → `'Tarjeta Bs.'` y `formatDashboardPaymentMethod('card', 'USD')` → `'Tarjeta USD'`.
  - `buildCommercialReportFromRows` produciendo filas independientes `('card', 'BS')` y `('card', 'USD')` coherentes con caja.
- **Prueba estática de migración `00018`:** verificar `SECURITY DEFINER`, `SET search_path TO 'pg_catalog', 'public'`, `REVOKE ALL` / `GRANT EXECUTE TO authenticated`, preservación del orden de locks de `00006` y ausencia de escrituras en `auth.users` o grants a `service_role`.
