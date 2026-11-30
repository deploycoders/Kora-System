# Kora POS — Plan maestro de desarrollo

## Objetivo
Construir un sistema POS multiempresa funcional, seguro y consistente, priorizando la lógica de negocio antes del diseño visual.

## Orden obligatorio

1. Base de datos — Supabase.
2. Backend — servicios y lógica de aplicación.
3. Frontend — interfaz funcional.
4. Diseño — identidad visual y experiencia de usuario.
5. Pruebas integrales y lanzamiento.

## Hito 1: Base de datos
- Validar ventas, caja, anulaciones y reembolsos.
- Completar productos e inventario.
- Completar clientes y proveedores.
- Validar tasas y auditoría.
- Auditar RLS, permisos, RPC y aislamiento multiempresa.
- Documentar funciones, tablas y dependencias.

**Condición de salida:** operaciones principales probadas y seguridad revisada.

## Hito 2: Backend
- Autenticación y sesiones.
- Gestión de tenants y membresías.
- Servicios de productos e inventario.
- Servicios de clientes y proveedores.
- Servicios de ventas y pagos.
- Servicios de caja y cierres.
- Auditoría y reportes.
- Validaciones, errores y tipos compartidos.

**Condición de salida:** módulos operativos mediante servicios, sin depender de la interfaz.

## Hito 3: Frontend funcional
- Autenticación y selección de negocio.
- Dashboard.
- Punto de venta.
- Caja.
- Historial de ventas.
- Productos e inventario.
- Clientes y proveedores.
- Reportes.
- Usuarios y configuración.

**Condición de salida:** todas las operaciones principales disponibles desde la aplicación.

## Hito 4: Diseño y experiencia
- Sistema visual.
- Componentes reutilizables.
- Responsive.
- Diseño de POS y dashboard.
- Estados de carga, error y confirmación.
- Accesibilidad y optimización visual.

## Hito 5: Lanzamiento
- Pruebas multiempresa y multirol.
- Concurrencia.
- Seguridad.
- Integridad financiera.
- Rendimiento.
- Despliegue.

## Próxima jornada
Prioridad absoluta: terminar las validaciones pendientes de la base de datos. Si se completa ese hito, iniciar la revisión y construcción de servicios backend.

## Principio de trabajo
No duplicar lógica, no reescribir lo que funciona, no implementar interfaces sobre operaciones incompletas y no considerar terminado un módulo sin pruebas.