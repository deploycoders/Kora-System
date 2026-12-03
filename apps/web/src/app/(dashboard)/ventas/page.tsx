import { cookies } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import {
  getCustomers,
  getDeliveryNotes,
  getLatestExchangeRates,
  getProducts,
  type CustomerRow,
  type DeliveryNoteRow,
  type ProductRow,
} from '@kora/db';
import { TENANT_COOKIE_NAME } from '@/lib/tenant/cookie';
import { requireAuthenticatedUser } from '@/lib/auth/session';
import { resolveTenantNavigationContext } from '@/lib/tenant/context';
import DeliveryNoteForm from './_components/DeliveryNoteForm';
import VoidNoteForm from './_components/VoidNoteForm';

type DeliveryNoteListRow = DeliveryNoteRow & {
  customers: Pick<CustomerRow, 'id' | 'name' | 'document_id'> | null;
};

function formatMoney(value: number) {
  return Number(value).toLocaleString('es-VE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export default async function VentasPage() {
  const cookieStore = await cookies();
  const tenantId = cookieStore.get(TENANT_COOKIE_NAME)?.value;
  const supabase = await createClient();

  let defaultIva = 16;
  let activeTenantId: string | undefined;
  let subscriptionActive = true;
  if (tenantId) {
    try {
      const user = await requireAuthenticatedUser(supabase);
      // DEF-01: con suscripción inactiva se mantiene visible el historial para las
      // operaciones correctivas (anulación), que voidDeliveryNoteAction y el RPC
      // void_delivery_note autorizan. La emisión de nuevas notas se oculta y sigue
      // bloqueada en createDeliveryNoteAction y create_delivery_note.
      const context = await resolveTenantNavigationContext(supabase, user, tenantId);
      activeTenantId = context.tenant.id;
      subscriptionActive = context.subscriptionActive;
      defaultIva = Number(context.tenant.default_iva);
    } catch {
      defaultIva = 16;
    }
  }

  const canSell = Boolean(activeTenantId) && subscriptionActive;
  const [{ data: notes }, { data: products }, { data: customers }, { data: latestRates }] =
    await Promise.all([
      activeTenantId
        ? getDeliveryNotes(supabase, activeTenantId, { limit: 40 })
        : Promise.resolve({ data: [] as DeliveryNoteListRow[] }),
      canSell && activeTenantId ? getProducts(supabase, activeTenantId) : Promise.resolve({ data: [] as ProductRow[] }),
      canSell && activeTenantId ? getCustomers(supabase, activeTenantId) : Promise.resolve({ data: [] as CustomerRow[] }),
      canSell && activeTenantId
        ? getLatestExchangeRates(supabase, activeTenantId)
        : Promise.resolve({ data: [] }),
    ]);

  const bcvRateRow = (latestRates ?? []).find(
    (row) => row.currency_code === 'bcv_usd' && Number(row.rate_value) > 0
  );
  const defaultBcvRate = bcvRateRow ? Number(bcvRateRow.rate_value) : undefined;

  const deliveryNotes = (notes ?? []) as DeliveryNoteListRow[];

  return (
    <div className="space-y-8">
      <div className="border-b border-slate-200 pb-4">
        <h2 className="text-xl font-bold text-slate-900">Ventas y notas de entrega</h2>
        <p className="mt-1 text-sm text-slate-500">
          Las ventas se registran como notas de entrega. El correlativo, los pagos y el inventario los resuelve el servidor.
        </p>
      </div>

      {canSell || !activeTenantId ? (
        <DeliveryNoteForm
          products={products ?? []}
          customers={customers ?? []}
          defaultIva={defaultIva}
          defaultBcvRate={defaultBcvRate}
        />
      ) : (
        <div className="rounded-lg border border-dashed border-amber-300 bg-amber-50 p-6 text-sm text-amber-900">
          La emisión de nuevas notas de entrega no está disponible mientras la suscripción del negocio no esté activa.
        </div>
      )}

      <section className="space-y-3">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">Historial</h3>
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
          {deliveryNotes.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                  <tr>
                    <th className="px-4 py-3">Nota</th>
                    <th className="px-4 py-3">Cliente</th>
                    <th className="px-4 py-3">Estado</th>
                    <th className="px-4 py-3 text-right">Total USD</th>
                    <th className="px-4 py-3 text-right">Pagado</th>
                    <th className="px-4 py-3">Anulación</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {deliveryNotes.map((note) => (
                    <tr key={note.id}>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="font-semibold text-slate-900">#{note.correlative_number}</div>
                        <div className="text-[11px] text-slate-500">
                          {new Date(note.created_at).toLocaleString('es-VE', {
                            dateStyle: 'short',
                            timeStyle: 'short',
                          })}
                        </div>
                      </td>
                      <td className="px-4 py-3">{note.customers?.name ?? 'Ocasional'}</td>
                      <td className="px-4 py-3 font-mono">{note.status}</td>
                      <td className="px-4 py-3 text-right font-mono">${formatMoney(note.total_usd)}</td>
                      <td className="px-4 py-3 text-right font-mono">${formatMoney(note.paid_usd)}</td>
                      <td className="px-4 py-3">
                        {note.status === 'voided' ? (
                          <span className="text-slate-400">{note.void_reason || 'Anulada'}</span>
                        ) : (
                          <VoidNoteForm deliveryNoteId={note.id} />
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-8 text-center text-sm text-slate-500">
              Aún no hay notas de entrega en esta empresa.
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
