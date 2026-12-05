'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowLeft,
  Banknote,
  CheckCircle2,
  Coins,
  Info,
  LockOpen,
} from 'lucide-react';
import { openCashRegisterAction } from '@/app/actions/cash-register';
import {
  Badge,
  Button,
  Dialog,
  FormField,
  Input,
  notify,
} from '@/components/ui';
import { formatAmount } from '../_lib/cash-helpers';

type FieldErrors = {
  usd?: string;
  bs?: string;
  rate?: string;
};

export default function OpenCashRegisterForm({
  open,
  onOpenChange,
  defaultBcvRate,
  bcvRateSourceLabel,
  hasPreviousClosure = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultBcvRate?: number;
  bcvRateSourceLabel?: string | null;
  hasPreviousClosure?: boolean;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const submittingRef = useRef(false);

  const [openingCashUsd, setOpeningCashUsd] = useState('0');
  const [openingCashBs, setOpeningCashBs] = useState('0');
  const [openingRateBcvUsd, setOpeningRateBcvUsd] = useState(
    defaultBcvRate && defaultBcvRate > 0 ? String(defaultBcvRate) : ''
  );
  const [step, setStep] = useState<'form' | 'confirm'>('form');
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setStep('form');
    setFieldErrors({});
    setServerError(null);
    if (defaultBcvRate && defaultBcvRate > 0) {
      setOpeningRateBcvUsd((prev) => (prev.trim() === '' ? String(defaultBcvRate) : prev));
    }
  }, [open, defaultBcvRate]);

  function validateInputs(): { usd: number; bs: number; rate: number } | null {
    const errors: FieldErrors = {};
    const usdRaw = openingCashUsd.trim();
    const bsRaw = openingCashBs.trim();
    const rateRaw = openingRateBcvUsd.trim();

    const usd = Number(usdRaw);
    if (usdRaw === '') {
      errors.usd = 'El efectivo inicial en dólares es obligatorio.';
    } else if (!Number.isFinite(usd) || usd < 0) {
      errors.usd = 'Ingresa un monto válido mayor o igual a cero.';
    }

    const bs = Number(bsRaw);
    if (bsRaw === '') {
      errors.bs = 'El efectivo inicial en bolívares es obligatorio.';
    } else if (!Number.isFinite(bs) || bs < 0) {
      errors.bs = 'Ingresa un monto válido mayor o igual a cero.';
    }

    const rate = Number(rateRaw);
    if (rateRaw === '') {
      errors.rate = 'La tasa BCV aplicable es obligatoria.';
    } else if (!Number.isFinite(rate) || rate <= 0) {
      errors.rate = 'La tasa BCV debe ser mayor a cero.';
    }

    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      return null;
    }

    return { usd, bs, rate };
  }

  function handleContinueToConfirm() {
    setServerError(null);
    const parsed = validateInputs();
    if (!parsed) return;
    setStep('confirm');
  }

  function handleSubmitOpen() {
    if (submittingRef.current || isPending) return;
    const parsed = validateInputs();
    if (!parsed) {
      setStep('form');
      return;
    }

    submittingRef.current = true;
    setServerError(null);

    const formData = new FormData();
    formData.set('opening_cash_usd', String(parsed.usd));
    formData.set('opening_cash_bs', String(parsed.bs));
    formData.set('opening_rate_bcv_usd', String(parsed.rate));

    startTransition(async () => {
      try {
        const result = await openCashRegisterAction(null, formData);
        if (result.error) {
          setServerError(result.error);
          notify.error('No se pudo abrir la caja', { description: result.error });
          return;
        }
        notify.success('Sesión de caja abierta', {
          description: `Inicial: $${formatAmount(parsed.usd)} USD · ${formatAmount(parsed.bs)} Bs. (BCV ${formatAmount(parsed.rate)})`,
        });
        onOpenChange(false);
        router.refresh();
      } catch {
        const fallback = 'Ocurrió un error inesperado al abrir la caja. Intenta nuevamente.';
        setServerError(fallback);
        notify.error('Error al abrir la caja', { description: fallback });
      } finally {
        submittingRef.current = false;
      }
    });
  }

  const parsedUsd = Number(openingCashUsd);
  const parsedBs = Number(openingCashBs);
  const parsedRate = Number(openingRateBcvUsd);
  const hasValidSummary =
    Number.isFinite(parsedUsd) &&
    parsedUsd >= 0 &&
    Number.isFinite(parsedBs) &&
    parsedBs >= 0 &&
    Number.isFinite(parsedRate) &&
    parsedRate > 0;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (isPending) return;
        onOpenChange(next);
      }}
      title={
        step === 'confirm'
          ? 'Confirmar apertura de caja'
          : hasPreviousClosure
            ? 'Abrir nueva sesión de caja'
            : 'Apertura de caja'
      }
      description={
        step === 'confirm'
          ? 'Revisa el fondo inicial por moneda y la tasa BCV antes de habilitar el turno.'
          : 'Declara el efectivo físico inicial en USD y bolívares junto con la tasa BCV vigente.'
      }
      closeOnEscape={!isPending}
      closeOnOverlayClick={!isPending}
      maxWidthClassName="max-w-xl"
      footer={
        step === 'form' ? (
          <div className="flex w-full items-center justify-end gap-2 pb-[env(safe-area-inset-bottom)]">
            <Button
              variant="secondary"
              disabled={isPending}
              onClick={() => onOpenChange(false)}
            >
              Cancelar
            </Button>
            <Button
              variant="primary"
              disabled={isPending}
              onClick={handleContinueToConfirm}
            >
              <LockOpen className="size-3.5" aria-hidden="true" />
              Revisar y abrir caja
            </Button>
          </div>
        ) : (
          <div className="flex w-full flex-wrap items-center justify-between gap-2 pb-[env(safe-area-inset-bottom)]">
            <Button
              variant="secondary"
              disabled={isPending}
              onClick={() => {
                setServerError(null);
                setStep('form');
              }}
            >
              <ArrowLeft className="size-3.5" aria-hidden="true" />
              Editar montos
            </Button>
            <Button
              variant="primary"
              loading={isPending}
              onClick={handleSubmitOpen}
            >
              <CheckCircle2 className="size-3.5" aria-hidden="true" />
              {isPending ? 'Abriendo caja...' : 'Confirmar apertura'}
            </Button>
          </div>
        )
      }
    >
      <div className="space-y-4">
        {serverError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-(--danger-border) bg-(--danger-bg) px-3.5 py-3 text-xs text-(--danger-fg)"
          >
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>{serverError}</span>
          </div>
        )}

        {step === 'form' ? (
          <div className="space-y-4">
            {/* Separación clara de monedas: USD vs VES */}
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div className="rounded-xl border border-(--border-subtle) bg-(--bg-surface-subtle)/60 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-(--fg-primary)">
                    <Banknote className="size-3.5 text-(--fg-secondary)" aria-hidden="true" />
                    Efectivo USD
                  </span>
                  <Badge variant="neutral">USD</Badge>
                </div>
                <FormField
                  label="Monto inicial en dólares"
                  htmlFor="opening_cash_usd"
                  required
                  error={fieldErrors.usd}
                  hint="Billetes disponibles en gaveta al iniciar."
                >
                  <div className="relative flex items-center">
                    <span
                      className="pointer-events-none absolute left-3 font-mono text-xs font-semibold text-(--fg-muted)"
                      aria-hidden="true"
                    >
                      $
                    </span>
                    <Input
                      id="opening_cash_usd"
                      name="opening_cash_usd"
                      type="number"
                      inputMode="decimal"
                      step="0.01"
                      min="0"
                      required
                      disabled={isPending}
                      hasError={Boolean(fieldErrors.usd)}
                      value={openingCashUsd}
                      onChange={(event) => {
                        setOpeningCashUsd(event.target.value);
                        setFieldErrors((prev) => ({ ...prev, usd: undefined }));
                        setServerError(null);
                      }}
                      className="pl-7 font-mono tabular-nums"
                    />
                  </div>
                </FormField>
              </div>

              <div className="rounded-xl border border-(--border-subtle) bg-(--bg-surface-subtle)/60 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-(--fg-primary)">
                    <Coins className="size-3.5 text-(--fg-secondary)" aria-hidden="true" />
                    Efectivo bolívares
                  </span>
                  <Badge variant="neutral">VES · Bs.</Badge>
                </div>
                <FormField
                  label="Monto inicial en bolívares"
                  htmlFor="opening_cash_bs"
                  required
                  error={fieldErrors.bs}
                  hint="Efectivo físico en Bs. disponible en caja."
                >
                  <div className="relative flex items-center">
                    <Input
                      id="opening_cash_bs"
                      name="opening_cash_bs"
                      type="number"
                      inputMode="decimal"
                      step="0.01"
                      min="0"
                      required
                      disabled={isPending}
                      hasError={Boolean(fieldErrors.bs)}
                      value={openingCashBs}
                      onChange={(event) => {
                        setOpeningCashBs(event.target.value);
                        setFieldErrors((prev) => ({ ...prev, bs: undefined }));
                        setServerError(null);
                      }}
                      className="pr-10 font-mono tabular-nums"
                    />
                    <span
                      className="pointer-events-none absolute right-3 font-mono text-[11px] font-medium text-(--fg-muted)"
                      aria-hidden="true"
                    >
                      Bs.
                    </span>
                  </div>
                </FormField>
              </div>
            </div>

            {/* Tasa BCV de apertura */}
            <div className="rounded-xl border border-(--border-subtle) bg-(--bg-surface) p-3.5 space-y-2.5">
              <FormField
                label="Tasa BCV aplicable (Bs./USD)"
                htmlFor="opening_rate_bcv_usd"
                required
                error={fieldErrors.rate}
                hint={
                  defaultBcvRate && defaultBcvRate > 0
                    ? `Precargada con la tasa vigente (${formatAmount(defaultBcvRate)} Bs./USD${bcvRateSourceLabel ? ` · ${bcvRateSourceLabel}` : ''}).`
                    : 'No hay tasa BCV registrada todavía; ingrésala manualmente para abrir el turno.'
                }
              >
                <div className="relative flex items-center">
                  <Input
                    id="opening_rate_bcv_usd"
                    name="opening_rate_bcv_usd"
                    type="number"
                    inputMode="decimal"
                    step="any"
                    min="0.0001"
                    required
                    placeholder="Ej. 50.00"
                    disabled={isPending}
                    hasError={Boolean(fieldErrors.rate)}
                    value={openingRateBcvUsd}
                    onChange={(event) => {
                      setOpeningRateBcvUsd(event.target.value);
                      setFieldErrors((prev) => ({ ...prev, rate: undefined }));
                      setServerError(null);
                    }}
                    className="pr-16 font-mono tabular-nums"
                  />
                  <span
                    className="pointer-events-none absolute right-3 font-mono text-[11px] font-medium text-(--fg-muted)"
                    aria-hidden="true"
                  >
                    Bs./USD
                  </span>
                </div>
              </FormField>
            </div>

            <div className="flex items-start gap-2 rounded-lg bg-(--bg-surface-subtle) px-3 py-2.5 text-[11px] leading-relaxed text-(--fg-secondary)">
              <Info className="mt-0.5 size-3.5 shrink-0 text-(--fg-muted)" aria-hidden="true" />
              <span>
                Esta tasa quedará registrada como referencia de apertura para el turno actual y
                habilitará el registro de ventas y cobros inmediatamente.
              </span>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="divide-y divide-(--border-subtle) rounded-xl border border-(--border-subtle) bg-(--bg-surface)">
              <div className="flex items-center justify-between gap-4 px-4 py-3">
                <div className="flex items-center gap-2">
                  <span className="text-xs text-(--fg-secondary)">Efectivo inicial USD</span>
                  <Badge variant="neutral">USD</Badge>
                </div>
                <span className="font-mono text-sm font-semibold tabular-nums text-(--fg-primary)">
                  ${formatAmount(hasValidSummary ? parsedUsd : 0)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-4 px-4 py-3">
                <div className="flex items-center gap-2">
                  <span className="text-xs text-(--fg-secondary)">Efectivo inicial Bs.</span>
                  <Badge variant="neutral">VES</Badge>
                </div>
                <span className="font-mono text-sm font-semibold tabular-nums text-(--fg-primary)">
                  {formatAmount(hasValidSummary ? parsedBs : 0)} Bs.
                </span>
              </div>
              <div className="flex items-center justify-between gap-4 px-4 py-3">
                <span className="text-xs text-(--fg-secondary)">Tasa BCV de apertura</span>
                <span className="font-mono text-sm font-semibold tabular-nums text-(--fg-primary)">
                  {formatAmount(hasValidSummary ? parsedRate : 0)} Bs./USD
                </span>
              </div>
            </div>

            <div className="flex items-start gap-2.5 rounded-xl border border-(--warning-border) bg-(--warning-bg) px-3.5 py-3 text-xs text-(--warning-fg)">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>
                Verifica que el efectivo físico en gaveta coincida con estos montos. Los valores de
                apertura se guardarán como base del arqueo final.
              </span>
            </div>
          </div>
        )}
      </div>
    </Dialog>
  );
}
