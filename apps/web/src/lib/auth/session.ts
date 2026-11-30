import type { User, Session } from '@supabase/supabase-js';
import type { AppSupabaseClient } from '@kora/db';
import { BackendError } from '@/lib/errors/backend-error';

export type AuthenticatedUser = Pick<User, 'id' | 'email' | 'user_metadata'>;

export async function getAuthenticatedUser(
  client: AppSupabaseClient
): Promise<AuthenticatedUser | null> {
  const { data, error } = await client.auth.getUser();
  if (error) {
    if (
      error.status === 401 ||
      error.code === 'session_not_found' ||
      error.name === 'AuthSessionMissingError'
    ) {
      return null;
    }
    throw new BackendError('SUPABASE_ERROR', undefined, { cause: error });
  }
  return data.user;
}

export async function getCurrentSession(
  client: AppSupabaseClient
): Promise<Session | null> {
  const { data, error } = await client.auth.getSession();
  if (error) throw new BackendError('SUPABASE_ERROR', undefined, { cause: error });
  return data.session;
}

export async function requireAuthenticatedUser(
  client: AppSupabaseClient
): Promise<AuthenticatedUser> {
  const user = await getAuthenticatedUser(client);
  if (!user) throw new BackendError('UNAUTHENTICATED');
  return user;
}

export async function requireSession(
  client: AppSupabaseClient
): Promise<Session> {
  await requireAuthenticatedUser(client);
  const session = await getCurrentSession(client);
  if (!session) throw new BackendError('UNAUTHENTICATED');
  return session;
}

export async function signOut(client: AppSupabaseClient): Promise<void> {
  const { error } = await client.auth.signOut();
  if (error) throw new BackendError('SUPABASE_ERROR', undefined, { cause: error });
}
