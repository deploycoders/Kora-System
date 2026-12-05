'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  assignSubscriptionAction,
  createBillingOptionAction,
  createPlatformPlanAction,
  createPlatformTenantAction,
  replaceSubscriptionAction,
  setBillingOptionActiveAction,
  setPlatformPlanActiveAction,
  setPlatformTenantActiveAction,
  setSubscriptionStatusAction,
  updateBillingOptionAction,
  updatePlatformPlanAction,
} from '@/app/actions/platform';
import type { PlanBillingOptionRow, PlanRow } from '@kora/db';
import {
  BILLING_CURRENCY_CATALOG,
  BILLING_PERIOD_CATALOG,
  SUPPORTED_BILLING_CURRENCIES,
  extractCanonicalPlanFeatures,
  formatBillingPeriodLabel,
  getActiveSelectablePlans,
  getInitialCreatePlanFeatures,
  getRegisteredPeriodsForPlan,
  summarizePlanFeatures,
  type BillingPeriod,
} from '@kora/domain';
import {
  ActionFeedback,
  fieldClass,
  labelClass,
  primaryButtonClass,
  usePlatformAction,
} from './ActionFeedback';
import { PlanFeaturesFieldset } from './PlanFeaturesFieldset';

function SubmitButton({
  children = 'Guardar cambios',
  pending = 'Guardando…',
  isPending = false,
  disabled = false,
}: {
  children?: string;
  pending?: string;
  isPending?: boolean;
  disabled?: boolean;
}) {
  return (
    <button className={primaryButtonClass} type="submit" disabled={isPending || disabled}>
      {isPending ? pending : children}
    </button>
  );
}

export function CreatePlanForm() {
  const [state, action, isPending] = usePlatformAction(createPlatformPlanAction);
  const formRef = useRef<HTMLFormElement>(null);
  const [maxUsers, setMaxUsers] = useState<number>(1);
  const [resetGeneration, setResetGeneration] = useState<number>(0);

  useEffect(() => {
    if (state?.success) {
      formRef.current?.reset();
      setMaxUsers(1);
      setResetGeneration((prev) => prev + 1);
    }
  }, [state?.success]);

  return (
    <form ref={formRef} action={action} className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={labelClass}>
          Código
          <input
            className={fieldClass}
            name="code"
            required
            minLength={2}
            maxLength={40}
            placeholder="basico"
          />
        </label>
        <label className={labelClass}>
          Nombre
          <input
            className={fieldClass}
            name="name"
            required
            minLength={2}
            maxLength={120}
            placeholder="Plan Básico"
          />
        </label>
      </div>
      <label className={labelClass}>
        Descripción
        <input
          className={fieldClass}
          name="description"
          required
          maxLength={500}
          placeholder="Operación comercial POS para un negocio"
        />
      </label>
      <label className={labelClass}>
        Máximo de usuarios
        <input
          className={fieldClass}
          name="max_users"
          type="number"
          min={1}
          max={10000}
          step={1}
          value={Number.isNaN(maxUsers) ? '' : maxUsers}
          onChange={(event) => {
            const parsed = Number.parseInt(event.target.value, 10);
            setMaxUsers(Number.isNaN(parsed) ? 0 : parsed);
          }}
          required
        />
      </label>

      <PlanFeaturesFieldset
        key={`create-plan-features-${resetGeneration}`}
        idPrefix="create-plan"
        initialFeatures={getInitialCreatePlanFeatures(1)}
        maxUsers={maxUsers}
      />

      <SubmitButton isPending={isPending} pending="Creando…">
        Crear plan
      </SubmitButton>
      <ActionFeedback state={state} />
    </form>
  );
}

export function EditPlanForm({ plan }: { plan: PlanRow }) {
  const [state, action, isPending] = usePlatformAction(updatePlatformPlanAction);
  const [maxUsers, setMaxUsers] = useState<number>(plan.max_users);

  useEffect(() => {
    setMaxUsers(plan.max_users);
  }, [plan.max_users]);

  const initialFeatures = useMemo(
    () => extractCanonicalPlanFeatures(plan.features),
    [plan.features]
  );
  const summary = useMemo(() => summarizePlanFeatures(plan.features), [plan.features]);

  return (
    <form action={action} className="grid gap-3 md:grid-cols-2">
      <input type="hidden" name="plan_id" value={plan.id} />
      <label className={labelClass}>
        Nombre
        <input
          className={fieldClass}
          name="name"
          defaultValue={plan.name}
          minLength={2}
          maxLength={120}
          required
        />
      </label>
      <label className={labelClass}>
        Máximo de usuarios
        <input
          className={fieldClass}
          name="max_users"
          type="number"
          min={1}
          max={10000}
          step={1}
          value={Number.isNaN(maxUsers) ? '' : maxUsers}
          onChange={(event) => {
            const parsed = Number.parseInt(event.target.value, 10);
            setMaxUsers(Number.isNaN(parsed) ? 0 : parsed);
          }}
          required
        />
      </label>
      <label className={`${labelClass} md:col-span-2`}>
        Descripción
        <input
          className={fieldClass}
          name="description"
          defaultValue={plan.description ?? ''}
          maxLength={500}
          required
        />
      </label>
      <div className="md:col-span-2">
        <PlanFeaturesFieldset
          idPrefix={`edit-plan-${plan.id}`}
          initialFeatures={initialFeatures}
          maxUsers={maxUsers}
          preservedUnknownKeysCount={summary.unknownKeys.length}
        />
      </div>
      <div className="md:col-span-2">
        <SubmitButton isPending={isPending}>Actualizar plan</SubmitButton>
        <ActionFeedback state={state} />
      </div>
    </form>
  );
}

export function PlanActiveForm({ plan }: { plan: PlanRow }) {
  const [state, action, isPending] = usePlatformAction(setPlatformPlanActiveAction);
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="plan_id" value={plan.id} />
      <input type="hidden" name="is_active" value={String(!plan.is_active)} />
      <span
        className={`text-xs font-medium ${plan.is_active ? 'text-emerald-700' : 'text-slate-500'}`}
      >
        {plan.is_active ? 'Activo' : 'Inactivo'}
      </span>
      <button
        className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
        type="submit"
        disabled={isPending}
      >
        {isPending ? 'Guardando…' : plan.is_active ? 'Desactivar' : 'Activar'}
      </button>
      <ActionFeedback state={state} />
    </form>
  );
}

export function CreateBillingOptionForm({
  plans,
  existingOptions = [],
}: {
  plans: PlanRow[];
  existingOptions?: PlanBillingOptionRow[];
}) {
  const [state, action, isPending] = usePlatformAction(createBillingOptionAction);
  const formRef = useRef<HTMLFormElement>(null);

  const activePlans = useMemo(() => getActiveSelectablePlans(plans), [plans]);
  const [selectedPlanId, setSelectedPlanId] = useState<string>(() => activePlans[0]?.id ?? '');

  useEffect(() => {
    if (!activePlans.some((plan) => plan.id === selectedPlanId)) {
      setSelectedPlanId(activePlans[0]?.id ?? '');
    }
  }, [activePlans, selectedPlanId]);

  const registeredPeriods = useMemo(
    () => getRegisteredPeriodsForPlan(selectedPlanId, existingOptions),
    [selectedPlanId, existingOptions]
  );

  const firstAvailablePeriod = useMemo<BillingPeriod | ''>(() => {
    const found = BILLING_PERIOD_CATALOG.find((item) => !registeredPeriods.has(item.value));
    return found ? found.value : '';
  }, [registeredPeriods]);

  const [selectedPeriod, setSelectedPeriod] = useState<BillingPeriod | ''>(firstAvailablePeriod);

  useEffect(() => {
    if (!selectedPeriod || registeredPeriods.has(selectedPeriod)) {
      setSelectedPeriod(firstAvailablePeriod);
    }
  }, [firstAvailablePeriod, registeredPeriods, selectedPeriod]);

  useEffect(() => {
    if (state?.success) {
      const priceInput = formRef.current?.elements.namedItem('price_amount');
      if (priceInput && 'value' in priceInput) {
        priceInput.value = '';
      }
    }
  }, [state?.success]);

  if (activePlans.length === 0) {
    return (
      <p className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
        No hay planes activos disponibles. Activa o crea un plan antes de registrar opciones de facturación.
      </p>
    );
  }

  const optionsForSelectedPlan = existingOptions.filter(
    (option) => option.plan_id === selectedPlanId
  );
  const allPeriodsRegistered = registeredPeriods.size >= BILLING_PERIOD_CATALOG.length;

  return (
    <form ref={formRef} action={action} className="grid gap-3 sm:grid-cols-2">
      <label className={labelClass}>
        Plan activo
        <select
          className={fieldClass}
          name="plan_id"
          required
          value={selectedPlanId}
          onChange={(event) => setSelectedPlanId(event.target.value)}
        >
          {activePlans.map((plan) => (
            <option key={plan.id} value={plan.id}>
              {plan.name} ({plan.code})
            </option>
          ))}
        </select>
      </label>

      <label className={labelClass}>
        Periodo de facturación
        <select
          className={fieldClass}
          name="billing_period"
          required
          value={selectedPeriod}
          onChange={(event) => setSelectedPeriod(event.target.value as BillingPeriod)}
          disabled={allPeriodsRegistered}
        >
          {allPeriodsRegistered && (
            <option value="">Todos los periodos ya están registrados</option>
          )}
          {BILLING_PERIOD_CATALOG.map((period) => {
            const isRegistered = registeredPeriods.has(period.value);
            return (
              <option key={period.value} value={period.value} disabled={isRegistered}>
                {period.label} — {period.durationLabel}
                {isRegistered ? ' (Ya registrado)' : ''}
              </option>
            );
          })}
        </select>
      </label>

      <label className={labelClass}>
        Moneda
        <select className={fieldClass} name="currency_code" required defaultValue="USD">
          {BILLING_CURRENCY_CATALOG.map((currency) => (
            <option key={currency.code} value={currency.code}>
              {currency.label}
            </option>
          ))}
        </select>
      </label>

      <label className={labelClass}>
        Precio
        <input
          className={fieldClass}
          name="price_amount"
          type="number"
          min={0}
          step="0.01"
          placeholder="30.00"
          required
          disabled={allPeriodsRegistered}
        />
      </label>

      {selectedPlanId && (
        <div className="sm:col-span-2 text-xs text-slate-600">
          {optionsForSelectedPlan.length > 0 ? (
            <p>
              Periodos ya registrados en este plan:{' '}
              <span className="font-medium text-slate-800">
                {optionsForSelectedPlan
                  .map(
                    (opt) =>
                      `${formatBillingPeriodLabel(opt.billing_period)} (${opt.currency_code} ${opt.price_amount}${
                        opt.is_active ? '' : ', inactiva'
                      })`
                  )
                  .join(' · ')}
              </span>
            </p>
          ) : (
            <p>Este plan todavía no tiene opciones de facturación registradas.</p>
          )}
          {allPeriodsRegistered && (
            <p className="mt-1 text-amber-800">
              Este plan ya cuenta con las cuatro modalidades permitidas (Mensual, Trimestral, Semestral y Anual). Puedes editar el precio o la moneda directamente en la tabla del plan.
            </p>
          )}
        </div>
      )}

      <div className="sm:col-span-2">
        <SubmitButton isPending={isPending} pending="Creando…" disabled={allPeriodsRegistered}>
          Crear opción
        </SubmitButton>
        <ActionFeedback state={state} />
      </div>
    </form>
  );
}

export function EditBillingOptionForm({ option }: { option: PlanBillingOptionRow }) {
  const [state, action, isPending] = usePlatformAction(updateBillingOptionAction);
  const normalizedCurrency = option.currency_code.trim().toUpperCase();
  const hasSupportedCurrency = (SUPPORTED_BILLING_CURRENCIES as readonly string[]).includes(
    normalizedCurrency
  );

  return (
    <form action={action} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
      <input type="hidden" name="option_id" value={option.id} />
      <label className={labelClass}>
        Moneda
        <select className={fieldClass} name="currency_code" defaultValue={normalizedCurrency} required>
          {!hasSupportedCurrency && (
            <option value={normalizedCurrency}>{normalizedCurrency} (actual)</option>
          )}
          {BILLING_CURRENCY_CATALOG.map((currency) => (
            <option key={currency.code} value={currency.code}>
              {currency.code}
            </option>
          ))}
        </select>
      </label>
      <label className={labelClass}>
        Precio
        <input
          className={fieldClass}
          name="price_amount"
          type="number"
          min={0}
          step="0.01"
          defaultValue={option.price_amount}
          required
        />
      </label>
      <SubmitButton isPending={isPending}>Actualizar</SubmitButton>
      <div className="sm:col-span-3">
        <ActionFeedback state={state} />
      </div>
    </form>
  );
}

export function BillingOptionActiveForm({ option }: { option: PlanBillingOptionRow }) {
  const [state, action, isPending] = usePlatformAction(setBillingOptionActiveAction);
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="option_id" value={option.id} />
      <input type="hidden" name="is_active" value={String(!option.is_active)} />
      <span className={`text-xs ${option.is_active ? 'text-emerald-700' : 'text-slate-500'}`}>
        {option.is_active ? 'Disponible' : 'Inactiva'}
      </span>
      <button
        className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
        type="submit"
        disabled={isPending}
      >
        {isPending ? 'Guardando…' : option.is_active ? 'Desactivar' : 'Activar'}
      </button>
      <ActionFeedback state={state} />
    </form>
  );
}

export function CreateTenantForm({
  billingOptions,
  plans,
}: {
  billingOptions: PlanBillingOptionRow[];
  plans: PlanRow[];
}) {
  const [state, action, isPending] = usePlatformAction(createPlatformTenantAction);
  const formRef = useRef<HTMLFormElement>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() =>
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `tenant-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
  );

  const selectableOptions = billingOptions.filter((option) => {
    const parentPlan = plans.find((plan) => plan.id === option.plan_id);
    return option.is_active && parentPlan?.is_active === true;
  });

  useEffect(() => {
    setCopiedCode(false);
    // Solo se renueva la clave de idempotencia al completarse íntegramente el alta:
    // ante errores o fallo parcial de código se conserva la misma clave para reintentar sin duplicar.
    if (state?.success && !state.partialActivationPending) {
      formRef.current?.reset();
      setIdempotencyKey(
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `tenant-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
      );
    }
  }, [state]);

  async function handleCopyCode(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(true);
    } catch {
      setCopiedCode(false);
    }
  }

  return (
    <form ref={formRef} action={action} className="grid gap-3 sm:grid-cols-2">
      <input type="hidden" name="idempotency_key" value={idempotencyKey} />
      <label className={labelClass}>
        Nombre del negocio
        <input className={fieldClass} name="name" required maxLength={160} />
      </label>
      <label className={labelClass}>
        Correo del propietario
        <input className={fieldClass} name="owner_email" type="email" required />
      </label>
      <label className={labelClass}>
        Opción inicial
        <select className={fieldClass} name="billing_option_id" required defaultValue="">
          <option value="" disabled>
            Selecciona una opción
          </option>
          {selectableOptions.map((option) => (
            <option key={option.id} value={option.id}>
              {plans.find((plan) => plan.id === option.plan_id)?.name ?? 'Plan'} ·{' '}
              {formatBillingPeriodLabel(option.billing_period)} · {option.currency_code}{' '}
              {option.price_amount}
            </option>
          ))}
        </select>
      </label>
      <label className={labelClass}>
        RIF
        <input className={fieldClass} name="rif" maxLength={40} />
      </label>
      <label className={labelClass}>
        IVA predeterminado (%)
        <input className={fieldClass} name="default_iva" type="number" min={0} max={100} step="0.01" />
      </label>
      <label className={labelClass}>
        Inicio de suscripción
        <input className={fieldClass} name="starts_at" type="datetime-local" />
      </label>
      <label className={`${labelClass} sm:col-span-2`}>
        Notas
        <input className={fieldClass} name="notes" maxLength={500} />
      </label>
      <div className="sm:col-span-2">
        <SubmitButton
          isPending={isPending}
          pending={state?.partialActivationPending ? 'Generando código…' : 'Creando…'}
        >
          {state?.partialActivationPending ? 'Reintentar emisión de código' : 'Crear negocio'}
        </SubmitButton>

        {state?.error && <ActionFeedback state={state} />}

        {state?.success && state.partialActivationPending && state.warning && (
          <div
            role="status"
            className="mt-3 rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900"
          >
            {state.warning}
          </div>
        )}

        {state?.success && state.ownerMode === 'existing_account' && (
          <div
            role="status"
            className="mt-3 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900"
          >
            Negocio creado correctamente. Se asoció la cuenta existente del propietario como{' '}
            <span className="font-semibold">owner</span> sin modificar sus credenciales ni sus demás negocios.
          </div>
        )}

        {state?.success && state.ownerMode === 'provisioned_new_account' && state.activation && (
          <div
            role="status"
            className="mt-3 space-y-2.5 rounded-md border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-950"
          >
            <p className="font-semibold">
              Negocio creado y cuenta del propietario aprovisionada (sin envío de correos).
            </p>
            <p className="text-emerald-900">
              Entrega este código personal de uso único al propietario ({state.activation.email}) para
              que establezca su nombre y contraseña en{' '}
              <span className="font-mono font-semibold">/activar-acceso</span>. Este código no se
              volverá a mostrar.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <code className="flex-1 break-all rounded border border-emerald-300 bg-white px-2.5 py-1.5 font-mono text-[11px] font-semibold text-slate-900">
                {state.activation.activation_code}
              </code>
              <button
                type="button"
                onClick={() => handleCopyCode(state.activation!.activation_code)}
                className="rounded-md border border-emerald-700 bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-800"
              >
                {copiedCode ? 'Copiado' : 'Copiar código'}
              </button>
            </div>
            <p className="text-[11px] text-emerald-800">
              Válido hasta {new Date(state.activation.expires_at).toLocaleString('es-VE')}.
            </p>
          </div>
        )}
      </div>
    </form>
  );
}

export function SubscriptionAssignForm({
  tenantId,
  billingOptions,
  plans,
  replace = false,
}: {
  tenantId: string;
  billingOptions: PlanBillingOptionRow[];
  plans: PlanRow[];
  replace?: boolean;
}) {
  const actionToUse = replace ? replaceSubscriptionAction : assignSubscriptionAction;
  const [state, action, isPending] = usePlatformAction(actionToUse);
  const selectableOptions = billingOptions.filter((option) => {
    const parentPlan = plans.find((plan) => plan.id === option.plan_id);
    return option.is_active && parentPlan?.is_active === true;
  });

  return (
    <form action={action} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
      <input type="hidden" name="tenant_id" value={tenantId} />
      <label className={labelClass}>
        Nueva opción
        <select className={fieldClass} name="billing_option_id" required defaultValue="">
          <option value="" disabled>
            Selecciona
          </option>
          {selectableOptions.map((option) => (
            <option key={option.id} value={option.id}>
              {plans.find((plan) => plan.id === option.plan_id)?.name ?? 'Plan'} ·{' '}
              {formatBillingPeriodLabel(option.billing_period)} · {option.currency_code}{' '}
              {option.price_amount}
            </option>
          ))}
        </select>
      </label>
      {!replace && (
        <label className={labelClass}>
          Fecha de inicio
          <input className={fieldClass} name="starts_at" type="datetime-local" />
        </label>
      )}
      {replace && (
        <>
          <input type="hidden" name="notes" value="" />
          <input type="hidden" name="mode" value="scheduled" />
        </>
      )}
      <button className={primaryButtonClass} type="submit" disabled={isPending}>
        {isPending ? 'Guardando…' : replace ? 'Sustituir plan' : 'Asignar plan'}
      </button>
      <div className="sm:col-span-3">
        <ActionFeedback state={state} />
      </div>
    </form>
  );
}

export function SubscriptionStatusForm({ tenantId }: { tenantId: string }) {
  const [state, action, isPending] = usePlatformAction(setSubscriptionStatusAction);
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="tenant_id" value={tenantId} />
      <label className={labelClass}>
        Nuevo estado
        <select className={`${fieldClass} min-w-40`} name="new_status" defaultValue="" required>
          <option value="" disabled>
            Selecciona un estado
          </option>
          <option value="active">Activa</option>
          <option value="suspended">Suspendida</option>
          <option value="cancelled">Cancelada</option>
        </select>
      </label>
      <label className={`${labelClass} min-w-44 flex-1`}>
        Motivo
        <input className={fieldClass} name="reason" maxLength={500} />
      </label>
      <button
        className="rounded-md border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
        type="submit"
        disabled={isPending}
      >
        {isPending ? 'Guardando…' : 'Actualizar estado'}
      </button>
      <div className="basis-full">
        <ActionFeedback state={state} />
      </div>
    </form>
  );
}

export function TenantActiveForm({
  tenantId,
  isActive,
}: {
  tenantId: string;
  isActive: boolean;
}) {
  const [state, action, isPending] = usePlatformAction(setPlatformTenantActiveAction);
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="tenant_id" value={tenantId} />
      <input type="hidden" name="is_active" value={String(!isActive)} />
      <input
        name="reason"
        placeholder="Motivo (opcional)"
        maxLength={500}
        className="w-36 rounded-md border border-slate-300 px-2 py-1 text-xs"
      />
      <button
        type="submit"
        disabled={isPending}
        className={`rounded-md border px-2.5 py-1 text-xs font-medium disabled:opacity-60 ${
          isActive
            ? 'border-red-200 bg-red-50 text-red-700 hover:bg-red-100'
            : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
        }`}
      >
        {isPending ? 'Guardando…' : isActive ? 'Desactivar' : 'Activar'}
      </button>
      <ActionFeedback state={state} />
    </form>
  );
}
