import { cookies } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import { requireAuthenticatedUser } from '@/lib/auth/session';
import { resolveTenantNavigationContext } from '@/lib/tenant/context';
import { TENANT_COOKIE_NAME } from '@/lib/tenant/cookie';
import TenantSettingsForm from './_components/TenantSettingsForm';

export default async function ConfiguracionPage() {
  const cookieStore = await cookies();
  const tenantId = cookieStore.get(TENANT_COOKIE_NAME)?.value;

  if (!tenantId) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-600">
        Selecciona una empresa activa para consultar su configuración.
      </div>
    );
  }

  const supabase = await createClient();
  const user = await requireAuthenticatedUser(supabase);
  const context = await resolveTenantNavigationContext(supabase, user, tenantId);

  const isRoleAuthorized = context.role === 'owner' || context.role === 'admin';
  const canEdit = isRoleAuthorized && context.subscriptionActive;
  const disabledReason = !isRoleAuthorized
    ? 'Solo el propietario (owner) o un administrador (admin) puede modificar la configuración del negocio.'
    : !context.subscriptionActive
      ? 'La edición de la configuración no está disponible mientras la suscripción del negocio no esté activa.'
      : undefined;

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-200 pb-4">
        <h2 className="text-xl font-bold text-slate-900">Configuración del negocio</h2>
        <p className="mt-1 text-sm text-slate-500">
          Administra los parámetros generales de tu empresa activa. Los cambios quedan registrados en la bitácora de auditoría.
        </p>
      </div>

      <TenantSettingsForm
        initialName={context.tenant.name}
        initialRif={context.tenant.rif}
        initialDefaultIva={Number(context.tenant.default_iva)}
        canEdit={canEdit}
        disabledReason={disabledReason}
      />
    </div>
  );
}
