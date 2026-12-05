import Link from 'next/link';
import { cookies } from 'next/headers';
import { ShieldAlert, Vault } from 'lucide-react';
import { createClient } from '@/lib/supabase/server';
import { requireAuthenticatedUser } from '@/lib/auth/session';
import { resolveTenantNavigationContext } from '@/lib/tenant/context';
import { TENANT_COOKIE_NAME } from '@/lib/tenant/cookie';
import {
  getCashClosureForSession,
  getCashClosures,
  getCashRegisterHistory,
  getCashRegisterSessionSummary,
  getCurrentProfile,
  getOpenCashRegister,
  getTenantMembers,
  type CashClosure,
  type CashRegisterSession,
} from '@kora/db';
import { loadTenantEffectiveRates } from '@/lib/rates/tenant-rates-resolver';
import { Card, EmptyState } from '@/components/ui';
import CashWorkspace from './_components/CashWorkspace';
import {
  canUserCloseCashSession,
  resolveCashViewState,
} from './_lib/cash-helpers';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function CajaPage({
  searchParams,
}: {
  searchParams?: Promise<{ session?: string }>;
}) {
  const params = (await searchParams) ?? {};
  const requestedSessionId =
    params.session && UUID_RE.test(params.session.trim()) ? params.session.trim() : null;

  const cookieStore = await cookies();
  const tenantId = cookieStore.get(TENANT_COOKIE_NAME)?.value;

  if (!tenantId) {
    return (
      <Card className="p-6">
        <EmptyState
          icon={<Vault className="size-4" strokeWidth={1.75} />}
          title="Ningún negocio seleccionado"
          description="Selecciona una empresa activa para abrir, consultar o cerrar sesiones de caja."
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

  const isRoleAuthorized =
    context.role === 'owner' || context.role === 'admin' || context.role === 'cajero';

  if (!isRoleAuthorized) {
    return (
      <div className="space-y-5">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-(--fg-primary) sm:text-[22px]">
            Caja y arqueo
          </h1>
          <p className="mt-1 text-xs text-(--fg-secondary)">
            Control de apertura de turno, movimientos de efectivo por moneda y arqueo definitivo.
          </p>
        </div>
        <Card className="p-6">
          <EmptyState
            icon={<ShieldAlert className="size-4" strokeWidth={1.75} />}
            title="Módulo reservado para roles comerciales"
            description={`Tu rol actual (${context.role}) no tiene permisos para abrir, consultar o cerrar sesiones de caja.`}
          />
        </Card>
      </div>
    );
  }

  const [
    { data: openSession },
    { data: historyData },
    { data: allClosuresData },
    ratesBundle,
    membersResult,
    myProfileResult,
  ] = await Promise.all([
    getOpenCashRegister(supabase, context.tenant.id),
    getCashRegisterHistory(supabase, context.tenant.id, 15),
    getCashClosures(supabase, context.tenant.id),
    loadTenantEffectiveRates(supabase, context.tenant.id),
    context.role === 'owner' || context.role === 'admin'
      ? getTenantMembers(supabase, context.tenant.id)
      : Promise.resolve({ data: null, error: null }),
    getCurrentProfile(supabase, user.id),
  ]);

  const history = (historyData ?? []) as CashRegisterSession[];
  const closedSessions = history.filter((s) => s.status === 'closed' && s.closed_at !== null);

  const closuresBySessionId: Record<string, CashClosure> = {};
  for (const closure of (allClosuresData ?? []) as CashClosure[]) {
    if (closure.session_id) {
      closuresBySessionId[closure.session_id] = closure;
    }
  }

  const actorNames: Record<string, string> = {};
  if (myProfileResult.data?.full_name) {
    actorNames[user.id] = myProfileResult.data.full_name;
  } else if (user.email) {
    actorNames[user.id] = user.email;
  }
  for (const member of membersResult.data ?? []) {
    const label = member.full_name?.trim() || member.email?.trim();
    if (member.user_id && label) {
      actorNames[member.user_id] = label;
    }
  }

  const latestBcvRate = ratesBundle.bcvUsdRate?.rate_value;
  const bcvRateSourceLabel = ratesBundle.bcvUsdRate?.source_label ?? null;

  const viewState = resolveCashViewState({
    hasOpenSession: Boolean(openSession),
    hasClosedHistory: closedSessions.length > 0,
  });

  // Resumen autoritativo de la sesión abierta (si existe)
  const openSummaryResult = openSession
    ? await getCashRegisterSessionSummary(supabase, context.tenant.id, openSession.id)
    : null;
  const openSummary = openSummaryResult?.data ?? null;

  // Arqueo seleccionado del historial o último cierre (si existe)
  const inspectedClosedSession =
    (requestedSessionId
      ? closedSessions.find((s) => s.id === requestedSessionId)
      : undefined) ??
    closedSessions[0] ??
    null;

  let inspectedClosure: CashClosure | null =
    inspectedClosedSession && closuresBySessionId[inspectedClosedSession.id]
      ? closuresBySessionId[inspectedClosedSession.id]!
      : null;

  if (!inspectedClosure && inspectedClosedSession) {
    const inspectedClosureResult = await getCashClosureForSession(
      supabase,
      context.tenant.id,
      inspectedClosedSession.id
    );
    inspectedClosure = inspectedClosureResult.data ?? null;
  }

  const canCloseOpenSession = openSession
    ? canUserCloseCashSession(openSession, user.id, context.role)
    : false;
  const closeDisabledReason =
    openSession && !canCloseOpenSession
      ? 'Solo quien abrió esta sesión de caja, un propietario o un administrador puede cerrarla.'
      : undefined;

  return (
    <CashWorkspace
      viewState={viewState}
      openSession={openSession ?? null}
      openSummary={
        openSummary
          ? {
              session: openSummary.session,
              payments: openSummary.payments,
              refunds: openSummary.refunds,
              sales: openSummary.sales,
              changeDelivered: openSummary.changeDelivered,
              expectedSummary: openSummary.expectedSummary,
              totalExpectedUsd: openSummary.totalExpectedUsd,
            }
          : null
      }
      history={history}
      closuresBySessionId={closuresBySessionId}
      inspectedClosedSession={inspectedClosedSession}
      inspectedClosure={inspectedClosure}
      requestedSessionId={requestedSessionId}
      actorNames={actorNames}
      latestBcvRate={latestBcvRate}
      bcvRateSourceLabel={bcvRateSourceLabel}
      canCloseOpenSession={canCloseOpenSession}
      closeDisabledReason={closeDisabledReason}
      subscriptionActive={context.subscriptionActive}
    />
  );
}
