import Link from 'next/link';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileText,
  Lock,
  TrendingUp,
  User,
  X,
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
  CASH_CHANNELS,
  classifyDiffState,
  formatAmount,
  formatCashDateTime,
  formatChannelAmount,
  formatElapsedDuration,
  formatSignedDiff,
  formatSignedUsdDiff,
  parseCashSummaryJson,
} from '../_lib/cash-helpers';

function OutcomeBadge({ diff }: { diff: number }) {
  const state = classifyDiffState(diff);
  const Icon =
    state.kind === 'balanced'
      ? CheckCircle2
      : state.kind === 'surplus'
        ? TrendingUp
        : AlertTriangle;

  return (
    <Badge variant={state.badgeVariant}>
      <Icon className="size-3" aria-hidden="true" />
      {state.label}
    </Badge>
  );
}

export default function ClosureDetailCard({
  session,
  closure,
  actorNames,
  title,
  isSelectedFromHistory = false,
}: {
  session: CashRegisterSession;
  closure: CashClosure;
  actorNames: Record<string, string>;
  title: string;
  isSelectedFromHistory?: boolean;
}) {
  const expected = parseCashSummaryJson(closure.expected_summary);
  const counted = parseCashSummaryJson(closure.counted_summary);
  const diff = parseCashSummaryJson(closure.diff_summary);
  const totalDiff = Number(closure.total_diff_usd ?? 0);
  const totalDiffState = classifyDiffState(totalDiff);
  const duration = formatElapsedDuration(session.opened_at, session.closed_at);

  const resolveActor = (userId: string | null | undefined) => {
    if (!userId) return '—';
    return actorNames[userId] ?? `${userId.slice(0, 8)}…`;
  };

  return (
    <Card className="overflow-hidden">
      <CardHeader className="gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle>{title}</CardTitle>
            <Badge variant="neutral">
              <Lock className="size-3" aria-hidden="true" />
              Solo lectura
            </Badge>
            <OutcomeBadge diff={totalDiff} />
          </div>
          <p className="mt-0.5 text-xs text-(--fg-secondary)">
            Arqueo definitivo guardado en PostgreSQL. Las sesiones cerradas no admiten modificaciones.
          </p>
        </div>

        {isSelectedFromHistory && (
          <Link
            href="/caja"
            className="kora-pressable inline-flex h-8 items-center gap-1.5 rounded-lg border border-(--border-strong) bg-(--bg-surface) px-2.5 text-xs font-medium text-(--fg-primary) hover:bg-(--bg-surface-subtle)"
          >
            <X className="size-3.5" aria-hidden="true" />
            Cerrar consulta
          </Link>
        )}
      </CardHeader>

      {/* Metadatos de sesión en banda plana (sin tarjetas anidadas) */}
      <div className="grid grid-cols-1 divide-y divide-(--border-subtle) border-b border-(--border-subtle) bg-(--bg-surface-subtle)/40 text-xs sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
        <div className="px-5 py-3.5 space-y-1">
          <div className="text-[11px] font-medium text-(--fg-secondary)">Apertura</div>
          <div className="font-mono font-semibold tabular-nums text-(--fg-primary)">
            {formatCashDateTime(session.opened_at)}
          </div>
          <div className="inline-flex items-center gap-1 text-[11px] text-(--fg-muted)">
            <User className="size-3" aria-hidden="true" />
            <span>{resolveActor(session.opened_by)}</span>
          </div>
        </div>

        <div className="px-5 py-3.5 space-y-1 sm:border-l sm:border-(--border-subtle) lg:border-l-0">
          <div className="text-[11px] font-medium text-(--fg-secondary)">Cierre</div>
          <div className="font-mono font-semibold tabular-nums text-(--fg-primary)">
            {formatCashDateTime(session.closed_at)}
          </div>
          <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-(--fg-muted)">
            <span>Por {resolveActor(closure.closed_by ?? session.closed_by)}</span>
            {duration && (
              <span className="inline-flex items-center gap-1 tabular-nums">
                <Clock className="size-3" aria-hidden="true" />
                {duration}
              </span>
            )}
          </div>
        </div>

        <div className="px-5 py-3.5 space-y-1 sm:border-t sm:border-(--border-subtle) lg:border-t-0">
          <div className="text-[11px] font-medium text-(--fg-secondary)">Efectivo inicial</div>
          <div className="flex flex-wrap items-baseline gap-x-2 font-mono font-semibold tabular-nums text-(--fg-primary)">
            <span>${formatAmount(Number(session.opening_cash_usd))}</span>
            <span className="text-(--fg-muted)">·</span>
            <span>{formatAmount(Number(session.opening_cash_bs))} Bs.</span>
          </div>
          <div className="text-[11px] font-mono tabular-nums text-(--fg-muted)">
            Tasa apertura: {formatAmount(Number(session.opening_rate_bcv_usd))} Bs.
          </div>
        </div>

        <div className="px-5 py-3.5 space-y-1 sm:border-l sm:border-t sm:border-(--border-subtle) lg:border-l-0 lg:border-t-0">
          <div className="text-[11px] font-medium text-(--fg-secondary)">Tasa BCV de cierre</div>
          <div className="font-mono font-semibold tabular-nums text-(--fg-primary)">
            {closure.closing_rate_bcv_usd !== null
              ? `${formatAmount(Number(closure.closing_rate_bcv_usd))} Bs./USD`
              : '—'}
          </div>
          <div className="text-[11px] text-(--fg-muted)">
            Referencia usada en el equivalente USD
          </div>
        </div>
      </div>

      {/* Tabla comparativa desktop / tablet */}
      <div className="hidden overflow-x-auto sm:block">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-(--border-subtle) bg-(--bg-surface-subtle)/60 text-[11px] font-medium text-(--fg-secondary)">
            <tr>
              <th className="px-5 py-2.5">Canal y moneda</th>
              <th className="px-4 py-2.5 text-right">Esperado</th>
              <th className="px-4 py-2.5 text-right">Contado</th>
              <th className="px-4 py-2.5 text-right">Diferencia</th>
              <th className="px-5 py-2.5 text-right">Estado</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-(--border-subtle)">
            {CASH_CHANNELS.map((channel) => {
              const diffVal = diff[channel.key];
              const state = classifyDiffState(diffVal);
              return (
                <tr key={channel.key} className="hover:bg-(--bg-surface-subtle)/40 transition-colors">
                  <td className="px-5 py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-(--fg-primary)">{channel.label}</span>
                      <Badge variant="neutral">{channel.currency}</Badge>
                      <span className="text-[11px] text-(--fg-muted)">
                        {channel.isCash ? 'Efectivo' : 'Electrónico'}
                      </span>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums text-(--fg-secondary)">
                    {formatChannelAmount(channel, expected[channel.key])}
                  </td>
                  <td className="px-4 py-3 text-right font-mono font-medium tabular-nums text-(--fg-primary)">
                    {formatChannelAmount(channel, counted[channel.key])}
                  </td>
                  <td
                    className={cn(
                      'px-4 py-3 text-right font-mono font-semibold tabular-nums',
                      state.textToneClass
                    )}
                  >
                    {formatSignedDiff(channel, diffVal)}
                  </td>
                  <td className="px-5 py-3 text-right">
                    <OutcomeBadge diff={diffVal} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Vista móvil (< sm) sin desbordamiento */}
      <div className="divide-y divide-(--border-subtle) sm:hidden">
        {CASH_CHANNELS.map((channel) => {
          const diffVal = diff[channel.key];
          const state = classifyDiffState(diffVal);
          return (
            <div key={channel.key} className="space-y-2 px-4 py-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-(--fg-primary)">{channel.label}</span>
                <OutcomeBadge diff={diffVal} />
              </div>
              <div className="grid grid-cols-3 gap-2 text-[11px] font-mono tabular-nums">
                <div>
                  <div className="font-sans text-(--fg-muted)">Esperado</div>
                  <div className="mt-0.5 text-(--fg-secondary)">
                    {formatChannelAmount(channel, expected[channel.key])}
                  </div>
                </div>
                <div>
                  <div className="font-sans text-(--fg-muted)">Contado</div>
                  <div className="mt-0.5 font-medium text-(--fg-primary)">
                    {formatChannelAmount(channel, counted[channel.key])}
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-sans text-(--fg-muted)">Diferencia</div>
                  <div className={cn('mt-0.5 font-semibold', state.textToneClass)}>
                    {formatSignedDiff(channel, diffVal)}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Totales autoritativos en USD eq. con aclaración explícita */}
      <div className="grid grid-cols-1 gap-3 border-t border-(--border-subtle) bg-(--bg-surface-subtle)/50 px-5 py-4 sm:grid-cols-3">
        <div>
          <div className="text-[11px] text-(--fg-secondary)">Total esperado (USD eq.)</div>
          <div className="mt-0.5 font-mono text-lg font-bold tabular-nums text-(--fg-primary)">
            ${formatAmount(Number(closure.total_expected_usd))}
          </div>
        </div>
        <div>
          <div className="text-[11px] text-(--fg-secondary)">
            Total contado (USD eq.
            {closure.closing_rate_bcv_usd !== null
              ? ` · ${formatAmount(Number(closure.closing_rate_bcv_usd))} Bs.`
              : ''}
            )
          </div>
          <div className="mt-0.5 font-mono text-lg font-bold tabular-nums text-(--fg-primary)">
            ${formatAmount(Number(closure.total_counted_usd))}
          </div>
        </div>
        <div>
          <div className="text-[11px] text-(--fg-secondary)">Diferencia total (USD eq.)</div>
          <div
            className={cn(
              'mt-0.5 font-mono text-lg font-bold tabular-nums',
              totalDiffState.textToneClass
            )}
          >
            {formatSignedUsdDiff(totalDiff)}
          </div>
        </div>
      </div>

      {closure.notes && (
        <div className="flex items-start gap-2.5 border-t border-(--border-subtle) px-5 py-3.5 text-xs text-(--fg-secondary)">
          <FileText className="mt-0.5 size-3.5 shrink-0 text-(--fg-muted)" aria-hidden="true" />
          <div>
            <span className="font-semibold text-(--fg-primary)">Observaciones del cierre:</span>{' '}
            {closure.notes}
          </div>
        </div>
      )}
    </Card>
  );
}
