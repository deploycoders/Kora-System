# Kora POS: auditoría del esquema de producción

**Estado: BLOQUEADA antes de la extracción.** Fecha: 2026-11-30.

La extracción no se realizó porque la única conexión disponible hacia producción permite escrituras, lo que incumple la restricción 2 de la tarea. Este documento recoge la verificación previa y el motivo del bloqueo.

---

## 1. Project Ref verificado

| Conexión MCP (nombre real) | Nombre esperado | Verificación (`get_project_url`) | Project Ref |
|---|---|---|---|
| `supabase-prod-readonly` | `supabase-production-readonly` | `https://fbcbdbsmvufgucptdmna.supabase.co` | `fbcbdbsmvufgucptdmna` ✅ |
| `supabase-staging` | `supabase-staging` | `https://cnezjenbqwmljvnndjhx.supabase.co` | `cnezjenbqwmljvnndjhx` ✅ |
| `supabase_mcp` (plugin global) | no se usa | sin alcance de proyecto | ve **ambos** proyectos |

No hay ninguna conexión cargada con el nombre `supabase-production-readonly`. El plugin del workspace `.agents/plugins/kora-supabase-production-readonly/` existe, pero Antigravity no lo ha cargado.

## 2. Inventario completo de objetos

**No extraído.** Ver la sección 4.

## 3. Definiciones y configuración de seguridad

**No extraídas.** Ver la sección 4.

## 4. Elementos que no pudieron inspeccionarse y motivo

**Todos.** Motivo: la conexión `supabase-prod-readonly` **no está en modo solo lectura**.

### Prueba 1: la sesión de base de datos permite escrituras

Consulta de diagnóstico ejecutada (lee solo parámetros de sesión, ningún dato de tablas):

```sql
select current_user, session_user,
       current_setting('transaction_read_only'),
       current_setting('default_transaction_read_only'),
       version();
```

| Campo | Valor obtenido | Valor esperado con `read_only=true` |
|---|---|---|
| `current_user` | `postgres` | un rol de solo lectura (p. ej. `supabase_read_only_user`) |
| `transaction_read_only` | `off` | `on` |
| `default_transaction_read_only` | `off` | `on` |
| Versión | PostgreSQL 17.12 | — |

Con `postgres` y transacciones de escritura habilitadas, cualquier `execute_sql` podría modificar producción.

### Prueba 2: las herramientas expuestas no corresponden a `features=database,docs`

`supabase-prod-readonly` registra 29 herramientas, entre ellas `apply_migration`, `deploy_edge_function`, `create_edge_function_secret`, `create_branch`, `delete_branch`, `merge_branch`, `reset_branch`, `rebase_branch`, `run_notebook` y `get_publishable_keys`.

Con `features=database,docs` el conjunto esperado sería solo `list_tables`, `list_extensions`, `list_migrations`, `execute_sql`, `apply_migration` (que debería rechazar la operación en modo solo lectura) y `search_docs`. Por tanto, la URL configurada para esta conexión **no incluye** los parámetros `read_only=true&features=database,docs`, o el servidor los está ignorando.

`supabase-staging` expone el mismo conjunto ampliado de herramientas.

### Limitación adicional

No pude leer `~/.gemini/config/mcp_config.json` (acceso denegado desde el entorno del agente) para confirmar la URL exacta de `supabase-prod-readonly`. No intenté sortear ese bloqueo.

## 5. Dependencias entre objetos

No analizadas.

## 6. Diferencias o inconsistencias detectadas

1. El nombre de la conexión (`supabase-prod-readonly`) no coincide con el solicitado (`supabase-production-readonly`).
2. El nombre sugiere solo lectura, pero la conexión se comporta como lectura/escritura con el rol `postgres`.
3. El plugin del workspace `kora-supabase-production-readonly`, configurado con la URL correcta, no está cargado.
4. El plugin global `supabase_mcp` sigue activo, sin alcance de proyecto y con herramientas de escritura.

## 7. Recomendación para continuar

1. Corregir la configuración de `supabase-prod-readonly` (o cargar `supabase-production-readonly`) para que use exactamente:
   `https://mcp.supabase.com/mcp?project_ref=fbcbdbsmvufgucptdmna&read_only=true&features=database,docs`
2. Recargar los servidores MCP o reiniciar el IDE, y repetir la autorización OAuth si se solicita.
3. **Criterio para desbloquear:** repetir la consulta de la prueba 1. Debe devolver `transaction_read_only = on` y un rol distinto de `postgres`. La lista de herramientas no debe incluir `deploy_edge_function`, `create_branch` ni `merge_branch`.
4. Recomendado: deshabilitar el plugin global `supabase_mcp` mientras dure la extracción.
5. Cuando la prueba 1 pase, se ejecutará la extracción completa con consultas a `pg_catalog` e `information_schema`, sin leer filas de tablas de negocio, y este informe se completará.
