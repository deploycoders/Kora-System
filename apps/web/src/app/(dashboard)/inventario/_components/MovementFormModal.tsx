'use client';

import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import type {
  ManualInventoryMovementType,
  ProductRow,
  SupplierRow,
} from '@kora/db';
import { getQuantityInputStep } from '@kora/domain';
import { registerInventoryMovementAction } from '@/app/actions/inventory';
import {
  Badge,
  Button,
  Dialog,
  FormField,
  Input,
  Select,
  Textarea,
  notify,
} from '@/components/ui';
import {
  MANUAL_MOVEMENT_OPTIONS,
  MOVEMENT_TYPE_META,
  computeMovementStockPreview,
  formatSignedStockQty,
  formatStockQty,
} from '../_lib/inventory-helpers';

interface MovementFormModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  products: ProductRow[];
  suppliers?: SupplierRow[];
  initialProductId?: string | null;
  initialMovementType?: ManualInventoryMovementType;
  initialQty?: string;
  lockProduct?: boolean;
}

function getMovementIcon(type: ManualInventoryMovementType) {
  switch (type) {
    case 'purchase_in':
      return ArrowDownLeft;
    case 'internal_use':
      return ArrowUpRight;
    case 'waste':
      return Trash2;
    case 'adjustment':
      return SlidersHorizontal;
  }
}

export default function MovementFormModal({
  open,
  onOpenChange,
  products,
  suppliers = [],
  initialProductId = null,
  initialMovementType = 'purchase_in',
  initialQty = '',
  lockProduct = false,
}: MovementFormModalProps) {
  const router = useRouter();
  const formId = useId();
  const submittingRef = useRef(false);

  const [productId, setProductId] = useState('');
  const [movementType, setMovementType] =
    useState<ManualInventoryMovementType>(initialMovementType);
  const [adjustmentSign, setAdjustmentSign] = useState<'+' | '-'>('+');
  const [qtyInput, setQtyInput] = useState('');
  const [unitCostUsd, setUnitCostUsd] = useState('');
  const [supplierId, setSupplierId] = useState('');
  const [notes, setNotes] = useState('');
  const [serverError, setServerError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const sortedProducts = useMemo(
    () =>
      [...products].sort((a, b) => {
        if (a.is_active !== b.is_active) return a.is_active ? -1 : 1;
        return a.name.localeCompare(b.name, 'es', { sensitivity: 'base' });
      }),
    [products]
  );

  useEffect(() => {
    if (!open) return;
    const defaultId =
      initialProductId && products.some((p) => p.id === initialProductId)
        ? initialProductId
        : sortedProducts[0]?.id ?? '';
    setProductId(defaultId);
    setMovementType(initialMovementType);
    setAdjustmentSign('+');
    setQtyInput(initialQty);
    setUnitCostUsd('');
    setSupplierId('');
    setNotes('');
    setServerError(null);
  }, [open, initialProductId, initialMovementType, initialQty, products, sortedProducts]);

  const selectedProduct = useMemo(
    () => products.find((p) => p.id === productId) ?? null,
    [products, productId]
  );

  // Para ajuste, el usuario puede elegir signo (+/-) o escribir directamente el signo negativo.
  const effectiveQtyRaw = useMemo(() => {
    const trimmed = qtyInput.trim();
    if (!trimmed) return '';
    if (movementType !== 'adjustment') return trimmed;
    if (trimmed.startsWith('-') || trimmed.startsWith('+')) return trimmed;
    return adjustmentSign === '-' ? `-${trimmed}` : trimmed;
  }, [qtyInput, movementType, adjustmentSign]);

  const preview = useMemo(() => {
    if (!selectedProduct) {
      return {
        valid: false,
        delta: null,
        resultingStock: null,
        insufficientStock: false,
        error: null,
      };
    }
    return computeMovementStockPreview(
      Number(selectedProduct.stock_qty ?? 0),
      movementType,
      effectiveQtyRaw,
      selectedProduct.quantity_decimals
    );
  }, [selectedProduct, movementType, effectiveQtyRaw]);

  const activeMeta = MOVEMENT_TYPE_META[movementType];

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submittingRef.current) return;

    setServerError(null);
    if (!selectedProduct) {
      setServerError('Debes seleccionar un producto válido.');
      return;
    }
    if (!preview.valid || preview.delta === null) {
      setServerError(preview.error ?? 'Ingresa una cantidad válida para el movimiento.');
      return;
    }

    if (unitCostUsd.trim()) {
      const parsedCost = Number(unitCostUsd);
      if (!Number.isFinite(parsedCost) || parsedCost < 0) {
        setServerError('El costo unitario debe ser un número mayor o igual a cero.');
        return;
      }
    }

    submittingRef.current = true;
    setIsSubmitting(true);

    try {
      const formData = new FormData();
      formData.set('product_id', selectedProduct.id);
      formData.set('movement_type', movementType);
      formData.set(
        'qty',
        movementType === 'adjustment' ? String(preview.delta) : String(Math.abs(preview.delta))
      );
      if (unitCostUsd.trim()) {
        formData.set('unit_cost_usd', unitCostUsd.trim());
      }
      if (movementType === 'purchase_in' && supplierId) {
        formData.set('supplier_id', supplierId);
      }
      if (notes.trim()) {
        formData.set('notes', notes.trim());
      }

      const result = await registerInventoryMovementAction(null, formData);
      if (result.error) {
        setServerError(result.error);
        notify.error(result.error);
        return;
      }

      notify.success('Movimiento registrado', {
        description: `${selectedProduct.name}: ${formatSignedStockQty(preview.delta, selectedProduct.quantity_decimals)} ${selectedProduct.unit} (nuevo stock: ${formatStockQty(preview.resultingStock, selectedProduct.quantity_decimals)} ${selectedProduct.unit}).`,
      });
      onOpenChange(false);
      router.refresh();
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!isSubmitting) onOpenChange(next);
      }}
      title="Registrar movimiento de inventario"
      description="Actualiza existencias con trazabilidad completa en el kardex. Las ventas y anulaciones se registran automáticamente."
      maxWidthClassName="max-w-xl"
      closeOnEscape={!isSubmitting}
      closeOnOverlayClick={!isSubmitting}
      footer={
        <>
          <Button
            type="button"
            variant="secondary"
            disabled={isSubmitting}
            onClick={() => onOpenChange(false)}
          >
            Cancelar
          </Button>
          <Button
            type="submit"
            form={formId}
            variant="primary"
            loading={isSubmitting}
            disabled={!selectedProduct || !preview.valid}
          >
            Registrar movimiento
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={handleSubmit} className="space-y-4" noValidate>
        {serverError && (
          <div
            role="alert"
            className="rounded-lg border border-(--danger-border) bg-(--danger-bg) px-3.5 py-2.5 text-xs font-medium text-(--danger-fg)"
          >
            {serverError}
          </div>
        )}

        <FormField label="Producto" htmlFor={`${formId}-product`} required>
          <Select
            id={`${formId}-product`}
            value={productId}
            onChange={(e) => setProductId(e.target.value)}
            disabled={lockProduct || sortedProducts.length === 0}
          >
            <option value="" disabled>
              Selecciona un producto
            </option>
            {sortedProducts.map((product) => (
              <option key={product.id} value={product.id}>
                {product.name}
                {product.sku ? ` (${product.sku})` : ''} · Stock:{' '}
                {formatStockQty(product.stock_qty, product.quantity_decimals)} {product.unit}
                {!product.is_active ? ' [Inactivo]' : ''}
              </option>
            ))}
          </Select>
        </FormField>

        <div className="space-y-1.5">
          <span className="block text-xs font-medium text-(--fg-secondary)">
            Tipo de movimiento <span className="text-(--danger-fg)">*</span>
          </span>
          <div className="grid grid-cols-2 gap-2">
            {MANUAL_MOVEMENT_OPTIONS.map((type) => {
              const meta = MOVEMENT_TYPE_META[type];
              const Icon = getMovementIcon(type);
              const isSelected = movementType === type;
              return (
                <button
                  key={type}
                  type="button"
                  onClick={() => {
                    setMovementType(type);
                    setServerError(null);
                  }}
                  aria-pressed={isSelected}
                  className={`flex items-start gap-2.5 rounded-lg border px-3 py-2.5 text-left transition-colors ${
                    isSelected
                      ? 'border-(--bg-primary) bg-(--bg-surface-active) text-(--fg-primary)'
                      : 'border-(--border-subtle) bg-(--bg-surface) text-(--fg-secondary) hover:border-(--border-strong) hover:bg-(--bg-surface-hover)'
                  }`}
                >
                  <Icon
                    className={`mt-0.5 size-4 shrink-0 ${
                      type === 'purchase_in'
                        ? 'text-(--success-fg)'
                        : type === 'waste'
                          ? 'text-(--danger-fg)'
                          : type === 'internal_use'
                            ? 'text-(--warning-fg)'
                            : 'text-(--info-fg)'
                    }`}
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-(--fg-primary)">
                      {meta.label}
                    </div>
                    <p className="mt-0.5 text-[11px] leading-snug text-(--fg-muted)">
                      {meta.direction === 'in'
                        ? 'Entrada (+)'
                        : meta.direction === 'out'
                          ? 'Salida (-)'
                          : 'Suma o resta (+/-)'}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
          <p className="text-[11px] text-(--fg-muted)">{activeMeta.description}</p>
        </div>

        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
          <FormField
            label={
              selectedProduct
                ? `Cantidad (${selectedProduct.unit})`
                : 'Cantidad'
            }
            htmlFor={`${formId}-qty`}
            required
            error={preview.error ?? undefined}
            hint={
              selectedProduct
                ? selectedProduct.quantity_decimals === 0
                  ? 'Solo cantidades enteras.'
                  : `Hasta ${selectedProduct.quantity_decimals} decimales.`
                : undefined
            }
          >
            <div className="flex items-center gap-1.5">
              {movementType === 'adjustment' && (
                <div
                  className="inline-flex shrink-0 rounded-[10px] border border-(--border-strong) bg-(--bg-surface-subtle) p-0.5"
                  role="group"
                  aria-label="Dirección del ajuste"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setAdjustmentSign('+');
                      setQtyInput((prev) => prev.replace(/^[+-]/, ''));
                    }}
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                      adjustmentSign === '+' && !qtyInput.trim().startsWith('-')
                        ? 'bg-(--bg-primary) text-(--fg-on-primary)'
                        : 'text-(--fg-secondary) hover:text-(--fg-primary)'
                    }`}
                  >
                    +
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAdjustmentSign('-');
                      setQtyInput((prev) => prev.replace(/^[+-]/, ''));
                    }}
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                      adjustmentSign === '-' || qtyInput.trim().startsWith('-')
                        ? 'bg-(--danger-solid) text-white'
                        : 'text-(--fg-secondary) hover:text-(--fg-primary)'
                    }`}
                  >
                    −
                  </button>
                </div>
              )}
              <Input
                id={`${formId}-qty`}
                name="qty"
                type="number"
                inputMode="decimal"
                step={
                  selectedProduct
                    ? getQuantityInputStep(selectedProduct.quantity_decimals)
                    : '1'
                }
                min={movementType === 'adjustment' ? undefined : '0'}
                value={qtyInput}
                onChange={(e) => {
                  setQtyInput(e.target.value);
                  setServerError(null);
                }}
                placeholder={selectedProduct?.quantity_decimals ? '0.00' : '0'}
                hasError={Boolean(preview.error)}
                className="font-mono tabular-nums"
              />
            </div>
          </FormField>

          <FormField
            label="Costo unitario USD (opcional)"
            htmlFor={`${formId}-unit-cost`}
            hint={
              selectedProduct && Number(selectedProduct.cost_usd) > 0
                ? `Costo en ficha: $${Number(selectedProduct.cost_usd).toFixed(2)}`
                : 'Opcional para trazabilidad de costo.'
            }
          >
            <Input
              id={`${formId}-unit-cost`}
              name="unit_cost_usd"
              type="number"
              inputMode="decimal"
              step="any"
              min="0"
              value={unitCostUsd}
              onChange={(e) => setUnitCostUsd(e.target.value)}
              placeholder="Ej. 4.50"
              className="font-mono tabular-nums"
            />
          </FormField>
        </div>

        {/* Vista previa de impacto en stock */}
        {selectedProduct && (
          <div
            className={`rounded-xl border px-3.5 py-3 ${
              preview.insufficientStock
                ? 'border-(--danger-border) bg-(--danger-bg)'
                : 'border-(--border-subtle) bg-(--bg-surface-subtle)'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-(--fg-secondary)">
                Vista previa de existencias
              </span>
              {preview.insufficientStock ? (
                <Badge variant="danger">
                  <AlertTriangle className="size-3" />
                  Stock insuficiente
                </Badge>
              ) : preview.delta !== null ? (
                <Badge variant={preview.delta >= 0 ? 'success' : 'warning'}>
                  {formatSignedStockQty(preview.delta, selectedProduct.quantity_decimals)}{' '}
                  {selectedProduct.unit}
                </Badge>
              ) : null}
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm font-mono tabular-nums">
              <div className="flex flex-col">
                <span className="font-sans text-[11px] text-(--fg-muted)">Actual</span>
                <span className="font-semibold text-(--fg-primary)">
                  {formatStockQty(selectedProduct.stock_qty, selectedProduct.quantity_decimals)}{' '}
                  {selectedProduct.unit}
                </span>
              </div>

              <ArrowRight className="mx-1 size-4 text-(--fg-muted)" />

              <div className="flex flex-col">
                <span className="font-sans text-[11px] text-(--fg-muted)">
                  Resultante esperado
                </span>
                <span
                  className={`font-semibold ${
                    preview.insufficientStock
                      ? 'text-(--danger-fg)'
                      : preview.resultingStock !== null
                        ? 'text-(--fg-primary)'
                        : 'text-(--fg-muted)'
                  }`}
                >
                  {preview.resultingStock !== null
                    ? `${formatStockQty(preview.resultingStock, selectedProduct.quantity_decimals)} ${selectedProduct.unit}`
                    : '—'}
                </span>
              </div>
            </div>
          </div>
        )}

        {movementType === 'purchase_in' && suppliers.length > 0 && (
          <FormField
            label="Proveedor (opcional)"
            htmlFor={`${formId}-supplier`}
            hint="Asocia esta entrada a un proveedor registrado."
          >
            <Select
              id={`${formId}-supplier`}
              value={supplierId}
              onChange={(e) => setSupplierId(e.target.value)}
            >
              <option value="">Sin proveedor asociado</option>
              {suppliers.map((sup) => (
                <option key={sup.id} value={sup.id}>
                  {sup.name}
                  {sup.rif_or_id ? ` · ${sup.rif_or_id}` : ''}
                </option>
              ))}
            </Select>
          </FormField>
        )}

        <FormField
          label="Motivo o referencia"
          htmlFor={`${formId}-notes`}
          hint="Recomendado para auditoría interna (ej. factura de compra, conteo físico, merma)."
        >
          <Textarea
            id={`${formId}-notes`}
            name="notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Describe brevemente el motivo del movimiento..."
            maxLength={300}
            className="min-h-[68px]"
          />
        </FormField>
      </form>
    </Dialog>
  );
}
