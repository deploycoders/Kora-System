# Migraciones SQL de Kora

Este directorio almacena las migraciones versionadas de Supabase / PostgreSQL.

## Orden sugerido de ejecución / modelado:
1. `00001_core_tenants.sql` - Creación de esquema multitenant (`tenants`, `tenant_users`, roles y permisos).
2. `00002_rates.sql` - Historial y tablas para tasas de cambio (BCV USD, Euro, USDT, etc.).
3. `00003_customers.sql` - Clientes, contactos, cuentas por cobrar, saldo a favor y condiciones comerciales.
4. `00004_inventory.sql` - Productos, categorías, bodegas/almacenes, compras a proveedores y movimientos de inventario (entradas, mermas, consumo interno).
5. `00005_sales.sql` - Notas de entrega / ventas, correlativos internos, items, impuestos y detalle de pagos multimoneda mixtos.
6. `00006_cash_closures.sql` - Sesiones de caja, aperturas, arqueo por método/moneda y cierres diarios.
7. `00007_audit_logs.sql` - Bitácora inmutable de auditoría para acciones críticas de usuarios del tenant.
8. `00008_rls_policies.sql` - Políticas RLS (Row Level Security) y triggers de aislamiento por tenant (`tenant_id`).
