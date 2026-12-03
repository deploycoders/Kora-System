import { getPlatformAuditLogs } from '@kora/db';
import { createClient } from '@/lib/supabase/server';
import { BackendError } from '@/lib/errors/backend-error';
import { z } from 'zod';

type AuditSearchParams = { tenantId?: string; entityType?: string; action?: string };

export default async function PlatformAuditPage({ searchParams }: { searchParams: Promise<AuditSearchParams> }) {
  const filters = await searchParams;
  const tenantId = filters.tenantId?.trim();
  const tenantIdIsValid = !tenantId || z.string().uuid().safeParse(tenantId).success;
  const client = await createClient();
  const result = tenantIdIsValid ? await getPlatformAuditLogs(client, {
    tenantId: tenantId || undefined,
    entityType: filters.entityType?.trim() || undefined,
    action: filters.action?.trim() || undefined,
    limit: 100,
  }) : null;
  if (result?.error) throw new BackendError('SUPABASE_ERROR', undefined, { cause: result.error });
  const logs = result?.data ?? [];

  return (
    <div className="space-y-7">
      <header className="border-b border-slate-200 pb-6"><h1 className="text-3xl font-semibold tracking-tight text-slate-950">Auditoría global</h1><p className="mt-2 text-sm text-slate-600">Consulta la actividad administrativa reciente registrada en la plataforma.</p></header>
      <form method="get" className="grid gap-3 rounded-lg border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_auto] lg:items-end">
        <label className="block text-xs font-medium text-slate-600">ID del negocio<input className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-500 focus:ring-2 focus:ring-slate-200" name="tenantId" defaultValue={filters.tenantId} placeholder="UUID" /></label>
        <label className="block text-xs font-medium text-slate-600">Entidad<input className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-500 focus:ring-2 focus:ring-slate-200" name="entityType" defaultValue={filters.entityType} /></label>
        <label className="block text-xs font-medium text-slate-600">Acción<input className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-500 focus:ring-2 focus:ring-slate-200" name="action" defaultValue={filters.action} /></label>
        <div className="flex gap-2"><button className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700" type="submit">Filtrar</button><a className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50" href="/platform/audit">Limpiar</a></div>
      </form>
      {!tenantIdIsValid && <p role="alert" className="rounded-md bg-amber-50 px-4 py-3 text-sm text-amber-900">El ID del negocio debe ser un UUID válido. Corrige el filtro e inténtalo de nuevo.</p>}
      <section aria-label="Resultados de auditoría">
        <div className="mb-3 flex justify-between"><p className="text-sm text-slate-600">Hasta 100 registros · {logs.length} resultados</p></div>
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white"><table className="w-full min-w-[52rem] text-left text-sm"><thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-4 py-3 font-medium">Fecha</th><th className="px-4 py-3 font-medium">Acción</th><th className="px-4 py-3 font-medium">Entidad</th><th className="px-4 py-3 font-medium">Negocio</th><th className="px-4 py-3 font-medium">ID de entidad</th><th className="px-4 py-3 font-medium">Detalle</th></tr></thead>
          <tbody className="divide-y divide-slate-100">{logs.length ? logs.map((log) => <tr key={log.id} className="align-top"><td className="whitespace-nowrap px-4 py-3 text-xs tabular-nums text-slate-500">{new Date(log.created_at).toLocaleString('es-VE')}</td><td className="px-4 py-3 font-medium text-slate-800">{log.action}</td><td className="px-4 py-3 text-slate-600">{log.entity_type}</td><td className="px-4 py-3 font-mono text-xs text-slate-500">{log.tenant_id ?? (log.entity_type === 'tenant' && log.entity_id ? log.entity_id : 'Global')}</td><td className="px-4 py-3 font-mono text-xs text-slate-500">{log.entity_id ?? '—'}</td><td className="max-w-xs px-4 py-3"><details><summary className="cursor-pointer text-xs font-medium text-slate-600">Ver metadata</summary><pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap break-words rounded bg-slate-50 p-2 text-[11px] text-slate-600">{JSON.stringify(log.metadata, null, 2)}</pre></details></td></tr>) : <tr><td colSpan={6} className="px-4 py-10 text-center text-slate-500">No hay eventos para los filtros seleccionados.</td></tr>}</tbody>
        </table></div>
      </section>
    </div>
  );
}
