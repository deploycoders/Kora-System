export type BackendErrorCode =
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'TENANT_NOT_FOUND'
  | 'TENANT_INACTIVE'
  | 'MEMBERSHIP_INACTIVE'
  | 'SUBSCRIPTION_INACTIVE'
  | 'FEATURE_NOT_AVAILABLE'
  | 'PLAN_LIMIT_REACHED'
  | 'RATE_LIMITED'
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
  RATE_LIMITED: 429,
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
  PLAN_LIMIT_REACHED: 'Se alcanzó el límite máximo de usuarios activos permitido por el plan actual.',
  RATE_LIMITED: 'Demasiados intentos. Espera unos minutos antes de volver a intentar.',
  TENANT_CONTEXT_REQUIRED: 'Selecciona un negocio para continuar.',
  VALIDATION_ERROR: 'Los datos enviados no son válidos.',
  RECORD_NOT_FOUND: 'No se encontró el registro solicitado.',
  CONFLICT: 'La operación entra en conflicto con el estado actual.',
  SUPABASE_ERROR: 'No se pudo completar la operación.',
  INTERNAL_ERROR: 'Ocurrió un error inesperado.',
};

type PgErrorLike = {
  code?: unknown;
  message?: unknown;
  details?: unknown;
};

function asPgErrorLike(error: unknown): { code: string; message: string; details: string } | null {
  if (!error || typeof error !== 'object') return null;
  const candidate = error as PgErrorLike;
  const code = typeof candidate.code === 'string' ? candidate.code.trim() : '';
  const message = typeof candidate.message === 'string' ? candidate.message.trim() : '';
  const details = typeof candidate.details === 'string' ? candidate.details.trim() : '';
  if (!code && !message && !details) return null;
  return { code, message, details };
}

/**
 * Mapea códigos de error PostgreSQL/PostgREST (`K0001`–`K0003`, `23514`, `42501`,
 * `23505`, `23503` y errores comerciales controlados `P0001`) a `BackendError`
 * seguros para mostrar al usuario sin exponer detalles internos de PostgreSQL.
 */
export function mapSupabaseError(
  error: unknown,
  fallbackMessage = PUBLIC_MESSAGES.SUPABASE_ERROR
): BackendError {
  if (error instanceof BackendError) {
    if (error.code === 'SUPABASE_ERROR' && error.cause) {
      return mapSupabaseError(error.cause, error.message);
    }
    return error;
  }

  const pg = asPgErrorLike(error);
  if (!pg) {
    return new BackendError('SUPABASE_ERROR', fallbackMessage, { cause: error });
  }

  switch (pg.code) {
    case 'K0001':
      return new BackendError('TENANT_INACTIVE', PUBLIC_MESSAGES.TENANT_INACTIVE, { cause: error });
    case 'K0002':
      return new BackendError('SUBSCRIPTION_INACTIVE', PUBLIC_MESSAGES.SUBSCRIPTION_INACTIVE, {
        cause: error,
      });
    case 'K0003':
      return new BackendError('FEATURE_NOT_AVAILABLE', PUBLIC_MESSAGES.FEATURE_NOT_AVAILABLE, {
        cause: error,
      });
    case 'K0004':
      return new BackendError('RATE_LIMITED', PUBLIC_MESSAGES.RATE_LIMITED, {
        cause: error,
      });
    case '23514':
      if (/plan permite hasta|usuarios activos|l[ií]mite.*usuarios|max_users/i.test(pg.message)) {
        return new BackendError('PLAN_LIMIT_REACHED', PUBLIC_MESSAGES.PLAN_LIMIT_REACHED, {
          cause: error,
        });
      }
      return new BackendError(
        'VALIDATION_ERROR',
        'Los datos enviados incumplen una restricción de validación del negocio.',
        { cause: error }
      );
    case '42501':
      return new BackendError('FORBIDDEN', PUBLIC_MESSAGES.FORBIDDEN, { cause: error });
    case '23505': {
      const combinedUnique = `${pg.message} ${pg.details}`;
      if (/uq_tenants_provisioning_idempotency_key|clave de idempotencia/i.test(combinedUnique)) {
        return new BackendError(
          'CONFLICT',
          'La clave de idempotencia ya fue utilizada para otra operación de alta.',
          { cause: error }
        );
      }
      if (/plan_billing_plan_period_unique/i.test(combinedUnique)) {
        return new BackendError(
          'CONFLICT',
          'Ya existe una opción de facturación registrada para ese plan y periodo.',
          { cause: error }
        );
      }
      if (/plans_code_unique_idx/i.test(combinedUnique)) {
        return new BackendError(
          'CONFLICT',
          'Ya existe un plan registrado con ese código.',
          { cause: error }
        );
      }
      if (/idx_cash_register_sessions_one_open_per_tenant/i.test(combinedUnique)) {
        return new BackendError(
          'CONFLICT',
          'Ya existe una sesión de caja abierta para este negocio.',
          { cause: error }
        );
      }
      if (/products.*sku|uq_products_tenant_sku|sku/i.test(combinedUnique)) {
        return new BackendError(
          'CONFLICT',
          'Ya existe otro producto con ese SKU en este negocio.',
          { cause: error }
        );
      }
      if (/uq_customers_tenant_document|cliente con ese documento/i.test(combinedUnique)) {
        return new BackendError(
          'CONFLICT',
          'Ya existe un cliente con ese documento en este negocio.',
          { cause: error }
        );
      }
      return new BackendError(
        'CONFLICT',
        'Ya existe un registro con esos datos en este negocio.',
        { cause: error }
      );
    }
    case '23503':
      return new BackendError(
        'CONFLICT',
        'No se puede completar la operación porque existen registros asociados.',
        { cause: error }
      );
    case 'P0001': {
      const msg = pg.message;
      if (/el plan no existe o est[aá] inactivo/i.test(msg)) {
        return new BackendError(
          'CONFLICT',
          'El plan seleccionado no existe o está inactivo.',
          { cause: error }
        );
      }
      if (/activar una modalidad cuyo plan est[aá] inactivo/i.test(msg)) {
        return new BackendError(
          'CONFLICT',
          'No se puede activar una opción de facturación cuyo plan está inactivo.',
          { cause: error }
        );
      }
      if (/^el plan no existe\.?$/i.test(msg)) {
        return new BackendError(
          'RECORD_NOT_FOUND',
          'El plan seleccionado no existe.',
          { cause: error }
        );
      }
      if (/la modalidad no existe/i.test(msg)) {
        return new BackendError(
          'RECORD_NOT_FOUND',
          'La opción de facturación seleccionada no existe.',
          { cause: error }
        );
      }
      if (/la modalidad debe ser monthly/i.test(msg)) {
        return new BackendError(
          'VALIDATION_ERROR',
          'El periodo de facturación no es válido. Selecciona Mensual, Trimestral, Semestral o Anual.',
          { cause: error }
        );
      }
      if (/el precio debe ser finito/i.test(msg)) {
        return new BackendError(
          'VALIDATION_ERROR',
          'El precio no es válido: indica un monto mayor o igual a 0 con máximo dos decimales.',
          { cause: error }
        );
      }
      if (/el c[oó]digo de moneda no es v[aá]lido/i.test(msg)) {
        return new BackendError(
          'VALIDATION_ERROR',
          'La moneda no es válida. Selecciona USD, USDT, EUR o VES.',
          { cause: error }
        );
      }
      if (/el c[oó]digo del plan no es v[aá]lido/i.test(msg)) {
        return new BackendError(
          'VALIDATION_ERROR',
          'El código del plan no es válido.',
          { cause: error }
        );
      }
      if (/el m[aá]ximo de usuarios debe ser mayor que cero/i.test(msg)) {
        return new BackendError(
          'VALIDATION_ERROR',
          'El máximo de usuarios debe ser mayor que cero.',
          { cause: error }
        );
      }
      if (/el correo presenta coincidencias ambiguas/i.test(msg)) {
        return new BackendError(
          'CONFLICT',
          'El correo ingresado presenta coincidencias ambiguas entre cuentas registradas. Por seguridad no se creó el negocio.',
          { cause: error }
        );
      }
      if (/el correo no identifica una [uú]nica cuenta|no existe una cuenta de kora/i.test(msg)) {
        return new BackendError(
          'CONFLICT',
          'No se pudo identificar de forma única la cuenta del propietario. Reintenta la operación.',
          { cause: error }
        );
      }
      if (/el correo del propietario no est[aá] confirmado/i.test(msg)) {
        return new BackendError(
          'CONFLICT',
          'La cuenta asociada al correo del propietario aún no tiene el correo confirmado.',
          { cause: error }
        );
      }
      if (/la cuenta no tiene un perfil en kora/i.test(msg)) {
        return new BackendError(
          'CONFLICT',
          'La cuenta del propietario no tiene un perfil inicializado en Kora.',
          { cause: error }
        );
      }
      if (/la modalidad no existe o est[aá] inactiva/i.test(msg)) {
        return new BackendError(
          'CONFLICT',
          'La opción de facturación seleccionada no existe o está inactiva.',
          { cause: error }
        );
      }
      if (/el plan est[aá] inactivo/i.test(msg)) {
        return new BackendError(
          'CONFLICT',
          'El plan asociado a la opción de facturación está inactivo.',
          { cause: error }
        );
      }
      if (/per[ií]odo contratado ya habr[ií]a vencido/i.test(msg)) {
        return new BackendError(
          'VALIDATION_ERROR',
          'El período contratado con la fecha de inicio indicada ya habría vencido.',
          { cause: error }
        );
      }
      if (/las funcionalidades deben ser un objeto json/i.test(msg)) {
        return new BackendError(
          'VALIDATION_ERROR',
          'Las funcionalidades del plan están mal configuradas.',
          { cause: error }
        );
      }
      if (/negocio.*inactivo|el negocio no existe o est[aá] inactivo/i.test(msg)) {
        return new BackendError('TENANT_INACTIVE', PUBLIC_MESSAGES.TENANT_INACTIVE, {
          cause: error,
        });
      }
      if (/la suscripci[oó]n est[aá] suspendida/i.test(msg)) {
        return new BackendError(
          'CONFLICT',
          'La suscripción está suspendida. Debes resolver la suspensión antes de renovarla o cambiarla.',
          { cause: error }
        );
      }
      if (/el negocio no tiene una suscripci[oó]n actual/i.test(msg)) {
        return new BackendError(
          'CONFLICT',
          'El negocio no tiene una suscripción actual para sustituir.',
          { cause: error }
        );
      }
      if (/modalidad de cambio de suscripci[oó]n|usa immediate o scheduled/i.test(msg)) {
        return new BackendError(
          'VALIDATION_ERROR',
          'La modalidad de cambio de suscripción no es válida. Selecciona programar cambio o aplicar ahora.',
          { cause: error }
        );
      }
      if (/suscripci[oó]n.*vigente|no tiene una suscripci[oó]n vigente/i.test(msg)) {
        return new BackendError('SUBSCRIPTION_INACTIVE', PUBLIC_MESSAGES.SUBSCRIPTION_INACTIVE, {
          cause: error,
        });
      }
      if (/plan permite hasta|l[ií]mite.*usuarios|m[aá]ximo de usuarios/i.test(msg)) {
        return new BackendError('PLAN_LIMIT_REACHED', PUBLIC_MESSAGES.PLAN_LIMIT_REACHED, {
          cause: error,
        });
      }
      if (/no tienes permisos|solo owner|solo el propietario|solo quien abri[oó]/i.test(msg)) {
        return new BackendError('FORBIDDEN', PUBLIC_MESSAGES.FORBIDDEN, { cause: error });
      }
      if (/stock insuficiente.*(movimiento de inventario|delta solicitado)/i.test(msg)) {
        return new BackendError(
          'CONFLICT',
          'No hay stock suficiente para registrar este movimiento de inventario.',
          { cause: error }
        );
      }
      if (/stock insuficiente/i.test(msg)) {
        return new BackendError(
          'CONFLICT',
          'No hay stock suficiente para completar la venta.',
          { cause: error }
        );
      }
      if (/producto no encontrado en este (negocio|tenant)/i.test(msg)) {
        return new BackendError(
          'RECORD_NOT_FOUND',
          'No se encontró el producto solicitado en este negocio.',
          { cause: error }
        );
      }
      if (/stock m[ií]nimo supera la precisi[oó]n/i.test(msg)) {
        return new BackendError(
          'VALIDATION_ERROR',
          'El stock mínimo supera la precisión de decimales configurada para el producto.',
          { cause: error }
        );
      }
      if (/sesi[oó]n de caja abierta/i.test(msg)) {
        return new BackendError(
          'CONFLICT',
          'Debes tener una sesión de caja abierta para realizar esta operación.',
          { cause: error }
        );
      }
      if (/ya existe una caja abierta/i.test(msg)) {
        return new BackendError(
          'CONFLICT',
          'Ya existe una sesión de caja abierta para este negocio.',
          { cause: error }
        );
      }
      if (/esta sesi[oó]n de caja ya est[aá] cerrada/i.test(msg)) {
        return new BackendError(
          'CONFLICT',
          'Esta sesión de caja ya está cerrada.',
          { cause: error }
        );
      }
      if (/la sesi[oó]n de caja no existe para este negocio/i.test(msg)) {
        return new BackendError(
          'RECORD_NOT_FOUND',
          'La sesión de caja no existe para este negocio.',
          { cause: error }
        );
      }
      if (/la tasa bcv.*mayor|efectivo inicial no puede ser negativo|importes contados deben ser n[uú]meros|el conteo debe incluir exactamente/i.test(msg)) {
        return new BackendError('VALIDATION_ERROR', msg, { cause: error });
      }
      if (
        /m[eé]todo de (pago|devoluci[oó]n) no permitido|la moneda .* no corresponde|pagos electr[oó]nicos superan el total|el [uú]ltimo pago en efectivo no es suficiente|pago insuficiente|la devoluci[oó]n supera el importe pendiente|solo se pueden devolver ventas anuladas/i.test(
          msg
        )
      ) {
        return new BackendError('VALIDATION_ERROR', msg, { cause: error });
      }
      if (/categor[ií]a.*productos asociados/i.test(msg)) {
        return new BackendError(
          'CONFLICT',
          'No se puede eliminar la categoría porque tiene productos asociados.',
          { cause: error }
        );
      }
      if (/ya existe una categor[ií]a/i.test(msg)) {
        return new BackendError(
          'CONFLICT',
          'Ya existe una categoría con ese nombre en este negocio.',
          { cause: error }
        );
      }
      if (/categor[ií]a.*no pertenece|categor[ií]a no encontrada/i.test(msg)) {
        return new BackendError(
          'RECORD_NOT_FOUND',
          'La categoría seleccionada no pertenece a este negocio.',
          { cause: error }
        );
      }
      if (/ya se encuentra anulada/i.test(msg)) {
        return new BackendError(
          'CONFLICT',
          'Esta nota de entrega ya se encuentra anulada.',
          { cause: error }
        );
      }
      if (/nota de entrega no encontrada/i.test(msg)) {
        return new BackendError(
          'RECORD_NOT_FOUND',
          'No se encontró la nota de entrega en este negocio.',
          { cause: error }
        );
      }
      if (/ya existe (una invitaci[oó]n|un c[oó]digo de activaci[oó]n) pendiente/i.test(msg)) {
        return new BackendError(
          'CONFLICT',
          'Ya existe un código de activación pendiente para ese correo en este negocio.',
          { cause: error }
        );
      }
      if (/ya es miembro|ya perteneces? a este negocio/i.test(msg)) {
        return new BackendError(
          'CONFLICT',
          'Ya perteneces a este negocio.',
          { cause: error }
        );
      }
      if (/ya fue utilizado/i.test(msg)) {
        return new BackendError(
          'CONFLICT',
          'Este código de activación ya fue utilizado.',
          { cause: error }
        );
      }
      if (/fue revocado/i.test(msg)) {
        return new BackendError(
          'CONFLICT',
          'Este código de activación fue revocado.',
          { cause: error }
        );
      }
      if (/(invitaci[oó]n|c[oó]digo de activaci[oó]n).*expir|expirad[ao]/i.test(msg)) {
        return new BackendError(
          'CONFLICT',
          'El código de activación ha expirado y ya no puede utilizarse.',
          { cause: error }
        );
      }
      if (/(invitaci[oó]n|c[oó]digo de activaci[oó]n).*(no encontrad|no v[aá]lid|no corresponde|no est[aá] disponible)/i.test(msg)) {
        return new BackendError(
          'RECORD_NOT_FOUND',
          'No se encontró un código de activación válido para este negocio.',
          { cause: error }
        );
      }
      if (/correo.*no coincide/i.test(msg)) {
        return new BackendError(
          'FORBIDDEN',
          'Esta invitación corresponde a otro correo electrónico.',
          { cause: error }
        );
      }
      return new BackendError('SUPABASE_ERROR', fallbackMessage, { cause: error });
    }
    default:
      return new BackendError('SUPABASE_ERROR', fallbackMessage, { cause: error });
  }
}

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
  if (error instanceof BackendError) {
    if (error.code === 'SUPABASE_ERROR' && error.cause) {
      return mapSupabaseError(error.cause, error.message);
    }
    return error;
  }
  const pg = asPgErrorLike(error);
  if (pg && pg.code) {
    return mapSupabaseError(error);
  }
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
