# Informe Técnico — Fase 4.2: Tasas de Cambio e Integración Centralizada BCV

**Fecha:** 2026-12-02  
**Defecto resuelto:** `DEF-QA-02` (desajuste entre presets de UI en `/tasas` y contrato SQL) + arquitectura de integración automática centralizada BCV.  
**Entorno intervenido:** Repositorio local exclusivamente (sin SQL remoto, sin cambios de `.env`, sin despliegues).

---

## 1. Diagnóstico y corrección de `DEF-QA-02`

- **Causa raíz:** `RateForm.tsx` exponía los atajos `USD_BCV`, `EUR_BCV`, `USDT_BINANCE`, `PARALLEL` y `CUSTOM`, mientras que `createExchangeRateAction` y `public.register_exchange_rate` solo admiten los códigos canónicos `bcv_usd`, `euro` y `usdt`.
- **Solución:**
  - Se centralizó el catálogo tipado `EXCHANGE_RATE_PRESETS` y el normalizador `normalizeExchangeRateCode` en `packages/domain/src/exchange-rates.ts`.
  - Se reemplazaron los presets inválidos en `apps/web/src/app/(dashboard)/tasas/_components/RateForm.tsx` por un selector canónico (`bcv_usd`, `euro`, `usdt`) con botones rápidos alineados al backend.
  - `createExchangeRateAction` normaliza códigos admitidos, valida decimales positivos sin errores de punto flotante (`parsePositiveRateDecimal`) y rechaza explícitamente `PARALLEL`, `CUSTOM` o códigos arbitrarios.
  - `QuickRateCalculator.tsx` y `layout.tsx` consumen las tasas operativas resueltas con etiquetas legibles (`BCV USD`, `BCV EUR`, `USDT`).

---

## 2. Arquitectura de integración BCV centralizada

### 2.1 Fuente externa y transparencia
- **Endpoint configurado:** `https://bcv.today/api/v1/rate.json` (referencia: `https://bcv.today/api/`, repositorio `grupoclip/bcv-api`).
- **Transparencia explícita:** La interfaz y el proveedor (`BcvTodayRateProvider`) etiquetan explícitamente la fuente como **`bcv.today (espejo externo no oficial del BCV)`** (`isOfficialGovernmentApi: false`).
- **Desacoplamiento:** Toda la lógica depende de la interfaz `OfficialRateProvider` (`apps/web/src/lib/rates/official-rate-provider.ts`), permitiendo cambiar de proveedor sin tocar el servicio de sincronización, la base de datos ni la UI.
- **Alcance estricto de monedas:** Solo extrae y persiste `USD` (`bcv_usd`) y `EUR` (`euro`). Jamás consulta, persiste ni infiere tasas paralelas ni USDT desde fuentes externas; `usdt` se mantiene estrictamente manual por negocio.
- **Precisión y validación:** Rechaza payloads no JSON, campos faltantes, valores `<= 0`, `NaN`, `Infinity`, no numéricos o fechas calendario inválidas (`effective_date`), preservando 6 decimales exactos (`numeric(18, 6)`). Timeout acotado (`8000 ms` por defecto con `AbortController`).

### 2.2 Separación entre tasa informativa, tasa operativa y snapshot comercial
1. **Tasa informativa global (`official_exchange_rates`):** Referencia BCV USD y EUR centralizada a nivel plataforma, con fecha valor (`effective_date`), última sincronización exitosa y estado de vigencia (`fresh` / `stale` / `unavailable`).
2. **Tasa operativa del negocio (`resolveEffectiveTenantRates`):**
   - Por defecto cada negocio hereda la referencia oficial global para `bcv_usd` y `euro` sin copiar filas por tenant.
   - Si el negocio registra un ajuste manual excepcional en `public.exchange_rates` más reciente que la tasa oficial global, aplica **solo a ese tenant** (`origin: 'tenant_manual_override'`), manteniendo visible la referencia oficial BCV subyacente.
   - `usdt` siempre proviene exclusivamente del registro manual aislado del negocio (`origin: 'tenant_manual'`).
3. **Snapshot comercial inmutable (`delivery_notes` / `payments`):**
   - `createDeliveryNoteAction` captura las tasas efectivas vigentes (`rateBcvUsd`, `rateEuro`, `rateUsdt`) al emitir cada nota de entrega, y cada pago guarda su `exchange_rate_used`.
   - Ninguna sincronización o cambio posterior de tasas modifica ventas, cobros, reportes ni arqueos históricos.

---

## 3. Política de persistencia mínima y migración local `00017`

- **Archivo local preparado (NO aplicado remotamente):** `supabase/migrations/00017_global_official_rates_and_inventory_audit.sql`.
- **Justificación:** `public.exchange_rates` es estrictamente multi-tenant (`tenant_id NOT NULL` + RLS por membresía). Centralizar la tasa oficial BCV sin duplicar filas por cada negocio exige un almacén global de solo lectura para tenants.
- **Objetos introducidos en `00017`:**
  - `public.official_exchange_rates`: guarda **solo** cambios reales de `bcv_usd`/`euro`. Si la fecha valor y el valor decimal exacto son iguales, **0 escrituras**. Si cambia el valor en la misma fecha valor, inserta una nueva revisión trazable (`revision + 1`, `is_correction = true`, `supersedes_id`). Si llega una fecha valor anterior a la vigente, se ignora sin degradar la tasa activa.
  - `public.official_rate_sync_state`: una única fila por proveedor (`provider_id`) con `last_attempt_at`, `last_success_at`, `last_status`, `last_effective_date` y `last_error`. No se almacenan logs HTTP ni payloads crudos.
  - Vista `public.v_latest_official_exchange_rates` (`security_invoker = true`).
  - RPCs `SECURITY DEFINER` (`sync_official_exchange_rates` y `record_official_rate_sync_failure`) con `pg_advisory_xact_lock` contra concurrencia, ejecutables exclusivamente por `service_role` o `platform_admin` (`42501` para cualquier usuario tenant).
  - RLS habilitado: `SELECT` para `authenticated`, cero permisos de escritura directa para `anon` o `authenticated`.
- **Degradación segura antes de desplegar `00017`:** `getLatestOfficialExchangeRates` y `getOfficialRateSyncState` detectan tablas ausentes (`42P01` / `PGRST205`) y degradan limpiamente a las tasas manuales del negocio sin errores en `/tasas`, `/`, `/ventas` ni `/caja`.

---

## 4. Política horaria inteligente (Venezuela) y protección de ejecución

- **Zona horaria:** `America/Caracas` (UTC-4).
- **Reglas (`evaluateOfficialRateSchedule`):**
  - Solo días hábiles bancarios (lunes a viernes), excluyendo feriados nacionales fijos y feriados configurables mediante `KORA_BCV_EXTRA_HOLIDAYS` (`YYYY-MM-DD` separados por coma).
  - Ventana horaria por defecto: **16:00 a 19:59 hora de Caracas** (para ejecuciones cada hora 16:00, 17:00, 18:00 y 19:00).
  - Fuera de ventana, en fines de semana o feriados no realiza peticiones HTTP externas ni escrituras en BD.
  - Protección de concurrencia en proceso (`single-flight`) + lock transaccional `pg_advisory_xact_lock` en PostgreSQL.
- **Endpoint protegido:** `POST /api/internal/official-rates/sync` (`apps/web/src/app/api/internal/official-rates/sync/route.ts`).
  - Autoriza únicamente secreto de cron (`KORA_RATES_SYNC_SECRET` o `CRON_SECRET` validado con `timingSafeEqual`) o sesión autenticada de `platform_admin`.
  - Nunca se ejecuta desde la carga de páginas ni por negocio/usuario.

---

## 5. Estado real del scheduler automático (IMPORTANTE)

- **Estado actual del scheduler:** **PENDIENTE DE CONFIGURACIÓN EN INFRAESTRUCTURA.**
- Tras inspeccionar el repositorio se confirmó que **no existe** `vercel.json`, ni `.github/workflows`, ni Supabase Edge Functions ni `pg_cron` desplegado.
- El proveedor, servicio centralizado, migración local `00017` y endpoint protegido están implementados y probados localmente, pero **la sincronización periódica automática no estará activa hasta que el equipo configure:**
  1. Aplicar `00017_global_official_rates_and_inventory_audit.sql` en el proyecto Supabase destino.
  2. Definir la variable secreta de servidor `KORA_RATES_SYNC_SECRET` (o `CRON_SECRET`) en el entorno de hosting.
  3. Configurar un scheduler externo (Vercel Cron, GitHub Actions o cron del proveedor) que invoque `POST /api/internal/official-rates/sync` cada hora de lunes a viernes entre 20:00 y 23:00 UTC (16:00–19:00 `America/Caracas`) con cabecera `Authorization: Bearer <KORA_RATES_SYNC_SECRET>`.

---

## 6. Validación automatizada

- Suite dedicada: `apps/web/test/exchange-rates-bcv.test.mjs` (11 bloques cubriendo los 15 escenarios clave: presets, normalización, precisión decimal, rechazo de payloads/fechas inválidos, fallo HTTP y timeout preservando tasa válida, cero escrituras cuando no hay cambios, nueva fecha valor, corrección trazable en misma fecha, rechazo de fecha anterior, ventana horaria/fines de semana/feriados/frescura, concurrencia single-flight, centralización global con aislamiento entre tenants, seguridad del endpoint, snapshots comerciales y auditoría estática de `00017`).
- Resultado: **PASS (100%)**.
