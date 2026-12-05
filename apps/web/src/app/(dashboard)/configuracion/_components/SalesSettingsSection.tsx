'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowUpRight,
  CreditCard,
  Percent,
  RotateCcw,
  Save,
  ShieldCheck,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { updateTenantSettingsAction } from '@/app/actions/tenant-settings';
import { Badge, Button, Card, FormField, Input, notify } from '@/components/ui';
import {
  formatSettingsUsd,
  isSalesFormDirty,
  validateDefaultIvaInput,
} from '../_lib/settings-helpers';

const IVA_PRESETS = [
  { value: '0', label: '0% Exento' },
  { value: '8', label: '8% Reducido' },
  { value: '16', label: '16% General' },
] as const;

const PAYMENT_CHANNELS = [
  { label: 'Efectivo USD', currencies: 'USD', changeAllowed: true },
  { label: 'Efectivo Bs.', currencies: 'Bs.', changeAllowed: true },
  { label: 'Pago Móvil', currencies: 'Bs.', changeAllowed: false },
  { label: 'Transferencia Bs.', currencies: 'Bs.', changeAllowed: false },
  { label: 'Tarjeta (débito / crédito)', currencies: 'USD / Bs.', changeAllowed: false },
  { label: 'USDT', currencies: 'USDT', changeAllowed: false },
] as const;

export interface SalesSettingsSectionProps {
  initialDefaultIva: number;
  canEdit: boolean;
  resetSignal: number;
  onDirtyChange: (dirty: boolean) => void;
}

export default function SalesSettingsSection({
  initialDefaultIva,
  canEdit,
  resetSignal,
  onDirtyChange,
}: SalesSettingsSectionProps) {
  const router = useRouter();
  const submittingRef = useRef(false);

  const [savedIva, setSavedIva] = useState(initialDefaultIva);
  const [ivaInput, setIvaInput] = useState(String(initialDefaultIva));
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setSavedIva(initialDefaultIva);
    setIvaInput(String(initialDefaultIva));
    setFieldError(null);
    setServerError(null);
  }, [initialDefaultIva, resetSignal]);

  const isDirty = useMemo(
    () => isSalesFormDirty(savedIva, ivaInput),
    [savedIva, ivaInput]
  );

  useEffect(() => {
    onDirtyChange(isDirty);
  }, [isDirty, onDirtyChange]);

  const parsedPreview = useMemo(() => validateDefaultIvaInput(ivaInput), [ivaInput]);
  const previewIvaPct = parsedPreview.ok ? parsedPreview.value : savedIva;
  const sampleBase = 100;
  const sampleTax = Math.round(sampleBase * previewIvaPct) / 100;
  const sampleTotal = sampleBase + sampleTax;

  const handleReset = () => {
    setIvaInput(String(savedIva));
    setFieldError(null);
    setServerError(null);
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canEdit || submittingRef.current || !isDirty) return;

    const validation = validateDefaultIvaInput(ivaInput);
    if (!validation.ok) {
      setFieldError(validation.error);
      return;
    }

    setFieldError(null);
    setServerError(null);
    submittingRef.current = true;
    setSubmitting(true);

    try {
      // Enviar únicamente el campo modificado de esta sección (default_iva).
      const formData = new FormData();
      formData.set('default_iva', String(validation.value));

      const result = await updateTenantSettingsAction(null, formData);
      if (result.error) {
        setServerError(result.error);
        if (result.fieldErrors?.default_iva) {
          setFieldError(result.fieldErrors.default_iva);
        }
        notify.error(result.error);
        return;
      }

      setSavedIva(validation.value);
      setIvaInput(String(validation.value));
      notify.success('IVA predeterminado actualizado', {
        description: `Las nuevas ventas sugerirán ${validation.value}% de IVA.`,
      });
      router.refresh();
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* IVA predeterminado editable */}
      <Card className="p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-(--border-subtle) pb-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold text-(--fg-primary)">
                Impuestos y facturación en ventas
              </h2>
              <Badge variant={canEdit ? 'success' : 'neutral'}>
                {canEdit ? 'Editable' : 'Solo lectura'}
              </Badge>
              {isDirty && <Badge variant="warning">Cambios sin guardar</Badge>}
            </div>
            <p className="text-xs text-(--fg-secondary)">
              Porcentaje de IVA aplicado por defecto al crear nuevas notas de entrega en Ventas.
            </p>
          </div>
        </div>

        {serverError && (
          <div
            role="alert"
            className="rounded-xl border border-(--danger-border) bg-(--danger-bg) px-3.5 py-2.5 text-xs text-(--danger-fg)"
          >
            {serverError}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 max-w-xl" noValidate>
          <FormField
            label="IVA predeterminado (%)"
            htmlFor="settings-default-iva"
            required
            error={fieldError ?? undefined}
            hint="Acepta valores entre 0% y 100% con hasta 2 decimales."
          >
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative w-36">
                <Input
                  id="settings-default-iva"
                  name="default_iva"
                  type="number"
                  step="0.01"
                  min={0}
                  max={100}
                  value={ivaInput}
                  disabled={!canEdit || submitting}
                  hasError={Boolean(fieldError)}
                  onChange={(event) => {
                    setIvaInput(event.target.value);
                    if (fieldError) setFieldError(null);
                  }}
                  className="pr-8 font-mono tabular-nums"
                  required
                />
                <Percent
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1/2 right-2.5 size-3.5 -translate-y-1/2 text-(--fg-muted)"
                />
              </div>

              {canEdit && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {IVA_PRESETS.map((preset) => {
                    const selected =
                      parsedPreview.ok && parsedPreview.value === Number(preset.value);
                    return (
                      <button
                        key={preset.value}
                        type="button"
                        disabled={submitting}
                        onClick={() => {
                          setIvaInput(preset.value);
                          setFieldError(null);
                        }}
                        className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                          selected
                            ? 'border-(--border-strong) bg-(--bg-primary) text-(--fg-on-primary)'
                            : 'border-(--border-subtle) bg-(--bg-surface) text-(--fg-secondary) hover:border-(--border-strong) hover:text-(--fg-primary)'
                        } disabled:opacity-50`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </FormField>

          {/* Previsualización de cálculo */}
          <div className="rounded-xl border border-(--border-subtle) bg-(--bg-surface-subtle)/70 p-3.5 text-xs">
            <p className="font-medium text-(--fg-primary)">
              Ejemplo de cálculo sobre una venta de {formatSettingsUsd(sampleBase)}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-(--fg-secondary) tabular-nums">
              <span>Subtotal: {formatSettingsUsd(sampleBase)}</span>
              <span>
                IVA ({previewIvaPct}%): {formatSettingsUsd(sampleTax)}
              </span>
              <span className="font-semibold text-(--fg-primary)">
                Total: {formatSettingsUsd(sampleTotal)}
              </span>
            </div>
          </div>

          {canEdit && (
            <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:items-center">
              <Button
                type="submit"
                variant="primary"
                loading={submitting}
                disabled={!isDirty}
              >
                <Save className="size-3.5" />
                Guardar IVA
              </Button>
              {isDirty && (
                <Button
                  type="button"
                  variant="ghost"
                  disabled={submitting}
                  onClick={handleReset}
                >
                  <RotateCcw className="size-3.5" />
                  Descartar
                </Button>
              )}
            </div>
          )}
        </form>
      </Card>

      {/* Medios de pago y reglas comerciales reales */}
      <Card className="p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-(--border-subtle) pb-3">
          <div className="space-y-0.5">
            <h2 className="text-sm font-semibold text-(--fg-primary)">
              Medios de pago habilitados en el POS
            </h2>
            <p className="text-xs text-(--fg-secondary)">
              Canales de cobro soportados por el motor comercial de Kora.
            </p>
          </div>
          <Badge variant="neutral">Configuración del sistema</Badge>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {PAYMENT_CHANNELS.map((channel) => (
            <div
              key={channel.label}
              className="flex items-center justify-between gap-3 rounded-xl border border-(--border-subtle) bg-(--bg-surface-subtle)/50 px-3.5 py-2.5 text-xs"
            >
              <div className="flex items-center gap-2 min-w-0">
                <CreditCard className="size-3.5 shrink-0 text-(--fg-muted)" />
                <span className="truncate font-medium text-(--fg-primary)">
                  {channel.label}
                </span>
              </div>
              <Badge variant="neutral">{channel.currencies}</Badge>
            </div>
          ))}
        </div>

        <div className="flex flex-col gap-3 rounded-xl border border-(--border-subtle) bg-(--bg-surface) p-3.5 text-xs text-(--fg-secondary) sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-(--fg-muted)" />
            <span className="leading-relaxed">
              Los pagos electrónicos y con tarjeta no generan vuelto. Los pagos mixtos
              con efectivo calculan el vuelto automáticamente en Ventas.
            </span>
          </div>
          <Link
            href="/ventas"
            className="inline-flex shrink-0 items-center gap-1 font-medium text-(--fg-primary) hover:underline"
          >
            Ir a Ventas
            <ArrowUpRight className="size-3.5" />
          </Link>
        </div>
      </Card>
    </div>
  );
}
