# Kora POS — QA-01: Informe de Validación Integral E2E del Negocio

**Fecha:** 2026-12-01  
**Entorno:** Local (`http://localhost:3000`, Next.js 15.5.29 dev) conectado exclusivamente a Supabase **STAGING** (`kora-pos-staging` / `cnezjenbqwmljvnndjhx`).  
**Alcance y reglas cumplidas:** Diagnóstico y validación integral exclusivamente por interfaz gráfica + verificación de integridad de base de datos en **solo lectura**. Sin acceso a producción, sin migraciones, sin SQL de escritura, sin cambios de código, sin cambios de `.env`, sin operaciones Git y sin crear negocios ni usuarios nuevos.

---

## 1. Resumen ejecutivo

**Veredicto global para salida a MVP:** **NO APTO (BLOCKED / FAIL en flujo comercial principal)**

Aunque varios módulos del núcleo administrativo y de inventario funcionan con solidez y mantienen buena integridad transaccional en PostgreSQL (autenticación, contexto de negocio, configuración, categorías con bloqueo al eliminar, creación de productos, alertas de stock mínimo, kardex de entradas/mermas y aislamiento de `/platform`), **hoy una persona no puede completar una venta real de principio a fin en Kora POS desde la interfaz gráfica**.

### Hallazgos bloqueantes para el MVP
1. **[CRITICAL] Bloqueo total de ventas por falta de UI de Caja (`/caja` es un placeholder):** el backend (`create_delivery_note`) exige correctamente una sesión de caja abierta para emitir ventas (`"Debes tener una sesión de caja abierta para realizar esta operación."`), pero `/caja` únicamente muestra un marcador de posición con el botón `Realizar Cierre` deshabilitado y **cero controles para abrir o cerrar caja**. Resultado: **ningún usuario puede vender ni cerrar turno desde la UI**.
2. **[CRITICAL] Módulo de Clientes (`/clientes`) en placeholder y ausencia total de UI de Proveedores (`/proveedores` 404):** `/clientes` muestra un botón `Nuevo Cliente` deshabilitado y sin formulario ni tabla (tampoco informa que el plan `Base` tiene `customers: false`). `/proveedores` devuelve `HTTP 404`.
3. **[CRITICAL] Atajos de Tasas de Cambio (`/tasas`) completamente rotos:** los 5 botones de atajo (`USD_BCV`, `EUR_BCV`, `USDT_BINANCE`, `PARALLEL`, `CUSTOM`) y el placeholder del campo envían códigos que el servidor rechaza con `"Código de moneda no permitido. Usa bcv_usd, euro o usdt."`. Solo funciona si el usuario descubre manualmente el código `bcv_usd` en minúsculas.
4. **[HIGH] Desincronización de estado en el formulario de Ventas tras un error (`DeliveryNoteForm.tsx`):** cuando el servidor devuelve un error al emitir una nota, React 19 reinicia visualmente los `<select>` (`Producto 1`, `Producto 2`, `Efectivo USD`) mientras conserva los montos/moneda `BS` y el resumen `Subtotal: $11.00`, dejando la interfaz en estado inconsistente si el usuario reintenta.
5. **[HIGH] Dashboard principal (`/`) con datos placeholder falsos:** muestra `"Scaffolding base..."`, `Tasa BCV Vigente: Placeholder Bs.` (pese a existir `bcv_usd: 50.00 Bs.` en el header), `Ventas del Día: $0.00` y **`Estado de Caja: Abierta`** cuando existen `0` sesiones abiertas en PostgreSQL.
6. **[HIGH] Catálogo de Inventario sin búsqueda ni edición de productos:** `/inventario` solo permite crear productos y activar/desactivar (`Desactivar`), sin buscador por nombre/SKU ni formulario para editar precio, costo, categoría o stock mínimo de un producto existente.

---

## 2. Entorno y negocio utilizados

- **Aplicación web:** `http://localhost:3000` (servidor Next.js local en ejecución contra `.env.local` apuntando a `https://cnezjenbqwmljvnndjhx.supabase.co`).
- **Proyecto Supabase:** `kora-pos-staging` (`cnezjenbqwmljvnndjhx`). Producción (`fbcbdbsmvufgucptdmna`) no fue consultada ni tocada.
- **Negocio utilizado (preexistente):**
  - **Nombre:** `Negocio Ejemplo` (`e43e5228-7ab7-49f5-ba35-b9c79f484a0d`)
  - **RIF:** `J-12345678` · **Activo:** `true` · **IVA por defecto:** `0.00%`
  - **Suscripción activa:** Plan `Base` (`111111`), estado `active`, vigencia hasta `2027-01-02`, `max_users = 1`
  - **Entitlements del plan:** `sales: true`, `inventory: true`, `cash_register: true`, `exchange_rates: true`, `team: true`, **`customers: false`**, **`suppliers: false`**
- **Cuenta utilizada (preexistente):** `negocio@ejemplo.com` (`Usuario Ejemplo`, `27d1ebfe-6bba-4247-a3f4-c7c88bb5e27d`, rol `owner`, `is_platform_admin = false`).
- **Otras cuentas en staging:** únicamente `qa-platform-admin@kora-staging.example.com` (`platform_admin`, `0` membresías de negocio). No existen cuentas preexistentes con rol `cajero` ni `almacen`.
- **Datos de QA creados únicamente por interfaz gráfica (prefijo `QA01`):**
  - Tasa de cambio: `bcv_usd = 50.00` (`QA01 Tasa bcv_usd manual`).
  - Categoría: `QA01 Bebidas` (`e6e5bc75-7923-4345-8f7c-a685feeeea51`, descripción editada a `Categoria QA-01 editada`).
  - Productos: `QA01 Agua Mineral 500ml` (`QA01-AGUA-500`, costo `$1.20`, precio `$2.50`, min `3`, stock final `13`) y `QA01 Cafe Molido 250g` (`QA01-CAFE-250`, costo `$3.50`, precio `$6.00`, min `5`, stock final `2`).
  - Movimientos manuales: `+10` (`purchase_in`), `+2` (`purchase_in`), `+5` (`purchase_in`), `-2` (`waste`).

---

## 3. Herramientas de automatización empleadas

- **Playwright en el repositorio:** no instalado en `package.json` ni `apps/web/package.json`.
- **Conector integrado de navegador (`chrome_devtools`):** incompatible con Brave (requiere el archivo `DevToolsActivePort` en la ruta fija de Google Chrome estable `AppData\Local\Google\Chrome\User Data\DevToolsActivePort`).
- **Herramienta utilizada (autorizada por el propietario):** **`playwright-core`** ejecutado de forma aislada fuera del repositorio (en directorio scratch), conectado vía **WebSocket CDP directo** (`ws://127.0.0.1:9222/devtools/browser/...` leído en solo lectura desde `DevToolsActivePort` de **Brave Browser 158.1.100.59**) sobre la sesión autenticada real del propietario, sin alterar perfiles, cookies ni dependencias del proyecto.
- **Verificación de Fase 3:** consultas `SELECT` estrictamente de solo lectura vía MCP `supabase-staging`.

---

## 4. Matriz de pruebas (PASS / FAIL / BLOCKED / NOT TESTED)

| Bloque | Caso de prueba | Estado | Evidencia / Detalle |
| :---: | :--- | :---: | :--- |
| **A** | Sesión autenticada (`negocio@ejemplo.com`) y negocio activo (`Negocio Ejemplo`) | **PASS** | Header muestra `Negocio Ejemplo \| RIF: J-12345678 \| Rol: Owner \| negocio@ejemplo.com`. Contexto conservado al navegar por las 11 rutas. |
| **A** | Carga de Dashboard principal (`/`) con métricas reales del negocio | **FAIL** | Carga HTTP 200 pero muestra texto `"Scaffolding base..."`, `Tasa BCV Vigente: Placeholder Bs.`, `Ventas del Día: $0.00` y `Estado de Caja: Abierta` (falso). |
| **B** | Revisión y validación de `/configuracion` (campos obligatorios, IVA > 100 y guardado) | **PASS** | HTML5 bloquea nombre vacío (`"Completa este campo"`) e IVA `150` (`"menor de o igual a 100"`). Guardar configuración responde `"Configuración del negocio actualizada correctamente."`. |
| **B** | Tasas de cambio (`/tasas`) usando atajos de moneda (`BCV Dólar (USD)`) | **FAIL** | El botón `BCV Dólar (USD)` rellena `USD_BCV` y el servidor rechaza con `"Código de moneda no permitido. Usa bcv_usd, euro o usdt."` y borra el formulario. |
| **B** | Tasas de cambio (`/tasas`) escribiendo código `bcv_usd` manualmente + persistencia | **PASS** | `bcv_usd = 50` guarda con `"Tasa guardada y aplicada exitosamente."`, persiste tras recarga, actualiza header (`bcv_usd: 50.00 Bs.`) y se autocompleta (`50`) en `/ventas` al elegir `Pago móvil (Bs.)`. |
| **B** | Validación de tasa inválida (`0`) en `/tasas` | **PASS** | Bloqueada por validación (`min="0.0001"`, `"El valor debe ser mayor de o igual a 0,0001"`). |
| **C** | Categorías: validación, creación (`QA01 Bebidas`), edición y bloqueo al eliminar con productos | **PASS** | Creada, editada (`Categoria QA-01 editada`), persistida en BD y bloqueo verificado: `"No se puede eliminar la categoría porque tiene productos asociados."`. |
| **C** | Productos: validación, creación de 2 productos (`QA01 Agua Mineral 500ml` y `QA01 Cafe Molido 250g`), listado y persistencia | **PASS** | Validación bloquea nombre vacío y precio `-5`. Ambos productos creados, asignados a `QA01 Bebidas`, listados correctamente y persistidos tras recarga. *(Stock inicial es 0 por diseño de kardex).* |
| **C** | Alertas de stock mínimo en `/inventario` | **PASS** | Muestra `QA01 Cafe Molido 250g: 2 und (faltan 3)` al quedar por debajo de `min_stock_alert = 5`, y desaparece para `QA01 Agua Mineral 500ml` al subir a `13` (`min = 3`). |
| **C** | Filtro por categoría y manejo de UUID inválido en `/inventario?category=...` | **PASS** | `QA01 Bebidas` muestra 2 productos; `Sin categoría` muestra 0; `?category=invalid-uuid` muestra alerta segura `"El identificador de categoría indicado no es un UUID válido."`. |
| **C** | Búsqueda de productos por nombre/SKU en `/inventario` | **FAIL** | No existe campo de búsqueda en la interfaz (`hasSearchInput = false`). |
| **C** | Edición de productos existentes desde `/inventario` | **FAIL** | La tabla solo ofrece `Desactivar`/`Activar`; no existe botón ni formulario de edición en UI (pese a existir `updateProductAction` en backend). |
| **D** | Inventario: validación de cantidades inválidas (`0`, `-5`) y salida con stock insuficiente | **PASS** *(con defecto de mensaje)* | `0` y `-5` bloqueados por validación (`min="0.0001"`). Salida `waste = 5` con stock `0` rechazada en servidor sin crear movimiento, pero con mensaje erróneo `"No hay stock suficiente para completar la venta."`. |
| **D** | Inventario: registro de entradas (`+10`, `+2`, `+5`), salida (`waste -2`), kardex y persistencia | **PASS** | Stock actualizado exactamente (`0 → 10 → 15 → 13` en Agua; `0 → 2` en Café), 4 filas en `Kardex reciente`, persistido tras recarga y conciliado 100% con BD. |
| **E** | Clientes: crear, consultar y editar desde `/clientes` | **FAIL** | `/clientes` es un placeholder estático con botón `Nuevo Cliente` `disabled`, cero formularios y cero listado. No informa restricción de plan (`customers: false`). |
| **E** | Proveedores: crear y gestionar desde la interfaz | **FAIL** | `/proveedores` devuelve `HTTP 404`; no existe enlace ni sección de proveedores en el menú ni en `/inventario` (solo existe `actions/suppliers.ts` sin UI). |
| **F** | Caja: abrir sesión de caja con saldo inicial y ver estado | **FAIL** | `/caja` es un placeholder estático con botón `Realizar Cierre` `disabled`. No existe UI para abrir turno ni ver saldo/estado de caja. |
| **G** | Ventas: selección de productos, cantidades, cálculo de totales, pagos mixtos y validación de stock | **PASS** *(pre-emisión)* / **FAIL** *(al error)* | Preview calcula exacto (`Subtotal: $11.00`, `IVA: $0.00`, `Total est.: $11.00`, `Pago exacto: $11.00`), autocompleta tasa `50` en `Pago móvil (Bs.)` y rechaza sobreventa (`qty 999` → `"No hay stock suficiente para completar la venta."`). **FAIL UI:** tras error de servidor, los `<select>` se reinician visualmente desincronizándose del estado React. |
| **G** | Ventas: emitir venta real, descuento de inventario, registro de pagos e historial | **BLOCKED** | Bloqueado por **DEF-QA-01 (`/caja` sin UI de apertura)**: al pulsar `Emitir nota`, el servidor rechaza con `"Debes tener una sesión de caja abierta para realizar esta operación."`. Stock no se descontó indebidamente (`13` y `2` intactos) y no se crearon registros huérfanos. |
| **H** | Cierre de caja: ejecutar cierre, cantidades contadas, diferencias y bloqueo tras cierre | **BLOCKED** | Bloqueado por **DEF-QA-01**: `/caja` no implementa apertura ni cierre con arqueo. *(Sí se confirmó indirectamente que el backend bloquea ventas cuando no hay caja abierta).* |
| **I** | Reportes comerciales (`/reportes`): carga, filtros y contraste contra operaciones | **PASS** *(carga y filtros)* / **BLOCKED** *(contraste con venta)* | La página y el filtro `Desde`/`Hasta` + `Consultar` cargan sin error (`$0,00` en todas las tarjetas, consistente con 0 ventas completadas). El contraste con una venta real quedó **BLOCKED** por **DEF-QA-01**. |
| **J** | Aislamiento de `/platform` para cuenta `owner` no `platform_admin` | **PASS** | Navegar a `/platform` redirige inmediatamente fuera (`/select-tenant` → `/`), sin exponer controles de plataforma. |
| **J** | Inspección de `/equipo`, `/perfil` y `/bitacora` | **PASS** *(con observaciones UX/auditoría)* | Cargan correctamente. `/equipo` muestra rol `owner` y lista de códigos; `/perfil` muestra identidad y cambio de contraseña; `/bitacora` muestra 11 registros auditados. |
| **J** | Pruebas en vivo de restricciones para roles `cajero` y `almacen` | **BLOCKED** | No existen cuentas preexistentes de `cajero` ni `almacen` en staging, el plan tiene `max_users = 1` (cupo lleno 1/1) y las reglas prohíben crear usuarios o alterar roles/plan. |

### Distinción explícita de cobertura
- **Probada y aprobada (PASS):** Autenticación y contexto de negocio; `/configuracion`; registro manual de `bcv_usd` en `/tasas` y autocompletado en `/ventas`; CRUD y bloqueo de borrado de categorías; alta de productos, filtro por categoría, UUID inválido y alertas de stock mínimo; entradas/mermas de inventario y kardex; validación de sobreventa y cálculo de pagos mixtos en `/ventas`; carga y filtro de `/reportes`; bloqueo de `/platform` para no `platform_admin`; carga de `/equipo`, `/perfil` y `/bitacora`; integridad relacional y aislamiento multi-tenant en PostgreSQL.
- **Probada y fallida (FAIL):** Dashboard `/` con placeholders falsos; atajos de `/tasas` rechazados por backend; falta de buscador y edición de productos en `/inventario`; desincronización de `<select>` tras error en `/ventas`; `/clientes` placeholder; `/proveedores` 404; `/caja` placeholder (sin apertura ni cierre).
- **Bloqueada (BLOCKED):** Emisión efectiva de venta con descuento de stock y registro de pagos (bloqueada por ausencia de UI para abrir caja en `/caja`); cierre de caja y diferencias (bloqueado por `/caja` placeholder); contraste de `/reportes` con una venta completada (bloqueado por imposibilidad de emitir venta); validación en vivo con cuentas `cajero` y `almacen` (bloqueado por falta de cuentas de prueba y `max_users = 1`).
- **No probada (NOT TESTED):** Anulación de notas de entrega (`VoidNoteForm`) y devoluciones/reembolsos (no existe ninguna nota emitida sobre la cual probar anulación debido al bloqueo de caja); cambio real de contraseña del propietario en `/perfil` (excluido por regla de no modificar credenciales).

---

## 5. Evidencias y capturas de pantalla

Todas las capturas de pantalla fueron generadas en vivo desde Brave en `docs/audits/screenshots/qa01/`:

| Archivo | Evidencia documentada |
| :--- | :--- |
| [01-dashboard.png](file:///J:/Mis%20proyectos/kora/docs/audits/screenshots/qa01/01-dashboard.png) | Dashboard inicial: sesión `negocio@ejemplo.com`, `Negocio Ejemplo`, textos placeholder y falso `Estado de Caja: Abierta`. |
| [02b-configuracion-guardado.png](file:///J:/Mis%20proyectos/kora/docs/audits/screenshots/qa01/02b-configuracion-guardado.png) | `/configuracion` tras guardar con confirmación verde `"Configuración del negocio actualizada correctamente."`. |
| [03b-tasas-tras-preset.png](file:///J:/Mis%20proyectos/kora/docs/audits/screenshots/qa01/03b-tasas-tras-preset.png) | `/tasas` tras pulsar el atajo `BCV Dólar (USD)`: error rojo `"Código de moneda no permitido. Usa bcv_usd, euro o usdt."` y campos vaciados. |
| [03d-tasas-bcv-manual.png](file:///J:/Mis%20proyectos/kora/docs/audits/screenshots/qa01/03d-tasas-bcv-manual.png) | `/tasas` tras ingresar manualmente `bcv_usd = 50`: tarjeta `BCV_USD Vigente 50,00 Bs.`, tabla historial y header `bcv_usd: 50.00 Bs.`. |
| [04b-inventario-productos-alertas.png](file:///J:/Mis%20proyectos/kora/docs/audits/screenshots/qa01/04b-inventario-productos-alertas.png) | `/inventario` con categoría editada, 2 productos QA01 y alertas de stock mínimo en stock `0`. |
| [04c-inventario-kardex.png](file:///J:/Mis%20proyectos/kora/docs/audits/screenshots/qa01/04c-inventario-kardex.png) | `/inventario` tras recarga: stock `13` y `2`, alerta persistente solo en `QA01 Cafe Molido 250g: 2 und (faltan 3)` y 4 movimientos en `Kardex reciente`. |
| [05-clientes.png](file:///J:/Mis%20proyectos/kora/docs/audits/screenshots/qa01/05-clientes.png) | `/clientes` en estado placeholder con botón `Nuevo Cliente` deshabilitado. |
| [05b-proveedores-404.png](file:///J:/Mis%20proyectos/kora/docs/audits/screenshots/qa01/05b-proveedores-404.png) | `/proveedores` devolviendo `404 This page could not be found.`. |
| [06-caja.png](file:///J:/Mis%20proyectos/kora/docs/audits/screenshots/qa01/06-caja.png) | `/caja` en estado placeholder con botón `Realizar Cierre` deshabilitado y sin apertura de turno. |
| [07b-ventas-stock-insuficiente.png](file:///J:/Mis%20proyectos/kora/docs/audits/screenshots/qa01/07b-ventas-stock-insuficiente.png) | `/ventas` rechazando correctamente sobreventa de `999` unidades (`"No hay stock suficiente para completar la venta."`). |
| [07c-ventas-mixta-antes.png](file:///J:/Mis%20proyectos/kora/docs/audits/screenshots/qa01/07c-ventas-mixta-antes.png) | `/ventas` con 2 productos y pago mixto (`$5` USD + `300 Bs` Pago móvil @ `50`) mostrando `Subtotal: $11.00 \| Total est.: $11.00 \| Pago exacto: $11.00`. |
| [07d-ventas-mixta-despues.png](file:///J:/Mis%20proyectos/kora/docs/audits/screenshots/qa01/07d-ventas-mixta-despues.png) | `/ventas` tras pulsar `Emitir nota`: bloqueo `"Debes tener una sesión de caja abierta..."` y desincronización visual de los `<select>` (vuelven a `Producto 1`/`Producto 2`/`Efectivo USD` mientras queda `BS`, `300`, `50` y `$11.00`). |
| [08-reportes.png](file:///J:/Mis%20proyectos/kora/docs/audits/screenshots/qa01/08-reportes.png) | `/reportes` cargando correctamente los 4 KPIs y 3 tablas en `$0,00` sin errores. |
| [09-equipo.png](file:///J:/Mis%20proyectos/kora/docs/audits/screenshots/qa01/09-equipo.png) | `/equipo` mostrando `MIEMBROS ACTUALES (1)` (`owner`), tabla de códigos y formulario de alta sin aviso de límite `max_users = 1`. |
| [10-bitacora.png](file:///J:/Mis%20proyectos/kora/docs/audits/screenshots/qa01/10-bitacora.png) | `/bitacora` mostrando 11 registros, con UUID crudo del `platform_admin` y ausencia de eventos `inventory.purchase_in`. |
| [11-perfil.png](file:///J:/Mis%20proyectos/kora/docs/audits/screenshots/qa01/11-perfil.png) | `/perfil` mostrando datos personales y cambio de contraseña. |
| [12-platform-guard.png](file:///J:/Mis%20proyectos/kora/docs/audits/screenshots/qa01/12-platform-guard.png) | Intento de acceso a `/platform` como `owner` redirigido al dashboard del negocio (`/`). |
| [13-dashboard-final.png](file:///J:/Mis%20proyectos/kora/docs/audits/screenshots/qa01/13-dashboard-final.png) | Dashboard final confirmando que `Placeholder Bs.` y `Estado de Caja: Abierta` siguen fijos incluso tras registrar tasa `50.00 Bs.` en el header. |

---

## 6. Errores de consola y solicitudes HTTP relevantes

- **Excepciones JavaScript no controladas (`pageerror`):** `0`.
- **Solicitudes de red fallidas (`requestfailed`):** `0`.
- **Respuestas HTTP `4xx` / `5xx`:**
  - `GET http://localhost:3000/proveedores` → **`404 Not Found`** (esperado por inexistencia de la ruta).
  - `0` errores `5xx` en toda la sesión.
- **Errores de consola del navegador (`console.error`):**
  - Se registró 1 error de recurso `404` correspondiente a `/proveedores`.
  - Se registró repetidamente un error de hidratación React (`hydration-mismatch`) en `<html lang="es">` por atributos `data-yd-metadata-content-site="common"` y `data-yd-content-ready="true"`. **Origen confirmado:** una extensión instalada en el navegador Brave del usuario inyecta esos atributos en `<html>` antes de hidratar React (no es un fallo lógico de Kora, aunque agregar `suppressHydrationWarning` en `<html>` en `app/layout.tsx` evita el aviso visual `"1 Issue"` en desarrollo).

---

## 7. Problemas funcionales encontrados

1. **Imposibilidad de abrir/cerrar caja (`apps/web/src/app/(dashboard)/caja/page.tsx`):** la pantalla es un cascarón estático con botón `Realizar Cierre` deshabilitado. Al exigir `create_delivery_note` una sesión de caja abierta, **todo el flujo POS (apertura → ventas → cierre → reportes con ventas) queda bloqueado en la interfaz**.
2. **Módulo de Clientes incompleto (`apps/web/src/app/(dashboard)/clientes/page.tsx`) y Proveedores inexistente:** `/clientes` es un placeholder con botón `Nuevo Cliente` deshabilitado; `/proveedores` devuelve `404`.
3. **Atajos de `/tasas` incompatibles con la validación del servidor (`apps/web/src/app/(dashboard)/tasas/_components/RateForm.tsx`):** `PRESET_CURRENCIES` envía `USD_BCV`, `EUR_BCV`, `USDT_BINANCE`, `PARALLEL` y `CUSTOM`, y el placeholder indica `Ej. USD_BCV, EUR_BCV, USDT`, pero el backend solo acepta `bcv_usd`, `euro` y `usdt`. Además, cuando hay error, React 19 limpia los campos del formulario.
4. **Desincronización de estado tras error en `/ventas` (`apps/web/src/app/(dashboard)/ventas/_components/DeliveryNoteForm.tsx`):** al recibir `state.error` del Server Action, los `<select>` de productos y métodos de pago regresan visualmente a su primera opción mientras el estado React (`items`, `payments`, `preview`) conserva los valores anteriores (`BS`, `300`, `50`, `$11.00`).
5. **Dashboard principal sin datos reales (`apps/web/src/app/(dashboard)/page.tsx`):** renderiza texto `"Scaffolding base..."`, `Placeholder Bs.`, `$0.00` y `Estado de Caja: Abierta` de forma estática.
6. **Falta de búsqueda y edición de productos en `/inventario` (`apps/web/src/app/(dashboard)/inventario/page.tsx`):** no es posible buscar por nombre/SKU ni modificar precio, costo, categoría o alerta de stock mínimo de un producto existente desde la UI.
7. **Mensaje de error de stock impreciso en movimientos de inventario:** al registrar una `Merma` (`waste`) mayor al stock disponible en `/inventario`, la UI muestra `"No hay stock suficiente para completar la venta."` en lugar de un mensaje específico de inventario/movimiento.

---

## 8. Problemas de seguridad o permisos

- **Controles verificados correctamente (PASS):**
  - Acceso directo a `/platform` desde cuenta `owner` (`negocio@ejemplo.com`) bloqueado con redirección segura a `/select-tenant` → `/`.
  - Aislamiento multi-tenant verificado en PostgreSQL: el 100% de los registros creados (`product_categories`, `products`, `inventory_movements`, `exchange_rates`, `audit_logs`) quedaron asociados exclusivamente a `tenant_id = e43e5228-7ab7-49f5-ba35-b9c79f484a0d` (`0` registros en otros tenants).
  - Los intentos rechazados (`overstock` y `sin caja abierta`) revirtieron atómicamente en servidor sin alterar stock ni generar notas/pagos parciales.
- **Brechas UX de autorización / entitlements detectadas:**
  - En `/clientes` y el menú lateral no se informa que el plan `Base` tiene `customers: false` (y `suppliers: false`), mostrando el enlace activo hacia un placeholder.
  - En `/equipo` se mantiene habilitado el formulario `"Generar código"` aunque el negocio ya ocupa `1 / 1` plazas (`max_users = 1`), sin indicar el cupo actual ni el límite del plan antes del envío.
- **Bloqueo de cobertura RBAC en vivo:** no fue posible validar interactivamente las restricciones de `cajero` y `almacen` por no existir cuentas preexistentes con esos roles en staging y tener `max_users = 1`.

---

## 9. Inconsistencias de datos (Fase 3 — Solo lectura en staging)

Verificación directa sobre PostgreSQL (`kora-pos-staging`):

| Verificación | Resultado | Evidencia exacta en BD |
| :--- | :---: | :--- |
| Stock en `products` vs suma de `inventory_movements.qty_delta` | **PASS** | `QA01 Agua Mineral 500ml`: `stock_qty = 13.0000`, `SUM(qty_delta) = 13.0000` (`+10 +5 -2`, 3 movs). `QA01 Cafe Molido 250g`: `stock_qty = 2.0000`, `SUM(qty_delta) = 2.0000` (`+2`, 1 mov). |
| Consistencia de `stock_before` / `stock_after` en kardex | **PASS** | Secuencia exacta `0→10`, `10→15`, `15→13` (Agua) y `0→2` (Café), todos con `tenant_id` correcto. |
| Ausencia de ventas/pagos huérfanos tras rechazos en `/ventas` | **PASS** | `delivery_notes = 0`, `delivery_note_items = 0`, `payments = 0`, `cash_register_sessions = 0`. |
| Ausencia de duplicaciones tras recargas | **PASS** | `1` tasa, `1` categoría, `2` productos, `4` movimientos. Cero duplicados tras múltiples recargas. |
| Aislamiento entre negocios | **PASS** | `foreign_products = 0`, `foreign_categories = 0`, `foreign_movements = 0`, `foreign_rates = 0`. |
| **Inconsistencia 1 — Auditoría incompleta de entradas de inventario** | **FAIL (MEDIUM)** | Existen `3` movimientos `purchase_in` en `public.inventory_movements`, pero **0 eventos** en `public.audit_logs` para ellos; únicamente `waste` generó `inventory.waste`. |
| **Inconsistencia 2 — Dashboard contradice estado real de BD** | **FAIL (HIGH)** | `cash_register_sessions = 0` y `exchange_rates = 1 (bcv_usd = 50)`, pero `/` muestra `Estado de Caja: Abierta` y `Tasa BCV Vigente: Placeholder Bs.`. |
| **Inconsistencia 3 — Actor sin nombre legible en `/bitacora`** | **FAIL (LOW)** | Los eventos ejecutados por el `platform_admin` (`profiles.full_name = ''`) renderizan el UUID crudo `fc95d7ca-f8ae-47d4-9372-c59958bfe37b` en la columna `Actor`. |

---

## 10. Lista priorizada de defectos a corregir antes de declarar funcional el MVP

| ID | Severidad | Módulo / Archivo | Defecto | Impacto en el MVP |
| :--- | :---: | :--- | :--- | :--- |
| **DEF-QA-01** | **CRITICAL** | `/caja` ([caja/page.tsx](file:///J:/Mis%20proyectos/kora/apps/web/src/app/%28dashboard%29/caja/page.tsx)) | Página de Caja es un placeholder estático (`Realizar Cierre` deshabilitado, sin apertura ni cierre de turno). | **Bloquea al 100% el flujo POS:** `create_delivery_note` exige sesión de caja abierta, por lo que es imposible emitir ventas, cobrar, cerrar caja o validar reportes con ventas desde la UI. |
| **DEF-QA-02** | **CRITICAL** | `/tasas` ([RateForm.tsx](file:///J:/Mis%20proyectos/kora/apps/web/src/app/%28dashboard%29/tasas/_components/RateForm.tsx)) | Los 5 botones de atajo (`USD_BCV`, `EUR_BCV`, `USDT_BINANCE`, `PARALLEL`, `CUSTOM`) y el placeholder envían códigos rechazados por el backend (`bcv_usd`, `euro`, `usdt`) y borran los inputs al fallar. | Un usuario real que use los botones oficiales de la pantalla no puede registrar ninguna tasa de cambio. |
| **DEF-QA-03** | **CRITICAL** | `/clientes` ([clientes/page.tsx](file:///J:/Mis%20proyectos/kora/apps/web/src/app/%28dashboard%29/clientes/page.tsx)) y `/proveedores` | `/clientes` es un placeholder estático sin listado ni formulario (tampoco informa restricción de plan `customers: false`); `/proveedores` devuelve `404` sin ninguna UI expuesta. | Impide gestionar cartera de clientes, cuentas por cobrar y proveedores desde la aplicación. |
| **DEF-QA-04** | **HIGH** | `/ventas` ([DeliveryNoteForm.tsx](file:///J:/Mis%20proyectos/kora/apps/web/src/app/%28dashboard%29/ventas/_components/DeliveryNoteForm.tsx)) | Tras un error de Server Action (`state.error`), React 19 reinicia visualmente los `<select>` de productos y métodos de pago desincronizándolos del estado React (`BS`, montos y total `$11.00`). | Riesgo alto de reenvío corrupto o cobro erróneo tras cualquier error de validación en caja. |
| **DEF-QA-05** | **HIGH** | `/` ([page.tsx](file:///J:/Mis%20proyectos/kora/apps/web/src/app/%28dashboard%29/page.tsx)) | Dashboard muestra `"Scaffolding base..."`, `Tasa BCV Vigente: Placeholder Bs.`, `Ventas del Día: $0.00` y **`Estado de Caja: Abierta`** hardcoded. | Muestra información falsa al comerciante (afirma que la caja está abierta cuando está cerrada y oculta la tasa/ventas reales). |
| **DEF-QA-06** | **HIGH** | `/inventario` ([inventario/page.tsx](file:///J:/Mis%20proyectos/kora/apps/web/src/app/%28dashboard%29/inventario/page.tsx)) | No existe búsqueda de productos por nombre/SKU ni formulario UI para editar productos existentes (precio, costo, categoría, alerta de stock mínimo). | Impide operar un catálogo real (actualizar precios en inflación o corregir datos) desde la interfaz. |
| **DEF-QA-07** | **MEDIUM** | Auditoría de inventario (`register_inventory_movement` / `/bitacora`) | Las entradas de inventario (`purchase_in`) no generan evento en `public.audit_logs`, a diferencia de `waste`. | Brecha de trazabilidad en la bitácora del negocio para compras/entradas de mercancía. |
| **DEF-QA-08** | **MEDIUM** | Errores de inventario ([backend-error.ts](file:///J:/Mis%20proyectos/kora/apps/web/src/lib/errors/backend-error.ts)) | Al intentar una merma/salida mayor al stock en `/inventario`, muestra `"No hay stock suficiente para completar la venta."`. | Mensaje confuso fuera de contexto en el módulo de inventario. |
| **DEF-QA-09** | **MEDIUM** | `/equipo` ([TeamManagementPanel.tsx](file:///J:/Mis%20proyectos/kora/apps/web/src/app/%28dashboard%29/equipo/_components/TeamManagementPanel.tsx)) y menú lateral | `/equipo` no muestra cupo actual vs `max_users` del plan (`1/1`) ni advierte antes de enviar; la navegación muestra enlaces a módulos deshabilitados por el plan (`customers: false`) sin estado informativo. | Mala experiencia comercial y frustración al intentar invitar o entrar a módulos restringidos. |
| **DEF-QA-10** | **LOW** | `/bitacora` ([bitacora/page.tsx](file:///J:/Mis%20proyectos/kora/apps/web/src/app/%28dashboard%29/bitacora/page.tsx)) y `app/layout.tsx` | `/bitacora` imprime el UUID crudo del `platform_admin` cuando su `full_name` está vacío; `<html>` carece de `suppressHydrationWarning` ante atributos inyectados por extensiones del navegador. | Detalle visual menor y ruido en consola de desarrollo. |
