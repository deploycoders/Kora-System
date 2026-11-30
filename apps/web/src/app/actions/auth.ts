'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { getAvailableTenants, resolveTenantContext } from '@/lib/tenant/context';
import { requireAuthenticatedUser } from '@/lib/auth/session';
import { isPlatformAdmin } from '@kora/db';
import { TENANT_COOKIE_NAME, TENANT_COOKIE_OPTIONS } from '@/lib/tenant/cookie';

export async function loginAction(formData: FormData) {
  const email = formData.get('email') as string;
  const password = formData.get('password') as string;

  if (!email || !password) {
    return { error: 'Por favor ingresa correo y contraseña' };
  }

  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error || !user) {
    return { error: error?.message ?? 'Error al iniciar sesión' };
  }

  // El acceso global no necesita seleccionar ni fijar un tenant.
  const { data: isGlobalAdmin } = await isPlatformAdmin(supabase);
  if (isGlobalAdmin) redirect('/platform');

  // Consultar membresías con la misma instancia (ya tiene la sesión en memoria)
  const memberships = await getAvailableTenants(supabase, user);

  if (memberships && memberships.length === 1 && memberships[0]?.tenants) {
    // Un solo tenant: asignar cookie aquí (Server Action ✓) y redirigir a /
    const cookieStore = await cookies();
    cookieStore.set(TENANT_COOKIE_NAME, memberships[0]!.tenant_id, TENANT_COOKIE_OPTIONS);
    redirect('/');
  }

  // Múltiples tenants (o 0): ir a selección
  redirect('/select-tenant');
}

export async function selectTenantAction(tenantId: string) {
  if (!tenantId) {
    return { error: 'Tenant inválido' };
  }

  const supabase = await createClient();
  const user = await requireAuthenticatedUser(supabase);
  await resolveTenantContext(supabase, user, tenantId);

  const cookieStore = await cookies();
  cookieStore.set(TENANT_COOKIE_NAME, tenantId, TENANT_COOKIE_OPTIONS);

  redirect('/');
}

export async function logoutAction() {
  const supabase = await createClient();
  await supabase.auth.signOut();

  const cookieStore = await cookies();
  cookieStore.delete(TENANT_COOKIE_NAME);

  redirect('/login');
}
