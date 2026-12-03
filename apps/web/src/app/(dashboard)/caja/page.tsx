import Link from 'next/link';
import { cookies } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import { requireAuthenticatedUser } from '@/lib/auth/session';
import { resolveTenantNavigationContext } from '@/lib/tenant/context';
import { TENANT_COOKIE_NAME } from '@/lib/tenant/cookie';
import {
  getCashClosureForSession,
  getCashRegisterHistory,
  getCashRegisterSessionSummary,
  getCurrentProfile,
  getLatestExchangeRates,
  getOpenCashRegister,
  getTenantMembers,
  type CashClosure,
  type CashRegisterSession,
} from '@kora/db';
import OpenCashRegisterForm from './_components/OpenCashRegisterForm';
import CloseCashRegisterForm from './_components/CloseCashRegisterForm';
import {
  CASH_CHANNELS,
  PAYMENT_METHOD_LABELS,
  canUserCloseCashSession,
  formatAmount,
  formatChannelAmount,
  formatSignedDiff,
  parseCashSummaryJson,
  resolveCashViewState,
} from './_lib/cash-helpers';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function formatDateTime(value: string | null | undefined) {
  if (!value) return '—';
  return new Date(value).toLocaleString('es-VE', {
    dateStyle: 'short',
    timeStyle: 'short',
  });
}

function diffColor(diff: number) {
  if (diff === 0) return 'text-emerald-700';
  if (diff > 0) return 'text-blue-700';
  return 'text-red-700';
}

function ClosureSummaryCard({
  session,
  closure,
  resolveActorName,
  title,
}: {
  session: CashRegisterSession;
  closure: CashClosure;
  resolveActorName: (userId: string | null | undefined) => string;
  title: string;
}) {
  const expected = parseCashSummaryJson(closure.expected_summary);
  const counted = parseCashSummaryJson(closure.counted_summary);
  const diff = parseCashSummaryJson(closure.diff_summary);
  const totalDiff = Number(closure.total_diff_usd ?? 0);

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
        <div>
          <h3 className="text-base font-semibold text-slate-900">{title}</h3>
          <p className="mt-1 text-xs text-slate-500">
            Arqueo persistido en PostgreSQL (solo lectura). Las sesiones cerradas no se pueden modificar.
          </p>
        </div>
        <span className="rounded border border-slate-300 bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
          Caja cerrada
        </span>
      </div>

      <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded border border-slate-100 bg-slate-50 p-3">
          <div className="text-slate-500">Apertura</div>
          <div className="mt-1 font-medium text-slate-900">{formatDateTime(session.opened_at)}</div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            Por: {resolveActorName(session.opened_by)}
          </div>
        </div>
        <div className="rounded border border-slate-100 bg-slate-50 p-3">
          <div className="text-slate-500">Cierre</div>
          <div className="mt-1 font-medium text-slate-900">{formatDateTime(session.closed_at)}</div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            Por: {resolveActorName(closure.closed_by ?? session.closed_by)}
          </div>
        </div>
        <div className="rounded border border-slate-100 bg-slate-50 p-3">
          <div className="text-slate-500">Efectivo inicial</div>
          <div className="mt-1 font-mono font-medium text-slate-900">
            ${formatAmount(Number(session.opening_cash_usd))} ·{' '}
            {formatAmount(Number(session.opening_cash_bs))} Bs.
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            Tasa apertura: {formatAmount(Number(session.opening_rate_bcv_usd))} Bs.
          </div>
        </div>
        <div className="rounded border border-slate-100 bg-slate-50 p-3">
          <div className="text-slate-500">Tasa BCV de cierre</div>
          <div className="mt-1 font-mono font-medium text-slate-900">
            {closure.closing_rate_bcv_usd !== null
              ? `${formatAmount(Number(closure.closing_rate_bcv_usd))} Bs./USD`
              : '—'}
          </div>
          {closure.notes && (
            <div className="mt-0.5 truncate text-[11px] text-slate-600" title={closure.notes}>
              Nota: {closure.notes}
            </div>
          )}
        </div>
      </div>

      <div className="overflow-x-auto rounded border border-slate-200">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
            <tr>
              <th className="px-4 py-3">Canal / Moneda</th>
              <th className="px-4 py-3 text-right">Esperado</th>
              <th className="px-4 py-3 text-right">Contado</th>
              <th className="px-4 py-3 text-right">Diferencia</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {CASH_CHANNELS.map((channel) => (
              <tr key={channel.key}>
                <td className="px-4 py-2.5 font-medium text-slate-900">{channel.label}</td>
                <td className="px-4 py-2.5 text-right font-mono text-slate-700">
                  {formatChannelAmount(channel, expected[channel.key])}
                </td>
                <td className="px-4 py-2.5 text-right font-mono text-slate-900">
                  {formatChannelAmount(channel, counted[channel.key])}
                </td>
                <td
                  className={`px-4 py-2.5 text-right font-mono font-semibold ${diffColor(
                    diff[channel.key]
                  )}`}
                >
                  {formatSignedDiff(channel, diff[channel.key])}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs sm:grid-cols-3">
        <div>
          <div className="text-slate-500">Total esperado (USD eq.)</div>
          <div className="mt-1 font-mono text-base font-bold text-slate-900">
            ${formatAmount(Number(closure.total_expected_usd))}
          </div>
        </div>
        <div>
          <div className="text-slate-500">Total contado (USD eq.)</div>
          <div className="mt-1 font-mono text-base font-bold text-slate-900">
            ${formatAmount(Number(closure.total_counted_usd))}
          </div>
        </div>
        <div>
          <div className="text-slate-500">Diferencia total (USD eq.)</div>
          <div className={`mt-1 font-mono text-base font-bold ${diffColor(totalDiff)}`}>
            {totalDiff > 0 ? '+' : totalDiff < 0 ? '-' : ''}${formatAmount(Math.abs(totalDiff))}
          </div>
        </div>
      </div>

      {closure.notes && (
        <div className="rounded border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-700">
          <span className="font-semibold text-slate-800">Observaciones del cierre:</span>{' '}
          {closure.notes}
        </div>
      )}
    </section>
  );
}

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
      <div className="rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-600">
        Selecciona una empresa activa para gestionar la caja.
      </div>
    );
  }

  const supabase = await createClient();
  const user = await requireAuthenticatedUser(supabase);
  const context = await resolveTenantNavigationContext(supabase, user, tenantId);

  const isRoleAuthorized =
    context.role === 'owner' || context.role === 'admin' || context.role === 'cajero';

  if (!isRoleAuthorized) {
    return (
      <div className="space-y-4">
        <div className="border-b border-slate-200 pb-4">
          <h2 className="text-xl font-bold text-slate-900">Caja y Arqueo</h2>
        </div>
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900">
          Tu rol actual ({context.role}) no tiene permisos para abrir, consultar o cerrar sesiones de caja.
        </div>
      </div>
    );
  }

  const [
    { data: openSession },
    { data: historyData },
    { data: latestRates },
    membersResult,
    myProfileResult,
  ] = await Promise.all([
    getOpenCashRegister(supabase, context.tenant.id),
    getCashRegisterHistory(supabase, context.tenant.id, 15),
    getLatestExchangeRates(supabase, context.tenant.id),
    context.role === 'owner' || context.role === 'admin'
      ? getTenantMembers(supabase, context.tenant.id)
      : Promise.resolve({ data: null, error: null }),
    getCurrentProfile(supabase, user.id),
  ]);

  const history = (historyData ?? []) as CashRegisterSession[];
  const closedSessions = history.filter((s) => s.status === 'closed' && s.closed_at !== null);

  const actorNames = new Map<string, string>();
  if (myProfileResult.data?.full_name) {
    actorNames.set(user.id, myProfileResult.data.full_name);
  } else if (user.email) {
    actorNames.set(user.id, user.email);
  }
  for (const member of membersResult.data ?? []) {
    const label = member.full_name?.trim() || member.email?.trim();
    if (member.user_id && label) {
      actorNames.set(member.user_id, label);
    }
  }
  const resolveActorName = (userId: string | null | undefined) => {
    if (!userId) return '—';
    return actorNames.get(userId) ?? `${userId.slice(0, 8)}…`;
  };

  const bcvRateRow = (latestRates ?? []).find(
    (row) => row.currency_code === 'bcv_usd' && Number(row.rate_value) > 0
  );
  const latestBcvRate = bcvRateRow ? Number(bcvRateRow.rate_value) : undefined;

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

  const inspectedClosureResult = inspectedClosedSession
    ? await getCashClosureForSession(supabase, context.tenant.id, inspectedClosedSession.id)
    : null;
  const inspectedClosure = inspectedClosureResult?.data ?? null;

  const canCloseOpenSession = openSession
    ? canUserCloseCashSession(openSession, user.id, context.role)
    : false;
  const closeDisabledReason =
    openSession && !canCloseOpenSession
      ? 'Solo quien abrió esta sesión de caja, un propietario o un administrador puede cerrarla.'
      : undefined;

  const statusBadge =
    viewState === 'open'
      ? {
          label: 'Caja abierta',
          classes: 'border-emerald-200 bg-emerald-50 text-emerald-800',
        }
      : viewState === 'closed'
        ? {
            label: 'Caja cerrada',
            classes: 'border-slate-300 bg-slate-100 text-slate-700',
          }
        : {
            label: 'Sin caja abierta',
            classes: 'border-amber-200 bg-amber-50 text-amber-800',
          };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Caja y Arqueo</h2>
          <p className="mt-1 text-sm text-slate-500">
            Apertura de turno, control de movimientos por moneda y cierre diario con arqueo en PostgreSQL.
          </p>
        </div>
        <span
          className={`inline-flex items-center rounded-md border px-3 py-1 text-xs font-semibold ${statusBadge.classes}`}
        >
          Estado actual: {statusBadge.label}
        </span>
      </div>

      {/* ESTADO 2: CAJA ABIERTA */}
      {openSession && openSummary && (
        <>
          <section className="rounded-lg border border-emerald-200 bg-white p-6 shadow-sm space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900">Sesión de caja activa</h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Abierta el {formatDateTime(openSession.opened_at)} por{' '}
                  <span className="font-medium text-slate-800">
                    {resolveActorName(openSession.opened_by)}
                  </span>
                </p>
              </div>
              <div className="text-right font-mono text-xs text-slate-600">
                <div>
                  Inicial USD:{' '}
                  <span className="font-semibold text-slate-900">
                    ${formatAmount(Number(openSession.opening_cash_usd))}
                  </span>
                </div>
                <div>
                  Inicial Bs.:{' '}
                  <span className="font-semibold text-slate-900">
                    {formatAmount(Number(openSession.opening_cash_bs))} Bs.
                  </span>{' '}
                  · Tasa apertura: {formatAmount(Number(openSession.opening_rate_bcv_usd))} Bs.
                </div>
              </div>
            </div>

            <div>
              <h4 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">
                Totales disponibles / esperados por moneda y canal
              </h4>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
                {CASH_CHANNELS.map((channel) => (
                  <div
                    key={channel.key}
                    className="rounded-lg border border-slate-200 bg-slate-50 p-3.5"
                  >
                    <div className="text-[11px] font-medium text-slate-500">{channel.label}</div>
                    <div className="mt-1 font-mono text-base font-bold text-slate-900">
                      {formatChannelAmount(channel, openSummary.expectedSummary[channel.key])}
                    </div>
                  </div>
                ))}
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3.5">
                  <div className="text-[11px] font-medium text-emerald-800">
                    Total esperado (USD eq.)
                  </div>
                  <div className="mt-1 font-mono text-base font-bold text-emerald-900">
                    ${formatAmount(openSummary.totalExpectedUsd)}
                  </div>
                </div>
              </div>
            </div>

            {(openSummary.changeDelivered.totalUsdEquivalent > 0 ||
              openSummary.refunds.length > 0) && (
              <div className="flex flex-wrap gap-4 border-t border-slate-100 pt-3 text-xs text-slate-600 font-mono">
                <span>
                  Cambio entregado: ${formatAmount(openSummary.changeDelivered.usd)} USD ·{' '}
                  {formatAmount(openSummary.changeDelivered.bs)} Bs.
                </span>
                <span>Reembolsos registrados: {openSummary.refunds.length}</span>
              </div>
            )}
          </section>

          {/* Movimientos registrados en la sesión abierta */}
          <section className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Movimientos registrados en esta sesión ({openSummary.payments.length} cobros ·{' '}
              {openSummary.sales.length} notas de entrega · {openSummary.refunds.length} reembolsos)
            </h3>
            <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
              {openSummary.payments.length > 0 || openSummary.refunds.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                      <tr>
                        <th className="px-4 py-3">Fecha y hora</th>
                        <th className="px-4 py-3">Tipo</th>
                        <th className="px-4 py-3">Método</th>
                        <th className="px-4 py-3">Moneda</th>
                        <th className="px-4 py-3 text-right">Monto original</th>
                        <th className="px-4 py-3 text-right">Tasa</th>
                        <th className="px-4 py-3 text-right">USD eq.</th>
                        <th className="px-4 py-3">Referencia</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {openSummary.payments.map((payment) => (
                        <tr key={payment.id}>
                          <td className="px-4 py-2.5 whitespace-nowrap text-slate-600">
                            {formatDateTime(payment.created_at)}
                          </td>
                          <td className="px-4 py-2.5">
                            <span className="rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                              Cobro venta
                            </span>
                            {payment.is_voided && (
                              <span className="ml-1 text-[11px] text-amber-700">(venta anulada)</span>
                            )}
                          </td>
                          <td className="px-4 py-2.5 font-medium text-slate-900">
                            {PAYMENT_METHOD_LABELS[payment.method] ?? payment.method}
                          </td>
                          <td className="px-4 py-2.5 font-mono text-slate-600">
                            {payment.currency}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono text-slate-900">
                            {formatAmount(Number(payment.amount_original))}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono text-slate-600">
                            {formatAmount(Number(payment.exchange_rate_used))}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono font-semibold text-slate-900">
                            ${formatAmount(Number(payment.amount_usd_equivalent))}
                          </td>
                          <td className="px-4 py-2.5 font-mono text-slate-600">
                            {payment.reference_code || '—'}
                          </td>
                        </tr>
                      ))}
                      {openSummary.refunds.map((refund) => (
                        <tr key={refund.id} className="bg-red-50/40">
                          <td className="px-4 py-2.5 whitespace-nowrap text-slate-600">
                            {formatDateTime(refund.created_at)}
                          </td>
                          <td className="px-4 py-2.5">
                            <span className="rounded bg-red-100 px-2 py-0.5 text-[11px] font-medium text-red-700">
                              Reembolso
                            </span>
                          </td>
                          <td className="px-4 py-2.5 font-medium text-slate-900">
                            {PAYMENT_METHOD_LABELS[refund.method] ?? refund.method}
                          </td>
                          <td className="px-4 py-2.5 font-mono text-slate-600">
                            {refund.currency}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono text-red-700">
                            -{formatAmount(Number(refund.amount_original))}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono text-slate-600">
                            {formatAmount(Number(refund.exchange_rate_used))}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono font-semibold text-red-700">
                            -${formatAmount(Number(refund.amount_usd_equivalent))}
                          </td>
                          <td className="px-4 py-2.5 text-slate-600">{refund.reason}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="p-6 text-center text-xs text-slate-500">
                  Aún no hay cobros ni reembolsos registrados en esta sesión. Puedes emitir ventas en{' '}
                  <Link href="/ventas" className="font-semibold text-slate-900 underline">
                    Ventas y Notas
                  </Link>
                  .
                </div>
              )}
            </div>
          </section>

          {/* Formulario de cierre de caja */}
          <CloseCashRegisterForm
            sessionId={openSession.id}
            expectedSummary={openSummary.expectedSummary}
            totalExpectedUsd={openSummary.totalExpectedUsd}
            defaultClosingRate={latestBcvRate ?? Number(openSession.opening_rate_bcv_usd)}
            canClose={canCloseOpenSession}
            disabledReason={closeDisabledReason}
          />
        </>
      )}

      {/* ESTADOS 1 y 3: SIN CAJA ABIERTA O CAJA CERRADA */}
      {!openSession && (
        <>
          {viewState === 'no_session' && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
              No hay ninguna sesión de caja abierta actualmente en este negocio. Abre una caja para habilitar la emisión de ventas y el control de turno.
            </div>
          )}

          {viewState === 'closed' && inspectedClosedSession && inspectedClosure && (
            <ClosureSummaryCard
              session={inspectedClosedSession}
              closure={inspectedClosure}
              resolveActorName={resolveActorName}
              title={
                requestedSessionId && inspectedClosedSession.id === requestedSessionId
                  ? 'Arqueo de sesión seleccionada'
                  : 'Resumen del último cierre de caja'
              }
            />
          )}

          {context.subscriptionActive ? (
            <OpenCashRegisterForm
              defaultBcvRate={latestBcvRate}
              hasPreviousClosure={viewState === 'closed'}
            />
          ) : (
            <div className="rounded-lg border border-dashed border-amber-300 bg-amber-50 p-6 text-sm text-amber-900">
              La apertura de nuevas sesiones de caja no está disponible mientras la suscripción del negocio no esté activa.
            </div>
          )}
        </>
      )}

      {/* Arqueo de sesión cerrada consultada desde el historial cuando hay caja abierta */}
      {openSession && requestedSessionId && inspectedClosedSession && inspectedClosure && (
        <ClosureSummaryCard
          session={inspectedClosedSession}
          closure={inspectedClosure}
          resolveActorName={resolveActorName}
          title="Arqueo de sesión cerrada seleccionada"
        />
      )}

      {/* Historial de sesiones */}
      {history.length > 0 && (
        <section className="space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Historial reciente de sesiones ({history.length})
          </h3>
          <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                  <tr>
                    <th className="px-4 py-3">Apertura</th>
                    <th className="px-4 py-3">Cierre</th>
                    <th className="px-4 py-3">Responsable</th>
                    <th className="px-4 py-3">Estado</th>
                    <th className="px-4 py-3 text-right">Inicial USD</th>
                    <th className="px-4 py-3 text-right">Inicial Bs.</th>
                    <th className="px-4 py-3 text-right">Tasa apertura</th>
                    <th className="px-4 py-3">Arqueo</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {history.map((session) => (
                    <tr key={session.id}>
                      <td className="px-4 py-2.5 whitespace-nowrap text-slate-700">
                        {formatDateTime(session.opened_at)}
                      </td>
                      <td className="px-4 py-2.5 whitespace-nowrap text-slate-600">
                        {formatDateTime(session.closed_at)}
                      </td>
                      <td className="px-4 py-2.5 text-slate-700">
                        {resolveActorName(session.opened_by)}
                      </td>
                      <td className="px-4 py-2.5">
                        <span
                          className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                            session.status === 'open'
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {session.status === 'open' ? 'Abierta' : 'Cerrada'}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-slate-900">
                        ${formatAmount(Number(session.opening_cash_usd))}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-slate-900">
                        {formatAmount(Number(session.opening_cash_bs))} Bs.
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-slate-600">
                        {formatAmount(Number(session.opening_rate_bcv_usd))}
                      </td>
                      <td className="px-4 py-2.5">
                        {session.status === 'closed' ? (
                          <Link
                            href={`/caja?session=${encodeURIComponent(session.id)}`}
                            className="font-medium text-slate-900 underline hover:text-slate-700"
                          >
                            Ver arqueo
                          </Link>
                        ) : (
                          <span className="text-slate-400">En curso</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
