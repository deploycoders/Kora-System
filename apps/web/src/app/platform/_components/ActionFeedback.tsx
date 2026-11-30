'use client';

import { useActionState } from 'react';
import type { PlatformActionState } from '@/app/actions/platform';

export function ActionFeedback({ state }: { state: PlatformActionState | null }) {
  if (!state?.error && !state?.success) return null;
  return (
    <p role={state.error ? 'alert' : 'status'} className={`mt-3 rounded-md px-3 py-2 text-sm ${state.error ? 'bg-red-50 text-red-800' : 'bg-emerald-50 text-emerald-800'}`}>
      {state.error ?? 'Cambios guardados.'}
    </p>
  );
}

export function usePlatformAction(action: (state: PlatformActionState | null, formData: FormData) => Promise<PlatformActionState>) {
  return useActionState(action, null);
}

export const fieldClass = 'mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm outline-none focus:border-slate-500 focus:ring-2 focus:ring-slate-200';
export const labelClass = 'block text-xs font-medium text-slate-600';
export const primaryButtonClass = 'inline-flex items-center justify-center rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700 focus:outline-none focus:ring-2 focus:ring-slate-400 disabled:cursor-wait disabled:opacity-60';
