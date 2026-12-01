/**
 * Reglas de navegación para la selección de negocio.
 *
 * La selección automática (un único negocio activo) se desactiva cuando la página
 * /select-tenant se abre tras un fallo de resolución de contexto. Esto rompe
 * cualquier ciclo layout -> /select-tenant -> /api/select-tenant -> /select-tenant.
 */
export const TENANT_SELECTION_ERROR_PARAM = 'error';

export type TenantSelectionErrorReason = 'selection' | 'context';

const SELECTION_ERROR_MESSAGES: Record<TenantSelectionErrorReason, string> = {
  selection: 'No fue posible acceder al negocio seleccionado. Verifica que tu membresía y el negocio estén activos.',
  context: 'No fue posible cargar el negocio seleccionado. Selecciona un negocio para continuar.',
};

export function tenantSelectionErrorPath(reason: TenantSelectionErrorReason): string {
  return `/select-tenant?${TENANT_SELECTION_ERROR_PARAM}=${reason}`;
}

export function parseTenantSelectionError(value: unknown): TenantSelectionErrorReason | null {
  const raw = Array.isArray(value) ? value[0] : value;
  return raw === 'selection' || raw === 'context' ? raw : null;
}

export function tenantSelectionErrorMessage(reason: TenantSelectionErrorReason | null): string | null {
  return reason ? SELECTION_ERROR_MESSAGES[reason] : null;
}

export function shouldAutoSelectTenant(input: {
  isGlobalAdmin: boolean;
  membershipError: boolean;
  membershipCount: number;
  selectionError: TenantSelectionErrorReason | null;
}): boolean {
  return (
    !input.isGlobalAdmin &&
    !input.membershipError &&
    input.selectionError === null &&
    input.membershipCount === 1
  );
}
