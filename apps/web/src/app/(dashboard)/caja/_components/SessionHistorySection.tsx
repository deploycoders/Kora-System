import Link from 'next/link';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  History,
  TrendingUp,
} from 'lucide-react';
import type { CashClosure, CashRegisterSession } from '@kora/db';
import {
  Badge,
  Card,
  CardHeader,
  CardTitle,
  cn,
} from '@/components/ui';
import {
  classifyDiffState,
  formatAmount,
  formatCashDateTime,
  formatElapsedDuration,
  formatSignedUsdDiff,
} from '../_lib/cash-helpers';

function ClosureDiffBadge({ diffUsd }: { diffUsd: number }) {
  const state = classifyDiffState(diffUsd);
  const Icon =
    state.kind === 'balanced'
      ? CheckCircle2
      : state.kind === 'surplus'
        ? TrendingUp
        : AlertTriangle;

  return (
    <Badge variant={state.badgeVariant}>
      <Icon className="size-3" aria-hidden="true" />
      {formatSignedUsdDiff(diffUsd)} · {state.label}
    </Badge>
  );
}

export default function SessionHistorySection({
  sessions,
  closuresBySessionId,
  actorNames,
  inspectedSessionId,
}: {
  sessions: ReadonlyArray<CashRegisterSession>;
  closuresBySessionId: Record<string, CashClosure>;
  actorNames: Record<string, string>;
  inspectedSessionId: string | null;
}) {
  if (sessions.length === 0) return null;

  const resolveActor = (userId: string | null | undefined) => {
    if (!userId) return '—';
    return actorNames[userId] ?? `${userId.slice(0, 8)}…`;
  };

  return (
    <Card className="overflow-hidden">
      <CardHeader>
        <div className="flex items-center gap-2">
          <History className="size-4 text-(--fg-secondary)" aria-hidden="true" />
          <div>
            <CardTitle>Historial reciente de sesiones</CardTitle>
            <p className="mt-0.5 text-xs text-(--fg-secondary)">
              Últimas {sessions.length}{' '}
              {sessions.length === 1 ? 'sesión registrada' : 'sesiones registradas'} en este negocio.
            </p>
          </div>
        </div>
        <Badge variant="neutral">{sessions.length}</Badge>
      </CardHeader>

      {/* Tabla desktop (lg+) */}
      <div className="hidden overflow-x-auto lg:block">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-(--border-subtle) bg-(--bg-surface-subtle)/70 text-[11px] font-medium text-(--fg-secondary)">
            <tr>
              <th className="px-5 py-2.5">Turno (apertura / cierre)</th>
              <th className="px-4 py-2.5">Responsable</th>
              <th className="px-4 py-2.5">Estado</th>
              <th className="px-4 py-2.5 text-right">Inicial (USD / Bs.)</th>
              <th className="px-4 py-2.5 text-right">Resultado arqueo</th>
              <th className="px-5 py-2.5 text-right">Detalle</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-(--border-subtle)">
            {sessions.map((session) => {
              const isOpen = session.status === 'open' && session.closed_at === null;
              const closure = closuresBySessionId[session.id] ?? null;
              const isSelected = inspectedSessionId === session.id;
              const duration = session.closed_at
                ? formatElapsedDuration(session.opened_at, session.closed_at)
                : null;

              return (
                <tr
                  key={session.id}
                  className={cn(
                    'transition-colors hover:bg-(--bg-surface-subtle)/50',
                    isSelected && 'bg-(--bg-surface-subtle)/70'
                  )}
                >
                  <td className="px-5 py-3 whitespace-nowrap">
                    <div className="font-mono font-medium tabular-nums text-(--fg-primary)">
                      {formatCashDateTime(session.opened_at)}
                    </div>
                    <div className="mt-0.5 font-mono text-[11px] tabular-nums text-(--fg-muted)">
                      {session.closed_at
                        ? `Cerrada ${formatCashDateTime(session.closed_at)}${duration ? ` (${duration})` : ''}`
                        : 'Turno en curso'}
                    </div>
                  </td>

                  <td className="px-4 py-3 whitespace-nowrap text-(--fg-primary)">
                    {resolveActor(session.opened_by)}
                  </td>

                  <td className="px-4 py-3 whitespace-nowrap">
                    <Badge variant={isOpen ? 'success' : 'neutral'} dot={isOpen}>
                      {isOpen ? 'Abierta' : 'Cerrada'}
                    </Badge>
                  </td>

                  <td className="px-4 py-3 text-right whitespace-nowrap font-mono tabular-nums">
                    <div className="text-(--fg-primary)">
                      ${formatAmount(Number(session.opening_cash_usd))} ·{' '}
                      {formatAmount(Number(session.opening_cash_bs))} Bs.
                    </div>
                    <div className="text-[11px] text-(--fg-muted)">
                      BCV {formatAmount(Number(session.opening_rate_bcv_usd))} Bs.
                    </div>
                  </td>

                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    {closure ? (
                      <div className="inline-flex flex-col items-end gap-1">
                        <span className="font-mono text-xs font-semibold tabular-nums text-(--fg-primary)">
                          Contado ${formatAmount(Number(closure.total_counted_usd))} USD eq.
                        </span>
                        <ClosureDiffBadge diffUsd={Number(closure.total_diff_usd ?? 0)} />
                      </div>
                    ) : isOpen ? (
                      <span className="text-(--fg-muted)">En curso</span>
                    ) : (
                      <span className="text-(--fg-muted)">Sin arqueo</span>
                    )}
                  </td>

                  <td className="px-5 py-3 text-right whitespace-nowrap">
                    {!isOpen ? (
                      <Link
                        href={`/caja?session=${encodeURIComponent(session.id)}`}
                        className={cn(
                          'kora-pressable inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors',
                          isSelected
                            ? 'border-(--bg-primary) bg-(--bg-primary) text-(--fg-on-primary)'
                            : 'border-(--border-strong) bg-(--bg-surface) text-(--fg-primary) hover:bg-(--bg-surface-subtle)'
                        )}
                      >
                        <Eye className="size-3.5" aria-hidden="true" />
                        {isSelected ? 'En vista' : 'Ver arqueo'}
                      </Link>
                    ) : (
                      <span className="text-[11px] text-(--fg-muted)">Sesión activa</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Tarjetas móvil y tablet (< lg) */}
      <div className="divide-y divide-(--border-subtle) lg:hidden">
        {sessions.map((session) => {
          const isOpen = session.status === 'open' && session.closed_at === null;
          const closure = closuresBySessionId[session.id] ?? null;
          const isSelected = inspectedSessionId === session.id;

          return (
            <div
              key={session.id}
              className={cn(
                'space-y-2.5 px-4 py-3.5',
                isSelected && 'bg-(--bg-surface-subtle)/70'
              )}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-mono text-xs font-semibold tabular-nums text-(--fg-primary)">
                    {formatCashDateTime(session.opened_at)}
                  </div>
                  <div className="mt-0.5 text-[11px] text-(--fg-secondary)">
                    {resolveActor(session.opened_by)}
                    {session.closed_at ? ` · Cierre ${formatCashDateTime(session.closed_at)}` : ''}
                  </div>
                </div>
                <Badge variant={isOpen ? 'success' : 'neutral'} dot={isOpen}>
                  {isOpen ? 'Abierta' : 'Cerrada'}
                </Badge>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-mono text-[11px] tabular-nums text-(--fg-secondary)">
                  Inicial: ${formatAmount(Number(session.opening_cash_usd))} ·{' '}
                  {formatAmount(Number(session.opening_cash_bs))} Bs.
                </span>
                {closure && <ClosureDiffBadge diffUsd={Number(closure.total_diff_usd ?? 0)} />}
              </div>

              {!isOpen && (
                <div className="pt-0.5">
                  <Link
                    href={`/caja?session=${encodeURIComponent(session.id)}`}
                    className={cn(
                      'kora-pressable inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium',
                      isSelected
                        ? 'border-(--bg-primary) bg-(--bg-primary) text-(--fg-on-primary)'
                        : 'border-(--border-strong) bg-(--bg-surface) text-(--fg-primary)'
                    )}
                  >
                    <Eye className="size-3.5" aria-hidden="true" />
                    {isSelected ? 'Arqueo en vista' : 'Ver arqueo'}
                  </Link>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </Card>
  );
}
