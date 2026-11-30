import { getCurrentProfile, isPlatformAdmin } from '@kora/db';
import { createClient } from '@/lib/supabase/server';
import { requireAuthenticatedUser } from '@/lib/auth/session';
import { backendErrorResponse, BackendError } from '@/lib/errors/backend-error';

export async function GET() {
  try {
    const supabase = await createClient();
    const user = await requireAuthenticatedUser(supabase);
    const [{ data: profile, error }, { data: platformAdmin, error: adminError }] = await Promise.all([
      getCurrentProfile(supabase, user.id),
      isPlatformAdmin(supabase),
    ]);

    if (error && error.code !== 'PGRST116') {
      throw new BackendError('SUPABASE_ERROR', undefined, { cause: error });
    }
    if (adminError) {
      throw new BackendError('SUPABASE_ERROR', undefined, { cause: adminError });
    }

    return Response.json({
      data: {
        user: { id: user.id, email: user.email },
        isPlatformAdmin: Boolean(platformAdmin),
        profile: profile
          ? {
              fullName: profile.full_name,
            }
          : null,
      },
    });
  } catch (error) {
    return backendErrorResponse(error);
  }
}
