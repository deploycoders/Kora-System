import {
  acceptTenantInvitation,
  getMyInvitationActivationStatus,
  inspectTenantInvitation,
  type AppSupabaseClient,
  type InspectedTenantInvitationValid,
  type InvitationActivationMode,
} from '@kora/db';
import { getAuthenticatedUser } from '@/lib/auth/session';
import { mapSupabaseError } from '@/lib/errors/backend-error';
import {
  defaultAuthAdminGateway,
  type AuthAdminGateway,
} from '@/lib/supabase/auth-admin';
import { hashClientIpKey } from '@/lib/security/rate-limit';
import {
  hashCodeFingerprint,
  isValidActivationCodeFormat,
  mapInspectionReasonToMessage,
  normalizeActivationCode,
  validateNewPasswordPolicy,
} from './activation-code';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const inFlightCodeHashes = new Set<string>();

export type InspectActivationResult =
  | {
      ok: true;
      invitation: InspectedTenantInvitationValid;
      sessionEmail: string | null;
      emailMatchesSession: boolean | null;
      alreadyActivatedByMe?: boolean;
    }
  | {
      ok: false;
      status: number;
      error: string;
    };

export type CompleteActivationResult =
  | {
      ok: true;
      tenantId: string;
      tenantName: string;
      role: InspectedTenantInvitationValid['role'];
      email: string;
      activationMode: InvitationActivationMode;
      signedIn: boolean;
      recoveredAfterNetworkError?: boolean;
      idempotentRetry?: boolean;
    }
  | {
      ok: false;
      status: number;
      error: string;
      suggestExistingAccountLogin?: boolean;
      compensated?: boolean;
      compensationFailed?: boolean;
      uncertainState?: boolean;
    };

function normalizeOptionalTenantId(tenantId?: string | null): { valid: boolean; value: string | null } {
  const trimmed = String(tenantId ?? '').trim();
  if (!trimmed) return { valid: true, value: null };
  if (!UUID_REGEX.test(trimmed)) return { valid: false, value: null };
  return { valid: true, value: trimmed };
}

function mapInspectFailureStatus(reason: string): number {
  if (reason === 'rate_limited') return 429;
  if (reason === 'plan_limit_reached') return 409;
  return 400;
}

export async function inspectActivationCodeService(input: {
  supabase: AppSupabaseClient;
  code: string;
  tenantId?: string | null;
  ipKey: string;
}): Promise<InspectActivationResult> {
  const parsedTenant = normalizeOptionalTenantId(input.tenantId);
  if (!parsedTenant.valid) {
    return { ok: false, status: 400, error: 'El identificador del negocio no es válido.' };
  }

  const rawCode = String(input.code ?? '').trim();
  if (!rawCode) {
    return { ok: false, status: 400, error: 'Debes ingresar un código de activación.' };
  }

  const normalizedCode = normalizeActivationCode(rawCode);
  const clientKey = hashClientIpKey(input.ipKey);

  // Siempre pasa por el RPC distribuido en PostgreSQL para aplicar rate limiting
  // compartido incluso ante intentos con formato inválido.
  const { data, error } = await inspectTenantInvitation(
    input.supabase,
    normalizedCode,
    parsedTenant.value,
    clientKey
  );

  if (error || !data) {
    const mapped = mapSupabaseError(error, 'No se pudo validar el código de activación.');
    return { ok: false, status: mapped.status, error: mapped.message };
  }

  // Solo si el usuario YA tiene sesión autenticada comparamos su propio correo.
  // Para usuarios no autenticados NUNCA revelamos si el correo tiene cuenta previa.
  const currentUser = await getAuthenticatedUser(input.supabase);
  const sessionEmail = currentUser?.email?.trim().toLowerCase() ?? null;

  if (!data.valid) {
    // Si el mismo usuario autenticado reintenta con un código ya consumido por él,
    // permitimos confirmación idempotente verificando en PostgreSQL.
    if (data.reason === 'consumed' && currentUser && sessionEmail && isValidActivationCodeFormat(rawCode)) {
      const { data: myStatus } = await getMyInvitationActivationStatus(
        input.supabase,
        normalizedCode,
        parsedTenant.value
      );
      if (myStatus?.found && myStatus.accepted_by_me && myStatus.has_membership) {
        return {
          ok: true,
          alreadyActivatedByMe: true,
          invitation: {
            valid: true,
            invitation_id: myStatus.invitation_id,
            tenant_id: myStatus.tenant_id,
            tenant_name: myStatus.tenant_name,
            email: sessionEmail,
            role: myStatus.role,
            delivery_channel: 'manual_code',
            expires_at: new Date().toISOString(),
          },
          sessionEmail,
          emailMatchesSession: true,
        };
      }
    }

    return {
      ok: false,
      status: mapInspectFailureStatus(data.reason),
      error: mapInspectionReasonToMessage(data.reason),
    };
  }

  const emailMatchesSession =
    sessionEmail !== null ? sessionEmail === data.email.trim().toLowerCase() : null;

  return {
    ok: true,
    invitation: data,
    sessionEmail,
    emailMatchesSession,
  };
}

export async function activateNewUserWithCodeService(input: {
  supabase: AppSupabaseClient;
  authAdmin?: AuthAdminGateway;
  code: string;
  tenantId?: string | null;
  fullName: string;
  password: string;
  confirmPassword: string;
  ipKey: string;
}): Promise<CompleteActivationResult> {
  const parsedTenant = normalizeOptionalTenantId(input.tenantId);
  if (!parsedTenant.valid) {
    return { ok: false, status: 400, error: 'El identificador del negocio no es válido.' };
  }

  const fullName = String(input.fullName ?? '').trim();
  if (fullName.length < 2 || fullName.length > 120) {
    return {
      ok: false,
      status: 400,
      error: 'Debes indicar tu nombre completo (entre 2 y 120 caracteres).',
    };
  }

  const passwordError = validateNewPasswordPolicy(
    String(input.password ?? ''),
    String(input.confirmPassword ?? '')
  );
  if (passwordError) {
    return { ok: false, status: 400, error: passwordError };
  }

  if (!isValidActivationCodeFormat(input.code)) {
    return { ok: false, status: 400, error: 'El código de activación no es válido.' };
  }

  const normalizedCode = normalizeActivationCode(input.code);
  const fingerprint = hashCodeFingerprint(normalizedCode);
  const clientKey = hashClientIpKey(input.ipKey);

  if (inFlightCodeHashes.has(fingerprint)) {
    return {
      ok: false,
      status: 409,
      error: 'Esta activación ya está en proceso. Espera unos segundos e intenta nuevamente.',
    };
  }

  inFlightCodeHashes.add(fingerprint);
  const authAdmin = input.authAdmin ?? defaultAuthAdminGateway;
  let newlyCreatedUserId: string | null = null;

  try {
    // 1. Pre-validación y rate limiting distribuido en PostgreSQL ANTES de tocar Auth Admin.
    const { data: inspected, error: inspectError } = await inspectTenantInvitation(
      input.supabase,
      normalizedCode,
      parsedTenant.value,
      clientKey
    );

    if (inspectError || !inspected) {
      const mapped = mapSupabaseError(inspectError, 'No se pudo validar el código de activación.');
      return { ok: false, status: mapped.status, error: mapped.message };
    }

    if (!inspected.valid) {
      return {
        ok: false,
        status: mapInspectFailureStatus(inspected.reason),
        error: mapInspectionReasonToMessage(inspected.reason),
      };
    }

    // 2. Creación de cuenta Auth confirmada (miembros) o configuración de credenciales
    //    de propietario aprovisionado en alta de negocio (`role === 'owner'`).
    const isOwnerActivation = inspected.role === 'owner';

    if (isOwnerActivation) {
      const completedOwner = await authAdmin.completePendingOwnerActivation({
        email: inspected.email,
        password: input.password,
        fullName,
      });

      if (!completedOwner.ok) {
        if (completedOwner.reason === 'not_pending_owner') {
          return {
            ok: false,
            status: 409,
            suggestExistingAccountLogin: true,
            error: completedOwner.message,
          };
        }
        return {
          ok: false,
          status: completedOwner.reason === 'ambiguous' ? 409 : 500,
          error: completedOwner.message,
        };
      }

      newlyCreatedUserId = completedOwner.userId;
    } else {
      const created = await authAdmin.createConfirmedAuthUser({
        email: inspected.email,
        password: input.password,
        fullName,
      });

      if (!created.ok) {
        if (created.alreadyExists) {
          return {
            ok: false,
            status: 409,
            suggestExistingAccountLogin: true,
            error:
              'No fue posible crear una cuenta nueva con estos datos. Si ya tienes cuenta en Kora con este correo, selecciona "Ya tengo cuenta" e inicia sesión para vincular este negocio.',
          };
        }
        return {
          ok: false,
          status: 500,
          error: created.message,
        };
      }

      newlyCreatedUserId = created.userId;
    }

    // 3. Iniciar sesión real con la cuenta para vincular/confirmar bajo rol `authenticated`.
    const { data: signInData, error: signInError } = await input.supabase.auth.signInWithPassword({
      email: inspected.email,
      password: input.password,
    });

    if (signInError || !signInData?.user) {
      // accept_tenant_invitation aún no se ha invocado:
      // - Para miembros nuevos: compensar eliminando la cuenta Auth recién creada.
      // - Para propietarios ya asignados al negocio: NUNCA eliminar la cuenta; revertir
      //   únicamente la bandera pendiente de activación.
      const comp = isOwnerActivation
        ? await revertOwnerActivationSafely(
            input.supabase,
            authAdmin,
            newlyCreatedUserId,
            inspected.invitation_id
          )
        : await compensateNewAuthUser(
            input.supabase,
            authAdmin,
            newlyCreatedUserId,
            inspected.invitation_id
          );
      return {
        ok: false,
        status: 500,
        error: 'No se pudo completar el inicio de sesión durante la activación. Intenta nuevamente.',
        compensated: comp.compensated,
        compensationFailed: comp.compensationFailed,
      };
    }

    // 4. Vincular membresía (o confirmar propietario) y consumir el código atómicamente en PostgreSQL.
    const { data: linkedTenantId, error: acceptError } = await acceptTenantInvitation(
      input.supabase,
      normalizedCode,
      {
        tenantId: inspected.tenant_id,
        activationMode: 'new_account',
        fullName,
      }
    );

    if (acceptError || !linkedTenantId) {
      // PROTOCOLO DE RECUPERACIÓN SEGURA ANTES DE COMPENSAR:
      // Nunca eliminar ni revertir una cuenta sin verificar primero en PostgreSQL si la
      // activación ya fue confirmada (p. ej. pérdida de respuesta de red post-commit).
      const { data: realStatus, error: statusError } = await getMyInvitationActivationStatus(
        input.supabase,
        normalizedCode,
        inspected.tenant_id
      );

      if (statusError || !realStatus) {
        console.error('[activation-uncertain-state]', {
          userId: newlyCreatedUserId,
          invitationId: inspected.invitation_id,
        });
        return {
          ok: false,
          status: 503,
          compensated: false,
          uncertainState: true,
          suggestExistingAccountLogin: true,
          error:
            'Se perdió la conexión al confirmar tu acceso. Por seguridad no se eliminó tu cuenta; inicia sesión o reintenta desde "Ya tengo cuenta".',
        };
      }

      if (
        realStatus.found &&
        (isOwnerActivation
          ? realStatus.accepted_by_me && realStatus.has_membership
          : realStatus.has_membership || realStatus.accepted_by_me)
      ) {
        return {
          ok: true,
          recoveredAfterNetworkError: true,
          tenantId: realStatus.tenant_id,
          tenantName: realStatus.tenant_name || inspected.tenant_name,
          role: realStatus.role || inspected.role,
          email: inspected.email,
          activationMode: 'new_account',
          signedIn: true,
        };
      }

      // Confirmado en PostgreSQL que la activación NO fue consumida:
      // - Propietario: revertir solo estado pendiente (JAMÁS eliminar su cuenta Auth).
      // - Miembro nuevo: compensar eliminando la cuenta Auth recién creada.
      const comp = isOwnerActivation
        ? await revertOwnerActivationSafely(
            input.supabase,
            authAdmin,
            newlyCreatedUserId,
            inspected.invitation_id
          )
        : await compensateNewAuthUser(
            input.supabase,
            authAdmin,
            newlyCreatedUserId,
            inspected.invitation_id
          );
      const mapped = mapSupabaseError(
        acceptError,
        'No se pudo completar la activación de tu cuenta. Intenta nuevamente.'
      );
      return {
        ok: false,
        status: mapped.status,
        error: mapped.message,
        compensated: comp.compensated,
        compensationFailed: comp.compensationFailed,
      };
    }

    return {
      ok: true,
      tenantId: linkedTenantId,
      tenantName: inspected.tenant_name,
      role: inspected.role,
      email: inspected.email,
      activationMode: 'new_account',
      signedIn: true,
    };
  } finally {
    inFlightCodeHashes.delete(fingerprint);
  }
}

async function compensateNewAuthUser(
  supabase: AppSupabaseClient,
  authAdmin: AuthAdminGateway,
  userId: string,
  invitationId: string
): Promise<{ compensated: boolean; compensationFailed: boolean }> {
  try {
    await supabase.auth.signOut();
  } catch {
    // Continuar con la compensación incluso si el signOut falla
  }

  const deleted = await authAdmin.deleteAuthUserForCompensation(userId);
  if (!deleted.ok) {
    console.error('[activation-compensation-failed]', {
      userId,
      invitationId,
    });
    return { compensated: false, compensationFailed: true };
  }
  return { compensated: true, compensationFailed: false };
}

async function revertOwnerActivationSafely(
  supabase: AppSupabaseClient,
  authAdmin: AuthAdminGateway,
  userId: string,
  invitationId: string
): Promise<{ compensated: boolean; compensationFailed: boolean }> {
  try {
    await supabase.auth.signOut();
  } catch {
    // Continuar con la reversión de bandera incluso si el signOut falla
  }

  const reverted = await authAdmin.revertPendingOwnerActivation(userId);
  if (!reverted.ok) {
    console.error('[owner-activation-revert-failed]', {
      userId,
      invitationId,
    });
    return { compensated: false, compensationFailed: true };
  }
  return { compensated: true, compensationFailed: false };
}

export async function activateExistingUserWithCodeService(input: {
  supabase: AppSupabaseClient;
  code: string;
  tenantId?: string | null;
  password?: string | null;
  ipKey: string;
}): Promise<CompleteActivationResult> {
  const parsedTenant = normalizeOptionalTenantId(input.tenantId);
  if (!parsedTenant.valid) {
    return { ok: false, status: 400, error: 'El identificador del negocio no es válido.' };
  }

  if (!isValidActivationCodeFormat(input.code)) {
    return { ok: false, status: 400, error: 'El código de activación no es válido.' };
  }

  const normalizedCode = normalizeActivationCode(input.code);
  const fingerprint = hashCodeFingerprint(normalizedCode);
  const clientKey = hashClientIpKey(input.ipKey);

  if (inFlightCodeHashes.has(fingerprint)) {
    return {
      ok: false,
      status: 409,
      error: 'Esta activación ya está en proceso. Espera unos segundos e intenta nuevamente.',
    };
  }

  inFlightCodeHashes.add(fingerprint);

  try {
    const { data: inspected, error: inspectError } = await inspectTenantInvitation(
      input.supabase,
      normalizedCode,
      parsedTenant.value,
      clientKey
    );

    if (inspectError || !inspected) {
      const mapped = mapSupabaseError(inspectError, 'No se pudo validar el código de activación.');
      return { ok: false, status: mapped.status, error: mapped.message };
    }

    let authenticatedUser = await getAuthenticatedUser(input.supabase);

    if (!inspected.valid) {
      // Reintento idempotente del mismo usuario autenticado después de una aceptación exitosa previa.
      if (inspected.reason === 'consumed' && authenticatedUser?.email) {
        const { data: myStatus } = await getMyInvitationActivationStatus(
          input.supabase,
          normalizedCode,
          parsedTenant.value
        );
        if (myStatus?.found && myStatus.accepted_by_me && myStatus.has_membership) {
          return {
            ok: true,
            idempotentRetry: true,
            tenantId: myStatus.tenant_id,
            tenantName: myStatus.tenant_name,
            role: myStatus.role,
            email: authenticatedUser.email.trim().toLowerCase(),
            activationMode: 'existing_account',
            signedIn: true,
          };
        }
      }

      return {
        ok: false,
        status: mapInspectFailureStatus(inspected.reason),
        error: mapInspectionReasonToMessage(inspected.reason),
      };
    }

    if (authenticatedUser) {
      const currentEmail = (authenticatedUser.email ?? '').trim().toLowerCase();
      if (currentEmail !== inspected.email.trim().toLowerCase()) {
        return {
          ok: false,
          status: 403,
          error:
            'El correo de tu sesión actual no coincide con la invitación. Cierra sesión e inicia con la cuenta invitada.',
        };
      }
    } else {
      const password = String(input.password ?? '');
      if (!password) {
        return {
          ok: false,
          status: 401,
          error: 'Debes iniciar sesión con tu cuenta existente para vincular este negocio.',
        };
      }

      const { data: signInData, error: signInError } = await input.supabase.auth.signInWithPassword({
        email: inspected.email,
        password,
      });

      if (signInError || !signInData?.user) {
        return {
          ok: false,
          status: 401,
          error:
            'Credenciales inválidas. Verifica tu contraseña o selecciona "Soy nuevo en Kora" si aún no tienes cuenta.',
        };
      }

      authenticatedUser = signInData.user;
      const signedInEmail = (authenticatedUser.email ?? '').trim().toLowerCase();
      if (signedInEmail !== inspected.email.trim().toLowerCase()) {
        return {
          ok: false,
          status: 403,
          error: 'El correo autenticado no coincide con la invitación.',
        };
      }
    }

    const { data: linkedTenantId, error: acceptError } = await acceptTenantInvitation(
      input.supabase,
      normalizedCode,
      {
        tenantId: inspected.tenant_id,
        activationMode: 'existing_account',
      }
    );

    if (acceptError || !linkedTenantId) {
      // Si se perdió la respuesta de red tras confirmarse la aceptación, recuperar idempotentemente.
      const { data: realStatus } = await getMyInvitationActivationStatus(
        input.supabase,
        normalizedCode,
        inspected.tenant_id
      );
      if (realStatus?.found && realStatus.accepted_by_me && realStatus.has_membership) {
        return {
          ok: true,
          recoveredAfterNetworkError: true,
          tenantId: realStatus.tenant_id,
          tenantName: realStatus.tenant_name || inspected.tenant_name,
          role: realStatus.role || inspected.role,
          email: inspected.email,
          activationMode: 'existing_account',
          signedIn: true,
        };
      }

      const mapped = mapSupabaseError(acceptError, 'No se pudo vincular tu cuenta al negocio.');
      return {
        ok: false,
        status: mapped.status,
        error: mapped.message,
      };
    }

    return {
      ok: true,
      tenantId: linkedTenantId,
      tenantName: inspected.tenant_name,
      role: inspected.role,
      email: inspected.email,
      activationMode: 'existing_account',
      signedIn: true,
    };
  } finally {
    inFlightCodeHashes.delete(fingerprint);
  }
}

export function resetInFlightActivationLocks() {
  inFlightCodeHashes.clear();
}
