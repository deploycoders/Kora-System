# Kora POS — Informe de Aplicación de Migraciones `00011`–`00015` en Staging

**Fecha:** `2026-12-01`  
**Destino exclusivo autorizado:** `kora-pos-staging` (`cnezjenbqwmljvnndjhx`)  
**Producción (`fbcbdbsmvufgucptdmna`):** `0` conexiones, `0` modificaciones  
**Estado final de este intento:** **`BLOCKED / STOPPED EN PASO 2 (0 migraciones aplicadas)`**

---

## 1. Confirmación de identidad del proyecto

| Comprobación | Resultado | Evidencia |
|---|---|---|
| `supabase/.temp/linked-project.json` | **`PASS`** | `{"ref":"cnezjenbqwmljvnndjhx","name":"kora-pos-staging","organization_id":"xaqyvyererrfigkijwrp","organization_slug":"xaqyvyererrfigkijwrp"}` |
| MCP `supabase-staging/get_project_url` (solo lectura) | **`PASS`** | `https://cnezjenbqwmljvnndjhx.supabase.co` |
| MCP `supabase-staging/list_migrations` (solo lectura) | **`PASS`** | Exactamente `10` migraciones registradas en staging: `00001`–`00010` (`00011`–`00015` no aplicadas). |

---

## 2. Resultado de cada operación del procedimiento

| Paso | Operación | Resultado | Detalle exacto |
|---|---|---|---|
| **1** | Comprobar `supabase/.temp/linked-project.json` | **`PASS`** | Confirmado `ref = cnezjenbqwmljvnndjhx` (`kora-pos-staging`). |
| **2** | Ejecutar `pnpm exec supabase migration list --linked` | **`FAIL` (exit `1`)** | Primer intento en sandbox falló con `EPERM` en `C:\Users\josem\.supabase`. Segundo intento fuera del sandbox conectó al target `cnezjenbqwmljvnndjhx`, pero la CLI devolvió `DbConfigLoginRoleStatusError` (HTTP `403`): `"Your account does not have the necessary privileges to access this endpoint"`. |
| **3** | Regla de detención | **Ejecutada (`STOP`)** | Al no poder confirmar el historial mediante la CLI en el Paso 2, **se detuvo inmediatamente el procedimiento**. No se ejecutó `db push`, ni se cambió el proyecto vinculado, ni se modificó el historial, ni se utilizó ningún canal de escritura alternativo no autorizado. |
| **4–7** | `db push --linked`, verificación post-push y comprobaciones de catálogo | **`SKIPPED`** | No ejecutados debido a la detención obligatoria en el Paso 2. |

---

## 3. Error exacto reportado por Supabase CLI

```json
{
  "target": {
    "kind": "linked",
    "project_ref": "cnezjenbqwmljvnndjhx",
    "project_name": "kora-pos-staging",
    "environment": "production"
  },
  "_tag": "Error",
  "error": {
    "code": "DbConfigLoginRoleStatusError",
    "message": "unexpected login role status 403: {\"message\":\"Your account does not have the necessary privileges to access this endpoint. For more details, refer to our documentation https://supabase.com/docs/guides/platform/access-control\"}"
  }
}
```

---

## 4. Migraciones aplicadas y estado del historial

- **Migraciones aplicadas en este intento:** **Ninguna (`0`)**.
- **Historial remoto confirmado (solo lectura vía `supabase-staging/list_migrations`):** `00001`–`00010` (sin cambios).
- **Migraciones locales pendientes:** `00011`, `00012`, `00013`, `00014`, `00015`.

---

## 5. Diagnóstico y acción requerida del propietario

- El error `DbConfigLoginRoleStatusError` (`HTTP 403` al inicializar el login role de CLI) coincide exactamente con el incidente de sesión/token de CLI observado previamente en la Fase 3.16 ([`iso-01-staging-application-report.md`](file:///J:/Mis%20proyectos/kora/docs/audits/iso-01-staging-application-report.md) §4).
- Para desbloquear el despliegue vía CLI:
  1. Cerrar sesión e iniciar sesión nuevamente en Supabase CLI (`pnpm exec supabase logout` y `pnpm exec supabase login`) con la cuenta con privilegios sobre la organización `xaqyvyererrfigkijwrp` / proyecto `cnezjenbqwmljvnndjhx` (y opcionalmente usar `--remote`, ya que `--linked` mostró advertencia de deprecación en v3).
  2. Una vez renovada la sesión de CLI (o si prefieres ejecutar `pnpm exec supabase db push --remote` directamente desde tu terminal), avísame para reintentar o ejecutar las comprobaciones post-aplicación.
