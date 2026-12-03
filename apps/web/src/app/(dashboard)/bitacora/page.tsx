import Link from 'next/link';
import { cookies } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import { requireAuthenticatedUser } from '@/lib/auth/session';
import { resolveTenantNavigationContext } from '@/lib/tenant/context';
import { TENANT_COOKIE_NAME } from '@/lib/tenant/cookie';
import { getAuditLogs, getTenantMembers, type AuditLogWithActor } from '@kora/db';
import { resolveAuditActorLabel, resolveMemberFilterLabel } from '@/lib/audit/actor-display';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const KNOWN_ACTIONS = [
  'sale.created',
  'sale.voided',
  'sale.refund_registered',
  'product.created',
  'product.updated',
  'product.activated',
  'product.deactivated',
  'product_category.created',
  'product_category.updated',
  'product_category.deleted',
  'inventory.purchase_in',
  'inventory.waste',
  'inventory.internal_use',
  'inventory.adjustment',
  'exchange_rate.created',
  'cash_register.opened',
  'cash_register.closed',
  'tenant.settings_updated',
  'member.added',
  'member.role_updated',
  'member.activated',
  'member.deactivated',
  'member.invited',
  'member.invitation_accepted',
  'member.invitation_revoked',
];

function buildPageHref(params: Record<string, string | undefined>, page: number) {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v) qs.set(k, v);
  }
  qs.set('page', String(page));
  return `/bitacora?${qs.toString()}`;
}

export default async function BitacoraPage({
  searchParams,
}: {
  searchParams?: Promise<{
    from?: string;
    to?: string;
    actorId?: string;
    action?: string;
    page?: string;
  }>;
}) {
  const params = (await searchParams) ?? {};
  const from = params.from && DATE_RE.test(params.from) ? params.from : '';
  const to = params.to && DATE_RE.test(params.to) ? params.to : '';
  const actorId = params.actorId && UUID_RE.test(params.actorId) ? params.actorId : '';
  const action = (params.action ?? '').trim().slice(0, 100);
  const page = Math.max(1, Number.parseInt(params.page ?? '1', 10) || 1);

  const cookieStore = await cookies();
  const tenantId = cookieStore.get(TENANT_COOKIE_NAME)?.value;
  if (!tenantId) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-600">
        Selecciona una empresa activa para consultar la bitácora de auditoría.
      </div>
    );
  }

  const supabase = await createClient();
  const user = await requireAuthenticatedUser(supabase);
  const context = await resolveTenantNavigationContext(supabase, user, tenantId);
  const isAuthorized = context.role === 'owner' || context.role === 'admin';

  if (!isAuthorized) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900">
        La bitácora de auditoría del negocio es exclusiva para los roles propietario (owner) y administrador (admin).
      </div>
    );
  }

  const fromIso = from ? `${from}T00:00:00.000Z` : undefined;
  const toIso = to
    ? new Date(Date.parse(`${to}T00:00:00.000Z`) + 24 * 60 * 60 * 1000).toISOString()
    : undefined;

  const [auditResult, membersResult] = await Promise.all([
    getAuditLogs(supabase, context.tenant.id, {
      from: fromIso,
      to: toIso,
      actorId: actorId || undefined,
      action: action || undefined,
      page,
      pageSize: 25,
    }),
    getTenantMembers(supabase, context.tenant.id),
  ]);

  const logs: AuditLogWithActor[] = auditResult.data ?? [];
  const members = membersResult.data ?? [];
  const membersById = new Map(members.map((member) => [member.user_id, member]));
  const filterState = { from, to, actorId, action };

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-200 pb-4">
        <h2 className="text-xl font-bold text-slate-900">Bitácora de auditoría</h2>
        <p className="mt-1 text-sm text-slate-500">
          Registro inmutable de acciones del negocio, filtrado por fecha, actor y acción con paginación en servidor.
        </p>
      </div>

      <form method="GET" className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-5">
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="from">
            Desde
          </label>
          <input
            id="from"
            name="from"
            type="date"
            defaultValue={from}
            className="w-full rounded border border-slate-300 px-2.5 py-1.5 font-mono text-xs"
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
            defaultValue={to}
            className="w-full rounded border border-slate-300 px-2.5 py-1.5 font-mono text-xs"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="actorId">
            Actor
          </label>
          <select
            id="actorId"
            name="actorId"
            defaultValue={actorId}
            className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
          >
            <option value="">Todos los usuarios</option>
            {members.map((member) => (
              <option key={member.user_id} value={member.user_id}>
                {resolveMemberFilterLabel(member)}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="action">
            Acción
          </label>
          <input
            id="action"
            name="action"
            list="audit-action-list"
            defaultValue={action}
            placeholder="Ej. sale.voided"
            className="w-full rounded border border-slate-300 px-2.5 py-1.5 font-mono text-xs"
          />
          <datalist id="audit-action-list">
            {KNOWN_ACTIONS.map((item) => (
              <option key={item} value={item} />
            ))}
          </datalist>
        </div>
        <div className="flex items-end gap-2">
          <button
            type="submit"
            className="rounded bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800"
          >
            Filtrar
          </button>
          <Link
            href="/bitacora"
            className="rounded border border-slate-300 px-3 py-2 text-xs text-slate-700 hover:bg-slate-50"
          >
            Limpiar
          </Link>
        </div>
      </form>

      {Boolean(auditResult.error) && (
        <div className="rounded border border-red-200 bg-red-50 p-3 text-xs text-red-700">
          No se pudo consultar la bitácora de auditoría.
        </div>
      )}

      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
        {logs.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Fecha</th>
                  <th className="px-4 py-3">Actor</th>
                  <th className="px-4 py-3">Acción</th>
                  <th className="px-4 py-3">Entidad</th>
                  <th className="px-4 py-3">Detalle</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.map((log) => (
                  <tr key={log.id}>
                    <td className="px-4 py-3 whitespace-nowrap font-mono text-slate-600">
                      {new Date(log.created_at).toLocaleString('es-VE', {
                        dateStyle: 'short',
                        timeStyle: 'medium',
                      })}
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {resolveAuditActorLabel(log, membersById)}
                    </td>
                    <td className="px-4 py-3 font-mono font-medium text-slate-900">{log.action}</td>
                    <td className="px-4 py-3 font-mono text-slate-600">
                      {log.entity_type}
                      {log.entity_id ? ` · ${log.entity_id.slice(0, 8)}` : ''}
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-slate-500 max-w-md truncate">
                      {JSON.stringify(log.metadata)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-8 text-center text-sm text-slate-500">
            No se encontraron registros de auditoría para los filtros seleccionados.
          </div>
        )}
      </div>

      <div className="flex items-center justify-between text-xs text-slate-600">
        <span>
          Mostrando página {auditResult.page} de {auditResult.totalPages} ({auditResult.count} registros totales)
        </span>
        <div className="flex gap-2">
          {auditResult.hasPrevPage && (
            <Link
              href={buildPageHref(filterState, auditResult.page - 1)}
              className="rounded border border-slate-300 bg-white px-3 py-1.5 hover:bg-slate-50"
            >
              Anterior
            </Link>
          )}
          {auditResult.hasNextPage && (
            <Link
              href={buildPageHref(filterState, auditResult.page + 1)}
              className="rounded border border-slate-300 bg-white px-3 py-1.5 hover:bg-slate-50"
            >
              Siguiente
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
