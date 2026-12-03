import 'next/headers';
import { randomBytes } from 'node:crypto';
import { createClient as createSupabaseJsClient } from '@supabase/supabase-js';

export type AuthUserIdentity = {
  id: string;
  email: string;
  emailConfirmed: boolean;
  pendingOwnerActivation: boolean;
};

export type FindAuthUsersByEmailResult =
  | { ok: true; users: AuthUserIdentity[] }
  | { ok: false; message: string };

export type CreateConfirmedAuthUserResult =
  | { ok: true; userId: string; email: string }
  | { ok: false; alreadyExists: boolean; message: string };

export type CompletePendingOwnerActivationResult =
  | { ok: true; userId: string; email: string }
  | {
      ok: false;
      reason: 'not_found' | 'ambiguous' | 'not_pending_owner' | 'error';
      message: string;
    };

export type DeleteAuthUserResult = {
  ok: boolean;
  error?: string;
};

export interface AuthAdminGateway {
  findAuthUsersByEmail(email: string): Promise<FindAuthUsersByEmailResult>;
  createConfirmedAuthUser(input: {
    email: string;
    password: string;
    fullName: string;
  }): Promise<CreateConfirmedAuthUserResult>;
  createProvisionedOwnerAuthUser(input: {
    email: string;
  }): Promise<CreateConfirmedAuthUserResult>;
  completePendingOwnerActivation(input: {
    email: string;
    password: string;
    fullName: string;
  }): Promise<CompletePendingOwnerActivationResult>;
  revertPendingOwnerActivation(userId: string): Promise<DeleteAuthUserResult>;
  deleteAuthUserForCompensation(userId: string): Promise<DeleteAuthUserResult>;
}

export type MinimalAuthAdminClient = {
  auth: {
    admin: {
      listUsers(params: { page: number; perPage: number }): Promise<{
        data: {
          users: Array<{
            id: string;
            email?: string;
            email_confirmed_at?: string | null;
            user_metadata?: unknown;
          }>;
        } | null;
        error: { status?: number; code?: string; message?: string } | null;
      }>;
      createUser(params: {
        email: string;
        password: string;
        email_confirm: boolean;
        user_metadata: Record<string, unknown>;
      }): Promise<{
        data: { user: { id: string; email?: string } | null } | null;
        error: { status?: number; code?: string; message?: string } | null;
      }>;
      getUserById(userId: string): Promise<{
        data: {
          user: {
            id: string;
            email?: string;
            user_metadata?: unknown;
          } | null;
        } | null;
        error: { status?: number; code?: string; message?: string } | null;
      }>;
      updateUserById(
        userId: string,
        attributes: {
          password?: string;
          email_confirm?: boolean;
          user_metadata?: Record<string, unknown>;
        }
      ): Promise<{
        data: { user: { id: string; email?: string } | null } | null;
        error: { status?: number; code?: string; message?: string } | null;
      }>;
      deleteUser(userId: string): Promise<{
        error: { status?: number; code?: string; message?: string } | null;
      }>;
    };
  };
};

const MAX_AUTH_LIST_PAGES = 50;
const AUTH_LIST_PER_PAGE = 1000;

function assertServerOnly() {
  if (typeof window !== 'undefined') {
    throw new Error('auth-admin solo puede ejecutarse en entorno servidor');
  }
}

// Guard inmediato al cargar el módulo (complementa el límite en tiempo de compilación de `next/headers`).
assertServerOnly();

function createAuthAdminClient(): MinimalAuthAdminClient {
  assertServerOnly();
  const supabaseUrl = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error(
      'Falta configuración segura de Supabase Auth en servidor para gestionar cuentas de acceso.'
    );
  }

  // Este cliente se usa EXCLUSIVAMENTE para GoTrue Admin Auth (`auth.admin.*`),
  // nunca para leer ni escribir tablas o RPCs en `public.*` (donde service_role tiene 0 privilegios).
  return createSupabaseJsClient(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  }) as unknown as MinimalAuthAdminClient;
}

function tryCreateAuthAdminClient():
  | { ok: true; client: MinimalAuthAdminClient }
  | { ok: false; message: string } {
  try {
    return { ok: true, client: createAuthAdminClient() };
  } catch (error) {
    console.error('[auth-admin] configuration error', {
      hasUrl: Boolean(process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL),
      hasServiceRoleKey: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY),
      reason: error instanceof Error ? error.name : 'unknown',
    });
    return {
      ok: false,
      message:
        'El servicio de gestión de cuentas de acceso no está disponible en este servidor. Verifica la configuración de servidor.',
    };
  }
}

function generateUnsharedBootstrapPassword(): string {
  // 256 bits de entropía CSPRNG; nunca se devuelve, persiste ni registra en logs.
  return `Kora#${randomBytes(32).toString('base64url')}9a`;
}

function isAlreadyExistsError(
  error: { code?: string; message?: string; status?: number } | null
): boolean {
  if (!error) return false;
  const code = String(error.code ?? '').toLowerCase();
  const message = String(error.message ?? '').toLowerCase();
  return (
    code === 'email_exists' ||
    code === 'user_already_exists' ||
    message.includes('already been registered') ||
    message.includes('already exists') ||
    message.includes('email_exists')
  );
}

function isPendingOwnerMetadata(metadata: unknown): boolean {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
    return false;
  }
  return (metadata as Record<string, unknown>).kora_owner_activation_pending === true;
}

function extractSafeExistingMetadata(
  metadata: unknown
): { ok: true; value: Record<string, unknown> } | { ok: false } {
  if (metadata === null || metadata === undefined) {
    return { ok: true, value: {} };
  }
  if (typeof metadata !== 'object' || Array.isArray(metadata)) {
    return { ok: false };
  }
  return { ok: true, value: { ...(metadata as Record<string, unknown>) } };
}

async function listAuthUsersMatchingEmail(
  client: MinimalAuthAdminClient,
  normalizedEmail: string
): Promise<FindAuthUsersByEmailResult> {
  const matches: AuthUserIdentity[] = [];
  let reachedEnd = false;

  for (let page = 1; page <= MAX_AUTH_LIST_PAGES; page += 1) {
    let data: {
      users: Array<{
        id: string;
        email?: string;
        email_confirmed_at?: string | null;
        user_metadata?: unknown;
      }>;
    } | null;
    let error: { status?: number; code?: string; message?: string } | null;
    try {
      const response = await client.auth.admin.listUsers({
        page,
        perPage: AUTH_LIST_PER_PAGE,
      });
      data = response.data;
      error = response.error;
    } catch (unexpected) {
      console.error('[auth-admin] listUsers threw', {
        page,
        reason: unexpected instanceof Error ? unexpected.name : 'unknown',
      });
      return {
        ok: false,
        message: 'No se pudo consultar las cuentas de acceso en este momento.',
      };
    }

    if (error) {
      console.error('[auth-admin] listUsers failed', {
        page,
        status: error.status,
        code: error.code,
      });
      return {
        ok: false,
        message: 'No se pudo consultar las cuentas de acceso en este momento.',
      };
    }

    const batch = data?.users ?? [];
    for (const user of batch) {
      const candidateEmail = (user.email ?? '').trim().toLowerCase();
      if (candidateEmail === normalizedEmail) {
        matches.push({
          id: user.id,
          email: candidateEmail,
          emailConfirmed: Boolean(user.email_confirmed_at),
          pendingOwnerActivation: isPendingOwnerMetadata(user.user_metadata),
        });
      }
    }

    if (batch.length < AUTH_LIST_PER_PAGE) {
      reachedEnd = true;
      break;
    }
  }

  if (!reachedEnd) {
    console.error('[auth-admin] listUsers_truncated', {
      maxPages: MAX_AUTH_LIST_PAGES,
      perPage: AUTH_LIST_PER_PAGE,
    });
    return {
      ok: false,
      message: 'No se pudo completar la verificación de cuentas de acceso en este momento.',
    };
  }

  return { ok: true, users: matches };
}

export function createAuthAdminGatewayWithClient(
  getClient: () => { ok: true; client: MinimalAuthAdminClient } | { ok: false; message: string }
): AuthAdminGateway {
  return {
    async findAuthUsersByEmail(email: string) {
      assertServerOnly();
      const clientResult = getClient();
      if (!clientResult.ok) return clientResult;
      const normalizedEmail = email.trim().toLowerCase();
      return listAuthUsersMatchingEmail(clientResult.client, normalizedEmail);
    },

    async createConfirmedAuthUser({ email, password, fullName }) {
      assertServerOnly();
      const clientResult = getClient();
      if (!clientResult.ok) {
        return { ok: false, alreadyExists: false, message: clientResult.message };
      }
      const normalizedEmail = email.trim().toLowerCase();
      try {
        const { data, error } = await clientResult.client.auth.admin.createUser({
          email: normalizedEmail,
          password,
          email_confirm: true,
          user_metadata: {
            full_name: fullName.trim(),
          },
        });

        if (error || !data?.user?.id) {
          if (isAlreadyExistsError(error)) {
            return {
              ok: false,
              alreadyExists: true,
              message: 'already_exists',
            };
          }
          console.error('[auth-admin] createUser failed', {
            status: error?.status,
            code: error?.code,
          });
          return {
            ok: false,
            alreadyExists: false,
            message: 'No se pudo crear la cuenta de acceso en este momento.',
          };
        }

        return {
          ok: true,
          userId: data.user.id,
          email: data.user.email ?? normalizedEmail,
        };
      } catch (unexpected) {
        console.error('[auth-admin] createUser threw', {
          reason: unexpected instanceof Error ? unexpected.name : 'unknown',
        });
        return {
          ok: false,
          alreadyExists: false,
          message: 'No se pudo crear la cuenta de acceso en este momento.',
        };
      }
    },

    async createProvisionedOwnerAuthUser({ email }) {
      assertServerOnly();
      const clientResult = getClient();
      if (!clientResult.ok) {
        return { ok: false, alreadyExists: false, message: clientResult.message };
      }
      const normalizedEmail = email.trim().toLowerCase();
      try {
        const { data, error } = await clientResult.client.auth.admin.createUser({
          email: normalizedEmail,
          password: generateUnsharedBootstrapPassword(),
          email_confirm: true,
          user_metadata: {
            full_name: '',
            kora_owner_activation_pending: true,
          },
        });

        if (error || !data?.user?.id) {
          if (isAlreadyExistsError(error)) {
            return {
              ok: false,
              alreadyExists: true,
              message: 'already_exists',
            };
          }
          console.error('[auth-admin] createProvisionedOwnerAuthUser failed', {
            status: error?.status,
            code: error?.code,
          });
          return {
            ok: false,
            alreadyExists: false,
            message: 'No se pudo crear la cuenta del propietario en este momento.',
          };
        }

        return {
          ok: true,
          userId: data.user.id,
          email: data.user.email ?? normalizedEmail,
        };
      } catch (unexpected) {
        console.error('[auth-admin] createProvisionedOwnerAuthUser threw', {
          reason: unexpected instanceof Error ? unexpected.name : 'unknown',
        });
        return {
          ok: false,
          alreadyExists: false,
          message: 'No se pudo crear la cuenta del propietario en este momento.',
        };
      }
    },

    async completePendingOwnerActivation({ email, password, fullName }) {
      assertServerOnly();
      const clientResult = getClient();
      if (!clientResult.ok) {
        return { ok: false, reason: 'error', message: clientResult.message };
      }
      const client = clientResult.client;
      const normalizedEmail = email.trim().toLowerCase();
      const lookup = await listAuthUsersMatchingEmail(client, normalizedEmail);

      if (!lookup.ok) {
        return { ok: false, reason: 'error', message: lookup.message };
      }

      if (lookup.users.length === 0) {
        return {
          ok: false,
          reason: 'not_found',
          message: 'No se encontró la cuenta pendiente de activación.',
        };
      }

      if (lookup.users.length > 1) {
        console.error('[auth-admin] ambiguous pending owner activation', {
          matchCount: lookup.users.length,
        });
        return {
          ok: false,
          reason: 'ambiguous',
          message: 'No fue posible identificar de forma única la cuenta a activar.',
        };
      }

      const target = lookup.users[0]!;
      if (!target.pendingOwnerActivation) {
        return {
          ok: false,
          reason: 'not_pending_owner',
          message:
            'Esta cuenta ya tiene credenciales activas. Inicia sesión con tu contraseña actual de Kora.',
        };
      }

      try {
        // Lectura autoritativa previa a `updateUserById`: si `getUserById` falla o no
        // devuelve usuario, abortar inmediatamente para jamás sobrescribir metadatos ni contraseña.
        const { data: currentUserData, error: getUserError } =
          await client.auth.admin.getUserById(target.id);

        if (getUserError || !currentUserData?.user) {
          console.error('[auth-admin] getUserById failed before owner activation update', {
            userId: target.id,
            status: getUserError?.status,
            code: getUserError?.code,
          });
          return {
            ok: false,
            reason: 'error',
            message:
              'No se pudo verificar el estado actual de la cuenta antes de actualizar sus credenciales. Intenta nuevamente.',
          };
        }

        // Re-verificar la bandera directamente sobre la lectura fresca (cierra ventana TOCTOU).
        if (!isPendingOwnerMetadata(currentUserData.user.user_metadata)) {
          return {
            ok: false,
            reason: 'not_pending_owner',
            message:
              'Esta cuenta ya tiene credenciales activas. Inicia sesión con tu contraseña actual de Kora.',
          };
        }

        const safeMeta = extractSafeExistingMetadata(currentUserData.user.user_metadata);
        if (!safeMeta.ok) {
          console.error('[auth-admin] invalid existing user_metadata shape', {
            userId: target.id,
          });
          return {
            ok: false,
            reason: 'error',
            message: 'No se pudo verificar la integridad de los metadatos de la cuenta.',
          };
        }

        const { data, error } = await client.auth.admin.updateUserById(target.id, {
          password,
          email_confirm: true,
          user_metadata: {
            ...safeMeta.value,
            full_name: fullName.trim(),
            kora_owner_activation_pending: false,
          },
        });

        if (error || !data?.user?.id) {
          console.error('[auth-admin] completePendingOwnerActivation failed', {
            userId: target.id,
            status: error?.status,
            code: error?.code,
          });
          return {
            ok: false,
            reason: 'error',
            message: 'No se pudieron configurar las credenciales del propietario.',
          };
        }

        return {
          ok: true,
          userId: data.user.id,
          email: data.user.email ?? normalizedEmail,
        };
      } catch (unexpected) {
        console.error('[auth-admin] completePendingOwnerActivation threw', {
          userId: target.id,
          reason: unexpected instanceof Error ? unexpected.name : 'unknown',
        });
        return {
          ok: false,
          reason: 'error',
          message: 'No se pudieron configurar las credenciales del propietario.',
        };
      }
    },

    async revertPendingOwnerActivation(userId: string) {
      assertServerOnly();
      const clientResult = getClient();
      if (!clientResult.ok) {
        return { ok: false, error: clientResult.message };
      }
      const client = clientResult.client;
      try {
        // Comprobar estrictamente `getUserById` antes de revertir para jamás pisar metadatos.
        const { data: currentUserData, error: getUserError } =
          await client.auth.admin.getUserById(userId);

        if (getUserError || !currentUserData?.user) {
          console.error('[auth-admin] getUserById failed before revertPendingOwnerActivation', {
            userId,
            status: getUserError?.status,
            code: getUserError?.code,
          });
          return { ok: false, error: 'get_user_failed' };
        }

        const safeMeta = extractSafeExistingMetadata(currentUserData.user.user_metadata);
        if (!safeMeta.ok) {
          return { ok: false, error: 'invalid_metadata' };
        }

        const { error } = await client.auth.admin.updateUserById(userId, {
          password: generateUnsharedBootstrapPassword(),
          user_metadata: {
            ...safeMeta.value,
            kora_owner_activation_pending: true,
          },
        });

        if (error) {
          console.error('[auth-admin] revertPendingOwnerActivation failed', {
            userId,
            status: error.status,
            code: error.code,
          });
          return { ok: false, error: error.message };
        }
        return { ok: true };
      } catch (unexpected) {
        console.error('[auth-admin] revertPendingOwnerActivation threw', {
          userId,
          reason: unexpected instanceof Error ? unexpected.name : 'unknown',
        });
        return { ok: false, error: 'revert_failed' };
      }
    },

    async deleteAuthUserForCompensation(userId: string) {
      assertServerOnly();
      const clientResult = getClient();
      if (!clientResult.ok) {
        return { ok: false, error: clientResult.message };
      }
      try {
        const { error } = await clientResult.client.auth.admin.deleteUser(userId);
        if (error) {
          console.error('[auth-admin] compensation deleteUser failed', {
            userId,
            status: error.status,
            code: error.code,
          });
          return { ok: false, error: error.message };
        }
        return { ok: true };
      } catch (unexpected) {
        console.error('[auth-admin] compensation deleteUser threw', {
          userId,
          reason: unexpected instanceof Error ? unexpected.name : 'unknown',
        });
        return { ok: false, error: 'delete_failed' };
      }
    },
  };
}

export const defaultAuthAdminGateway: AuthAdminGateway = createAuthAdminGatewayWithClient(
  tryCreateAuthAdminClient
);
