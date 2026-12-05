import Link from 'next/link';
import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import {
  ArrowLeft,
  ArrowLeftRight,
  Banknote,
  CalendarClock,
  FileText,
  Package,
  RotateCcw,
  User,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/server';
import { requireAuthenticatedUser } from '@/lib/auth/session';
import { resolveTenantNavigationContext } from '@/lib/tenant/context';
import { TENANT_COOKIE_NAME } from '@/lib/tenant/cookie';
import {
  getDeliveryNoteById,
  getTenantMembers,
  type CustomerRow,
  type DeliveryNoteItemRow,
  type DeliveryNoteRefundRow,
  type DeliveryNoteRow,
  type PaymentRow,
} from '@kora/db';
import { loadTenantEffectiveRates } from '@/lib/rates/tenant-rates-resolver';
import { Badge, Card, CardHeader, CardTitle, EmptyState } from '@/components/ui';
import VoidNoteForm from '../_components/VoidNoteForm';
import RegisterRefundDialog from '../_components/RegisterRefundDialog';
import {
  formatOriginalAmount,
  formatPaymentMethodLabel,
  formatSalesDateTime,
  formatUsd,
} from '../_lib/sales-helpers';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type DeliveryNoteDetail = DeliveryNoteRow & {
  customers: Pick<CustomerRow, 'id' | 'name' | 'document_id' | 'phone'> | null;
  delivery_note_items: DeliveryNoteItemRow[];
  payments: PaymentRow[];
  delivery_note_refunds: DeliveryNoteRefundRow[];
};

type TenantMemberLike = {
  user_id: string;
  profiles?: { full_name?: string | null; email?: string | null } | null;
};

export default async function DeliveryNoteDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!UUID_RE.test(id)) {
    notFound();
  }

  const cookieStore = await cookies();
  const tenantId = cookieStore.get(TENANT_COOKIE_NAME)?.value;
  if (!tenantId) {
    return (
      <Card className="p-6">
        <EmptyState
          title="Ningún negocio seleccionado"
          description="Selecciona una empresa activa para consultar el detalle de esta nota de entrega."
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

  if (context.role === 'almacen') {
    return (
      <Card className="p-6">
        <EmptyState
          title="Detalle reservado para roles comerciales"
          description="La consulta de notas de entrega está disponible para propietario, administrador y cajero."
        />
      </Card>
    );
  }

  const activeTenantId = context.tenant.id;
  const canCorrect = context.role === 'owner' || context.role === 'admin';

  const [noteRes, membersRes, ratesBundle] = await Promise.all([
    getDeliveryNoteById(supabase, activeTenantId, id),
    getTenantMembers(supabase, activeTenantId),
    canCorrect ? loadTenantEffectiveRates(supabase, activeTenantId) : Promise.resolve(null),
  ]);

  const note = (noteRes.data ?? null) as unknown as DeliveryNoteDetail | null;
  if (!note) {
    notFound();
  }

  const memberNameById = new Map<string, string>();
  for (const raw of (membersRes.data ?? []) as unknown as TenantMemberLike[]) {
    const label = raw.profiles?.full_name?.trim() || raw.profiles?.email?.trim();
    if (raw.user_id && label) {
      memberNameById.set(raw.user_id, label);
    }
  }

  const resolveActor = (userId: string | null | undefined) => {
    if (!userId) return 'Usuario del sistema';
    return memberNameById.get(userId) ?? 'Miembro del negocio';
  };

  const isVoided = note.status === 'voided';
  const items = note.delivery_note_items ?? [];
  const payments = note.payments ?? [];
  const refunds = note.delivery_note_refunds ?? [];

  const totalRefundedUsd = refunds.reduce(
    (acc, refund) => acc + Number(refund.amount_usd_equivalent ?? 0),
    0
  );

  return (
    <div className="space-y-5">
      {/* Cabecera de detalle */}
      <div className="flex flex-col gap-3.5 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5 min-w-0">
          <Link
            href="/ventas"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-(--fg-secondary) hover:text-(--fg-primary) transition-colors"
          >
            <ArrowLeft className="size-3.5" />
            Volver a Ventas y Notas
          </Link>

          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-mono text-xl font-bold tracking-tight text-(--fg-primary) sm:text-[22px]">
              Nota de entrega #{note.correlative_number}
            </h1>
            <Badge variant={isVoided ? 'danger' : 'success'} dot>
              {isVoided ? 'Anulada' : 'Completada'}
            </Badge>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-(--fg-secondary)">
            <span className="inline-flex items-center gap-1.5 tabular-nums">
              <CalendarClock className="size-3.5 text-(--fg-muted)" />
              {formatSalesDateTime(note.created_at)}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <User className="size-3.5 text-(--fg-muted)" />
              Emitida por: <strong className="font-medium text-(--fg-primary)">{resolveActor(note.created_by)}</strong>
            </span>
          </div>
        </div>

        {/* Acciones correctivas estrictamente autorizadas */}
        {canCorrect && (
          <div className="flex flex-wrap items-center gap-2">
            {isVoided ? (
              <RegisterRefundDialog
                deliveryNoteId={note.id}
                correlativeNumber={note.correlative_number}
                defaultBcvRate={ratesBundle?.bcvUsdRate?.rate_value}
              />
            ) : (
              <VoidNoteForm
                deliveryNoteId={note.id}
                correlativeNumber={note.correlative_number}
                triggerLabel="Anular nota"
                triggerVariant="secondary"
                triggerSize="sm"
              />
            )}
          </div>
        )}
      </div>

      {/* Aviso si la nota está anulada */}
      {isVoided && (
        <div
          role="status"
          className="rounded-xl border border-(--danger-border) bg-(--danger-bg) px-4 py-3 text-xs text-(--danger-fg) space-y-1"
        >
          <div className="font-semibold">
            Nota anulada{note.voided_at ? ` el ${formatSalesDateTime(note.voided_at)}` : ''} por{' '}
            {resolveActor(note.voided_by)}
          </div>
          {note.void_reason && (
            <div className="text-(--danger-fg)/90">Motivo: {note.void_reason}</div>
          )}
        </div>
      )}

      {/* Grilla fluida 12 columnas */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12 items-start">
        {/* Columna principal (8 cols): Productos + Pagos + Reembolsos */}
        <div className="xl:col-span-8 space-y-5 min-w-0">
          {/* Productos vendidos */}
          <Card className="overflow-hidden">
            <CardHeader>
              <div className="flex items-center gap-2">
                <Package className="size-4 text-(--fg-muted)" />
                <CardTitle>Productos ({items.length})</CardTitle>
              </div>
              <span className="font-mono text-xs font-semibold tabular-nums text-(--fg-primary)">
                Total: {formatUsd(Number(note.total_usd))}
              </span>
            </CardHeader>

            {items.length === 0 ? (
              <div className="p-6 text-center text-xs text-(--fg-muted)">
                No se encontraron líneas de producto registradas en esta nota.
              </div>
            ) : (
              <>
                <div className="hidden sm:block overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-(--border-subtle) bg-(--bg-surface-subtle)/70 text-[11px] font-medium text-(--fg-muted)">
                        <th className="px-5 py-2.5">Producto</th>
                        <th className="px-4 py-2.5 text-right">Cantidad</th>
                        <th className="px-4 py-2.5 text-right">Precio unit.</th>
                        <th className="px-5 py-2.5 text-right">Subtotal USD</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-(--border-subtle)">
                      {items.map((item) => (
                        <tr key={item.id}>
                          <td className="px-5 py-3">
                            <div className="font-medium text-(--fg-primary)">
                              {item.product_name_snapshot}
                            </div>
                            <div className="mt-0.5 text-[11px] text-(--fg-muted)">
                              Unidad: {item.unit_snapshot}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-(--fg-primary)">
                            {Number(item.qty)} {item.unit_snapshot}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-(--fg-secondary)">
                            {formatUsd(Number(item.unit_price_usd))}
                          </td>
                          <td className="px-5 py-3 text-right font-mono font-semibold tabular-nums text-(--fg-primary)">
                            {formatUsd(Number(item.line_total_usd))}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Lista móvil de productos */}
                <ul className="divide-y divide-(--border-subtle) sm:hidden">
                  {items.map((item) => (
                    <li key={item.id} className="px-4 py-3 flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="font-medium text-xs text-(--fg-primary)">
                          {item.product_name_snapshot}
                        </div>
                        <div className="mt-0.5 font-mono text-[11px] tabular-nums text-(--fg-muted)">
                          {Number(item.qty)} {item.unit_snapshot} ×{' '}
                          {formatUsd(Number(item.unit_price_usd))}
                        </div>
                      </div>
                      <span className="shrink-0 font-mono text-xs font-semibold tabular-nums text-(--fg-primary)">
                        {formatUsd(Number(item.line_total_usd))}
                      </span>
                    </li>
                  ))}
                </ul>

                {/* Totales autoritativos persistidos */}
                <div className="border-t border-(--border-subtle) bg-(--bg-surface-subtle)/50 px-5 py-4">
                  <dl className="ml-auto max-w-xs space-y-1.5 text-xs">
                    <div className="flex items-center justify-between">
                      <dt className="text-(--fg-secondary)">Subtotal</dt>
                      <dd className="font-mono font-medium tabular-nums text-(--fg-primary)">
                        {formatUsd(Number(note.subtotal_usd))}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between">
                      <dt className="text-(--fg-secondary)">IVA ({Number(note.iva_rate)}%)</dt>
                      <dd className="font-mono font-medium tabular-nums text-(--fg-primary)">
                        {formatUsd(Number(note.iva_usd))}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between border-t border-(--border-subtle) pt-2 text-sm">
                      <dt className="font-semibold text-(--fg-primary)">Total de la nota</dt>
                      <dd className="font-mono font-bold tabular-nums text-(--fg-primary)">
                        {formatUsd(Number(note.total_usd))}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between pt-1">
                      <dt className="text-(--fg-secondary)">Total cobrado</dt>
                      <dd className="font-mono font-medium tabular-nums text-(--success-fg)">
                        {formatUsd(Number(note.paid_usd))}
                      </dd>
                    </div>
                    {Number(note.change_usd) > 0 && (
                      <div className="flex items-center justify-between">
                        <dt className="text-(--fg-secondary)">Vuelto entregado</dt>
                        <dd className="font-mono font-medium tabular-nums text-(--fg-primary)">
                          {formatUsd(Number(note.change_usd))}
                          {note.change_currency === 'BS' && Number(note.change_amount_original) > 0
                            ? ` (${Number(note.change_amount_original).toFixed(2)} Bs.)`
                            : ''}
                        </dd>
                      </div>
                    )}
                  </dl>
                </div>
              </>
            )}
          </Card>

          {/* Pagos aplicados */}
          <Card className="overflow-hidden">
            <CardHeader>
              <div className="flex items-center gap-2">
                <Banknote className="size-4 text-(--fg-muted)" />
                <CardTitle>Pagos registrados ({payments.length})</CardTitle>
              </div>
              <span className="font-mono text-xs text-(--fg-secondary) tabular-nums">
                {formatUsd(Number(note.paid_usd))}
              </span>
            </CardHeader>

            {payments.length === 0 ? (
              <div className="p-5 text-center text-xs text-(--fg-muted)">
                No hay pagos asociados a esta nota.
              </div>
            ) : (
              <ul className="divide-y divide-(--border-subtle)">
                {payments.map((payment) => (
                  <li
                    key={payment.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-xs"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-(--fg-primary)">
                          {formatPaymentMethodLabel(payment.method, payment.currency)}
                        </span>
                        <Badge variant="neutral">{payment.currency}</Badge>
                        {payment.is_voided && <Badge variant="danger">Anulado</Badge>}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 text-[11px] text-(--fg-muted) tabular-nums">
                        {payment.currency === 'BS' && (
                          <span>Tasa aplicada: {Number(payment.exchange_rate_used).toFixed(4)} Bs.</span>
                        )}
                        {payment.reference_code && (
                          <span className="font-mono">Ref: {payment.reference_code}</span>
                        )}
                      </div>
                    </div>

                    <div className="shrink-0 text-right font-mono tabular-nums">
                      <div className="font-semibold text-(--fg-primary)">
                        {formatOriginalAmount(Number(payment.amount_original), payment.currency)}
                      </div>
                      {payment.currency !== 'USD' && (
                        <div className="text-[11px] text-(--fg-muted)">
                          ≈ {formatUsd(Number(payment.amount_usd_equivalent))}
                        </div>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {/* Reembolsos registrados (solo si existen) */}
          {refunds.length > 0 && (
            <Card className="overflow-hidden">
              <CardHeader>
                <div className="flex items-center gap-2">
                  <RotateCcw className="size-4 text-(--fg-muted)" />
                  <CardTitle>Reembolsos ({refunds.length})</CardTitle>
                </div>
                <span className="font-mono text-xs font-semibold tabular-nums text-(--danger-fg)">
                  -{formatUsd(totalRefundedUsd)}
                </span>
              </CardHeader>
              <ul className="divide-y divide-(--border-subtle)">
                {refunds.map((refund) => (
                  <li
                    key={refund.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-xs"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-(--fg-primary)">
                          {formatPaymentMethodLabel(refund.method, refund.currency)}
                        </span>
                        <Badge variant="neutral">{refund.currency}</Badge>
                      </div>
                      <div className="text-[11px] text-(--fg-secondary)">{refund.reason}</div>
                      <div className="text-[11px] text-(--fg-muted) tabular-nums">
                        {formatSalesDateTime(refund.created_at)} · Por {resolveActor(refund.created_by)}
                      </div>
                    </div>
                    <div className="shrink-0 text-right font-mono tabular-nums">
                      <div className="font-semibold text-(--danger-fg)">
                        -{formatOriginalAmount(Number(refund.amount_original), refund.currency)}
                      </div>
                      <div className="text-[11px] text-(--fg-muted)">
                        ≈ -{formatUsd(Number(refund.amount_usd_equivalent))}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>

        {/* Carril lateral (4 cols): Cliente + Snapshot histórico de tasas + Observaciones */}
        <div className="xl:col-span-4 space-y-5 min-w-0">
          {/* Cliente */}
          <Card className="p-5 space-y-3">
            <div className="flex items-center gap-2">
              <User className="size-4 text-(--fg-muted)" />
              <CardTitle>Cliente</CardTitle>
            </div>
            {note.customers ? (
              <dl className="space-y-1.5 text-xs">
                <div>
                  <dt className="text-[11px] text-(--fg-muted)">Nombre / Razón social</dt>
                  <dd className="font-semibold text-(--fg-primary)">{note.customers.name}</dd>
                </div>
                {note.customers.document_id && (
                  <div>
                    <dt className="text-[11px] text-(--fg-muted)">Documento</dt>
                    <dd className="font-mono text-(--fg-secondary)">{note.customers.document_id}</dd>
                  </div>
                )}
                {note.customers.phone && (
                  <div>
                    <dt className="text-[11px] text-(--fg-muted)">Teléfono</dt>
                    <dd className="font-mono text-(--fg-secondary)">{note.customers.phone}</dd>
                  </div>
                )}
              </dl>
            ) : (
              <p className="text-xs text-(--fg-secondary)">
                Operación registrada como <strong className="text-(--fg-primary)">Consumidor ocasional</strong>.
              </p>
            )}
          </Card>

          {/* Snapshot histórico de tasas */}
          <Card className="p-5 space-y-3">
            <div className="flex items-center gap-2">
              <ArrowLeftRight className="size-4 text-(--fg-muted)" />
              <CardTitle>Snapshot de tasas</CardTitle>
            </div>
            <p className="text-[11px] text-(--fg-muted)">
              Valores históricos capturados al emitir esta nota. No se recalculan cuando cambia la tasa
              vigente del negocio.
            </p>
            <dl className="divide-y divide-(--border-subtle) border-t border-(--border-subtle) text-xs">
              <div className="flex items-center justify-between py-2">
                <dt className="text-(--fg-secondary)">BCV USD</dt>
                <dd className="font-mono font-semibold tabular-nums text-(--fg-primary)">
                  {note.rate_bcv_usd ? `${Number(note.rate_bcv_usd).toFixed(4)} Bs.` : '—'}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2">
                <dt className="text-(--fg-secondary)">Euro</dt>
                <dd className="font-mono font-medium tabular-nums text-(--fg-secondary)">
                  {note.rate_euro ? `${Number(note.rate_euro).toFixed(4)} Bs.` : '—'}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2">
                <dt className="text-(--fg-secondary)">USDT</dt>
                <dd className="font-mono font-medium tabular-nums text-(--fg-secondary)">
                  {note.rate_usdt ? `${Number(note.rate_usdt).toFixed(4)} Bs.` : '—'}
                </dd>
              </div>
            </dl>
          </Card>

          {/* Observaciones */}
          {note.notes && (
            <Card className="p-5 space-y-2">
              <div className="flex items-center gap-2">
                <FileText className="size-4 text-(--fg-muted)" />
                <CardTitle>Observaciones</CardTitle>
              </div>
              <p className="text-xs leading-relaxed text-(--fg-secondary)">{note.notes}</p>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
