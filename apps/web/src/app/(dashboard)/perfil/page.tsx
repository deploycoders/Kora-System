import { cookies } from 'next/headers';
import { getCurrentProfile } from '@kora/db';
import { createClient } from '@/lib/supabase/server';
import { requireAuthenticatedUser } from '@/lib/auth/session';
import { resolveTenantNavigationContext } from '@/lib/tenant/context';
import { TENANT_COOKIE_NAME } from '@/lib/tenant/cookie';
import ProfileForms from './_components/ProfileForms';

export default async function PerfilPage() {
  const supabase = await createClient();
  const user = await requireAuthenticatedUser(supabase);
  const cookieStore = await cookies();
  const tenantId = cookieStore.get(TENANT_COOKIE_NAME)?.value;

  const [{ data: profile }, tenantContext] = await Promise.all([
    getCurrentProfile(supabase, user.id),
    tenantId ? resolveTenantNavigationContext(supabase, user, tenantId).catch(() => null) : Promise.resolve(null),
  ]);

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-200 pb-4">
        <h2 className="text-xl font-bold text-slate-900">Mi perfil</h2>
        <p className="mt-1 text-sm text-slate-500">
          Consulta tus datos personales, actualiza tu nombre y gestiona tu propia contraseña de forma segura.
        </p>
      </div>

      <ProfileForms
        email={profile?.email ?? user.email ?? ''}
        fullName={profile?.full_name ?? ''}
        tenantName={tenantContext?.tenant.name ?? null}
        role={tenantContext?.role ?? null}
      />
    </div>
  );
}
