export type BackendErrorCode =
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'TENANT_NOT_FOUND'
  | 'TENANT_INACTIVE'
  | 'MEMBERSHIP_INACTIVE'
  | 'SUBSCRIPTION_INACTIVE'
  | 'FEATURE_NOT_AVAILABLE'
  | 'PLAN_LIMIT_REACHED'
  | 'TENANT_CONTEXT_REQUIRED'
  | 'VALIDATION_ERROR'
  | 'RECORD_NOT_FOUND'
  | 'CONFLICT'
  | 'SUPABASE_ERROR'
  | 'INTERNAL_ERROR';

const STATUS_BY_CODE: Record<BackendErrorCode, number> = {
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  TENANT_NOT_FOUND: 404,
  TENANT_INACTIVE: 403,
  MEMBERSHIP_INACTIVE: 403,
  SUBSCRIPTION_INACTIVE: 403,
  FEATURE_NOT_AVAILABLE: 403,
  PLAN_LIMIT_REACHED: 409,
  TENANT_CONTEXT_REQUIRED: 409,
  VALIDATION_ERROR: 400,
  RECORD_NOT_FOUND: 404,
  CONFLICT: 409,
  SUPABASE_ERROR: 500,
  INTERNAL_ERROR: 500,
};

const PUBLIC_MESSAGES: Record<BackendErrorCode, string> = {
  UNAUTHENTICATED: 'Debes iniciar sesión para continuar.',
  FORBIDDEN: 'No tienes permisos para realizar esta operación.',
  TENANT_NOT_FOUND: 'No se encontró el negocio seleccionado.',
  TENANT_INACTIVE: 'El negocio seleccionado está inactivo.',
  MEMBERSHIP_INACTIVE: 'Tu membresía en este negocio está inactiva.',
  SUBSCRIPTION_INACTIVE: 'La suscripción del negocio no está activa o ha vencido.',
  FEATURE_NOT_AVAILABLE: 'Esta funcionalidad no está habilitada en el plan actual.',
  PLAN_LIMIT_REACHED: 'Se alcanzó el límite máximo permitido por el plan actual.',
  TENANT_CONTEXT_REQUIRED: 'Selecciona un negocio para continuar.',
  VALIDATION_ERROR: 'Los datos enviados no son válidos.',
  RECORD_NOT_FOUND: 'No se encontró el registro solicitado.',
  CONFLICT: 'La operación entra en conflicto con el estado actual.',
  SUPABASE_ERROR: 'No se pudo completar la operación.',
  INTERNAL_ERROR: 'Ocurrió un error inesperado.',
};

export class BackendError extends Error {
  readonly status: number;

  constructor(
    readonly code: BackendErrorCode,
    message = PUBLIC_MESSAGES[code],
    options?: ErrorOptions
  ) {
    super(message, options);
    this.name = 'BackendError';
    this.status = STATUS_BY_CODE[code];
  }
}

export function toBackendError(error: unknown): BackendError {
  if (error instanceof BackendError) return error;
  return new BackendError('INTERNAL_ERROR', PUBLIC_MESSAGES.INTERNAL_ERROR, {
    cause: error,
  });
}

export function backendErrorResponse(error: unknown) {
  const backendError = toBackendError(error);
  if (backendError.status >= 500) {
    console.error('[kora-backend]', backendError.code, backendError.cause ?? backendError);
  }

  return Response.json(
    { error: { code: backendError.code, message: backendError.message } },
    { status: backendError.status }
  );
}
