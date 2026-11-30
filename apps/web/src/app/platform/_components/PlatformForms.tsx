'use client';

import {
  assignSubscriptionAction,
  createBillingOptionAction,
  createPlatformPlanAction,
  createPlatformTenantAction,
  replaceSubscriptionAction,
  setBillingOptionActiveAction,
  setPlatformPlanActiveAction,
  setSubscriptionStatusAction,
  updateBillingOptionAction,
  updatePlatformPlanAction,
} from '@/app/actions/platform';
import type { PlanBillingOptionRow, PlanRow } from '@kora/db';
import { ActionFeedback, fieldClass, labelClass, primaryButtonClass, usePlatformAction } from './ActionFeedback';

function SubmitButton({ children = 'Guardar cambios', pending = 'Guardando…', isPending = false }: { children?: string; pending?: string; isPending?: boolean }) {
  return <button className={primaryButtonClass} type="submit" disabled={isPending}>{isPending ? pending : children}</button>;
}

export function CreatePlanForm() {
  const [state, action, isPending] = usePlatformAction(createPlatformPlanAction);
  return (
    <form action={action} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={labelClass}>Código<input className={fieldClass} name="code" required maxLength={40} placeholder="PRO" /></label>
        <label className={labelClass}>Nombre<input className={fieldClass} name="name" required maxLength={120} /></label>
      </div>
      <label className={labelClass}>Descripción<input className={fieldClass} name="description" required maxLength={500} /></label>
      <label className={labelClass}>Máximo de usuarios<input className={fieldClass} name="max_users" type="number" min={1} max={10000} required /></label>
      <label className={labelClass}>Funcionalidades (JSON)<textarea className={`${fieldClass} min-h-24 font-mono text-xs`} name="features" defaultValue="{}" /></label>
      <SubmitButton isPending={isPending} pending="Creando…">Crear plan</SubmitButton>
      <ActionFeedback state={state} />
    </form>
  );
}

export function EditPlanForm({ plan }: { plan: PlanRow }) {
  const [state, action, isPending] = usePlatformAction(updatePlatformPlanAction);
  return (
    <form action={action} className="grid gap-3 md:grid-cols-2">
      <input type="hidden" name="plan_id" value={plan.id} />
      <label className={labelClass}>Nombre<input className={fieldClass} name="name" defaultValue={plan.name} required /></label>
      <label className={labelClass}>Máximo de usuarios<input className={fieldClass} name="max_users" type="number" min={1} defaultValue={plan.max_users} required /></label>
      <label className={`${labelClass} md:col-span-2`}>Descripción<input className={fieldClass} name="description" defaultValue={plan.description ?? ''} required /></label>
      <label className={`${labelClass} md:col-span-2`}>Funcionalidades (JSON)<textarea className={`${fieldClass} min-h-24 font-mono text-xs`} name="features" defaultValue={JSON.stringify(plan.features, null, 2)} /></label>
      <div><SubmitButton isPending={isPending}>Actualizar plan</SubmitButton><ActionFeedback state={state} /></div>
    </form>
  );
}

export function PlanActiveForm({ plan }: { plan: PlanRow }) {
  const [state, action, isPending] = usePlatformAction(setPlatformPlanActiveAction);
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="plan_id" value={plan.id} />
      <input type="hidden" name="is_active" value={String(!plan.is_active)} />
      <span className={`text-xs font-medium ${plan.is_active ? 'text-emerald-700' : 'text-slate-500'}`}>{plan.is_active ? 'Activo' : 'Inactivo'}</span>
      <button className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60" type="submit" disabled={isPending}>{isPending ? 'Guardando…' : plan.is_active ? 'Desactivar' : 'Activar'}</button>
      <ActionFeedback state={state} />
    </form>
  );
}

export function CreateBillingOptionForm({ plans }: { plans: PlanRow[] }) {
  const [state, action, isPending] = usePlatformAction(createBillingOptionAction);
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-2">
      <label className={labelClass}>Plan<select className={fieldClass} name="plan_id" required defaultValue=""><option value="" disabled>Selecciona un plan</option>{plans.map((plan) => <option key={plan.id} value={plan.id}>{plan.name}</option>)}</select></label>
      <label className={labelClass}>Periodo de facturación<input className={fieldClass} name="billing_period" required placeholder="Mensual" /></label>
      <label className={labelClass}>Moneda<input className={fieldClass} name="currency_code" required maxLength={16} defaultValue="USD" /></label>
      <label className={labelClass}>Precio<input className={fieldClass} name="price_amount" type="number" min={0} step="0.01" required /></label>
      <div className="sm:col-span-2"><SubmitButton isPending={isPending} pending="Creando…">Crear opción</SubmitButton><ActionFeedback state={state} /></div>
    </form>
  );
}

export function EditBillingOptionForm({ option }: { option: PlanBillingOptionRow }) {
  const [state, action, isPending] = usePlatformAction(updateBillingOptionAction);
  return (
    <form action={action} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
      <input type="hidden" name="option_id" value={option.id} />
      <label className={labelClass}>Moneda<input className={fieldClass} name="currency_code" defaultValue={option.currency_code} required /></label>
      <label className={labelClass}>Precio<input className={fieldClass} name="price_amount" type="number" min={0} step="0.01" defaultValue={option.price_amount} required /></label>
      <SubmitButton isPending={isPending}>Actualizar</SubmitButton>
      <div className="sm:col-span-3"><ActionFeedback state={state} /></div>
    </form>
  );
}

export function BillingOptionActiveForm({ option }: { option: PlanBillingOptionRow }) {
  const [state, action, isPending] = usePlatformAction(setBillingOptionActiveAction);
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="option_id" value={option.id} />
      <input type="hidden" name="is_active" value={String(!option.is_active)} />
      <span className={`text-xs ${option.is_active ? 'text-emerald-700' : 'text-slate-500'}`}>{option.is_active ? 'Disponible' : 'Inactiva'}</span>
      <button className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60" type="submit" disabled={isPending}>{isPending ? 'Guardando…' : option.is_active ? 'Desactivar' : 'Activar'}</button>
      <ActionFeedback state={state} />
    </form>
  );
}

export function CreateTenantForm({ billingOptions, plans }: { billingOptions: PlanBillingOptionRow[]; plans: PlanRow[] }) {
  const [state, action, isPending] = usePlatformAction(createPlatformTenantAction);
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-2">
      <label className={labelClass}>Nombre del negocio<input className={fieldClass} name="name" required maxLength={160} /></label>
      <label className={labelClass}>Correo del propietario<input className={fieldClass} name="owner_email" type="email" required /></label>
      <label className={labelClass}>Opción inicial<select className={fieldClass} name="billing_option_id" required defaultValue=""><option value="" disabled>Selecciona una opción</option>{billingOptions.filter((option) => option.is_active).map((option) => <option key={option.id} value={option.id}>{plans.find((plan) => plan.id === option.plan_id)?.name ?? 'Plan'} · {option.billing_period} · {option.currency_code} {option.price_amount}</option>)}</select></label>
      <label className={labelClass}>RIF<input className={fieldClass} name="rif" maxLength={40} /></label>
      <label className={labelClass}>IVA predeterminado (%)<input className={fieldClass} name="default_iva" type="number" min={0} max={100} step="0.01" /></label>
      <label className={labelClass}>Inicio de suscripción<input className={fieldClass} name="starts_at" type="datetime-local" /></label>
      <label className={`${labelClass} sm:col-span-2`}>Notas<input className={fieldClass} name="notes" maxLength={500} /></label>
      <div className="sm:col-span-2"><SubmitButton isPending={isPending} pending="Creando…">Crear negocio</SubmitButton><ActionFeedback state={state} /></div>
    </form>
  );
}

export function SubscriptionAssignForm({ tenantId, billingOptions, plans, replace = false }: { tenantId: string; billingOptions: PlanBillingOptionRow[]; plans: PlanRow[]; replace?: boolean }) {
  const actionToUse = replace ? replaceSubscriptionAction : assignSubscriptionAction;
  const [state, action, isPending] = usePlatformAction(actionToUse);
  return (
    <form action={action} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
      <input type="hidden" name="tenant_id" value={tenantId} />
      <label className={labelClass}>Nueva opción<select className={fieldClass} name="billing_option_id" required defaultValue=""><option value="" disabled>Selecciona</option>{billingOptions.filter((option) => option.is_active).map((option) => <option key={option.id} value={option.id}>{plans.find((plan) => plan.id === option.plan_id)?.name ?? 'Plan'} · {option.billing_period} · {option.currency_code} {option.price_amount}</option>)}</select></label>
      {!replace && <label className={labelClass}>Fecha de inicio<input className={fieldClass} name="starts_at" type="datetime-local" /></label>}
      {replace && <input type="hidden" name="notes" value="" />}
      <button className={primaryButtonClass} type="submit" disabled={isPending}>{isPending ? 'Guardando…' : replace ? 'Sustituir plan' : 'Asignar plan'}</button>
      <div className="sm:col-span-3"><ActionFeedback state={state} /></div>
    </form>
  );
}

export function SubscriptionStatusForm({ tenantId }: { tenantId: string }) {
  const [state, action, isPending] = usePlatformAction(setSubscriptionStatusAction);
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="tenant_id" value={tenantId} />
      <label className={labelClass}>Nuevo estado<select className={`${fieldClass} min-w-40`} name="new_status" defaultValue="" required>
        <option value="" disabled>Selecciona un estado</option><option value="active">Activa</option><option value="suspended">Suspendida</option><option value="cancelled">Cancelada</option>
      </select></label>
      <label className={`${labelClass} min-w-44 flex-1`}>Motivo<input className={fieldClass} name="reason" maxLength={500} /></label>
      <button className="rounded-md border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60" type="submit" disabled={isPending}>{isPending ? 'Guardando…' : 'Actualizar estado'}</button>
      <div className="basis-full"><ActionFeedback state={state} /></div>
    </form>
  );
}
