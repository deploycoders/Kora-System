'use client';

import { useMemo, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  Banknote,
  CheckCircle2,
  Info,
  Lock,
  RotateCcw,
  ShieldAlert,
  Smartphone,
  TrendingUp,
} from 'lucide-react';
import type { ExpectedCashSummary } from '@kora/db';
import { closeCashRegisterAction } from '@/app/actions/cash-register';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Dialog,
  FormField,
  Input,
  Textarea,
  cn,
  notify,
} from '@/components/ui';
import {
  CASH_CHANNELS,
  classifyDiffState,
  computeClosingPreview,
  formatAmount,
  formatChannelAmount,
  formatSignedDiff,
  formatSignedUsdDiff,
  roundMoney2,
  type CashChannelDescriptor,
  type CashChannelKey,
} from '../_lib/cash-helpers';

function DiffStatusBadge({ diff }: { diff: number }) {
  const state = classifyDiffState(diff);
  const Icon =
    state.kind === 'balanced'
      ? CheckCircle2
      : state.kind === 'surplus'
        ? TrendingUp
        : AlertTriangle;

  return (
    <Badge variant={state.badgeVariant}>
      <Icon className="size-3" aria-hidden="true" />
      {state.label}
    </Badge>
  );
}

export default function CloseCashRegisterForm({
  sessionId,
  expectedSummary,
  totalExpectedUsd,
  defaultClosingRate,
  canClose,
  disabledReason,
  subscriptionActive = true,
  onClosed,
}: {
  sessionId: string;
  expectedSummary: ExpectedCashSummary;
  totalExpectedUsd: number;
  defaultClosingRate: number;
  canClose: boolean;
  disabledReason?: string;
  subscriptionActive?: boolean;
  onClosed?: () => void;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const submittingRef = useRef(false);

  const [counted, setCounted] = useState<Record<CashChannelKey, string>>({
    cash_usd: String(expectedSummary.cash_usd),
    cash_bs: String(expectedSummary.cash_bs),
    pago_movil_bs: String(expectedSummary.pago_movil_bs),
    transfer_bs: String(expectedSummary.transfer_bs),
    card_usd: String(expectedSummary.card_usd),
    card_bs: String(expectedSummary.card_bs),
    usdt: String(expectedSummary.usdt),
  });
  const [closingRate, setClosingRate] = useState(
    defaultClosingRate > 0 ? String(defaultClosingRate) : ''
  );
  const [notes, setNotes] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);

  const numericCounted = useMemo<ExpectedCashSummary>(() => {
    const toNum = (raw: string) => {
      const n = Number(raw);
      return Number.isFinite(n) && n >= 0 ? n : 0;
    };
    return {
      cash_usd: toNum(counted.cash_usd),
      cash_bs: toNum(counted.cash_bs),
      pago_movil_bs: toNum(counted.pago_movil_bs),
      transfer_bs: toNum(counted.transfer_bs),
      card_usd: toNum(counted.card_usd),
      card_bs: toNum(counted.card_bs),
      usdt: toNum(counted.usdt),
    };
  }, [counted]);

  const preview = useMemo(
    () =>
      computeClosingPreview(
        expectedSummary,
        numericCounted,
        Number(closingRate),
        totalExpectedUsd
      ),
    [expectedSummary, numericCounted, closingRate, totalExpectedUsd]
  );

  // Totales agrupados estrictamente por moneda y separando efectivo físico de tarjeta USD
  const currencyRollup = useMemo(() => {
    const expectedBs = roundMoney2(
      expectedSummary.cash_bs +
      expectedSummary.pago_movil_bs +
      expectedSummary.transfer_bs +
      expectedSummary.card_bs
    );
    const countedBs = roundMoney2(
      numericCounted.cash_bs +
      numericCounted.pago_movil_bs +
      numericCounted.transfer_bs +
      numericCounted.card_bs
    );
    return {
      cashUsd: {
        expected: expectedSummary.cash_usd,
        counted: numericCounted.cash_usd,
        diff: preview.diff.cash_usd,
      },
      cardUsd: {
        expected: expectedSummary.card_usd,
        counted: numericCounted.card_usd,
        diff: preview.diff.card_usd,
      },
      bs: {
        expected: expectedBs,
        counted: countedBs,
        diff: roundMoney2(countedBs - expectedBs),
      },
      usdt: {
        expected: expectedSummary.usdt,
        counted: numericCounted.usdt,
        diff: preview.diff.usdt,
      },
    };
  }, [expectedSummary, numericCounted, preview.diff]);

  const physicalChannels = useMemo(
    () => CASH_CHANNELS.filter((c) => c.group === 'physical_cash'),
    []
  );
  const digitalChannels = useMemo(
    () => CASH_CHANNELS.filter((c) => c.group === 'digital'),
    []
  );

  function validateInputs(): boolean {
    const errors: Record<string, string> = {};

    for (const channel of CASH_CHANNELS) {
      const raw = counted[channel.key].trim();
      if (raw === '') {
        errors[channel.key] = `Indica el monto contado para ${channel.label}.`;
        continue;
      }
      const num = Number(raw);
      if (!Number.isFinite(num) || num < 0) {
        errors[channel.key] = 'Debe ser un número mayor o igual a cero.';
      }
    }

    const rateRaw = closingRate.trim();
    const rateNum = Number(rateRaw);
    if (rateRaw === '') {
      errors.closing_rate_bcv_usd = 'La tasa BCV de cierre es obligatoria.';
    } else if (!Number.isFinite(rateNum) || rateNum <= 0) {
      errors.closing_rate_bcv_usd = 'La tasa BCV de cierre debe ser mayor a cero.';
    }

    if (notes.trim().length > 500) {
      errors.notes = 'Las observaciones no pueden superar los 500 caracteres.';
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  }

  function handleOpenConfirmDialog() {
    setServerError(null);
    if (!validateInputs()) {
      notify.error('Revisa los montos del arqueo', {
        description: 'Corrige los campos señalados antes de continuar al cierre.',
      });
      return;
    }
    setConfirmOpen(true);
  }

  function handleConfirmClose() {
    if (!canClose || submittingRef.current || isPending) return;
    if (!validateInputs()) {
      setConfirmOpen(false);
      return;
    }

    submittingRef.current = true;
    setServerError(null);

    const formData = new FormData();
    formData.set('session_id', sessionId);
    for (const channel of CASH_CHANNELS) {
      formData.set(channel.key, counted[channel.key].trim());
    }
    formData.set('closing_rate_bcv_usd', closingRate.trim());
    formData.set('notes', notes.trim());

    startTransition(async () => {
      try {
        const result = await closeCashRegisterAction(null, formData);
        if (result.error) {
          setServerError(result.error);
          setConfirmOpen(false);
          notify.error('No se pudo cerrar la caja', { description: result.error });
          return;
        }
        setConfirmOpen(false);
        notify.success('Caja cerrada y arqueo registrado', {
          description: 'El resumen final quedó guardado en el historial de sesiones.',
        });
        onClosed?.();
        router.refresh();
      } catch {
        const fallback = 'Ocurrió un error inesperado al cerrar la caja. Intenta nuevamente.';
        setServerError(fallback);
        setConfirmOpen(false);
        notify.error('Error al cerrar la caja', { description: fallback });
      } finally {
        submittingRef.current = false;
      }
    });
  }

  function renderChannelRow(channel: CashChannelDescriptor) {
    const expectedVal = expectedSummary[channel.key];
    const diffVal = preview.diff[channel.key];
    const diffState = classifyDiffState(diffVal);
    const rowError = fieldErrors[channel.key];
    const isModified = roundMoney2(Number(counted[channel.key])) !== roundMoney2(expectedVal);

    return (
      <div
        key={channel.key}
        className="grid grid-cols-1 gap-3 px-4 py-3.5 sm:grid-cols-12 sm:items-center sm:px-5"
      >
        {/* Canal y moneda */}
        <div className="sm:col-span-4 min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-(--fg-primary)">{channel.label}</span>
            <Badge variant="neutral">{channel.currency}</Badge>
          </div>
          <div className="mt-1 flex items-center gap-2 text-[11px] text-(--fg-secondary) font-mono tabular-nums">
            <span>Esperado:</span>
            <span className="font-semibold text-(--fg-primary)">
              {formatChannelAmount(channel, expectedVal)}
            </span>
          </div>
        </div>

        {/* Input contado */}
        <div className="sm:col-span-4">
          <label htmlFor={`counted_${channel.key}`} className="sr-only">
            Contado real en {channel.label}
          </label>
          <div className="flex items-center gap-1.5">
            <div className="relative flex flex-1 items-center">
              {channel.prefix && (
                <span
                  className="pointer-events-none absolute left-3 font-mono text-xs font-semibold text-(--fg-muted)"
                  aria-hidden="true"
                >
                  {channel.prefix}
                </span>
              )}
              <Input
                id={`counted_${channel.key}`}
                name={channel.key}
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                required
                disabled={!canClose || isPending}
                hasError={Boolean(rowError)}
                value={counted[channel.key]}
                onChange={(event) => {
                  const val = event.target.value;
                  setCounted((prev) => ({ ...prev, [channel.key]: val }));
                  setFieldErrors((prev) => {
                    const next = { ...prev };
                    delete next[channel.key];
                    return next;
                  });
                  setServerError(null);
                }}
                className={cn(
                  'font-mono tabular-nums',
                  channel.prefix ? 'pl-7' : '',
                  channel.suffix ? 'pr-12' : ''
                )}
              />
              {channel.suffix && (
                <span
                  className="pointer-events-none absolute right-2.5 font-mono text-[11px] font-medium text-(--fg-muted)"
                  aria-hidden="true"
                >
                  {channel.suffix.trim()}
                </span>
              )}
            </div>
            {canClose && isModified && (
              <Button
                variant="ghost"
                size="icon"
                tooltip="Igualar al monto esperado"
                aria-label={`Igualar ${channel.label} al esperado`}
                disabled={isPending}
                onClick={() => {
                  setCounted((prev) => ({
                    ...prev,
                    [channel.key]: String(expectedVal),
                  }));
                  setFieldErrors((prev) => {
                    const next = { ...prev };
                    delete next[channel.key];
                    return next;
                  });
                }}
                className="h-9 w-9 shrink-0"
              >
                <RotateCcw className="size-3.5" aria-hidden="true" />
              </Button>
            )}
          </div>
          {rowError && (
            <p role="alert" className="mt-1 text-[11px] font-medium text-(--danger-fg)">
              {rowError}
            </p>
          )}
        </div>

        {/* Diferencia */}
        <div className="flex items-center justify-between gap-2 sm:col-span-4 sm:flex-col sm:items-end sm:justify-center">
          <span
            className={cn(
              'font-mono text-xs font-semibold tabular-nums',
              diffState.textToneClass
            )}
          >
            {formatSignedDiff(channel, diffVal)}
          </span>
          <DiffStatusBadge diff={diffVal} />
        </div>
      </div>
    );
  }

  const totalDiffClass =
    preview.totalDiffUsd !== null ? classifyDiffState(preview.totalDiffUsd) : null;

  const hasAnyChannelDiff = CASH_CHANNELS.some((c) => preview.diff[c.key] !== 0);

  return (
    <div className="space-y-4">
      {!canClose && disabledReason && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-(--warning-border) bg-(--warning-bg) px-4 py-3 text-xs text-(--warning-fg)"
        >
          <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{disabledReason}</span>
        </div>
      )}

      {!subscriptionActive && canClose && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-(--info-border) bg-(--info-bg) px-4 py-3 text-xs text-(--info-fg)"
        >
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>
            La suscripción del negocio está inactiva, pero el cierre de esta sesión abierta sigue
            habilitado para completar el arqueo del turno.
          </span>
        </div>
      )}

      {serverError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-(--danger-border) bg-(--danger-bg) px-4 py-3 text-xs text-(--danger-fg)"
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{serverError}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12 items-start">
        {/* Columna izquierda: conteo por grupo de canal + parámetros */}
        <div className="space-y-4 xl:col-span-8">
          {/* Efectivo físico */}
          <Card className="overflow-hidden">
            <CardHeader>
              <div className="flex items-center gap-2">
                <Banknote className="size-4 text-(--fg-secondary)" aria-hidden="true" />
                <div>
                  <CardTitle>Conteo de efectivo físico en caja</CardTitle>
                  <p className="mt-0.5 text-xs text-(--fg-secondary)">
                    Cuenta por separado dólares y bolívares en gaveta frente al saldo esperado.
                  </p>
                </div>
              </div>
              <Badge variant="neutral">USD · VES</Badge>
            </CardHeader>
            <div className="divide-y divide-(--border-subtle)">
              {physicalChannels.map(renderChannelRow)}
            </div>
          </Card>

          {/* Canales electrónicos y tarjeta */}
          <Card className="overflow-hidden">
            <CardHeader>
              <div className="flex items-center gap-2">
                <Smartphone className="size-4 text-(--fg-secondary)" aria-hidden="true" />
                <div>
                  <CardTitle>Verificación de canales electrónicos y tarjeta</CardTitle>
                  <p className="mt-0.5 text-xs text-(--fg-secondary)">
                    Contrasta el importe verificado en banco, billetera y cierre de lote del punto de venta (no representa liquidación bancaria confirmada).
                  </p>
                </div>
              </div>
              <Badge variant="neutral">5 canales</Badge>
            </CardHeader>
            <div className="divide-y divide-(--border-subtle)">
              {digitalChannels.map(renderChannelRow)}
            </div>
          </Card>

          {/* Tasa BCV de cierre y observaciones */}
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Tasa de cierre y observaciones</CardTitle>
                <p className="mt-0.5 text-xs text-(--fg-secondary)">
                  Define la tasa BCV aplicable para el equivalente en USD del cierre y anota cualquier novedad del arqueo.
                </p>
              </div>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-12">
              <div className="sm:col-span-4">
                <FormField
                  label="Tasa BCV de cierre (Bs./USD)"
                  htmlFor="closing_rate_bcv_usd"
                  required
                  error={fieldErrors.closing_rate_bcv_usd}
                  hint={
                    defaultClosingRate > 0
                      ? `Sugerida: ${formatAmount(defaultClosingRate)} Bs./USD`
                      : undefined
                  }
                >
                  <div className="relative flex items-center">
                    <Input
                      id="closing_rate_bcv_usd"
                      name="closing_rate_bcv_usd"
                      type="number"
                      inputMode="decimal"
                      step="any"
                      min="0.0001"
                      required
                      disabled={!canClose || isPending}
                      hasError={Boolean(fieldErrors.closing_rate_bcv_usd)}
                      value={closingRate}
                      onChange={(event) => {
                        setClosingRate(event.target.value);
                        setFieldErrors((prev) => {
                          const next = { ...prev };
                          delete next.closing_rate_bcv_usd;
                          return next;
                        });
                        setServerError(null);
                      }}
                      className="pr-16 font-mono tabular-nums"
                    />
                    <span
                      className="pointer-events-none absolute right-2.5 font-mono text-[11px] font-medium text-(--fg-muted)"
                      aria-hidden="true"
                    >
                      Bs./USD
                    </span>
                  </div>
                </FormField>
              </div>

              <div className="sm:col-span-8">
                <FormField
                  label="Observaciones del cierre (opcional)"
                  htmlFor="close_notes"
                  error={fieldErrors.notes}
                  hint={`${notes.length} / 500 caracteres${hasAnyChannelDiff ? ' · Recomendado justificar diferencias.' : ''}`}
                >
                  <Textarea
                    id="close_notes"
                    name="notes"
                    maxLength={500}
                    rows={2}
                    disabled={!canClose || isPending}
                    hasError={Boolean(fieldErrors.notes)}
                    placeholder="Ej. Sobrante/faltante justificado, cambio pendiente o incidencias del turno"
                    value={notes}
                    onChange={(event) => {
                      setNotes(event.target.value);
                      setFieldErrors((prev) => {
                        const next = { ...prev };
                        delete next.notes;
                        return next;
                      });
                    }}
                    className="min-h-17"
                  />
                </FormField>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Columna derecha: Resumen financiero en tiempo real + CTA */}
        <div className="xl:col-span-4 xl:sticky xl:top-20">
          <Card className="overflow-hidden">
            <CardHeader>
              <div>
                <CardTitle>Resultado del arqueo</CardTitle>
                <p className="mt-0.5 text-xs text-(--fg-secondary)">
                  Comparación en tiempo real antes de confirmar.
                </p>
              </div>
              {preview.totalDiffUsd !== null && <DiffStatusBadge diff={preview.totalDiffUsd} />}
            </CardHeader>

            <div className="divide-y divide-(--border-subtle)">
              {/* Comparación estrictamente separada por moneda */}
              <div className="px-5 py-3.5 space-y-2.5">
                <div className="text-[11px] font-semibold text-(--fg-secondary)">
                  Resumen por moneda (sin mezclar)
                </div>

                <div className="space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-(--fg-secondary)">Efectivo físico USD</span>
                    <div className="text-right font-mono tabular-nums">
                      <span className="font-semibold text-(--fg-primary)">
                        ${formatAmount(currencyRollup.cashUsd.counted)}
                      </span>
                      <span className="ml-1.5 text-[11px] text-(--fg-muted)">
                        / ${formatAmount(currencyRollup.cashUsd.expected)}
                      </span>
                    </div>
                  </div>
                  {(currencyRollup.cardUsd.expected > 0 || currencyRollup.cardUsd.counted > 0) && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-(--fg-secondary)">Tarjeta USD</span>
                      <div className="text-right font-mono tabular-nums">
                        <span className="font-semibold text-(--fg-primary)">
                          ${formatAmount(currencyRollup.cardUsd.counted)}
                        </span>
                        <span className="ml-1.5 text-[11px] text-(--fg-muted)">
                          / ${formatAmount(currencyRollup.cardUsd.expected)}
                        </span>
                      </div>
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-(--fg-secondary)">Total Bs. (efectivo + electrónicos)</span>
                    <div className="text-right font-mono tabular-nums">
                      <span className="font-semibold text-(--fg-primary)">
                        {formatAmount(currencyRollup.bs.counted)} Bs.
                      </span>
                      <span className="ml-1.5 text-[11px] text-(--fg-muted)">
                        / {formatAmount(currencyRollup.bs.expected)} Bs.
                      </span>
                    </div>
                  </div>
                  {(currencyRollup.usdt.expected > 0 || currencyRollup.usdt.counted > 0) && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-(--fg-secondary)">USDT</span>
                      <div className="text-right font-mono tabular-nums">
                        <span className="font-semibold text-(--fg-primary)">
                          {formatAmount(currencyRollup.usdt.counted)} USDT
                        </span>
                        <span className="ml-1.5 text-[11px] text-(--fg-muted)">
                          / {formatAmount(currencyRollup.usdt.expected)}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Referencia equivalente en USD (fórmula idéntica a close_cash_register) */}
              <div className="px-5 py-4 space-y-2.5 bg-(--bg-surface-subtle)/40">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-(--fg-secondary)">Total esperado (USD eq.)</span>
                  <span className="font-mono font-semibold tabular-nums text-(--fg-primary)">
                    ${formatAmount(totalExpectedUsd)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-(--fg-secondary)">Total contado est. (USD eq.)</span>
                  <span className="font-mono font-semibold tabular-nums text-(--fg-primary)">
                    {preview.totalCountedUsd !== null
                      ? `$${formatAmount(preview.totalCountedUsd)}`
                      : '—'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 border-t border-(--border-subtle) pt-2.5">
                  <span className="text-xs font-semibold text-(--fg-primary)">
                    Diferencia total est.
                  </span>
                  <span
                    className={cn(
                      'font-mono text-base font-bold tabular-nums',
                      totalDiffClass ? totalDiffClass.textToneClass : 'text-(--fg-muted)'
                    )}
                  >
                    {preview.totalDiffUsd !== null
                      ? formatSignedUsdDiff(preview.totalDiffUsd)
                      : '—'}
                  </span>
                </div>
                <p className="text-[11px] leading-relaxed text-(--fg-muted)">
                  Conversión referencial usando tasa de cierre{' '}
                  <span className="font-mono font-medium text-(--fg-secondary)">
                    {Number(closingRate) > 0 ? `${formatAmount(Number(closingRate))} Bs./USD` : '—'}
                  </span>
                  . PostgreSQL calcula y registra el cierre definitivo.
                </p>
              </div>

              {/* Acción */}
              <div className="p-5 space-y-2.5">
                <Button
                  variant="primary"
                  size="lg"
                  disabled={!canClose || isPending}
                  onClick={handleOpenConfirmDialog}
                  className="w-full"
                >
                  <Lock className="size-4" aria-hidden="true" />
                  Revisar y cerrar caja
                </Button>
                <p className="text-center text-[11px] text-(--fg-muted)">
                  Podrás verificar el detalle final antes de confirmar.
                </p>
              </div>
            </div>
          </Card>
        </div>
      </div>

      {/* Diálogo personalizado de confirmación final del cierre */}
      <Dialog
        open={confirmOpen}
        onOpenChange={(next) => {
          if (isPending) return;
          setConfirmOpen(next);
        }}
        title="Confirmar cierre definitivo de caja"
        description="Revisa cada canal antes de cerrar la sesión actual. Esta operación no se puede deshacer."
        closeOnEscape={!isPending}
        closeOnOverlayClick={!isPending}
        maxWidthClassName="max-w-2xl"
        footer={
          <div className="flex w-full flex-wrap items-center justify-between gap-2 pb-[env(safe-area-inset-bottom)]">
            <Button
              variant="secondary"
              disabled={isPending}
              onClick={() => setConfirmOpen(false)}
            >
              Volver a revisar
            </Button>
            <Button
              variant="primary"
              loading={isPending}
              onClick={handleConfirmClose}
            >
              <Lock className="size-3.5" aria-hidden="true" />
              {isPending ? 'Cerrando sesión...' : 'Confirmar cierre de caja'}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <div className="flex items-start gap-2.5 rounded-xl border border-(--warning-border) bg-(--warning-bg) px-3.5 py-3 text-xs text-(--warning-fg)">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <div>
              <span className="font-semibold">Cierre irreversible de turno:</span> una vez
              confirmado, esta sesión quedará en solo lectura y no podrán emitirse nuevas ventas
              hasta abrir una nueva sesión de caja.
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-(--border-subtle)">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-(--border-subtle) bg-(--bg-surface-subtle) text-[11px] font-medium text-(--fg-secondary)">
                <tr>
                  <th className="px-3.5 py-2.5">Canal</th>
                  <th className="px-3.5 py-2.5 text-right">Esperado</th>
                  <th className="px-3.5 py-2.5 text-right">Contado</th>
                  <th className="px-3.5 py-2.5 text-right">Diferencia</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-(--border-subtle)">
                {CASH_CHANNELS.map((channel) => {
                  const diffVal = preview.diff[channel.key];
                  const state = classifyDiffState(diffVal);
                  return (
                    <tr key={channel.key}>
                      <td className="px-3.5 py-2.5 font-medium text-(--fg-primary)">
                        {channel.label}
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-mono tabular-nums text-(--fg-secondary)">
                        {formatChannelAmount(channel, expectedSummary[channel.key])}
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-mono font-medium tabular-nums text-(--fg-primary)">
                        {formatChannelAmount(channel, numericCounted[channel.key])}
                      </td>
                      <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <span className={cn('font-mono font-semibold tabular-nums', state.textToneClass)}>
                            {formatSignedDiff(channel, diffVal)}
                          </span>
                          <Badge variant={state.badgeVariant}>{state.label}</Badge>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="grid grid-cols-1 gap-2.5 rounded-xl border border-(--border-subtle) bg-(--bg-surface-subtle)/60 p-3.5 text-xs sm:grid-cols-3">
            <div>
              <div className="text-[11px] text-(--fg-secondary)">Total esperado (USD eq.)</div>
              <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-(--fg-primary)">
                ${formatAmount(totalExpectedUsd)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-(--fg-secondary)">
                Contado est. (tasa {formatAmount(Number(closingRate))} Bs.)
              </div>
              <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-(--fg-primary)">
                {preview.totalCountedUsd !== null ? `$${formatAmount(preview.totalCountedUsd)}` : '—'}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-(--fg-secondary)">Diferencia est. (USD eq.)</div>
              <div
                className={cn(
                  'mt-0.5 font-mono text-sm font-bold tabular-nums',
                  totalDiffClass ? totalDiffClass.textToneClass : 'text-(--fg-muted)'
                )}
              >
                {preview.totalDiffUsd !== null ? formatSignedUsdDiff(preview.totalDiffUsd) : '—'}
              </div>
            </div>
          </div>

          {notes.trim() && (
            <div className="rounded-lg border border-(--border-subtle) bg-(--bg-surface) px-3.5 py-2.5 text-xs text-(--fg-secondary)">
              <span className="font-semibold text-(--fg-primary)">Observaciones:</span>{' '}
              {notes.trim()}
            </div>
          )}
        </div>
      </Dialog>
    </div>
  );
}
