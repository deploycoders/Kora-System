import Link from 'next/link';
import { cookies } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import { requireAuthenticatedUser } from '@/lib/auth/session';
import { resolveTenantNavigationContext } from '@/lib/tenant/context';
import { TENANT_COOKIE_NAME } from '@/lib/tenant/cookie';
import { Card, EmptyState, ErrorState } from '@/components/ui';
import { loadTenantReportBundle } from '@/lib/reports/report-bundle';
import ReportsWorkspace, { type ReportTabKey } from './_components/ReportsWorkspace';

const REPORT_ROLES = new Set(['owner', 'admin', 'cajero']);

export default async function ReportesPage({
  searchParams,
}: {
  searchParams?: Promise<{
    preset?: string;
    from?: string;
    to?: string;
    compare?: string;
    currency?: string;
    method?: string;
    tab?: string;
  }>;
}) {
  const params = (await searchParams) ?? {};
  const cookieStore = await cookies();
  const tenantId = cookieStore.get(TENANT_COOKIE_NAME)?.value;

  if (!tenantId) {
    return (
      <Card className="p-6">
        <EmptyState
          title="Ningún negocio seleccionado"
          description="Selecciona una empresa activa para consultar reportes comerciales y exportar documentos."
          action={
            <Link
              href="/select-tenant"
              className="kora-pressable inline-flex h-9 items-center rounded-lg bg-(--bg-primary) px-3.5 text-xs font-medium text-(--fg-on-primary)"
            >
              Seleccionar negocio
            </Link>
          }
        />
      </Card>
    );
  }

  const supabase = await createClient();
  const user = await requireAuthenticatedUser(supabase);
  const context = await resolveTenantNavigationContext(supabase, user, tenantId);

  if (!REPORT_ROLES.has(context.role)) {
    return (
      <Card className="p-6">
        <EmptyState
          title="Módulo reservado para roles comerciales"
          description="La consulta y exportación de reportes está disponible para propietario, administrador y cajero."
        />
      </Card>
    );
  }

  const result = await loadTenantReportBundle({
    supabase,
    tenant: {
      id: context.tenant.id,
      name: context.tenant.name,
      rif: context.tenant.rif,
      default_iva: Number(context.tenant.default_iva ?? 16),
    },
    featuresSnapshot: context.subscription?.features_snapshot,
    filters: {
      preset: params.preset,
      from: params.from,
      to: params.to,
      compare: params.compare === '1' || params.compare === 'true',
      currency: params.currency,
      method: params.method,
    },
  });

  if (!result.ok) {
    return (
      <Card className="p-6">
        <ErrorState
          title="No se pudo generar el reporte"
          description={result.error}
          action={
            <Link
              href="/reportes"
              className="kora-pressable inline-flex h-9 items-center rounded-lg bg-(--bg-primary) px-3.5 text-xs font-medium text-(--fg-on-primary)"
            >
              Restablecer consulta
            </Link>
          }
        />
      </Card>
    );
  }

  const rawTab = (params.tab ?? '').trim().toLowerCase();
  const initialTab: ReportTabKey =
    rawTab === 'sales' ||
    rawTab === 'products' ||
    (rawTab === 'cash' && result.bundle.capabilities.cashEnabled) ||
    (rawTab === 'customers' && result.bundle.capabilities.customersEnabled)
      ? (rawTab as ReportTabKey)
      : 'overview';

  return <ReportsWorkspace bundle={result.bundle} initialTab={initialTab} />;
}
