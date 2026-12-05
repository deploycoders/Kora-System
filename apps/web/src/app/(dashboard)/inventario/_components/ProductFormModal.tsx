'use client';

import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Info, Package } from 'lucide-react';
import type { ProductCategoryRow, ProductRow } from '@kora/db';
import {
  DEFAULT_PRODUCT_UNIT,
  PRODUCT_UNIT_MAX_LENGTH,
  SUGGESTED_PRODUCT_UNIT_GROUPS,
  areProductUnitsEqual,
  canStockFitDecimals,
  getQuantityInputStep,
  validateProductUnit,
  validateQuantityDecimals,
  validateQuantityPrecision,
  type SuggestedProductUnit,
} from '@kora/domain';
import { createProductAction, updateProductAction } from '@/app/actions/inventory';
import {
  Badge,
  Button,
  Dialog,
  FormField,
  Input,
  Select,
  notify,
} from '@/components/ui';
import {
  computeMarginPct,
  formatStockQty,
} from '../_lib/inventory-helpers';

interface ProductFormModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  categories: ProductCategoryRow[];
  product?: ProductRow | null;
}

interface ProductFieldErrors {
  name?: string;
  unit?: string;
  cost_usd?: string;
  price_usd?: string;
  min_stock_alert?: string;
  quantity_decimals?: string;
}

export default function ProductFormModal({
  open,
  onOpenChange,
  categories,
  product = null,
}: ProductFormModalProps) {
  const router = useRouter();
  const formId = useId();
  const submittingRef = useRef(false);
  const isEdit = Boolean(product);

  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [unit, setUnit] = useState<string>(DEFAULT_PRODUCT_UNIT);
  const [costUsd, setCostUsd] = useState('0');
  const [priceUsd, setPriceUsd] = useState('0');
  const [minStockAlert, setMinStockAlert] = useState('0');
  const [quantityDecimals, setQuantityDecimals] = useState('0');
  const [hasManuallyEditedDecimals, setHasManuallyEditedDecimals] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<ProductFieldErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (product) {
      setName(product.name);
      setSku(product.sku ?? '');
      setCategoryId(product.category_id ?? '');
      setUnit(product.unit || DEFAULT_PRODUCT_UNIT);
      setCostUsd(String(product.cost_usd ?? 0));
      setPriceUsd(String(product.price_usd ?? 0));
      setMinStockAlert(String(product.min_stock_alert ?? 0));
      setQuantityDecimals(String(product.quantity_decimals ?? 0));
      setHasManuallyEditedDecimals(true);
    } else {
      setName('');
      setSku('');
      setCategoryId('');
      setUnit(DEFAULT_PRODUCT_UNIT);
      setCostUsd('0');
      setPriceUsd('0');
      setMinStockAlert('0');
      setQuantityDecimals('0');
      setHasManuallyEditedDecimals(false);
    }
    setFieldErrors({});
    setServerError(null);
  }, [open, product]);

  const parsedCost = Number(costUsd);
  const parsedPrice = Number(priceUsd);
  const marginPct =
    Number.isFinite(parsedCost) && Number.isFinite(parsedPrice)
      ? computeMarginPct(parsedCost, parsedPrice)
      : null;

  const validate = (): ProductFieldErrors => {
    const errors: ProductFieldErrors = {};
    if (!name.trim()) {
      errors.name = 'El nombre del producto es obligatorio.';
    }
    const unitValidation = validateProductUnit(unit);
    if (!unitValidation.ok) {
      errors.unit = unitValidation.error;
    }
    const cost = Number(costUsd);
    if (!Number.isFinite(cost) || cost < 0) {
      errors.cost_usd = 'Ingresa un costo mayor o igual a 0.';
    }
    const price = Number(priceUsd);
    if (!Number.isFinite(price) || price < 0) {
      errors.price_usd = 'Ingresa un precio mayor o igual a 0.';
    }
    const decValidation = validateQuantityDecimals(quantityDecimals);
    const resolvedDecimals = decValidation.ok ? decValidation.decimals : 0;
    if (!decValidation.ok) {
      errors.quantity_decimals = decValidation.error;
    } else if (product && !canStockFitDecimals(Number(product.stock_qty ?? 0), resolvedDecimals)) {
      errors.quantity_decimals = `No puedes reducir a ${resolvedDecimals} ${resolvedDecimals === 1 ? 'decimal' : 'decimales'} porque el stock actual (${formatStockQty(product.stock_qty, product.quantity_decimals)} ${product.unit}) contiene más decimales.`;
    }

    const minAlertValidation = validateQuantityPrecision(
      minStockAlert,
      resolvedDecimals,
      { allowZero: true, label: 'El stock mínimo' }
    );
    if (!minAlertValidation.ok) {
      errors.min_stock_alert = minAlertValidation.error;
    }
    return errors;
  };

  const handleSelectSuggestedUnit = (suggested: SuggestedProductUnit) => {
    setUnit(suggested.code);
    if (fieldErrors.unit) {
      setFieldErrors((prev) => ({ ...prev, unit: undefined }));
    }
    if (!hasManuallyEditedDecimals) {
      setQuantityDecimals(String(suggested.suggestedDecimals));
      if (fieldErrors.quantity_decimals || fieldErrors.min_stock_alert) {
        setFieldErrors((prev) => ({
          ...prev,
          quantity_decimals: undefined,
          min_stock_alert: undefined,
        }));
      }
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submittingRef.current) return;

    const errors = validate();
    setFieldErrors(errors);
    setServerError(null);
    if (Object.keys(errors).length > 0) return;

    submittingRef.current = true;
    setIsSubmitting(true);

    try {
      const formData = new FormData();
      if (product) {
        formData.set('product_id', product.id);
      }
      formData.set('name', name.trim());
      formData.set('sku', sku.trim());
      formData.set('category_id', categoryId);
      formData.set('unit', unit.trim());
      formData.set('cost_usd', costUsd.trim() || '0');
      formData.set('price_usd', priceUsd.trim() || '0');
      formData.set('min_stock_alert', minStockAlert.trim() || '0');
      formData.set('quantity_decimals', quantityDecimals.trim() || '0');

      const result = product
        ? await updateProductAction(null, formData)
        : await createProductAction(null, formData);

      if (result.error) {
        setServerError(result.error);
        notify.error(result.error);
        return;
      }

      notify.success(
        product ? 'Producto actualizado' : 'Producto registrado',
        {
          description: product
            ? `${name.trim()} se actualizó correctamente.`
            : `${name.trim()} se agregó al catálogo con stock inicial en 0.`,
        }
      );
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
      title={isEdit ? 'Editar producto' : 'Nuevo producto'}
      description={
        isEdit
          ? 'Actualiza los datos del catálogo. El stock solo cambia mediante movimientos de inventario.'
          : 'Registra un artículo en el catálogo del negocio.'
      }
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
          >
            {isEdit ? 'Guardar cambios' : 'Crear producto'}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={handleSubmit} className="space-y-5" noValidate>
        {serverError && (
          <div
            role="alert"
            className="rounded-lg border border-(--danger-border) bg-(--danger-bg) px-3.5 py-2.5 text-xs font-medium text-(--danger-fg)"
          >
            {serverError}
          </div>
        )}

        <div className="flex items-start gap-2.5 rounded-lg border border-(--border-subtle) bg-(--bg-surface-subtle) px-3.5 py-2.5 text-xs text-(--fg-secondary)">
          {isEdit && product ? (
            <>
              <Package className="mt-0.5 size-4 shrink-0 text-(--fg-muted)" />
              <div className="min-w-0">
                Stock actual:{' '}
                <span className="font-mono font-semibold tabular-nums text-(--fg-primary)">
                  {formatStockQty(product.stock_qty, product.quantity_decimals)} {product.unit}
                </span>
                . Para modificar existencias, registra un movimiento de inventario.
              </div>
            </>
          ) : (
            <>
              <Info className="mt-0.5 size-4 shrink-0 text-(--fg-muted)" />
              <div className="min-w-0">
                Todo producto nuevo inicia con existencias en{' '}
                <span className="font-mono font-semibold text-(--fg-primary)">0</span>. Después de crearlo podrás cargar su saldo inicial desde{' '}
                <span className="font-medium text-(--fg-primary)">Registrar movimiento</span>.
              </div>
            </>
          )}
        </div>

        {/* Sección 1: Identificación y categoría */}
        <section className="space-y-3">
          <h3 className="text-xs font-semibold text-(--fg-primary)">
            Identificación y categoría
          </h3>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <FormField
              label="Nombre del producto"
              htmlFor={`${formId}-name`}
              required
              error={fieldErrors.name}
              className="sm:col-span-2"
            >
              <Input
                id={`${formId}-name`}
                name="name"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (fieldErrors.name) setFieldErrors((prev) => ({ ...prev, name: undefined }));
                }}
                placeholder="Ej. Audífonos inalámbricos Pro"
                hasError={Boolean(fieldErrors.name)}
                maxLength={140}
                autoFocus
              />
            </FormField>

            <FormField
              label="SKU / Código"
              htmlFor={`${formId}-sku`}
              hint="Opcional. Único por negocio."
            >
              <Input
                id={`${formId}-sku`}
                name="sku"
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                placeholder="Ej. AUD-PRO-01"
                className="font-mono"
                maxLength={60}
              />
            </FormField>

            <FormField label="Categoría" htmlFor={`${formId}-category`}>
              <Select
                id={`${formId}-category`}
                name="category_id"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
              >
                <option value="">Sin categoría</option>
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </Select>
            </FormField>
          </div>
        </section>

        {/* Sección 2: Precios y costos */}
        <section className="space-y-3 border-t border-(--border-subtle) pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-(--fg-primary)">Precios y costos</h3>
            {marginPct !== null && (
              <Badge variant={marginPct >= 0 ? 'success' : 'danger'}>
                Margen estimado: {marginPct >= 0 ? '+' : ''}
                {marginPct}%
              </Badge>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <FormField
              label="Costo unitario (USD)"
              htmlFor={`${formId}-cost`}
              required
              error={fieldErrors.cost_usd}
              hint="Base para valorar el inventario."
            >
              <Input
                id={`${formId}-cost`}
                name="cost_usd"
                type="number"
                inputMode="decimal"
                step="any"
                min="0"
                value={costUsd}
                onChange={(e) => {
                  setCostUsd(e.target.value);
                  if (fieldErrors.cost_usd) {
                    setFieldErrors((prev) => ({ ...prev, cost_usd: undefined }));
                  }
                }}
                hasError={Boolean(fieldErrors.cost_usd)}
                className="font-mono tabular-nums"
              />
            </FormField>

            <FormField
              label="Precio de venta (USD)"
              htmlFor={`${formId}-price`}
              required
              error={fieldErrors.price_usd}
              hint="Precio usado al vender en el POS."
            >
              <Input
                id={`${formId}-price`}
                name="price_usd"
                type="number"
                inputMode="decimal"
                step="any"
                min="0"
                value={priceUsd}
                onChange={(e) => {
                  setPriceUsd(e.target.value);
                  if (fieldErrors.price_usd) {
                    setFieldErrors((prev) => ({ ...prev, price_usd: undefined }));
                  }
                }}
                hasError={Boolean(fieldErrors.price_usd)}
                className="font-mono tabular-nums"
              />
            </FormField>
          </div>
        </section>

        {/* Sección 3: Control de stock y unidad */}
        <section className="space-y-3 border-t border-(--border-subtle) pt-4">
          <h3 className="text-xs font-semibold text-(--fg-primary)">
            Control de stock y unidad
          </h3>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
            <FormField
              label="Unidad de medida"
              htmlFor={`${formId}-unit`}
              required
              error={fieldErrors.unit}
              hint="Puedes escribir una unidad personalizada."
            >
              <Input
                id={`${formId}-unit`}
                name="unit"
                value={unit}
                onChange={(e) => {
                  setUnit(e.target.value);
                  if (fieldErrors.unit) setFieldErrors((prev) => ({ ...prev, unit: undefined }));
                }}
                placeholder="UND, CAJA, KG..."
                hasError={Boolean(fieldErrors.unit)}
                maxLength={PRODUCT_UNIT_MAX_LENGTH}
              />
            </FormField>

            <FormField
              label="Decimales (0-4)"
              htmlFor={`${formId}-decimals`}
              error={fieldErrors.quantity_decimals}
              hint="0 para conteo entero; 1–4 para cantidades fraccionables."
            >
              <Select
                id={`${formId}-decimals`}
                name="quantity_decimals"
                value={quantityDecimals}
                onChange={(e) => {
                  setQuantityDecimals(e.target.value);
                  setHasManuallyEditedDecimals(true);
                  if (fieldErrors.quantity_decimals || fieldErrors.min_stock_alert) {
                    setFieldErrors((prev) => ({
                      ...prev,
                      quantity_decimals: undefined,
                      min_stock_alert: undefined,
                    }));
                  }
                }}
                hasError={Boolean(fieldErrors.quantity_decimals)}
              >
                <option value="0">0 (enteros)</option>
                <option value="1">1 decimal</option>
                <option value="2">2 decimales</option>
                <option value="3">3 decimales</option>
                <option value="4">4 decimales</option>
              </Select>
            </FormField>

            <FormField
              label="Stock mínimo alerta"
              htmlFor={`${formId}-min-stock`}
              error={fieldErrors.min_stock_alert}
              hint="0 desactiva alerta mínima."
            >
              <Input
                id={`${formId}-min-stock`}
                name="min_stock_alert"
                type="number"
                inputMode="decimal"
                step={getQuantityInputStep(Number(quantityDecimals))}
                min="0"
                value={minStockAlert}
                onChange={(e) => {
                  setMinStockAlert(e.target.value);
                  if (fieldErrors.min_stock_alert) {
                    setFieldErrors((prev) => ({ ...prev, min_stock_alert: undefined }));
                  }
                }}
                hasError={Boolean(fieldErrors.min_stock_alert)}
                className="font-mono tabular-nums"
              />
            </FormField>
          </div>

          <div className="space-y-2 rounded-xl border border-(--border-subtle) bg-(--bg-surface-subtle)/60 p-3">
            <div className="flex flex-wrap items-center justify-between gap-1">
              <span className="text-[11px] font-medium text-(--fg-secondary)">
                Unidades sugeridas
              </span>
              <span className="text-[11px] text-(--fg-muted)">
                Opcional · escribe cualquier unidad en el campo superior
              </span>
            </div>
            <div className="space-y-1.5">
              {SUGGESTED_PRODUCT_UNIT_GROUPS.map((group) => (
                <div key={group.key} className="flex flex-wrap items-center gap-1.5">
                  <span className="w-16 shrink-0 text-[11px] text-(--fg-muted)">
                    {group.label}:
                  </span>
                  {group.units.map((preset) => {
                    const selected = areProductUnitsEqual(unit, preset.code);
                    return (
                      <button
                        key={preset.code}
                        type="button"
                        title={`${preset.label} (${preset.suggestedDecimals === 0 ? 'enteros' : `sugiere ${preset.suggestedDecimals} dec.`})`}
                        onClick={() => handleSelectSuggestedUnit(preset)}
                        className={`rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                          selected
                            ? 'border-(--border-strong) bg-(--bg-primary) text-(--fg-on-primary)'
                            : 'border-(--border-subtle) bg-(--bg-surface) text-(--fg-secondary) hover:border-(--border-strong) hover:text-(--fg-primary)'
                        }`}
                      >
                        {preset.code}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </section>
      </form>
    </Dialog>
  );
}
