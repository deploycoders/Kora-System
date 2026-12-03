import { createHash } from 'node:crypto';
import {
  createPlatformTenant,
  createTenantInvitation,
  getPlatformAuditLogs,
  getPlatformBillingOptionById,
  getPlatformPlanById,
  getPlatformTenantById,
  getPlatformTenantByProvisioningKey,
  getPlatformUserMemberships,
  type AppSupabaseClient,
  type CreatedTenantInvitation,
  type CreatePlatformTenantInput,
} from '@kora/db';
import { mapSupabaseError } from '@/lib/errors/backend-error';
import {
  defaultAuthAdminGateway,
  type AuthAdminGateway,
  type AuthUserIdentity,
} from '@/lib/supabase/auth-admin';

const RETRY_RECOVERY_WINDOW_MS = 30 * 60 * 1000;
const EXPLICIT_IDEMPOTENCY_KEY_RE = /^[A-Za-z0-9:_-]{8,128}$/;

export type OwnerProvisioningMode = 'existing_account' | 'provisioned_new_account';

export type ProvisionPlatformTenantResult =
  | {
      ok: true;
      tenantId: string;
      ownerMode: OwnerProvisioningMode;
      activation: CreatedTenantInvitation | null;
      idempotencyKey: string;
      recoveredRetry?: boolean;
      recoveredAfterNetworkError?: boolean;
      partialActivationPending?: boolean;
      warning?: string;
    }
  | {
      ok: false;
      status: number;
      error: string;
      code:
        | 'VALIDATION_ERROR'
        | 'AMBIGUOUS_OWNER_EMAIL'
        | 'UNCONFIRMED_OWNER_EMAIL'
        | 'BILLING_OPTION_INVALID'
        | 'PLAN_INACTIVE'
        | 'CONFLICT'
        | 'UNCERTAIN_STATE'
        | 'AUTH_ADMIN_ERROR'
        | 'SUPABASE_ERROR';
      compensated?: boolean;
      compensationFailed?: boolean;
      uncertainState?: boolean;
    };

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function addMonthsUtc(baseDate: Date, months: number): Date {
  const result = new Date(baseDate.getTime());
  result.setUTCMonth(result.getUTCMonth() + months);
  return result;
}

/**
 * Construye una clave de idempotencia estable por operación:
 * - Si el cliente (formulario o cabecera `Idempotency-Key`) envía una clave explícita
 *   de operación, la valida y normaliza (`op:<key>`). Esto permite dos altas intencionales
 *   distintas incluso con datos similares porque cada alta nueva genera un UUID distinto,
 *   mientras que los reintentos y solicitudes simultáneas de la misma operación comparten
 *   exactamente la misma clave.
 * - Si no se proporciona clave explícita, deriva un hash SHA-256 determinista de los datos
 *   normalizados de la operación (`auto:<sha256>`) para proteger igualmente frente a
 *   concurrencia simultánea sobre un mismo payload.
 */
export function resolveProvisioningIdempotencyKey(
  input: CreatePlatformTenantInput
): { ok: true; key: string } | { ok: false; error: string } {
  const explicit = input.idempotencyKey?.trim();
  if (explicit) {
    if (!EXPLICIT_IDEMPOTENCY_KEY_RE.test(explicit)) {
      return {
        ok: false,
        error: 'La clave de idempotencia de la operación no tiene un formato válido.',
      };
    }
    return { ok: true, key: `op:${explicit}` };
  }

  const fingerprint = [
    input.ownerEmail.trim().toLowerCase(),
    input.name.trim().toLowerCase(),
    (input.rif ?? '').trim().toLowerCase(),
    input.billingOptionId.trim().toLowerCase(),
    input.startsAt?.trim() ?? '',
  ].join('|');

  const digest = createHash('sha256').update(fingerprint, 'utf8').digest('hex');
  return { ok: true, key: `auto:${digest}` };
}

type OwnerMembershipInspection =
  | {
      ok: true;
      matchingTenantId: string | null;
      ownerHasAnyMembership: boolean;
      keyOwnedByDifferentAccount: boolean;
    }
  | {
      ok: false;
      error: unknown;
    };

/**
 * Verificación directa, completa y segura del estado del propietario en PostgreSQL:
 *  1. Consulta directamente `public.tenant_memberships` por `user_id` (sin depender jamás
 *     de una ventana limitada de `platform_audit_logs` ni de búsquedas `.ilike`).
 *  2. Consulta directamente `public.tenants` por `provisioning_idempotency_key` (índice único).
 *  3. Como respaldo para registros previos sin `provisioning_idempotency_key`, revisa únicamente
 *     las membresías `owner` reales devueltas en (1) mediante consulta por ID exacto (`getPlatformTenantById`)
 *     y auditoría acotada a ese `tenant_id` específico.
 *  4. Cualquier error en cualquiera de estas consultas devuelve `{ ok: false }` -> `UNCERTAIN_STATE`.
 */
async function inspectOwnerMembershipAndProvisioningState(params: {
  supabase: AppSupabaseClient;
  ownerUserId: string;
  ownerPendingActivation: boolean;
  idempotencyKey: string;
  input: CreatePlatformTenantInput;
}): Promise<OwnerMembershipInspection> {
  const [{ data: memberships, error: membershipsError }, { data: tenantByKey, error: keyError }] =
    await Promise.all([
      getPlatformUserMemberships(params.supabase, params.ownerUserId),
      getPlatformTenantByProvisioningKey(params.supabase, params.idempotencyKey),
    ]);

  if (membershipsError || keyError) {
    return { ok: false, error: membershipsError ?? keyError };
  }

  const userMemberships = memberships ?? [];
  const ownerHasAnyMembership = userMemberships.length > 0;

  if (tenantByKey) {
    const ownedByThisUser = userMemberships.some(
      (membership) => membership.tenant_id === tenantByKey.id && membership.role === 'owner'
    );
    if (ownedByThisUser) {
      return {
        ok: true,
        matchingTenantId: tenantByKey.id,
        ownerHasAnyMembership: true,
        keyOwnedByDifferentAccount: false,
      };
    }

    return {
      ok: true,
      matchingTenantId: null,
      ownerHasAnyMembership,
      keyOwnedByDifferentAccount: true,
    };
  }

  // Respaldo acotado por membresía del propio usuario (nunca por los últimos N logs globales)
  const normalizedName = params.input.name.trim().toLowerCase();
  const normalizedRif = (params.input.rif ?? '').trim().toLowerCase();
  const nowMs = Date.now();

  for (const membership of userMemberships) {
    if (membership.role !== 'owner') continue;

    const [{ data: tenant, error: tenantError }, { data: tenantAuditLogs, error: auditError }] =
      await Promise.all([
        getPlatformTenantById(params.supabase, membership.tenant_id),
        getPlatformAuditLogs(params.supabase, {
          tenantId: membership.tenant_id,
          action: 'tenant.created',
          limit: 5,
        }),
      ]);

    if (tenantError || auditError) {
      return { ok: false, error: tenantError ?? auditError };
    }
    if (!tenant) continue;

    // Si el negocio ya tiene otra clave de idempotencia explícita diferente, es otra operación legítima.
    if (
      tenant.provisioning_idempotency_key &&
      tenant.provisioning_idempotency_key !== params.idempotencyKey
    ) {
      continue;
    }

    const tenantName = (tenant.name ?? '').trim().toLowerCase();
    const tenantRif = (tenant.rif ?? '').trim().toLowerCase();
    if (tenantName !== normalizedName || tenantRif !== normalizedRif) continue;

    const createdAudit = (tenantAuditLogs ?? []).find((log) => {
      if (log.action !== 'tenant.created') return false;
      const meta = isPlainObject(log.metadata) ? log.metadata : {};
      return (
        meta.owner_user_id === params.ownerUserId &&
        meta.billing_option_id === params.input.billingOptionId
      );
    });
    if (!createdAudit) continue;

    const createdMs = Date.parse(createdAudit.created_at ?? tenant.created_at);
    const withinWindow =
      !Number.isNaN(createdMs) && nowMs - createdMs <= RETRY_RECOVERY_WINDOW_MS;

    if (params.ownerPendingActivation || withinWindow) {
      return {
        ok: true,
        matchingTenantId: tenant.id,
        ownerHasAnyMembership: true,
        keyOwnedByDifferentAccount: false,
      };
    }
  }

  return {
    ok: true,
    matchingTenantId: null,
    ownerHasAnyMembership,
    keyOwnedByDifferentAccount: false,
  };
}

/**
 * Orquesta de forma distribuida, segura e idempotente el alta de un negocio desde `/platform/tenants`:
 *
 *  1. Pre-validación comercial (opción de facturación activa, plan activo, vigencia y clave de idempotencia).
 *  2. Resolución segura de identidad en Supabase Auth Admin (server-only):
 *     - >1 coincidencia -> rechazo seguro (`409 AMBIGUOUS_OWNER_EMAIL`).
 *     - 1 coincidencia -> reutilización sin modificar credenciales (Caso 2 o reintento Caso 1).
 *     - 0 coincidencias -> alta confirmada sin SMTP con `kora_owner_activation_pending = true` (Caso 1).
 *  3. Verificación directa en PostgreSQL (`tenant_memberships` + `tenants.provisioning_idempotency_key`)
 *     antes de crear el negocio.
 *  4. Ejecución atómica de `platform_create_tenant(..., p_idempotency_key)`:
 *     - PostgreSQL serializa solicitudes simultáneas de la misma operación mediante
 *       `pg_advisory_xact_lock(hashtextextended(p_idempotency_key, 0))` y garantiza unicidad
 *       con `uq_tenants_provisioning_idempotency_key` sin bloquear otras altas del mismo propietario.
 *     - Ante fallo: consulta directa de `tenant_memberships` por `user_id` antes de compensar.
 *       Cualquier error de consulta produce `503 UNCERTAIN_STATE` sin eliminar cuentas;
 *       nunca se elimina una cuenta preexistente ni ninguna cuenta con membresías asociadas.
 *  5. Si el propietario es nuevo (`needsActivationCode`), emite código GAP-04 de 160 bits
 *     (`create_tenant_invitation(..., role='owner')`).
 */
export async function provisionPlatformTenantService(params: {
  supabase: AppSupabaseClient;
  authAdmin?: AuthAdminGateway;
  input: CreatePlatformTenantInput;
}): Promise<ProvisionPlatformTenantResult> {
  const normalizedEmail = params.input.ownerEmail.trim().toLowerCase();
  let normalizedStartsAt: string | undefined;

  if (params.input.startsAt?.trim()) {
    const parsedStart = Date.parse(params.input.startsAt.trim());
    if (Number.isNaN(parsedStart)) {
      return {
        ok: false,
        status: 400,
        code: 'VALIDATION_ERROR',
        error: 'La fecha de inicio de suscripción no es válida.',
      };
    }
    normalizedStartsAt = new Date(parsedStart).toISOString();
  }

  const keyResult = resolveProvisioningIdempotencyKey({
    ...params.input,
    ownerEmail: normalizedEmail,
    startsAt: normalizedStartsAt,
  });
  if (!keyResult.ok) {
    return {
      ok: false,
      status: 400,
      code: 'VALIDATION_ERROR',
      error: keyResult.error,
    };
  }
  const idempotencyKey = keyResult.key;

  const normalizedInput: CreatePlatformTenantInput = {
    ...params.input,
    name: params.input.name.trim(),
    ownerEmail: normalizedEmail,
    rif: params.input.rif?.trim() || undefined,
    startsAt: normalizedStartsAt,
    notes: params.input.notes?.trim() || undefined,
    idempotencyKey,
  };

  const authAdmin = params.authAdmin ?? defaultAuthAdminGateway;

  let ownerUser: AuthUserIdentity | null = null;
  let createdNewAuthUser = false;
  let needsActivationCode = false;

  // 1. Pre-validación comercial (solo lectura) ANTES de tocar Auth Admin.
  const { data: billingOption, error: optionError } = await getPlatformBillingOptionById(
    params.supabase,
    normalizedInput.billingOptionId
  );
  if (optionError) {
    const mapped = mapSupabaseError(
      optionError,
      'No se pudo validar la opción de facturación seleccionada.'
    );
    return {
      ok: false,
      status: mapped.status,
      code: 'SUPABASE_ERROR',
      error: mapped.message,
    };
  }

  if (!billingOption || !billingOption.is_active) {
    return {
      ok: false,
      status: 409,
      code: 'BILLING_OPTION_INVALID',
      error: 'La opción de facturación seleccionada no existe o está inactiva.',
    };
  }

  const { data: plan, error: planError } = await getPlatformPlanById(
    params.supabase,
    billingOption.plan_id
  );
  if (planError) {
    const mapped = mapSupabaseError(planError, 'No se pudo validar el plan seleccionado.');
    return {
      ok: false,
      status: mapped.status,
      code: 'SUPABASE_ERROR',
      error: mapped.message,
    };
  }

  if (!plan || !plan.is_active) {
    return {
      ok: false,
      status: 409,
      code: 'PLAN_INACTIVE',
      error: 'El plan asociado a la opción de facturación está inactivo.',
    };
  }

  if (normalizedInput.startsAt) {
    const startDate = new Date(Date.parse(normalizedInput.startsAt));
    const expiresDate = addMonthsUtc(startDate, billingOption.duration_months);
    if (expiresDate.getTime() <= Date.now()) {
      return {
        ok: false,
        status: 400,
        code: 'VALIDATION_ERROR',
        error: 'El período contratado con la fecha de inicio indicada ya habría vencido.',
      };
    }
  }

  // 2. Resolución segura de identidad en Supabase Auth Admin (server-only).
  let lookup;
  try {
    lookup = await authAdmin.findAuthUsersByEmail(normalizedEmail);
  } catch (unexpected) {
    console.error('[platform-tenant-provisioning] findAuthUsersByEmail threw', {
      reason: unexpected instanceof Error ? unexpected.name : 'unknown',
    });
    return {
      ok: false,
      status: 503,
      code: 'AUTH_ADMIN_ERROR',
      error: 'No se pudo consultar las cuentas de acceso en este momento.',
    };
  }

  if (!lookup.ok) {
    return {
      ok: false,
      status: 503,
      code: 'AUTH_ADMIN_ERROR',
      error: lookup.message,
    };
  }

  if (lookup.users.length > 1) {
    console.error('[platform-tenant-provisioning] ambiguous_owner_email', {
      matchCount: lookup.users.length,
      billingOptionId: normalizedInput.billingOptionId,
    });
    return {
      ok: false,
      status: 409,
      code: 'AMBIGUOUS_OWNER_EMAIL',
      error:
        'El correo ingresado presenta coincidencias ambiguas entre cuentas registradas. Por seguridad no se creó el negocio; verifica la identidad antes de reintentar.',
    };
  }

  if (lookup.users.length === 1) {
    const existing = lookup.users[0]!;
    if (!existing.emailConfirmed) {
      return {
        ok: false,
        status: 409,
        code: 'UNCONFIRMED_OWNER_EMAIL',
        error:
          'La cuenta existente asociada a ese correo aún no tiene su correo confirmado. Confírmala antes de asignarla como propietario.',
      };
    }
    ownerUser = existing;
    createdNewAuthUser = false;
    needsActivationCode = existing.pendingOwnerActivation;
  } else {
    // Caso 1: crear cuenta confirmada sin SMTP.
    let created;
    try {
      created = await authAdmin.createProvisionedOwnerAuthUser({
        email: normalizedEmail,
      });
    } catch (unexpected) {
      console.error('[platform-tenant-provisioning] createProvisionedOwnerAuthUser threw', {
        reason: unexpected instanceof Error ? unexpected.name : 'unknown',
      });
      return {
        ok: false,
        status: 503,
        code: 'AUTH_ADMIN_ERROR',
        error: 'No se pudo crear la cuenta del propietario en este momento.',
      };
    }

    if (!created.ok) {
      if (created.alreadyExists) {
        // Dos solicitudes simultáneas intentaron crear la misma identidad: reconsultar y reutilizar.
        let retryLookup;
        try {
          retryLookup = await authAdmin.findAuthUsersByEmail(normalizedEmail);
        } catch (unexpected) {
          console.error('[platform-tenant-provisioning] retry findAuthUsersByEmail threw', {
            reason: unexpected instanceof Error ? unexpected.name : 'unknown',
          });
          return {
            ok: false,
            status: 503,
            code: 'AUTH_ADMIN_ERROR',
            error: 'No se pudo consultar las cuentas de acceso en este momento.',
          };
        }

        if (!retryLookup.ok) {
          return {
            ok: false,
            status: 503,
            code: 'AUTH_ADMIN_ERROR',
            error: retryLookup.message,
          };
        }
        if (retryLookup.users.length > 1) {
          console.error('[platform-tenant-provisioning] ambiguous_owner_email_race', {
            matchCount: retryLookup.users.length,
          });
          return {
            ok: false,
            status: 409,
            code: 'AMBIGUOUS_OWNER_EMAIL',
            error:
              'El correo ingresado presenta coincidencias ambiguas entre cuentas registradas. Por seguridad no se creó el negocio; verifica la identidad antes de reintentar.',
          };
        }
        if (retryLookup.users.length === 1) {
          const concurrentUser = retryLookup.users[0]!;
          if (!concurrentUser.emailConfirmed) {
            return {
              ok: false,
              status: 409,
              code: 'UNCONFIRMED_OWNER_EMAIL',
              error:
                'La cuenta existente asociada a ese correo aún no tiene su correo confirmado.',
            };
          }
          ownerUser = concurrentUser;
          createdNewAuthUser = false;
          needsActivationCode = concurrentUser.pendingOwnerActivation;
        } else {
          return {
            ok: false,
            status: 409,
            code: 'CONFLICT',
            error:
              'No se pudo confirmar la identidad del propietario tras un conflicto concurrente. Intenta nuevamente.',
          };
        }
      } else {
        return {
          ok: false,
          status: 503,
          code: 'AUTH_ADMIN_ERROR',
          error: created.message,
        };
      }
    } else {
      ownerUser = {
        id: created.userId,
        email: created.email,
        emailConfirmed: true,
        pendingOwnerActivation: true,
      };
      createdNewAuthUser = true;
      needsActivationCode = true;
    }
  }

  const ownerMode: OwnerProvisioningMode = needsActivationCode
    ? 'provisioned_new_account'
    : 'existing_account';

  // 3. Verificación directa en PostgreSQL (`tenant_memberships` + `provisioning_idempotency_key`)
  //    cuando la identidad ya existía (reintento tras fallo parcial o solicitud repetida).
  let tenantId: string | null = null;
  let recoveredRetry = false;
  let recoveredAfterNetworkError = false;

  if (!createdNewAuthUser) {
    const existingCheck = await inspectOwnerMembershipAndProvisioningState({
      supabase: params.supabase,
      ownerUserId: ownerUser.id,
      ownerPendingActivation: ownerUser.pendingOwnerActivation,
      idempotencyKey,
      input: normalizedInput,
    });

    if (!existingCheck.ok) {
      console.error('[platform-tenant-precheck-uncertain-state]', {
        ownerUserId: ownerUser.id,
        billingOptionId: normalizedInput.billingOptionId,
      });
      return {
        ok: false,
        status: 503,
        code: 'UNCERTAIN_STATE',
        uncertainState: true,
        error:
          'No se pudo verificar el estado previo de membresías y negocios para evitar duplicados. Reintenta en unos segundos.',
      };
    }

    if (existingCheck.keyOwnedByDifferentAccount) {
      return {
        ok: false,
        status: 409,
        code: 'CONFLICT',
        error: 'La clave de idempotencia ya fue utilizada para otra operación de alta.',
      };
    }

    if (existingCheck.matchingTenantId) {
      tenantId = existingCheck.matchingTenantId;
      recoveredRetry = true;
    }
  }

  // 4. Creación atómica e idempotente en PostgreSQL (`pg_advisory_xact_lock` + índice único).
  if (!tenantId) {
    const { data: createdTenantId, error: createError } = await createPlatformTenant(
      params.supabase,
      normalizedInput
    );

    if (createError || !createdTenantId) {
      // Comprobación directa y completa sobre `tenant_memberships` y `tenants` ANTES de compensar.
      const verifyState = await inspectOwnerMembershipAndProvisioningState({
        supabase: params.supabase,
        ownerUserId: ownerUser.id,
        ownerPendingActivation: ownerUser.pendingOwnerActivation,
        idempotencyKey,
        input: normalizedInput,
      });

      if (!verifyState.ok) {
        console.error('[platform-tenant-uncertain-state]', {
          ownerUserId: ownerUser.id,
          createdNewAuthUser,
          billingOptionId: normalizedInput.billingOptionId,
        });
        return {
          ok: false,
          status: 503,
          code: 'UNCERTAIN_STATE',
          compensated: false,
          uncertainState: true,
          error:
            'Se perdió la conexión al confirmar el estado de membresías y del negocio. Por seguridad no se eliminó ninguna cuenta; reintenta con los mismos datos para completar el alta sin duplicar registros.',
        };
      }

      if (verifyState.matchingTenantId) {
        tenantId = verifyState.matchingTenantId;
        recoveredAfterNetworkError = true;
      } else {
        // Compensar EXCLUSIVAMENTE si:
        //  a) la identidad fue creada en ESTE intento (`createdNewAuthUser === true`), Y
        //  b) la consulta directa de `tenant_memberships` confirmó CERO membresías asociadas.
        let compensated = false;
        let compensationFailed = false;

        if (createdNewAuthUser && !verifyState.ownerHasAnyMembership) {
          try {
            const deleted = await authAdmin.deleteAuthUserForCompensation(ownerUser.id);
            if (deleted.ok) {
              compensated = true;
            } else {
              compensationFailed = true;
              console.error('[platform-tenant-compensation-failed]', {
                ownerUserId: ownerUser.id,
                billingOptionId: normalizedInput.billingOptionId,
              });
            }
          } catch (unexpected) {
            compensationFailed = true;
            console.error('[platform-tenant-compensation-threw]', {
              ownerUserId: ownerUser.id,
              reason: unexpected instanceof Error ? unexpected.name : 'unknown',
            });
          }
        }

        const mapped = mapSupabaseError(
          createError,
          'No se pudo crear el negocio y su suscripción inicial.'
        );
        return {
          ok: false,
          status: mapped.status,
          code: mapped.code === 'CONFLICT' ? 'CONFLICT' : 'SUPABASE_ERROR',
          error: mapped.message,
          compensated,
          compensationFailed,
        };
      }
    } else {
      tenantId = createdTenantId;
    }
  }

  // 5. Si el propietario es nuevo (Caso 1 o reintento de Caso 1), emitir código GAP-04 de 160 bits.
  if (needsActivationCode) {
    const { data: activation, error: invitationError } = await createTenantInvitation(
      params.supabase,
      tenantId,
      {
        email: normalizedEmail,
        role: 'owner',
        expiresInDays: 7,
        deliveryChannel: 'manual_code',
      }
    );

    if (invitationError || !activation) {
      console.error('[platform-tenant-owner-activation-code-failed]', {
        tenantId,
        ownerUserId: ownerUser.id,
      });
      return {
        ok: true,
        tenantId,
        ownerMode,
        activation: null,
        idempotencyKey,
        recoveredRetry,
        recoveredAfterNetworkError,
        partialActivationPending: true,
        warning:
          'El negocio, el propietario y la suscripción se crearon correctamente, pero no se pudo emitir el código de activación en este intento. Reintenta con los mismos datos para generar el código sin duplicar el negocio.',
      };
    }

    return {
      ok: true,
      tenantId,
      ownerMode,
      activation,
      idempotencyKey,
      recoveredRetry,
      recoveredAfterNetworkError,
    };
  }

  return {
    ok: true,
    tenantId,
    ownerMode,
    activation: null,
    idempotencyKey,
    recoveredRetry,
    recoveredAfterNetworkError,
  };
}
