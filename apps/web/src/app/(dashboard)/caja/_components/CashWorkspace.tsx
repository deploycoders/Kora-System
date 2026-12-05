'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Banknote,
  Calculator,
  Calendar,
  CreditCard,
  Lock,
  LockOpen,
  ReceiptText,
  ShoppingCart,
  Smartphone,
  User,
  Vault,
} from 'lucide-react';
import type {
  CashClosure,
  CashDeliveryNote,
  CashPayment,
  CashRefund,
  CashRegisterSession,
  ExpectedCashSummary,
} from '@kora/db';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  cn,
} from '@/components/ui';
import {
  CASH_CHANNELS,
  buildSessionMovements,
  computeSessionFinancialOverview,
  formatAmount,
  formatCashDateTime,
  formatChannelAmount,
  type CashViewState,
} from '../_lib/cash-helpers';
import CashElapsedBadge from './CashElapsedBadge';
import CashMovementsPanel from './CashMovementsPanel';
import CloseCashRegisterForm from './CloseCashRegisterForm';
import ClosureDetailCard from './ClosureDetailCard';
import OpenCashRegisterForm from './OpenCashRegisterForm';
import SessionHistorySection from './SessionHistorySection';

export type SerializedOpenCashSummary = {
  session: CashRegisterSession;
  payments: CashPayment[];
  refunds: CashRefund[];
  sales: CashDeliveryNote[];
  changeDelivered: {
    usd: number;
    bs: number;
    totalUsdEquivalent: number;
  };
  expectedSummary: ExpectedCashSummary;
  totalExpectedUsd: number;
};

type OpenWorkspaceTab = 'operacion' | 'cierre';

export default function CashWorkspace({
  viewState,
  openSession,
  openSummary,
  history,
  closuresBySessionId,
  inspectedClosedSession,
  inspectedClosure,
  requestedSessionId,
  actorNames,
  latestBcvRate,
  bcvRateSourceLabel,
  canCloseOpenSession,
  closeDisabledReason,
  subscriptionActive,
}: {
  viewState: CashViewState;
  openSession: CashRegisterSession | null;
  openSummary: SerializedOpenCashSummary | null;
  history: CashRegisterSession[];
  closuresBySessionId: Record<string, CashClosure>;
  inspectedClosedSession: CashRegisterSession | null;
  inspectedClosure: CashClosure | null;
  requestedSessionId: string | null;
  actorNames: Record<string, string>;
  latestBcvRate?: number;
  bcvRateSourceLabel?: string | null;
  canCloseOpenSession: boolean;
  closeDisabledReason?: string;
  subscriptionActive: boolean;
}) {
  const [openModalVisible, setOpenModalVisible] = useState(false);
  const [activeTab, setActiveTab] = useState<OpenWorkspaceTab>('operacion');

  const resolveActor = (userId: string | null | undefined) => {
    if (!userId) return '—';
    return actorNames[userId] ?? `${userId.slice(0, 8)}…`;
  };

  const overview = useMemo(() => {
    if (!openSummary) return null;
    return computeSessionFinancialOverview({
      session: openSummary.session,
      payments: openSummary.payments,
      refunds: openSummary.refunds,
      salesCount: openSummary.sales.length,
      changeDelivered: openSummary.changeDelivered,
      expectedSummary: openSummary.expectedSummary,
      totalExpectedUsd: openSummary.totalExpectedUsd,
    });
  }, [openSummary]);

  const movements = useMemo(() => {
    if (!openSummary) return [];
    return buildSessionMovements({
      payments: openSummary.payments,
      refunds: openSummary.refunds,
      sales: openSummary.sales,
      actorNames,
    });
  }, [openSummary, actorNames]);

  const statusBadge =
    viewState === 'open'
      ? { label: 'Caja abierta', variant: 'success' as const, dot: true }
      : viewState === 'closed'
        ? { label: 'Caja cerrada', variant: 'neutral' as const, dot: false }
        : { label: 'Sin caja abierta', variant: 'warning' as const, dot: true };

  return (
    <div className="space-y-5">
      {/* Encabezado operativo principal */}
      <div className="flex flex-col gap-3.5 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl font-semibold tracking-tight text-(--fg-primary) sm:text-[22px]">
              Caja y arqueo
            </h1>
            <Badge variant={statusBadge.variant} dot={statusBadge.dot}>
              {statusBadge.label}
            </Badge>
          </div>

          {openSession ? (
            <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-(--fg-secondary)">
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="size-3.5 text-(--fg-muted) shrink-0" aria-hidden="true" />
                <span className="font-mono tabular-nums">
                  Apertura {formatCashDateTime(openSession.opened_at)}
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <User className="size-3.5 text-(--fg-muted) shrink-0" aria-hidden="true" />
                <span>
                  Responsable:{' '}
                  <strong className="font-medium text-(--fg-primary)">
                    {resolveActor(openSession.opened_by)}
                  </strong>
                </span>
              </span>
              <CashElapsedBadge openedAt={openSession.opened_at} />
            </div>
          ) : (
            <p className="mt-1 text-xs text-(--fg-secondary)">
              Control de apertura de turno, movimientos de efectivo por moneda y arqueo definitivo.
            </p>
          )}
        </div>

        {/* Acciones de cabecera según estado real */}
        <div className="flex flex-wrap items-center gap-2">
          {openSession && openSummary ? (
            <>
              <div
                role="tablist"
                aria-label="Secciones de caja abierta"
                className="inline-flex items-center rounded-lg border border-(--border-subtle) bg-(--bg-surface-subtle) p-0.5"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'operacion'}
                  onClick={() => setActiveTab('operacion')}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
                    activeTab === 'operacion'
                      ? 'bg-(--bg-surface) text-(--fg-primary) shadow-xs'
                      : 'text-(--fg-secondary) hover:text-(--fg-primary)'
                  )}
                >
                  <ReceiptText className="size-3.5" aria-hidden="true" />
                  Movimientos
                  <span className="font-mono text-[11px] text-(--fg-muted)">
                    ({movements.length})
                  </span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'cierre'}
                  onClick={() => setActiveTab('cierre')}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
                    activeTab === 'cierre'
                      ? 'bg-(--bg-surface) text-(--fg-primary) shadow-xs'
                      : 'text-(--fg-secondary) hover:text-(--fg-primary)'
                  )}
                >
                  <Calculator className="size-3.5" aria-hidden="true" />
                  Arqueo y cierre
                </button>
              </div>

              {subscriptionActive && (
                <Link
                  href="/ventas?modo=nueva"
                  className="kora-pressable inline-flex h-9 items-center gap-1.5 rounded-lg border border-(--border-strong) bg-(--bg-surface) px-3 text-xs font-medium text-(--fg-primary) hover:bg-(--bg-surface-subtle)"
                >
                  <ShoppingCart className="size-3.5" aria-hidden="true" />
                  Ir a Ventas
                </Link>
              )}

              {activeTab !== 'cierre' && (
                <Button
                  variant="primary"
                  size="md"
                  onClick={() => setActiveTab('cierre')}
                >
                  <Lock className="size-3.5" aria-hidden="true" />
                  Realizar cierre
                </Button>
              )}
            </>
          ) : subscriptionActive ? (
            <Button
              variant="primary"
              size="md"
              onClick={() => setOpenModalVisible(true)}
            >
              <LockOpen className="size-3.5" aria-hidden="true" />
              {viewState === 'closed' ? 'Abrir nueva sesión' : 'Abrir caja'}
            </Button>
          ) : null}
        </div>
      </div>

      {/* =====================================================================
          ESTADO 1: SIN CAJA ABIERTA (primera apertura / sin historial cerrado)
         ===================================================================== */}
      {!openSession && viewState === 'no_session' && (
        <Card className="overflow-hidden">
          <CardContent className="p-6 sm:p-8">
            <div className="mx-auto max-w-2xl text-center space-y-4">
              <div className="mx-auto flex size-12 items-center justify-center rounded-2xl border border-(--border-subtle) bg-(--bg-surface-subtle) text-(--fg-primary)">
                <Vault className="size-5" strokeWidth={1.75} aria-hidden="true" />
              </div>

              <div className="space-y-1.5">
                <h2 className="text-base font-semibold text-(--fg-primary) sm:text-lg">
                  No hay una sesión de caja abierta
                </h2>
                <p className="mx-auto max-w-lg text-xs leading-relaxed text-(--fg-secondary)">
                  Abre una sesión declarando tu efectivo inicial en USD y bolívares junto con la
                  tasa BCV del día para habilitar las ventas y el control de turno.
                </p>
              </div>

              {latestBcvRate && latestBcvRate > 0 && (
                <div className="inline-flex flex-wrap items-center justify-center gap-2 rounded-lg border border-(--border-subtle) bg-(--bg-surface-subtle)/70 px-3 py-1.5 text-xs">
                  <span className="text-(--fg-secondary)">Tasa BCV disponible:</span>
                  <span className="font-mono font-semibold tabular-nums text-(--fg-primary)">
                    {formatAmount(latestBcvRate)} Bs./USD
                  </span>
                  {bcvRateSourceLabel && (
                    <Badge variant="neutral">{bcvRateSourceLabel}</Badge>
                  )}
                </div>
              )}

              <div className="pt-1">
                {subscriptionActive ? (
                  <Button
                    variant="primary"
                    size="lg"
                    onClick={() => setOpenModalVisible(true)}
                  >
                    <LockOpen className="size-4" aria-hidden="true" />
                    Abrir sesión de caja
                  </Button>
                ) : (
                  <div
                    role="status"
                    className="mx-auto inline-flex items-start gap-2.5 rounded-xl border border-(--warning-border) bg-(--warning-bg) px-4 py-3 text-left text-xs text-(--warning-fg)"
                  >
                    <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                    <span>
                      La apertura de nuevas sesiones de caja no está disponible mientras la
                      suscripción del negocio no esté activa.
                    </span>
                  </div>
                )}
              </div>
            </div>

            <div className="mt-8 grid grid-cols-1 gap-4 border-t border-(--border-subtle) pt-6 text-left sm:grid-cols-3">
              <div className="space-y-1">
                <div className="text-xs font-semibold text-(--fg-primary)">
                  1. Base separada por moneda
                </div>
                <p className="text-xs leading-relaxed text-(--fg-secondary)">
                  Registra el fondo inicial en dólares y bolívares sin mezclar gavetas.
                </p>
              </div>
              <div className="space-y-1">
                <div className="text-xs font-semibold text-(--fg-primary)">
                  2. Trazabilidad en tiempo real
                </div>
                <p className="text-xs leading-relaxed text-(--fg-secondary)">
                  Cada cobro, vuelto entregado y reembolso actualiza los saldos esperados del turno.
                </p>
              </div>
              <div className="space-y-1">
                <div className="text-xs font-semibold text-(--fg-primary)">
                  3. Arqueo auditable al cierre
                </div>
                <p className="text-xs leading-relaxed text-(--fg-secondary)">
                  Al cerrar el turno podrás contrastar cada canal y detectar sobrantes o faltantes.
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* =====================================================================
          ESTADO 2: CAJA ABIERTA — DASHBOARD OPERATIVO DE CAJA
         ===================================================================== */}
      {openSession && openSummary && overview && (
        <>
          {/* 4 tarjetas financieras principales (monedas separadas, cero cifras inventadas) */}
          <section
            aria-label="Resumen financiero de la sesión abierta"
            className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
          >
            {/* 1. Saldo esperado actual (Hero card) */}
            <Card variant="hero" className="flex flex-col justify-between gap-3 p-4.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-(--fg-hero-muted)">
                  Saldo esperado actual
                </span>
                <span className="rounded-[5px] bg-(--bg-hero-subtle) px-1.5 py-0.5 font-mono text-[11px] font-medium text-(--fg-hero-muted)">
                  USD eq.
                </span>
              </div>

              <div>
                <div className="font-mono text-2xl font-bold tracking-tight tabular-nums text-(--fg-hero)">
                  ${formatAmount(overview.expected.totalExpectedUsd)}
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono text-[11px] tabular-nums text-(--fg-hero-muted)">
                  <span>Ef. USD: ${formatAmount(overview.expected.cashUsd)}</span>
                  {overview.expected.cardUsd > 0 && (
                    <span>Tarj. USD: ${formatAmount(overview.expected.cardUsd)}</span>
                  )}
                  <span>Bs.: {formatAmount(overview.expected.totalBs)} Bs.</span>
                  {overview.expected.usdt > 0 && (
                    <span>USDT: {formatAmount(overview.expected.usdt)}</span>
                  )}
                </div>
              </div>

              <div className="border-t border-(--border-hero) pt-2 text-[11px] text-(--fg-hero-muted)">
                Equivalente según tasa de apertura ({formatAmount(overview.opening.rateBcvUsd)} Bs.) y de cada operación.
              </div>
            </Card>

            {/* 2. Efectivo inicial */}
            <Card className="flex flex-col justify-between gap-3 p-4.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-(--fg-secondary)">Efectivo inicial</span>
                <Banknote className="size-4 text-(--fg-muted)" aria-hidden="true" />
              </div>
              <div className="space-y-1 font-mono tabular-nums">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-[11px] font-sans text-(--fg-muted)">USD</span>
                  <span className="text-base font-bold text-(--fg-primary)">
                    ${formatAmount(overview.opening.usd)}
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-[11px] font-sans text-(--fg-muted)">VES</span>
                  <span className="text-base font-bold text-(--fg-primary)">
                    {formatAmount(overview.opening.bs)} Bs.
                  </span>
                </div>
              </div>
              <div className="border-t border-(--border-subtle) pt-2 font-mono text-[11px] tabular-nums text-(--fg-muted)">
                Tasa BCV apertura: {formatAmount(overview.opening.rateBcvUsd)} Bs./USD
              </div>
            </Card>

            {/* 3. Ingresos del turno */}
            <Card className="flex flex-col justify-between gap-3 p-4.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-(--fg-secondary)">Ingresos del turno</span>
                <span className="inline-flex size-6 items-center justify-center rounded-md bg-(--success-bg) text-(--success-fg)">
                  <ArrowDownLeft className="size-3.5" aria-hidden="true" />
                </span>
              </div>
              <div className="space-y-1 font-mono tabular-nums">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-[11px] font-sans text-(--fg-muted)">USD</span>
                  <span className="text-base font-bold text-(--success-fg)">
                    +${formatAmount(overview.inflows.usd)}
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-[11px] font-sans text-(--fg-muted)">VES (todos)</span>
                  <span className="text-base font-bold text-(--success-fg)">
                    +{formatAmount(overview.inflows.bs)} Bs.
                  </span>
                </div>
                {overview.inflows.usdt > 0 && (
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-[11px] font-sans text-(--fg-muted)">USDT</span>
                    <span className="text-xs font-semibold text-(--success-fg)">
                      +{formatAmount(overview.inflows.usdt)} USDT
                    </span>
                  </div>
                )}
              </div>
              <div className="border-t border-(--border-subtle) pt-2 text-[11px] text-(--fg-muted) tabular-nums">
                {overview.inflows.paymentCount}{' '}
                {overview.inflows.paymentCount === 1 ? 'cobro' : 'cobros'} en{' '}
                {overview.inflows.salesCount}{' '}
                {overview.inflows.salesCount === 1 ? 'nota' : 'notas'} · Eq. $
                {formatAmount(overview.inflows.totalUsdEquivalent)}
              </div>
            </Card>

            {/* 4. Egresos (cambios entregados y reembolsos) */}
            <Card className="flex flex-col justify-between gap-3 p-4.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-(--fg-secondary)">Egresos del turno</span>
                <span className="inline-flex size-6 items-center justify-center rounded-md bg-(--danger-bg) text-(--danger-fg)">
                  <ArrowUpRight className="size-3.5" aria-hidden="true" />
                </span>
              </div>
              <div className="space-y-1 font-mono tabular-nums">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-[11px] font-sans text-(--fg-muted)">USD</span>
                  <span
                    className={cn(
                      'text-base font-bold',
                      overview.outflows.usd > 0 ? 'text-(--danger-fg)' : 'text-(--fg-primary)'
                    )}
                  >
                    {overview.outflows.usd > 0 ? '-' : ''}${formatAmount(overview.outflows.usd)}
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-[11px] font-sans text-(--fg-muted)">VES</span>
                  <span
                    className={cn(
                      'text-base font-bold',
                      overview.outflows.bs > 0 ? 'text-(--danger-fg)' : 'text-(--fg-primary)'
                    )}
                  >
                    {overview.outflows.bs > 0 ? '-' : ''}
                    {formatAmount(overview.outflows.bs)} Bs.
                  </span>
                </div>
                {overview.outflows.usdt > 0 && (
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-[11px] font-sans text-(--fg-muted)">USDT</span>
                    <span className="text-xs font-semibold text-(--danger-fg)">
                      -{formatAmount(overview.outflows.usdt)} USDT
                    </span>
                  </div>
                )}
              </div>
              <div className="border-t border-(--border-subtle) pt-2 text-[11px] text-(--fg-muted) tabular-nums">
                Cambio: ${formatAmount(overview.outflows.changeUsd)} ·{' '}
                {formatAmount(overview.outflows.changeBs)} Bs. · {overview.outflows.refundCount}{' '}
                {overview.outflows.refundCount === 1 ? 'reembolso' : 'reembolsos'}
              </div>
            </Card>
          </section>

          {/* Desglose esperado separado: Efectivo físico vs Canales electrónicos */}
          <Card className="overflow-hidden">
            <CardHeader className="py-3">
              <CardTitle>Saldo esperado por canal y moneda</CardTitle>
              <div className="flex flex-wrap items-center gap-3 text-[11px] text-(--fg-muted)">
                <span className="inline-flex items-center gap-1">
                  <Banknote className="size-3" aria-hidden="true" />
                  Efectivo físico (2)
                </span>
                <span className="inline-flex items-center gap-1">
                  <CreditCard className="size-3" aria-hidden="true" />
                  Canales electrónicos (5)
                </span>
              </div>
            </CardHeader>

            <div className="border-b border-(--border-subtle) bg-(--bg-surface-subtle)/40 px-4 py-2 text-[11px] font-semibold text-(--fg-secondary)">
              Efectivo físico en gaveta
            </div>
            <div className="grid grid-cols-1 gap-px bg-(--border-subtle) sm:grid-cols-2">
              {CASH_CHANNELS.filter((c) => c.group === 'physical_cash').map((channel) => (
                <div
                  key={channel.key}
                  className="flex items-center justify-between gap-2 bg-(--bg-surface) px-4 py-3.5 sm:flex-col sm:items-start"
                >
                  <div className="flex items-center gap-1.5 text-[11px] font-medium text-(--fg-secondary)">
                    <Banknote className="size-3.5 text-(--fg-muted) shrink-0" aria-hidden="true" />
                    <span>{channel.label}</span>
                  </div>
                  <div className="font-mono text-sm font-bold tabular-nums text-(--fg-primary) sm:mt-1 sm:text-base">
                    {formatChannelAmount(channel, openSummary.expectedSummary[channel.key])}
                  </div>
                </div>
              ))}
            </div>

            <div className="border-y border-(--border-subtle) bg-(--bg-surface-subtle)/40 px-4 py-2 text-[11px] font-semibold text-(--fg-secondary)">
              Canales electrónicos y tarjeta
            </div>
            <div className="grid grid-cols-1 gap-px bg-(--border-subtle) sm:grid-cols-2 lg:grid-cols-5">
              {CASH_CHANNELS.filter((c) => c.group === 'digital').map((channel, idx, arr) => {
                const isCard = channel.key === 'card_usd' || channel.key === 'card_bs';
                return (
                  <div
                    key={channel.key}
                    className={cn(
                      'flex items-center justify-between gap-2 bg-(--bg-surface) px-4 py-3.5 sm:flex-col sm:items-start',
                      idx === arr.length - 1 && 'sm:col-span-2 lg:col-span-1'
                    )}
                  >
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-(--fg-secondary)">
                      {isCard ? (
                        <CreditCard
                          className="size-3.5 text-(--fg-muted) shrink-0"
                          aria-hidden="true"
                        />
                      ) : (
                        <Smartphone
                          className="size-3.5 text-(--fg-muted) shrink-0"
                          aria-hidden="true"
                        />
                      )}
                      <span>{channel.label}</span>
                    </div>
                    <div className="font-mono text-sm font-bold tabular-nums text-(--fg-primary) sm:mt-1 sm:text-base">
                      {formatChannelAmount(channel, openSummary.expectedSummary[channel.key])}
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>

          {/* Vista activa: Movimientos vs Arqueo y cierre */}
          {activeTab === 'operacion' ? (
            <div className="space-y-5">
              <CashMovementsPanel
                movements={movements}
                salesCount={openSummary.sales.length}
                canSell={subscriptionActive}
              />

              {requestedSessionId && inspectedClosedSession && inspectedClosure && (
                <ClosureDetailCard
                  session={inspectedClosedSession}
                  closure={inspectedClosure}
                  actorNames={actorNames}
                  title="Arqueo de sesión cerrada seleccionada"
                  isSelectedFromHistory
                />
              )}

              <SessionHistorySection
                sessions={history}
                closuresBySessionId={closuresBySessionId}
                actorNames={actorNames}
                inspectedSessionId={requestedSessionId}
              />
            </div>
          ) : (
            <CloseCashRegisterForm
              sessionId={openSession.id}
              expectedSummary={openSummary.expectedSummary}
              totalExpectedUsd={openSummary.totalExpectedUsd}
              defaultClosingRate={latestBcvRate ?? Number(openSession.opening_rate_bcv_usd)}
              canClose={canCloseOpenSession}
              disabledReason={closeDisabledReason}
              subscriptionActive={subscriptionActive}
              onClosed={() => setActiveTab('operacion')}
            />
          )}
        </>
      )}

      {/* =====================================================================
          ESTADO 3: CAJA CERRADA (con último cierre e historial consultable)
         ===================================================================== */}
      {!openSession && viewState === 'closed' && (
        <div className="space-y-5">
          {!subscriptionActive && (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-xl border border-(--warning-border) bg-(--warning-bg) px-4 py-3 text-xs text-(--warning-fg)"
            >
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>
                La apertura de nuevas sesiones de caja no está disponible mientras la suscripción
                del negocio no esté activa. Puedes seguir consultando el historial de arqueos.
              </span>
            </div>
          )}

          {inspectedClosedSession && inspectedClosure ? (
            <ClosureDetailCard
              session={inspectedClosedSession}
              closure={inspectedClosure}
              actorNames={actorNames}
              title={
                requestedSessionId && inspectedClosedSession.id === requestedSessionId
                  ? 'Arqueo de sesión seleccionada'
                  : 'Resumen del último cierre de caja'
              }
              isSelectedFromHistory={Boolean(
                requestedSessionId && inspectedClosedSession.id === requestedSessionId
              )}
            />
          ) : (
            <Card className="p-6 text-center text-xs text-(--fg-secondary)">
              No se encontró el registro de arqueo para la sesión seleccionada.
            </Card>
          )}

          <SessionHistorySection
            sessions={history}
            closuresBySessionId={closuresBySessionId}
            actorNames={actorNames}
            inspectedSessionId={inspectedClosedSession?.id ?? null}
          />
        </div>
      )}

      {/* Modal / Bottom Sheet adaptativo de apertura de caja */}
      {!openSession && subscriptionActive && (
        <OpenCashRegisterForm
          open={openModalVisible}
          onOpenChange={setOpenModalVisible}
          defaultBcvRate={latestBcvRate}
          bcvRateSourceLabel={bcvRateSourceLabel}
          hasPreviousClosure={viewState === 'closed'}
        />
      )}
    </div>
  );
}
