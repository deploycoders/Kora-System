import { cookies } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import { requireAuthenticatedUser } from '@/lib/auth/session';
import { resolveTenantNavigationContext } from '@/lib/tenant/context';
import { TENANT_COOKIE_NAME } from '@/lib/tenant/cookie';
import { getCommercialReport, type CommercialReport } from '@kora/db';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function formatMoney(value: number) {
  return Number(value).toLocaleString('es-VE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function defaultDateRange() {
  const now = new Date();
  const to = now.toISOString().slice(0, 10);
  const fromDate = new Date(now.getTime() - 29 * 24 * 60 * 60 * 1000);
  const from = fromDate.toISOString().slice(0, 10);
  return { from, to };
}

export default async function ReportesPage({
  searchParams,
}: {
  searchParams?: Promise<{ from?: string; to?: string }>;
}) {
  const params = (await searchParams) ?? {};
  const defaults = defaultDateRange();
  const fromDate = params.from && DATE_RE.test(params.from) ? params.from : defaults.from;
  const toDate = params.to && DATE_RE.test(params.to) ? params.to : defaults.to;

  const cookieStore = await cookies();
  const tenantId = cookieStore.get(TENANT_COOKIE_NAME)?.value;
  if (!tenantId) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-600">
        Selecciona una empresa activa para consultar reportes comerciales.
      </div>
    );
  }

  const supabase = await createClient();
  const user = await requireAuthenticatedUser(supabase);
  const context = await resolveTenantNavigationContext(supabase, user, tenantId);

  const canViewReports =
    context.role === 'owner' || context.role === 'admin' || context.role === 'cajero';

  let report: CommercialReport | null = null;
  let loadError: string | null = null;

  if (!canViewReports) {
    loadError = 'Tu rol actual no tiene permisos para consultar reportes comerciales.';
  } else {
    const fromIso = `${fromDate}T00:00:00.000Z`;
    const toEndMs = Date.parse(`${toDate}T00:00:00.000Z`);
    const toIso = new Date(toEndMs + 24 * 60 * 60 * 1000).toISOString();

    if (Date.parse(fromIso) >= Date.parse(toIso)) {
      loadError = 'La fecha de inicio no puede ser posterior a la fecha de fin.';
    } else {
      const { data, error } = await getCommercialReport(supabase, context.tenant.id, {
        from: fromIso,
        to: toIso,
        topLimit: 10,
      });
      if (error || !data) {
        loadError = 'No se pudo cargar el reporte comercial para el rango seleccionado.';
      } else {
        report = data;
      }
    }
  }

  return (
    <div className="space-y-8">
      <div className="border-b border-slate-200 pb-4">
        <h2 className="text-xl font-bold text-slate-900">Reportes comerciales</h2>
        <p className="mt-1 text-sm text-slate-500">
          Resumen de ventas por período, anulaciones, devoluciones, canales de cobro y productos más vendidos.
        </p>
      </div>

      <form method="GET" className="flex flex-wrap items-end gap-3 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="from">
            Desde
          </label>
          <input
            id="from"
            name="from"
            type="date"
            defaultValue={fromDate}
            className="rounded border border-slate-300 px-3 py-1.5 font-mono text-xs"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="to">
            Hasta
          </label>
          <input
            id="to"
            name="to"
            type="date"
            defaultValue={toDate}
            className="rounded border border-slate-300 px-3 py-1.5 font-mono text-xs"
          />
        </div>
        <button
          type="submit"
          className="rounded bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800"
        >
          Consultar
        </button>
      </form>

      {loadError && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-xs text-red-700">
          {loadError}
        </div>
      )}

      {report && (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
              <div className="text-xs text-slate-500">Ventas vigentes (completadas)</div>
              <div className="mt-1 font-mono text-xl font-bold text-slate-900">
                ${formatMoney(report.summary.gross_completed_sales_usd)}
              </div>
              <div className="mt-1 text-[11px] text-slate-500">
                {report.summary.completed_count} notas completadas
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
              <div className="text-xs text-slate-500">Ventas anuladas</div>
              <div className="mt-1 font-mono text-xl font-bold text-amber-700">
                ${formatMoney(report.summary.voided_sales_usd)}
              </div>
              <div className="mt-1 text-[11px] text-slate-500">
                {report.summary.voided_count} notas anuladas
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
              <div className="text-xs text-slate-500">Devoluciones / Reembolsos</div>
              <div className="mt-1 font-mono text-xl font-bold text-red-700">
                ${formatMoney(report.summary.refunds_usd)}
              </div>
              <div className="mt-1 text-[11px] text-slate-500">
                {report.summary.refunds_count} reembolsos entregados
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
              <div className="text-xs text-slate-500">Flujo neto de caja (USD eq.)</div>
              <div className="mt-1 font-mono text-xl font-bold text-emerald-700">
                ${formatMoney(report.summary.cash_net_inflow_usd)}
              </div>
              <div className="mt-1 text-[11px] text-slate-500">
                Cobrado ${formatMoney(report.summary.payments_collected_usd)} − cambio $
                {formatMoney(report.summary.change_delivered_usd)} − reembolsos
              </div>
            </div>
          </div>

          <section className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Resumen por método de pago y moneda
            </h3>
            <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
              {report.payments_by_method.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                      <tr>
                        <th className="px-4 py-3">Método</th>
                        <th className="px-4 py-3">Moneda</th>
                        <th className="px-4 py-3 text-right">Cobros</th>
                        <th className="px-4 py-3 text-right">Cobrado (orig.)</th>
                        <th className="px-4 py-3 text-right">Reembolsado (orig.)</th>
                        <th className="px-4 py-3 text-right">Neto (orig.)</th>
                        <th className="px-4 py-3 text-right">Neto USD eq.</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {report.payments_by_method.map((row) => (
                        <tr key={`${row.method}-${row.currency}`}>
                          <td className="px-4 py-3 font-mono text-slate-900">{row.method}</td>
                          <td className="px-4 py-3 font-mono text-slate-600">{row.currency}</td>
                          <td className="px-4 py-3 text-right font-mono">{row.payments_count}</td>
                          <td className="px-4 py-3 text-right font-mono">{formatMoney(row.collected_original)}</td>
                          <td className="px-4 py-3 text-right font-mono text-red-700">{formatMoney(row.refunded_original)}</td>
                          <td className="px-4 py-3 text-right font-mono font-medium">{formatMoney(row.net_original)}</td>
                          <td className="px-4 py-3 text-right font-mono font-semibold text-slate-900">
                            ${formatMoney(row.net_usd)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="p-6 text-center text-xs text-slate-500">
                  Sin movimientos de cobro o reembolso en el período seleccionado.
                </div>
              )}
            </div>
          </section>

          <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
            <section className="space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Ventas por día
              </h3>
              <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
                {report.sales_by_day.length > 0 ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                        <tr>
                          <th className="px-4 py-3">Fecha</th>
                          <th className="px-4 py-3 text-right">Completadas</th>
                          <th className="px-4 py-3 text-right">Ventas USD</th>
                          <th className="px-4 py-3 text-right">Anuladas</th>
                          <th className="px-4 py-3 text-right">Anulado USD</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {report.sales_by_day.map((row) => (
                          <tr key={row.day}>
                            <td className="px-4 py-3 font-mono text-slate-900">{row.day}</td>
                            <td className="px-4 py-3 text-right font-mono">{row.completed_count}</td>
                            <td className="px-4 py-3 text-right font-mono font-medium">
                              ${formatMoney(row.completed_usd)}
                            </td>
                            <td className="px-4 py-3 text-right font-mono">{row.voided_count}</td>
                            <td className="px-4 py-3 text-right font-mono text-amber-700">
                              ${formatMoney(row.voided_usd)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="p-6 text-center text-xs text-slate-500">
                    Sin notas de entrega en el período seleccionado.
                  </div>
                )}
              </div>
            </section>

            <section className="space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Productos más vendidos
              </h3>
              <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
                {report.top_products.length > 0 ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                        <tr>
                          <th className="px-4 py-3">Producto</th>
                          <th className="px-4 py-3 text-right">Cantidad</th>
                          <th className="px-4 py-3 text-right">Ventas</th>
                          <th className="px-4 py-3 text-right">Ingresos USD</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {report.top_products.map((row) => (
                          <tr key={row.product_id}>
                            <td className="px-4 py-3 font-medium text-slate-900">
                              {row.product_name}
                              <span className="ml-1.5 text-[11px] font-normal text-slate-500">
                                ({row.unit})
                              </span>
                            </td>
                            <td className="px-4 py-3 text-right font-mono">{row.qty_sold}</td>
                            <td className="px-4 py-3 text-right font-mono">{row.sales_count}</td>
                            <td className="px-4 py-3 text-right font-mono font-semibold text-slate-900">
                              ${formatMoney(row.revenue_usd)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="p-6 text-center text-xs text-slate-500">
                    Sin productos vendidos en ventas completadas para este período.
                  </div>
                )}
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
