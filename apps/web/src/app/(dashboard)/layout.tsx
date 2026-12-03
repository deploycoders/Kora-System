import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { getCurrentProfile } from '@kora/db';
import { requireAuthenticatedUser, type AuthenticatedUser } from '@/lib/auth/session';
import { resolveTenantNavigationContext, type TenantContext } from '@/lib/tenant/context';
import { tenantSelectionErrorPath } from '@/lib/tenant/selection';
import { TENANT_COOKIE_NAME } from '@/lib/tenant/cookie';
import { loadTenantEffectiveRates } from '@/lib/rates/tenant-rates-resolver';
import DashboardShell from './_components/DashboardShell';
import { getAuthorizedNavigationGroups } from './_lib/navigation';

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const cookieStore = await cookies();
  const tenantId = cookieStore.get(TENANT_COOKIE_NAME)?.value;

  if (!tenantId) {
    redirect('/select-tenant');
  }

  const supabase = await createClient();
  let user: AuthenticatedUser;
  try {
    user = await requireAuthenticatedUser(supabase);
  } catch {
    redirect('/login');
  }

  let context: TenantContext;
  try {
    // DEF-01: el layout solo necesita el contexto de navegación. Una suscripción
    // vencida o suspendida no expulsa al usuario; las restricciones siguen en
    // Server Actions y RPCs.
    context = await resolveTenantNavigationContext(supabase, user, tenantId);
  } catch {
    redirect(tenantSelectionErrorPath('context'));
  }

  const [ratesBundle, profileRes] = await Promise.all([
    loadTenantEffectiveRates(supabase, context.tenant.id),
    getCurrentProfile(supabase, user.id),
  ]);

  const quickRates = ratesBundle.effectiveRates.map((rate) => ({
    currency_code: rate.currency_code,
    rate_value: rate.rate_value,
    label: rate.shortLabel,
  }));

  const navGroups = getAuthorizedNavigationGroups(context.role, context.subscription);

  return (
    <DashboardShell
      tenantName={context.tenant.name}
      tenantRif={context.tenant.rif ?? null}
      userEmail={user.email ?? null}
      userFullName={profileRes.data?.full_name ?? null}
      role={context.role}
      subscriptionActive={context.subscriptionActive}
      navGroups={navGroups}
      quickRates={quickRates}
    >
      {children}
    </DashboardShell>
  );
}
