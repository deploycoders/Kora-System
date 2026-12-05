'use client';

import { useId, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertTriangle, CalendarClock, Clock, Zap } from 'lucide-react';
import type {
  PlanBillingOptionRow,
  PlanRow,
  PlatformTenantSubscriptionRow,
} from '@kora/db';
import {
  estimateSubscriptionChangePreview,
  formatBillingDurationLabel,
  formatBillingPeriodLabel,
  type SubscriptionReplacementMode,
} from '@kora/domain';
import { replaceSubscriptionAction } from '@/app/actions/platform';
import {
  Badge,
  Button,
  Dialog,
  FormField,
  Input,
  Select,
  notify,
} from '@/components/ui';

export interface SubscriptionReplaceFormProps {
  tenantId: string;
  tenantName: string;
  effectiveSubscription: PlatformTenantSubscriptionRow | null;
  pendingSubscription: PlatformTenantSubscriptionRow | null;
  currentStatus: string;
  billingOptions: PlanBillingOptionRow[];
  plans: PlanRow[];
}

function formatDate(value: Date | string | null | undefined): string {
  if (!value) return 'Sin vencimiento';
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('es-VE', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

function formatDateTime(value: Date | string | null | undefined): string {
  if (!value) return '—';
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('es-VE', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export default function SubscriptionReplaceForm({
  tenantId,
  tenantName,
  effectiveSubscription,
  pendingSubscription,
  currentStatus,
  billingOptions,
  plans,
}: SubscriptionReplaceFormProps) {
  const router = useRouter();
  const baseId = useId();
  const submittingRef = useRef(false);

  const [selectedOptionId, setSelectedOptionId] = useState('');
  const [mode, setMode] = useState<SubscriptionReplacementMode>('scheduled');
  const [notes, setNotes] = useState('');
  const [confirmImmediateOpen, setConfirmImmediateOpen] = useState(false);
  const [immediateSnapshotNow, setImmediateSnapshotNow] = useState<Date>(() => new Date());
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const planById = useMemo(
    () => new Map(plans.map((plan) => [plan.id, plan])),
    [plans]
  );

  const selectableOptions = useMemo(
    () =>
      billingOptions.filter((option) => {
        const parentPlan = planById.get(option.plan_id);
        return option.is_active && parentPlan?.is_active === true;
      }),
    [billingOptions, planById]
  );

  const selectedOption = useMemo(
    () => selectableOptions.find((option) => option.id === selectedOptionId) ?? null,
    [selectableOptions, selectedOptionId]
  );

  const selectedPlan = selectedOption ? planById.get(selectedOption.plan_id) ?? null : null;

  const isSuspended = currentStatus === 'suspended';

  const preview = useMemo(() => {
    if (!selectedOption) return null;
    return estimateSubscriptionChangePreview({
      effective: effectiveSubscription,
      pendingChange: pendingSubscription,
      durationMonths: selectedOption.duration_months,
      mode,
      now: confirmImmediateOpen ? immediateSnapshotNow : new Date(),
    });
  }, [
    selectedOption,
    effectiveSubscription,
    pendingSubscription,
    mode,
    confirmImmediateOpen,
    immediateSnapshotNow,
  ]);

  const executeReplacement = async (targetMode: SubscriptionReplacementMode) => {
    if (submittingRef.current) return;
    if (!selectedOption) {
      setServerError('Debes seleccionar una nueva opción de plan.');
      return;
    }

    submittingRef.current = true;
    setIsSubmitting(true);
    setServerError(null);

    try {
      const formData = new FormData();
      formData.set('tenant_id', tenantId);
      formData.set('billing_option_id', selectedOption.id);
      formData.set('mode', targetMode);
      formData.set('notes', notes.trim());

      const result = await replaceSubscriptionAction(null, formData);
      if (result.error) {
        setServerError(result.error);
        notify.error(result.error);
        setConfirmImmediateOpen(false);
        return;
      }

      const planTitle = selectedPlan?.name ?? 'Nuevo plan';
      notify.success(
        targetMode === 'immediate' ? 'Cambio de plan aplicado ahora' : 'Cambio de plan programado',
        {
          description:
            targetMode === 'immediate'
              ? `${tenantName} pasó inmediatamente a ${planTitle} (${formatBillingPeriodLabel(selectedOption.billing_period)}).`
              : `${planTitle} quedó programado para ${tenantName} al finalizar el período vigente.`,
        }
      );

      setConfirmImmediateOpen(false);
      setSelectedOptionId('');
      setNotes('');
      setMode('scheduled');
      router.refresh();
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handlePrimaryAction = () => {
    setServerError(null);
    if (!selectedOption) {
      setServerError('Debes seleccionar una nueva opción de plan antes de continuar.');
      return;
    }
    if (mode === 'immediate') {
      setImmediateSnapshotNow(new Date());
      setConfirmImmediateOpen(true);
      return;
    }
    void executeReplacement('scheduled');
  };

  const currentPlanLabel = effectiveSubscription
    ? `${effectiveSubscription.plan_name_snapshot} · ${formatBillingPeriodLabel(
        effectiveSubscription.billing_period_snapshot
      )}`
    : 'Sin período activo vigente';

  const newPlanLabel =
    selectedOption && selectedPlan
      ? `${selectedPlan.name} · ${formatBillingPeriodLabel(selectedOption.billing_period)} (${selectedOption.currency_code} ${selectedOption.price_amount})`
      : '';

  return (
    <div className="space-y-3.5">
      {isSuspended && (
        <div
          role="note"
          className="flex items-start gap-2 rounded-lg border border-(--warning-border) bg-(--warning-bg) px-3 py-2.5 text-xs text-(--warning-fg)"
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <span>
            La suscripción está suspendida. Resuelve la suspensión antes de programar o aplicar un cambio de plan.
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <FormField
          label="Nueva opción de plan"
          htmlFor={`${baseId}-option`}
          required
        >
          <Select
            id={`${baseId}-option`}
            value={selectedOptionId}
            disabled={isSubmitting || selectableOptions.length === 0}
            onChange={(e) => {
              setSelectedOptionId(e.target.value);
              setServerError(null);
            }}
          >
            <option value="" disabled>
              {selectableOptions.length > 0
                ? 'Selecciona plan y período'
                : 'Sin opciones activas disponibles'}
            </option>
            {selectableOptions.map((option) => (
              <option key={option.id} value={option.id}>
                {planById.get(option.plan_id)?.name ?? 'Plan'} ·{' '}
                {formatBillingPeriodLabel(option.billing_period)} · {option.currency_code}{' '}
                {option.price_amount} ({formatBillingDurationLabel(option.duration_months)})
              </option>
            ))}
          </Select>
        </FormField>

        <FormField
          label="Notas (opcional)"
          htmlFor={`${baseId}-notes`}
        >
          <Input
            id={`${baseId}-notes`}
            value={notes}
            disabled={isSubmitting}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Motivo del cambio o referencia..."
            maxLength={500}
          />
        </FormField>
      </div>

      {/* Selector explícito de modalidad */}
      <div className="space-y-2">
        <span className="block text-xs font-medium text-(--fg-secondary)">
          ¿Cómo deseas aplicar el cambio?
        </span>
        <div
          className="grid grid-cols-1 gap-2.5 sm:grid-cols-2"
          role="radiogroup"
          aria-label="Modalidad de aplicación del cambio de plan"
        >
          <button
            type="button"
            role="radio"
            aria-checked={mode === 'scheduled'}
            disabled={isSubmitting}
            onClick={() => {
              setMode('scheduled');
              setServerError(null);
            }}
            className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition-colors ${
              mode === 'scheduled'
                ? 'border-(--bg-primary) bg-(--bg-surface-active)'
                : 'border-(--border-subtle) bg-(--bg-surface) hover:border-(--border-strong) hover:bg-(--bg-surface-hover)'
            }`}
          >
            <CalendarClock
              className={`mt-0.5 size-4 shrink-0 ${
                mode === 'scheduled' ? 'text-(--fg-primary)' : 'text-(--fg-muted)'
              }`}
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-semibold text-(--fg-primary)">
                  Programar cambio
                </span>
                <Badge variant="info">Al vencer</Badge>
              </div>
              <p className="mt-1 text-[11px] leading-snug text-(--fg-secondary)">
                {pendingSubscription
                  ? 'Sustituye la programación pendiente actual sin acumular períodos adicionales.'
                  : 'El plan vigente mantiene sus beneficios hasta su vencimiento.'}
              </p>
            </div>
          </button>

          <button
            type="button"
            role="radio"
            aria-checked={mode === 'immediate'}
            disabled={isSubmitting}
            onClick={() => {
              setMode('immediate');
              setServerError(null);
            }}
            className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition-colors ${
              mode === 'immediate'
                ? 'border-(--warning-border) bg-(--warning-bg)'
                : 'border-(--border-subtle) bg-(--bg-surface) hover:border-(--border-strong) hover:bg-(--bg-surface-hover)'
            }`}
          >
            <Zap
              className={`mt-0.5 size-4 shrink-0 ${
                mode === 'immediate' ? 'text-(--warning-fg)' : 'text-(--fg-muted)'
              }`}
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-semibold text-(--fg-primary)">
                  Aplicar ahora
                </span>
                <Badge variant="warning">Inmediato</Badge>
              </div>
              <p className="mt-1 text-[11px] leading-snug text-(--fg-secondary)">
                Comienza de inmediato e interrumpe el período actual sin trasladar tiempo restante.
              </p>
            </div>
          </button>
        </div>
      </div>

      {/* Previsualización informativa de fechas según modalidad */}
      {selectedOption && preview && (
        <div
          className={`rounded-xl border px-3.5 py-3 text-xs space-y-1.5 ${
            mode === 'immediate'
              ? 'border-(--warning-border) bg-(--warning-bg)'
              : 'border-(--border-subtle) bg-(--bg-surface-subtle)'
          }`}
        >
          {mode === 'scheduled' ? (
            <>
              <div className="flex items-center gap-1.5 font-semibold text-(--fg-primary)">
                <Clock className="size-3.5 text-(--info-fg)" />
                {preview.isDeferred
                  ? `Cambio programado para el ${formatDate(preview.startsAt)}`
                  : 'Activación al confirmar (sin período vigente restante)'}
              </div>
              <p className="text-[11px] leading-relaxed text-(--fg-secondary)">
                {preview.isDeferred
                  ? `El plan actual (${currentPlanLabel}) seguirá vigente hasta el ${formatDate(preview.startsAt)}. El nuevo plan tendrá vigencia estimada hasta el ${formatDate(preview.expiresAt)} (${formatBillingDurationLabel(selectedOption.duration_months)}).`
                  : `Al no existir tiempo restante en el período actual, el nuevo plan entrará en vigencia inmediatamente hasta el ${formatDate(preview.expiresAt)}.`}
              </p>
              {preview.replacesPending && pendingSubscription && (
                <p className="text-[11px] font-medium text-(--info-fg)">
                  Reemplazará el cambio pendiente ({pendingSubscription.plan_name_snapshot}) sin acumular un período extra.
                </p>
              )}
            </>
          ) : (
            <>
              <div className="flex items-center gap-1.5 font-semibold text-(--warning-fg)">
                <AlertTriangle className="size-3.5" />
                Requiere confirmación explícita antes de aplicar
              </div>
              <p className="text-[11px] leading-relaxed text-(--fg-secondary)">
                El nuevo plan comenzará de inmediato con duración de{' '}
                <span className="font-medium text-(--fg-primary)">
                  {formatBillingDurationLabel(selectedOption.duration_months)}
                </span>{' '}
                (vencimiento estimado: <span className="font-medium text-(--fg-primary)">{formatDate(preview.expiresAt)}</span>). El período actual se interrumpirá y no se acumulará el tiempo restante.
              </p>
            </>
          )}
        </div>
      )}

      {serverError && (
        <div
          role="alert"
          className="rounded-lg border border-(--danger-border) bg-(--danger-bg) px-3 py-2 text-xs font-medium text-(--danger-fg)"
        >
          {serverError}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 pt-0.5">
        <Button
          type="button"
          variant={mode === 'immediate' ? 'destructive' : 'primary'}
          disabled={isSubmitting || !selectedOption || isSuspended}
          loading={isSubmitting && mode === 'scheduled'}
          onClick={handlePrimaryAction}
        >
          {mode === 'immediate' ? (
            <>
              <Zap className="size-3.5" />
              Aplicar ahora
            </>
          ) : (
            <>
              <CalendarClock className="size-3.5" />
              {pendingSubscription ? 'Sustituir cambio programado' : 'Programar cambio'}
            </>
          )}
        </Button>
      </div>

      {/* Confirmación explícita para aplicación inmediata */}
      <Dialog
        open={confirmImmediateOpen}
        onOpenChange={(next) => {
          if (!isSubmitting) setConfirmImmediateOpen(next);
        }}
        title="Confirmar cambio inmediato de suscripción"
        description="Revisa el impacto antes de interrumpir el período actual del negocio."
        maxWidthClassName="max-w-lg"
        closeOnEscape={!isSubmitting}
        closeOnOverlayClick={!isSubmitting}
        footer={
          <>
            <Button
              type="button"
              variant="secondary"
              disabled={isSubmitting}
              onClick={() => setConfirmImmediateOpen(false)}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="destructive"
              loading={isSubmitting}
              onClick={() => {
                void executeReplacement('immediate');
              }}
            >
              Confirmar y aplicar ahora
            </Button>
          </>
        }
      >
        {selectedOption && preview && (
          <div className="space-y-4">
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-(--danger-border) bg-(--danger-bg) p-3.5 text-xs text-(--danger-fg)"
            >
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              <div className="space-y-1">
                <p className="font-semibold">
                  El período actual se interrumpirá de inmediato
                </p>
                <p className="leading-relaxed">
                  El tiempo restante de la suscripción vigente se perderá: no se acumula ni se traslada al nuevo plan.
                  {pendingSubscription
                    ? ` Además, se cancelará el cambio programado pendiente (${pendingSubscription.plan_name_snapshot}).`
                    : ''}
                </p>
              </div>
            </div>

            <dl className="divide-y divide-(--border-subtle) rounded-xl border border-(--border-subtle) bg-(--bg-surface) text-xs">
              <div className="flex flex-wrap items-baseline justify-between gap-2 px-3.5 py-2.5">
                <dt className="text-(--fg-secondary)">Negocio</dt>
                <dd className="font-semibold text-(--fg-primary)">{tenantName}</dd>
              </div>
              <div className="flex flex-wrap items-baseline justify-between gap-2 px-3.5 py-2.5">
                <dt className="text-(--fg-secondary)">Plan actual</dt>
                <dd className="text-right font-medium text-(--fg-primary)">
                  {currentPlanLabel}
                  {effectiveSubscription?.expires_at && (
                    <span className="block text-[11px] font-normal text-(--fg-muted)">
                      Vencía el {formatDate(effectiveSubscription.expires_at)}
                    </span>
                  )}
                </dd>
              </div>
              <div className="flex flex-wrap items-baseline justify-between gap-2 px-3.5 py-2.5">
                <dt className="text-(--fg-secondary)">Nuevo plan</dt>
                <dd className="text-right font-semibold text-(--fg-primary)">
                  {newPlanLabel}
                </dd>
              </div>
              <div className="flex flex-wrap items-baseline justify-between gap-2 px-3.5 py-2.5">
                <dt className="text-(--fg-secondary)">Inicio inmediato</dt>
                <dd className="font-mono font-medium tabular-nums text-(--fg-primary)">
                  {formatDateTime(preview.startsAt)}
                </dd>
              </div>
              <div className="flex flex-wrap items-baseline justify-between gap-2 px-3.5 py-2.5">
                <dt className="text-(--fg-secondary)">Duración y vencimiento estimado</dt>
                <dd className="text-right font-mono font-medium tabular-nums text-(--fg-primary)">
                  {formatBillingDurationLabel(selectedOption.duration_months)} ·{' '}
                  {formatDate(preview.expiresAt)}
                </dd>
              </div>
            </dl>
          </div>
        )}
      </Dialog>
    </div>
  );
}
