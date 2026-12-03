'use client';

import { useActionState } from 'react';
import {
  updateTenantSettingsAction,
  type TenantSettingsActionState,
} from '@/app/actions/tenant-settings';

export default function TenantSettingsForm({
  initialName,
  initialRif,
  initialDefaultIva,
  canEdit,
  disabledReason,
}: {
  initialName: string;
  initialRif: string | null;
  initialDefaultIva: number;
  canEdit: boolean;
  disabledReason?: string;
}) {
  const [state, formAction, isPending] = useActionState<TenantSettingsActionState, FormData>(
    async (_prev, formData) => updateTenantSettingsAction(_prev, formData),
    {}
  );

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
      <div className="border-b border-slate-100 pb-4 mb-6">
        <h3 className="text-base font-semibold text-slate-900">Datos del negocio</h3>
        <p className="mt-1 text-xs text-slate-500">
          Nombre comercial, RIF e IVA por defecto utilizados en la emisión de ventas.
        </p>
      </div>

      {disabledReason && (
        <div className="mb-4 rounded border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          {disabledReason}
        </div>
      )}

      {state?.error && (
        <div className="mb-4 rounded border border-red-200 bg-red-50 p-3 text-xs text-red-700">
          {state.error}
        </div>
      )}

      {state?.success && (
        <div className="mb-4 rounded border border-emerald-200 bg-emerald-50 p-3 text-xs font-medium text-emerald-700">
          Configuración del negocio actualizada correctamente.
        </div>
      )}

      <form action={formAction} className="space-y-4 max-w-xl">
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="tenant_name">
            Nombre del negocio
          </label>
          <input
            id="tenant_name"
            name="name"
            required
            maxLength={120}
            defaultValue={initialName}
            disabled={!canEdit || isPending}
            className="w-full rounded border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100 disabled:text-slate-600"
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="tenant_rif">
              RIF / Identificador fiscal (opcional)
            </label>
            <input
              id="tenant_rif"
              name="rif"
              maxLength={40}
              defaultValue={initialRif ?? ''}
              placeholder="Ej. J-12345678-9"
              disabled={!canEdit || isPending}
              className="w-full rounded border border-slate-300 px-3 py-2 font-mono text-sm disabled:bg-slate-100 disabled:text-slate-600"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="default_iva">
              IVA por defecto (%)
            </label>
            <input
              id="default_iva"
              name="default_iva"
              type="number"
              step="0.01"
              min="0"
              max="100"
              required
              defaultValue={initialDefaultIva}
              disabled={!canEdit || isPending}
              className="w-full rounded border border-slate-300 px-3 py-2 font-mono text-sm disabled:bg-slate-100 disabled:text-slate-600"
            />
          </div>
        </div>

        {canEdit && (
          <button
            type="submit"
            disabled={isPending}
            className="rounded bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {isPending ? 'Guardando...' : 'Guardar configuración'}
          </button>
        )}
      </form>
    </div>
  );
}
