'use client';

import {
  startTransition,
  useActionState,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import {
  AlertTriangle,
  Banknote,
  CheckCircle2,
  Minus,
  Package,
  Plus,
  ShoppingBag,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { createDeliveryNoteAction, type SalesActionState } from '@/app/actions/sales';
import type { CreatedCustomerSummary } from '@/app/actions/customers';
import {
  SQL_PAYMENT_METHOD_CURRENCY,
  type CustomerRow,
  type ProductCategoryRow,
  type ProductRow,
  type SqlPaymentCurrency,
  type SqlPaymentMethod,
} from '@kora/db';
import { convertToUsd, reconcileCanonicalPayments, roundMoney } from '@kora/domain';
import {
  Badge,
  Button,
  Card,
  Dialog,
  EmptyState,
  Input,
  SearchBox,
  Select,
  cn,
  notify,
  type SearchSuggestion,
} from '@/components/ui';
import {
  PAYMENT_METHOD_OPTIONS,
  computeRemainingForPaymentMethod,
  filterPosCatalogProducts,
  formatBs,
  formatPaymentMethodLabel,
  formatProductQuantity,
  formatUsd,
  getProductQuantityInputStep,
  stepProductQuantityByPrecision,
  validatePosItemQuantity,
} from '../_lib/sales-helpers';
import type { CustomerLookupCandidate } from '../_lib/customer-lookup';
import PosCustomerPicker from './PosCustomerPicker';

type CartItemDraft = {
  id: number;
  productId: string;
  qty: string;
  unitPriceUsd: string;
};

type PaymentDraft = {
  id: number;
  method: SqlPaymentMethod;
  currency: SqlPaymentCurrency;
  amount: string;
  reference: string;
};

function createPaymentDraft(id: number, method: SqlPaymentMethod): PaymentDraft {
  const currency = SQL_PAYMENT_METHOD_CURRENCY[method];
  return {
    id,
    method,
    currency,
    amount: '',
    reference: '',
  };
}

function formatExchangeRate(rate: number): string {
  return rate.toLocaleString('es-VE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 6,
  });
}

export default function DeliveryNoteForm({
  products,
  categories = [],
  customers,
  customersEnabled = true,
  defaultIva,
  defaultBcvRate,
  defaultBcvRateSource,
  defaultBcvRateDate,
  canOverrideRate = false,
  hasOpenCash = true,
  onSuccessComplete,
}: {
  products: ProductRow[];
  categories?: ProductCategoryRow[];
  customers: CustomerRow[];
  customersEnabled?: boolean;
  defaultIva: number;
  defaultBcvRate?: number;
  defaultBcvRateSource?: string;
  defaultBcvRateDate?: string;
  canOverrideRate?: boolean;
  hasOpenCash?: boolean;
  onSuccessComplete?: () => void;
}) {
  const [state, formAction, isPending] = useActionState<SalesActionState, FormData>(
    async (_prevState, formData) => createDeliveryNoteAction(_prevState, formData),
    {}
  );

  const nextIdRef = useRef(10);
  const submittingRef = useRef(false);
  const [submissionSeq, setSubmissionSeq] = useState(0);

  // Estado del catálogo POS
  const [catalogQuery, setCatalogQuery] = useState('');
  const [debouncedCatalogQuery, setDebouncedCatalogQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');

  // Estado controlado del formulario (preservado íntegramente en error — DEF-QA-04)
  const [customerId, setCustomerId] = useState('');
  const [notes, setNotes] = useState('');
  const [ivaRate, setIvaRate] = useState(String(defaultIva));
  const [cartItems, setCartItems] = useState<CartItemDraft[]>([]);
  const [rateOverrideEnabled, setRateOverrideEnabled] = useState(false);
  const [operationRateOverride, setOperationRateOverride] = useState(
    defaultBcvRate && Number.isFinite(defaultBcvRate) && defaultBcvRate > 0
      ? String(defaultBcvRate)
      : ''
  );
  const [payments, setPayments] = useState<PaymentDraft[]>(() => [
    createPaymentDraft(1, 'cash_usd'),
  ]);

  // Overlays UI
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [editingPriceId, setEditingPriceId] = useState<number | null>(null);

  const parsedOverrideRate = Number(operationRateOverride);
  const activeBcvRate = rateOverrideEnabled
    ? Number.isFinite(parsedOverrideRate) && parsedOverrideRate > 0
      ? parsedOverrideRate
      : undefined
    : typeof defaultBcvRate === 'number' && Number.isFinite(defaultBcvRate) && defaultBcvRate > 0
      ? defaultBcvRate
      : undefined;

  useEffect(() => {
    if (rateOverrideEnabled) return;
    setOperationRateOverride(
      defaultBcvRate && Number.isFinite(defaultBcvRate) && defaultBcvRate > 0
        ? String(defaultBcvRate)
        : ''
    );
  }, [defaultBcvRate, rateOverrideEnabled]);

  useEffect(() => {
    if (!isPending) {
      submittingRef.current = false;
    }
  }, [isPending]);

  // Bloqueo de scroll y Escape para Bottom Sheet móvil del carrito
  useEffect(() => {
    if (!mobileSheetOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !confirmOpen) {
        setMobileSheetOpen(false);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [mobileSheetOpen, confirmOpen]);

  // Solo reiniciar cuando la operación fue confirmada con éxito por el servidor (DEF-QA-04)
  useEffect(() => {
    if (submissionSeq === 0) return;
    if (state?.success) {
      setCustomerId('');
      setNotes('');
      setIvaRate(String(defaultIva));
      setCartItems([]);
      setRateOverrideEnabled(false);
      setOperationRateOverride(
        defaultBcvRate && Number.isFinite(defaultBcvRate) && defaultBcvRate > 0
          ? String(defaultBcvRate)
          : ''
      );
      setPayments([createPaymentDraft(1, 'cash_usd')]);
      setConfirmOpen(false);
      setMobileSheetOpen(false);
      setLocalError(null);
      notify.success('Nota de entrega emitida correctamente.');
      onSuccessComplete?.();
    } else if (state?.error) {
      setConfirmOpen(false);
      notify.error(state.error);
    }
  }, [submissionSeq, state?.success, state?.error, defaultIva, defaultBcvRate, onSuccessComplete]);

  const activeProducts = useMemo(
    () => products.filter((product) => product.is_active),
    [products]
  );

  const productsById = useMemo(() => {
    const map = new Map<string, ProductRow>();
    for (const product of activeProducts) {
      map.set(product.id, product);
    }
    return map;
  }, [activeProducts]);

  const cartByProductId = useMemo(() => {
    const map = new Map<string, CartItemDraft>();
    for (const item of cartItems) {
      map.set(item.productId, item);
    }
    return map;
  }, [cartItems]);

  const filteredProducts = useMemo(
    () => filterPosCatalogProducts(activeProducts, debouncedCatalogQuery, selectedCategory),
    [activeProducts, debouncedCatalogQuery, selectedCategory]
  );

  const hasUncategorizedProducts = useMemo(
    () => activeProducts.some((product) => !product.category_id),
    [activeProducts]
  );

  const searchSuggestions = useMemo<SearchSuggestion<ProductRow>[]>(
    () =>
      activeProducts.map((product) => ({
        id: product.id,
        label: product.name,
        secondary: [
          product.sku ? `SKU: ${product.sku}` : null,
          `Stock: ${formatProductQuantity(Number(product.stock_qty), product.quantity_decimals)} ${product.unit}`,
        ]
          .filter(Boolean)
          .join(' · '),
        meta: formatUsd(Number(product.price_usd)),
        item: product,
      })),
    [activeProducts]
  );

  const [createdCustomers, setCreatedCustomers] = useState<CustomerLookupCandidate[]>([]);

  const activeCustomers = useMemo(() => {
    const byId = new Map<string, CustomerLookupCandidate>();
    for (const customer of customers) {
      if (customer.is_active) byId.set(customer.id, customer);
    }
    for (const created of createdCustomers) {
      if (created.is_active) byId.set(created.id, created);
    }
    return [...byId.values()];
  }, [customers, createdCustomers]);

  const handleCustomerCreated = useCallback((created: CreatedCustomerSummary) => {
    setCreatedCustomers((prev) => {
      if (prev.some((c) => c.id === created.id)) return prev;
      return [created, ...prev];
    });
  }, []);

  const selectedCustomer = useMemo(
    () => (customerId ? activeCustomers.find((c) => c.id === customerId) ?? null : null),
    [customerId, activeCustomers]
  );

  const selectedCustomerName = selectedCustomer?.name ?? 'Consumidor ocasional';

  const addProductToCart = useCallback((product: ProductRow) => {
    setLocalError(null);
    setCartItems((prev) => {
      const existing = prev.find((row) => row.productId === product.id);
      if (existing) {
        const nextQty = stepProductQuantityByPrecision(existing.qty, 1, product.quantity_decimals);
        return prev.map((row) =>
          row.productId === product.id ? { ...row, qty: nextQty } : row
        );
      }
      nextIdRef.current += 1;
      return [
        ...prev,
        {
          id: nextIdRef.current,
          productId: product.id,
          qty: '1',
          unitPriceUsd: '',
        },
      ];
    });
  }, []);

  const stepCartProduct = useCallback((product: ProductRow, direction: 1 | -1) => {
    setLocalError(null);
    setCartItems((prev) => {
      const existing = prev.find((row) => row.productId === product.id);
      if (!existing) {
        if (direction <= 0) return prev;
        nextIdRef.current += 1;
        return [
          ...prev,
          { id: nextIdRef.current, productId: product.id, qty: '1', unitPriceUsd: '' },
        ];
      }
      const nextQty = stepProductQuantityByPrecision(
        existing.qty,
        direction,
        product.quantity_decimals
      );
      if (Number(nextQty) <= 0) {
        return prev.filter((row) => row.productId !== product.id);
      }
      return prev.map((row) =>
        row.productId === product.id ? { ...row, qty: nextQty } : row
      );
    });
  }, []);

  const removeCartItem = useCallback((id: number) => {
    setLocalError(null);
    setCartItems((prev) => prev.filter((row) => row.id !== id));
  }, []);

  const clearCart = useCallback(() => {
    setCartItems([]);
    setLocalError(null);
    notify.info('Carrito vaciado.');
  }, []);

  // Vista previa informativa coherente con las reglas de `@kora/domain`
  const preview = useMemo(() => {
    let subtotalUsd = 0;
    let totalUnits = 0;
    let hasStockWarning = false;

    const lines = cartItems.map((item) => {
      const product = productsById.get(item.productId) ?? null;
      const qty = Number(item.qty);
      const validQty = Number.isFinite(qty) && qty > 0 ? qty : 0;
      const catalogPrice = product ? Number(product.price_usd) : 0;
      const customPrice = item.unitPriceUsd.trim() !== '' ? Number(item.unitPriceUsd) : undefined;
      const unitPrice =
        customPrice !== undefined && Number.isFinite(customPrice) && customPrice >= 0
          ? customPrice
          : catalogPrice;
      const lineTotal = roundMoney(validQty * unitPrice);
      subtotalUsd = roundMoney(subtotalUsd + lineTotal);
      totalUnits += validQty;
      const exceedsStock = Boolean(product && validQty > Number(product.stock_qty));
      if (exceedsStock) hasStockWarning = true;
      const qtyError = product
        ? validatePosItemQuantity(item.qty, product.quantity_decimals, product.name)
        : null;
      return {
        item,
        product,
        validQty,
        unitPrice,
        lineTotal,
        exceedsStock,
        qtyError,
      };
    });

    const parsedIva = Number(ivaRate);
    const effectiveIva =
      Number.isFinite(parsedIva) && parsedIva >= 0 && parsedIva <= 100 ? parsedIva : 0;
    const ivaUsd = roundMoney(subtotalUsd * (effectiveIva / 100));
    const totalUsd = roundMoney(subtotalUsd + ivaUsd);

    const validPayments = [];
    for (const payment of payments) {
      const amount = Number(payment.amount);
      const currency = payment.currency;
      const rate = currency === 'BS' ? activeBcvRate ?? Number.NaN : 1;
      if (!Number.isFinite(amount) || amount <= 0 || !Number.isFinite(rate) || rate <= 0) {
        continue;
      }
      validPayments.push({
        method: payment.method,
        currency,
        amountOriginal: amount,
        exchangeRateUsed: rate,
        referenceCode: payment.reference.trim() || null,
      });
    }

    let reconciliation = null;
    if (validPayments.length > 0 && totalUsd > 0) {
      try {
        reconciliation = reconcileCanonicalPayments(totalUsd, validPayments);
      } catch {
        reconciliation = null;
      }
    }

    const paidSoFarUsd = reconciliation ? reconciliation.totalUsdPaid : 0;
    const remainingUsd = roundMoney(Math.max(0, totalUsd - paidSoFarUsd));

    return {
      lines,
      totalUnits,
      subtotalUsd,
      effectiveIva,
      ivaUsd,
      totalUsd,
      validPayments,
      reconciliation,
      remainingUsd,
      hasStockWarning,
    };
  }, [activeBcvRate, cartItems, ivaRate, payments, productsById]);

  const addPaymentRow = () => {
    nextIdRef.current += 1;
    setPayments((prev) => [
      ...prev,
      createPaymentDraft(nextIdRef.current, 'pago_movil'),
    ]);
  };

  const removePaymentRow = (id: number) => {
    setPayments((prev) => (prev.length > 1 ? prev.filter((row) => row.id !== id) : prev));
  };

  const updatePaymentMethod = (id: number, method: SqlPaymentMethod) => {
    const currency = SQL_PAYMENT_METHOD_CURRENCY[method];
    setPayments((prev) =>
      prev.map((row) =>
        row.id === id
          ? {
              ...row,
              method,
              currency,
            }
          : row
      )
    );
  };

  const updatePaymentCurrency = (id: number, currency: SqlPaymentCurrency) => {
    setPayments((prev) =>
      prev.map((row) =>
        row.id === id
          ? {
              ...row,
              currency,
            }
          : row
      )
    );
  };

  const fillRemainingIntoPayment = (paymentId: number) => {
    if (preview.totalUsd <= 0) return;
    setPayments((prev) => {
      const target = prev.find((row) => row.id === paymentId);
      if (!target) return prev;
      // Calcular cuánto ya cubren las demás líneas válidas
      const otherValid = prev
        .filter((row) => row.id !== paymentId)
        .map((row) => {
          const amount = Number(row.amount);
          const currency = row.currency;
          const rate = currency === 'BS' ? activeBcvRate ?? Number.NaN : 1;
          if (!Number.isFinite(amount) || amount <= 0 || !Number.isFinite(rate) || rate <= 0) {
            return null;
          }
          return {
            method: row.method,
            currency,
            amountOriginal: amount,
            exchangeRateUsed: rate,
            referenceCode: null,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      let otherPaidUsd = 0;
      if (otherValid.length > 0) {
        try {
          otherPaidUsd = reconcileCanonicalPayments(preview.totalUsd, otherValid).totalUsdPaid;
        } catch {
          otherPaidUsd = 0;
        }
      }

      const neededUsd = roundMoney(Math.max(0, preview.totalUsd - otherPaidUsd));
      const filled = computeRemainingForPaymentMethod(
        neededUsd > 0 ? neededUsd : preview.totalUsd,
        target.method,
        activeBcvRate === undefined ? '' : String(activeBcvRate),
        target.currency
      );
      if (!filled) {
        notify.warning('Indica primero una tasa BCV válida para calcular el monto en Bs.');
        return prev;
      }
      return prev.map((row) => (row.id === paymentId ? { ...row, amount: filled } : row));
    });
  };

  const handleRequestReview = () => {
    setLocalError(null);
    if (rateOverrideEnabled && activeBcvRate === undefined) {
      setLocalError('Ingresa una tasa excepcional positiva y válida para esta operación.');
      return;
    }
    if (payments.some((payment) => payment.currency === 'BS') && activeBcvRate === undefined) {
      setLocalError(
        'No hay una tasa operativa válida para convertir pagos en bolívares. Actualiza las tasas o solicita un ajuste autorizado.'
      );
      return;
    }
    if (cartItems.length === 0) {
      setLocalError('Agrega al menos un producto del catálogo para emitir la nota.');
      return;
    }
    for (const item of cartItems) {
      const product = productsById.get(item.productId);
      const qtyError = product
        ? validatePosItemQuantity(item.qty, product.quantity_decimals, product.name)
        : validatePosItemQuantity(item.qty, 0);
      if (qtyError) {
        setLocalError(qtyError);
        return;
      }
    }
    if (preview.validPayments.length === 0) {
      setLocalError('Registra al menos un monto de pago válido para revisar y emitir.');
      return;
    }
    setConfirmOpen(true);
  };

  const executeServerSubmit = () => {
    if (isPending || submittingRef.current || activeProducts.length === 0) {
      return;
    }
    submittingRef.current = true;
    setLocalError(null);

    const formData = new FormData();
    formData.set('customer_id', customersEnabled ? customerId : '');
    formData.set('iva_rate', ivaRate);
    formData.set('notes', notes);
    formData.set('rate_override_enabled', rateOverrideEnabled ? 'true' : 'false');
    if (rateOverrideEnabled) {
      formData.set('operation_rate_override', operationRateOverride);
    }

    for (const item of cartItems) {
      formData.append('item_product_id', item.productId);
      formData.append('item_qty', item.qty);
      formData.append('item_unit_price_usd', item.unitPriceUsd);
    }

    for (const payment of payments) {
      formData.append('payment_method', payment.method);
      formData.append('payment_currency', payment.currency);
      formData.append('payment_amount', payment.amount);
      formData.append('payment_reference', payment.reference);
    }

    setSubmissionSeq((seq) => seq + 1);
    startTransition(() => {
      formAction(formData);
    });
  };

  const activeError = localError || state?.error || null;
  const totalBsEquivalent =
    activeBcvRate !== undefined ? roundMoney(preview.totalUsd * activeBcvRate) : null;

  // Panel reutilizable del Carrito, Cliente, Resumen y Cobro (sticky en escritorio / Bottom Sheet en móvil)
  const checkoutPanelContent = (
    <div className="flex flex-col gap-4">
      {activeError && (
        <div
          role="alert"
          className="rounded-lg border border-(--danger-border) bg-(--danger-bg) px-3.5 py-2.5 text-xs text-(--danger-fg)"
        >
          {activeError}
        </div>
      )}

      {/* 1. Identificación y registro rápido de cliente (cédula / RIF / nombre) */}
      <PosCustomerPicker
        customers={activeCustomers}
        customersEnabled={customersEnabled}
        selectedCustomerId={customerId}
        disabled={isPending}
        onSelectCustomer={setCustomerId}
        onCustomerCreated={handleCustomerCreated}
      />

      {/* 2. Carrito */}
      <div className="space-y-2 border-t border-(--border-subtle) pt-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-(--fg-primary)">Productos en orden</span>
            <Badge variant="neutral">{cartItems.length}</Badge>
          </div>
          {cartItems.length > 0 && (
            <button
              type="button"
              onClick={clearCart}
              disabled={isPending}
              className="text-[11px] font-medium text-(--danger-fg) hover:underline disabled:opacity-45"
            >
              Vaciar
            </button>
          )}
        </div>

        {preview.lines.length === 0 ? (
          <div className="rounded-lg border border-dashed border-(--border-strong) bg-(--bg-surface-subtle)/60 px-4 py-6 text-center">
            <ShoppingBag className="mx-auto size-4 text-(--fg-muted)" strokeWidth={1.75} />
            <p className="mt-2 text-xs font-medium text-(--fg-primary)">Tu carrito está vacío</p>
            <p className="mt-0.5 text-[11px] text-(--fg-muted)">
              Toca cualquier producto del catálogo o búscalo por nombre o SKU.
            </p>
          </div>
        ) : (
          <ul className="max-h-64 divide-y divide-(--border-subtle) overflow-y-auto rounded-lg border border-(--border-subtle) bg-(--bg-surface)">
            {preview.lines.map(({ item, product, unitPrice, lineTotal, exceedsStock, qtyError }) => {
              if (!product) return null;
              const isEditingPrice = editingPriceId === item.id;
              return (
                <li key={item.id} className="px-3 py-2.5 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-semibold text-(--fg-primary)">
                        {product.name}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-(--fg-muted) tabular-nums">
                        <span className="font-mono">{formatUsd(unitPrice)} / {product.unit}</span>
                        <button
                          type="button"
                          onClick={() => setEditingPriceId(isEditingPrice ? null : item.id)}
                          className="text-(--fg-secondary) hover:text-(--fg-primary) underline underline-offset-2"
                        >
                          {isEditingPrice ? 'Listo' : 'Ajustar precio'}
                        </button>
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      <div className="font-mono text-xs font-semibold tabular-nums text-(--fg-primary)">
                        {formatUsd(lineTotal)}
                      </div>
                    </div>
                  </div>

                  {isEditingPrice && (
                    <div className="flex items-center gap-2">
                      <label className="text-[11px] text-(--fg-muted) shrink-0">Precio USD:</label>
                      <input
                        type="number"
                        inputMode="decimal"
                        step="any"
                        min="0"
                        value={item.unitPriceUsd}
                        placeholder={Number(product.price_usd).toFixed(2)}
                        onChange={(event) =>
                          setCartItems((prev) =>
                            prev.map((row) =>
                              row.id === item.id
                                ? { ...row, unitPriceUsd: event.target.value }
                                : row
                            )
                          )
                        }
                        className="h-8 w-28 rounded-md border border-(--border-strong) bg-(--bg-surface) px-2 font-mono text-xs tabular-nums text-(--fg-primary) focus:border-(--focus-ring) focus:outline-none"
                      />
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2">
                    <div className="inline-flex items-center rounded-lg border border-(--border-strong) bg-(--bg-surface-subtle)">
                      <button
                        type="button"
                        aria-label={`Disminuir cantidad de ${product.name}`}
                        onClick={() => stepCartProduct(product, -1)}
                        disabled={isPending}
                        className="kora-pressable inline-flex size-8 items-center justify-center rounded-l-lg text-(--fg-secondary) hover:bg-(--bg-surface) hover:text-(--fg-primary)"
                      >
                        <Minus className="size-3.5" />
                      </button>
                      <input
                        type="number"
                        inputMode="decimal"
                        step={getProductQuantityInputStep(product.quantity_decimals)}
                        min="0"
                        aria-label={`Cantidad de ${product.name}`}
                        aria-invalid={Boolean(qtyError) || undefined}
                        value={item.qty}
                        onChange={(event) => {
                          setLocalError(null);
                          setCartItems((prev) =>
                            prev.map((row) =>
                              row.id === item.id ? { ...row, qty: event.target.value } : row
                            )
                          );
                        }}
                        className={cn(
                          'h-8 w-16 border-x bg-(--bg-surface) px-1 text-center font-mono text-xs font-semibold tabular-nums text-(--fg-primary) focus:outline-none',
                          qtyError ? 'border-(--danger-border) text-(--danger-fg)' : 'border-(--border-subtle)'
                        )}
                      />
                      <button
                        type="button"
                        aria-label={`Aumentar cantidad de ${product.name}`}
                        onClick={() => stepCartProduct(product, 1)}
                        disabled={isPending}
                        className="kora-pressable inline-flex size-8 items-center justify-center rounded-r-lg text-(--fg-secondary) hover:bg-(--bg-surface) hover:text-(--fg-primary)"
                      >
                        <Plus className="size-3.5" />
                      </button>
                    </div>

                    <div className="flex items-center gap-2">
                      {exceedsStock && (
                        <Badge variant="warning">
                          Stock: {formatProductQuantity(Number(product.stock_qty), product.quantity_decimals)} {product.unit}
                        </Badge>
                      )}
                      <button
                        type="button"
                        aria-label={`Quitar ${product.name}`}
                        onClick={() => removeCartItem(item.id)}
                        disabled={isPending}
                        className="kora-pressable inline-flex size-8 items-center justify-center rounded-lg text-(--fg-muted) hover:bg-(--danger-bg) hover:text-(--danger-fg)"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  </div>
                  {qtyError && (
                    <p className="text-[11px] text-(--danger-fg)">{qtyError}</p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* 3. Totales, IVA y Tasa BCV */}
      <div className="rounded-xl border border-(--border-subtle) bg-(--bg-surface-subtle)/70 p-3.5 space-y-2.5 text-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="text-(--fg-secondary)">Subtotal</span>
          <span className="font-mono font-medium tabular-nums text-(--fg-primary)">
            {formatUsd(preview.subtotalUsd)}
          </span>
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <label htmlFor="pos_iva_rate" className="text-(--fg-secondary)">
              IVA (%)
            </label>
            <input
              id="pos_iva_rate"
              name="iva_rate"
              type="number"
              inputMode="decimal"
              step="any"
              min="0"
              max="100"
              value={ivaRate}
              onChange={(event) => setIvaRate(event.target.value)}
              disabled={isPending}
              className="h-7 w-16 rounded-md border border-(--border-strong) bg-(--bg-surface) px-2 text-right font-mono text-xs tabular-nums text-(--fg-primary) focus:border-(--focus-ring) focus:outline-none"
            />
          </div>
          <span className="font-mono font-medium tabular-nums text-(--fg-primary)">
            {formatUsd(preview.ivaUsd)}
          </span>
        </div>

        <div className="flex items-baseline justify-between gap-2 border-t border-(--border-subtle) pt-2.5">
          <div>
            <div className="font-semibold text-(--fg-primary)">Total estimado</div>
            {activeBcvRate !== undefined ? (
              <div className="mt-1 space-y-0.5 text-[11px] text-(--fg-secondary)">
                <div className="font-mono tabular-nums">
                  Tasa aplicada: {formatExchangeRate(activeBcvRate)} Bs./USD
                </div>
                {rateOverrideEnabled ? (
                  <>
                    <div className="text-(--warning-fg)">Ajuste excepcional · solo esta operación</div>
                    {defaultBcvRateSource && (
                      <div>
                        Base automática: {defaultBcvRateSource}
                        {defaultBcvRateDate ? ` · ${defaultBcvRateDate.slice(0, 10)}` : ''}
                      </div>
                    )}
                  </>
                ) : (
                  <div>
                    {defaultBcvRateSource ?? 'Tasa operativa vigente'}
                    {defaultBcvRateDate ? ` · ${defaultBcvRateDate.slice(0, 10)}` : ''}
                  </div>
                )}
              </div>
            ) : (
              <div className="mt-1 text-[11px] text-(--warning-fg)">
                Sin una tasa operativa válida para pagos en bolívares.
              </div>
            )}
          </div>
          <div className="text-right">
            <div className="font-mono text-xl font-bold tracking-tight tabular-nums text-(--fg-primary)">
              {formatUsd(preview.totalUsd)}
            </div>
            {totalBsEquivalent !== null && (
              <div className="font-mono text-[11px] font-medium tabular-nums text-(--fg-secondary)">
                ≈ {formatBs(totalBsEquivalent)}
              </div>
            )}
          </div>
        </div>

        {canOverrideRate && !rateOverrideEnabled && (
          <button
            type="button"
            onClick={() => {
              setOperationRateOverride(
                defaultBcvRate && Number.isFinite(defaultBcvRate) && defaultBcvRate > 0
                  ? String(defaultBcvRate)
                  : ''
              );
              setRateOverrideEnabled(true);
            }}
            disabled={isPending}
            className="text-xs font-medium text-(--fg-secondary) underline decoration-(--border-strong) underline-offset-4 transition hover:text-(--fg-primary) disabled:opacity-50"
          >
            Modificar tasa para esta operación
          </button>
        )}

        {canOverrideRate && rateOverrideEnabled && (
          <div className="flex flex-col gap-2 rounded-lg border border-(--warning-border) bg-(--warning-bg) p-3 sm:flex-row sm:items-end">
            <div className="min-w-0 flex-1">
              <label
                htmlFor="operation_rate_override"
                className="mb-1 block text-[11px] font-medium text-(--warning-fg)"
              >
                Tasa excepcional (Bs./USD)
              </label>
              <input
                id="operation_rate_override"
                type="number"
                inputMode="decimal"
                step="any"
                min="0"
                value={operationRateOverride}
                onChange={(event) => setOperationRateOverride(event.target.value)}
                disabled={isPending}
                className="h-9 w-full rounded-lg border border-(--warning-border) bg-(--bg-surface) px-2.5 font-mono text-xs tabular-nums text-(--fg-primary) placeholder:text-(--fg-muted) focus:border-(--focus-ring) focus:outline-none focus:ring-2 focus:ring-(--focus-ring-soft)"
              />
              <p className="mt-1 text-[11px] leading-4 text-(--warning-fg)">
                Solo afecta conversiones y el snapshot de esta venta; no cambia la tasa del negocio.
              </p>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setRateOverrideEnabled(false)}
              disabled={isPending}
              className="shrink-0"
            >
              Cancelar ajuste
            </Button>
          </div>
        )}
      </div>

      {/* 4. Cobro (simple o mixto) */}
      <div className="space-y-2.5 border-t border-(--border-subtle) pt-3.5">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-(--fg-primary)">
            <Banknote className="size-3.5 text-(--fg-muted)" />
            Cobro (simple o mixto)
          </span>
          <Button
            variant="ghost"
            size="sm"
            onClick={addPaymentRow}
            disabled={isPending}
            className="h-7 px-2 text-[11px]"
          >
            <Plus className="size-3" />
            Agregar método
          </Button>
        </div>

        <div className="space-y-2.5">
          {payments.map((payment, idx) => {
            const methodMeta =
              PAYMENT_METHOD_OPTIONS.find((opt) => opt.value === payment.method) ??
              PAYMENT_METHOD_OPTIONS[0];
            const currency = payment.currency;
            const isBs = currency === 'BS';
            const supportsMultiCurrency = methodMeta.allowedCurrencies.length > 1;
            const parsedAmount = Number(payment.amount);
            const rowUsdEquivalent =
              isBs &&
              Number.isFinite(parsedAmount) &&
              parsedAmount > 0 &&
              activeBcvRate !== undefined
                ? convertToUsd(parsedAmount, activeBcvRate)
                : null;

            return (
              <div
                key={payment.id}
                className="rounded-lg border border-(--border-subtle) bg-(--bg-surface-subtle)/50 p-3 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 flex-1 min-w-0">
                    <Select
                      aria-label={`Método de pago ${idx + 1}`}
                      value={payment.method}
                      onChange={(event) =>
                        updatePaymentMethod(payment.id, event.target.value as SqlPaymentMethod)
                      }
                      disabled={isPending}
                      className="h-8.5 text-xs"
                    >
                      {PAYMENT_METHOD_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </Select>
                    {supportsMultiCurrency ? (
                      <div
                        role="group"
                        aria-label={`Moneda del pago ${idx + 1}`}
                        className="inline-flex shrink-0 items-center rounded-lg border border-(--border-strong) bg-(--bg-surface) p-0.5"
                      >
                        {methodMeta.allowedCurrencies.map((curr) => {
                          const active = currency === curr;
                          return (
                            <button
                              key={curr}
                              type="button"
                              aria-pressed={active}
                              disabled={isPending}
                              onClick={() => updatePaymentCurrency(payment.id, curr)}
                              className={cn(
                                'rounded-md px-2 py-1 font-mono text-[11px] font-semibold transition-colors',
                                active
                                  ? 'bg-(--bg-primary) text-(--fg-on-primary)'
                                  : 'text-(--fg-secondary) hover:text-(--fg-primary)'
                              )}
                            >
                              {curr === 'BS' ? 'Bs.' : curr}
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <Badge variant="neutral">{currency}</Badge>
                    )}
                  </div>

                  {payments.length > 1 && (
                    <button
                      type="button"
                      aria-label={`Quitar pago ${idx + 1}`}
                      onClick={() => removePaymentRow(payment.id)}
                      disabled={isPending}
                      className="kora-pressable inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-(--fg-muted) hover:bg-(--danger-bg) hover:text-(--danger-fg)"
                    >
                      <X className="size-3.5" />
                    </button>
                  )}
                </div>

                <div className={cn('grid gap-2', isBs ? 'grid-cols-2' : 'grid-cols-1')}>
                  <div>
                    <div className="mb-1 flex items-center justify-between gap-1">
                      <label className="text-[11px] font-medium text-(--fg-secondary)">
                        Monto ({currency})
                      </label>
                      {preview.totalUsd > 0 && (
                        <button
                          type="button"
                          onClick={() => fillRemainingIntoPayment(payment.id)}
                          disabled={isPending}
                          className="text-[11px] font-medium text-(--fg-primary) hover:underline"
                        >
                          Completar
                        </button>
                      )}
                    </div>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="any"
                      min="0"
                      placeholder="0.00"
                      value={payment.amount}
                      onChange={(event) =>
                        setPayments((prev) =>
                          prev.map((row) =>
                            row.id === payment.id ? { ...row, amount: event.target.value } : row
                          )
                        )
                      }
                      disabled={isPending}
                      className="h-9 w-full rounded-lg border border-(--border-strong) bg-(--bg-surface) px-2.5 font-mono text-xs font-semibold tabular-nums text-(--fg-primary) focus:border-(--focus-ring) focus:outline-none focus:ring-2 focus:ring-(--focus-ring-soft)"
                    />
                  </div>

                  {isBs && (
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-(--fg-secondary)">
                        Tasa aplicada (Bs./USD)
                      </label>
                      <div className="flex h-9 w-full items-center rounded-lg border border-(--border-subtle) bg-(--bg-surface-subtle) px-2.5 font-mono text-xs tabular-nums text-(--fg-primary)">
                        {activeBcvRate !== undefined
                          ? formatExchangeRate(activeBcvRate)
                          : 'No disponible'}
                      </div>
                    </div>
                  )}
                </div>

                {rowUsdEquivalent !== null && (
                  <div className="flex items-center justify-between text-[11px] text-(--fg-muted) font-mono tabular-nums">
                    <span>Equivalente en USD</span>
                    <span className="font-medium text-(--fg-secondary)">
                      ≈ {formatUsd(rowUsdEquivalent)}
                    </span>
                  </div>
                )}

                {methodMeta.supportsReference && (
                  <div>
                    <input
                      type="text"
                      placeholder={
                        payment.method === 'card'
                          ? 'Referencia / nro. de aprobación (opcional)'
                          : 'Referencia bancaria / comprobante (opcional)'
                      }
                      value={payment.reference}
                      onChange={(event) =>
                        setPayments((prev) =>
                          prev.map((row) =>
                            row.id === payment.id ? { ...row, reference: event.target.value } : row
                          )
                        )
                      }
                      disabled={isPending}
                      className="h-8.5 w-full rounded-lg border border-(--border-subtle) bg-(--bg-surface) px-2.5 text-xs text-(--fg-primary) placeholder:text-(--fg-muted) focus:border-(--border-strong) focus:outline-none"
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Estado en vivo de reconciliación de pagos */}
        {preview.reconciliation && (
          <div
            className={cn(
              'rounded-lg border px-3 py-2 text-xs font-mono tabular-nums',
              !preview.reconciliation.isValidCombination
                ? 'border-(--danger-border) bg-(--danger-bg) text-(--danger-fg)'
                : !preview.reconciliation.isFullyPaid
                  ? 'border-(--warning-border) bg-(--warning-bg) text-(--warning-fg)'
                  : 'border-(--success-border) bg-(--success-bg) text-(--success-fg)'
            )}
          >
            {!preview.reconciliation.isValidCombination ? (
              <span>{preview.reconciliation.errorMessage}</span>
            ) : !preview.reconciliation.isFullyPaid ? (
              <span>
                Recibido: {formatUsd(preview.reconciliation.totalUsdPaid)} · Faltan:{' '}
                <strong>{formatUsd(preview.reconciliation.remainingUsd)}</strong>
              </span>
            ) : preview.reconciliation.changeUsd > 0 ? (
              <span>
                Recibido: {formatUsd(preview.reconciliation.totalUsdPaid)} · Vuelto:{' '}
                <strong>
                  {formatUsd(preview.reconciliation.changeUsd)}
                  {preview.reconciliation.changeCurrency === 'BS'
                    ? ` (${preview.reconciliation.changeAmountOriginal.toFixed(2)} Bs.)`
                    : ''}
                </strong>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="size-3.5 shrink-0" />
                Pago exacto: {formatUsd(preview.reconciliation.totalUsdPaid)}
              </span>
            )}
          </div>
        )}
      </div>

      {/* 5. Observaciones */}
      <div className="space-y-1">
        <label htmlFor="pos_notes" className="block text-[11px] font-medium text-(--fg-secondary)">
          Observaciones (opcional)
        </label>
        <Input
          id="pos_notes"
          name="notes"
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          placeholder="Nota interna para esta operación..."
          disabled={isPending}
          className="h-8.5 text-xs"
        />
      </div>

      {/* Acción principal */}
      <Button
        variant="primary"
        size="lg"
        loading={isPending}
        disabled={isPending || activeProducts.length === 0 || cartItems.length === 0}
        onClick={handleRequestReview}
        className="w-full"
      >
        {isPending
          ? 'Emitiendo nota...'
          : preview.totalUsd > 0
            ? `Revisar y emitir · ${formatUsd(preview.totalUsd)}`
            : 'Revisar y emitir nota'}
      </Button>
    </div>
  );

  return (
    <div className="space-y-4 pb-24 xl:pb-0">
      {/* Aviso informativo si no hay caja abierta (no bloquea el armado ni altera reglas del servidor) */}
      {!hasOpenCash && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-(--warning-border) bg-(--warning-bg) px-4 py-3 text-xs text-(--warning-fg)"
        >
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="size-4 shrink-0" strokeWidth={1.9} />
            <span>
              No hay una sesión de caja abierta actualmente. El servidor exigirá abrir caja antes de
              confirmar la emisión.
            </span>
          </div>
          <Link
            href="/caja"
            className="kora-pressable inline-flex shrink-0 items-center gap-1 rounded-lg border border-(--warning-border) bg-(--bg-surface) px-2.5 py-1.5 font-medium text-(--fg-primary) hover:bg-(--bg-surface-subtle)"
          >
            <Wallet className="size-3.5" />
            Abrir caja
          </Link>
        </div>
      )}

      {/* Workspace POS de 2 zonas */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12 items-start">
        {/* ZONA PRINCIPAL: Buscador + Categorías + Catálogo clicable */}
        <div className="xl:col-span-7 2xl:col-span-8 space-y-4 min-w-0">
          <Card className="p-4 space-y-3.5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <SearchBox
                value={catalogQuery}
                onChange={setCatalogQuery}
                onDebouncedChange={setDebouncedCatalogQuery}
                debounceMs={250}
                placeholder="Buscar producto por nombre o SKU... (ej. cafe)"
                ariaLabel="Buscar producto para agregar a la venta"
                suggestions={searchSuggestions}
                onSelectSuggestion={(suggestion) => {
                  addProductToCart(suggestion.item);
                  setCatalogQuery('');
                  setDebouncedCatalogQuery('');
                }}
                emptyMessage="No se encontraron productos activos con ese término."
                className="flex-1"
              />
              <div className="flex shrink-0 items-center gap-2 text-xs text-(--fg-muted) tabular-nums">
                <span>
                  <strong className="font-mono text-(--fg-primary)">{filteredProducts.length}</strong>{' '}
                  {filteredProducts.length === 1 ? 'producto' : 'productos'}
                </span>
              </div>
            </div>

            {/* Pestañas de categorías reales */}
            {(categories.length > 0 || hasUncategorizedProducts) && (
              <div
                role="tablist"
                aria-label="Filtrar catálogo por categoría"
                className="flex items-center gap-1.5 overflow-x-auto pb-0.5"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={selectedCategory === 'all'}
                  onClick={() => setSelectedCategory('all')}
                  className={cn(
                    'kora-pressable shrink-0 rounded-lg border px-2.5 py-1.5 text-xs font-medium',
                    selectedCategory === 'all'
                      ? 'border-transparent bg-(--bg-primary) text-(--fg-on-primary)'
                      : 'border-(--border-subtle) bg-(--bg-surface) text-(--fg-secondary) hover:bg-(--bg-surface-subtle) hover:text-(--fg-primary)'
                  )}
                >
                  Todos ({activeProducts.length})
                </button>
                {categories.map((cat) => {
                  const active = selectedCategory === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setSelectedCategory(cat.id)}
                      className={cn(
                        'kora-pressable shrink-0 rounded-lg border px-2.5 py-1.5 text-xs font-medium',
                        active
                          ? 'border-transparent bg-(--bg-primary) text-(--fg-on-primary)'
                          : 'border-(--border-subtle) bg-(--bg-surface) text-(--fg-secondary) hover:bg-(--bg-surface-subtle) hover:text-(--fg-primary)'
                      )}
                    >
                      {cat.name}
                    </button>
                  );
                })}
                {hasUncategorizedProducts && categories.length > 0 && (
                  <button
                    type="button"
                    role="tab"
                    aria-selected={selectedCategory === 'uncategorized'}
                    onClick={() => setSelectedCategory('uncategorized')}
                    className={cn(
                      'kora-pressable shrink-0 rounded-lg border px-2.5 py-1.5 text-xs font-medium',
                      selectedCategory === 'uncategorized'
                        ? 'border-transparent bg-(--bg-primary) text-(--fg-on-primary)'
                        : 'border-(--border-subtle) bg-(--bg-surface) text-(--fg-secondary) hover:bg-(--bg-surface-subtle) hover:text-(--fg-primary)'
                    )}
                  >
                    Sin categoría
                  </button>
                )}
              </div>
            )}
          </Card>

          {/* Grilla de catálogo POS */}
          {activeProducts.length === 0 ? (
            <Card>
              <EmptyState
                icon={<Package className="size-4" />}
                title="No hay productos activos disponibles"
                description="Registra o activa productos en el módulo de Inventario para comenzar a vender."
                action={
                  <Link
                    href="/inventario"
                    className="kora-pressable inline-flex h-9 items-center rounded-lg bg-(--bg-primary) px-3.5 text-xs font-medium text-(--fg-on-primary)"
                  >
                    Ir a Inventario
                  </Link>
                }
              />
            </Card>
          ) : filteredProducts.length === 0 ? (
            <Card>
              <EmptyState
                icon={<Package className="size-4" />}
                title="Sin coincidencias en el catálogo"
                description="No encontramos productos activos que coincidan con tu búsqueda o categoría."
                action={
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setCatalogQuery('');
                      setDebouncedCatalogQuery('');
                      setSelectedCategory('all');
                    }}
                  >
                    Mostrar todo el catálogo
                  </Button>
                }
              />
            </Card>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
              {filteredProducts.map((product) => {
                const inCart = cartByProductId.get(product.id);
                const stockQty = Number(product.stock_qty ?? 0);
                const minStock = Number(product.min_stock_alert ?? 0);
                const isOutOfStock = stockQty <= 0;
                const isLowStock = !isOutOfStock && stockQty <= minStock;
                const priceUsd = Number(product.price_usd ?? 0);
                const priceBs =
                  activeBcvRate !== undefined ? roundMoney(priceUsd * activeBcvRate) : null;

                return (
                  <div
                    key={product.id}
                    className={cn(
                      'group flex flex-col justify-between gap-3 rounded-xl border p-3.5 transition-colors',
                      inCart
                        ? 'border-(--bg-primary) bg-(--bg-surface) ring-1 ring-(--bg-primary)/20'
                        : 'border-(--border-subtle) bg-(--bg-surface) hover:border-(--border-strong)',
                      isOutOfStock && 'opacity-75'
                    )}
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <h4 className="line-clamp-2 text-[13px] font-semibold leading-snug text-(--fg-primary)">
                          {product.name}
                        </h4>
                        <Badge
                          variant={isOutOfStock ? 'danger' : isLowStock ? 'warning' : 'neutral'}
                        >
                          {isOutOfStock
                            ? 'Agotado'
                            : `${formatProductQuantity(stockQty, product.quantity_decimals)} ${product.unit}`}
                        </Badge>
                      </div>

                      <div className="flex items-center gap-2 text-[11px] text-(--fg-muted)">
                        {product.sku ? (
                          <span className="font-mono">{product.sku}</span>
                        ) : (
                          <span>Unidad: {product.unit}</span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-end justify-between gap-2 border-t border-(--border-subtle) pt-2.5">
                      <div>
                        <div className="font-mono text-base font-bold leading-tight tabular-nums text-(--fg-primary)">
                          {formatUsd(priceUsd)}
                        </div>
                        {priceBs !== null && (
                          <div className="mt-0.5 font-mono text-[11px] tabular-nums text-(--fg-muted)">
                            {formatBs(priceBs)}
                          </div>
                        )}
                      </div>

                      {inCart ? (
                        <div className="inline-flex items-center rounded-lg border border-(--border-strong) bg-(--bg-surface-subtle)">
                          <button
                            type="button"
                            aria-label={`Restar ${product.name}`}
                            onClick={() => stepCartProduct(product, -1)}
                            className="kora-pressable inline-flex size-8 items-center justify-center rounded-l-lg text-(--fg-secondary) hover:bg-(--bg-surface) hover:text-(--fg-primary)"
                          >
                            <Minus className="size-3.5" />
                          </button>
                          <span className="min-w-7 px-1 text-center font-mono text-xs font-bold tabular-nums text-(--fg-primary)">
                            {inCart.qty}
                          </span>
                          <button
                            type="button"
                            aria-label={`Sumar ${product.name}`}
                            onClick={() => stepCartProduct(product, 1)}
                            className="kora-pressable inline-flex size-8 items-center justify-center rounded-r-lg text-(--fg-secondary) hover:bg-(--bg-surface) hover:text-(--fg-primary)"
                          >
                            <Plus className="size-3.5" />
                          </button>
                        </div>
                      ) : (
                        <Button
                          variant={isOutOfStock ? 'secondary' : 'primary'}
                          size="sm"
                          onClick={() => addProductToCart(product)}
                          disabled={isPending}
                        >
                          <Plus className="size-3.5" />
                          Agregar
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* ZONA SECUNDARIA ESCRITORIO (xl+): Carrito y cobro sticky */}
        <aside className="hidden xl:block xl:col-span-5 2xl:col-span-4 xl:sticky xl:top-20">
          <Card className="p-5">
            <div className="mb-4 flex items-center justify-between gap-2 border-b border-(--border-subtle) pb-3">
              <div>
                <h3 className="text-sm font-semibold text-(--fg-primary)">
                  Resumen y cobro
                </h3>
                <p className="text-[11px] text-(--fg-muted)">
                  Validado y persistido de forma atómica en el servidor
                </p>
              </div>
              {cartItems.length > 0 && (
                <Badge variant="info">
                  {cartItems.length} {cartItems.length === 1 ? 'ítem' : 'ítems'}
                </Badge>
              )}
            </div>
            {checkoutPanelContent}
          </Card>
        </aside>
      </div>

      {/* BARRA INFERIOR FIJA EN MÓVIL/TABLET (< xl) */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-(--border-subtle) bg-(--bg-surface)/95 px-4 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-(--shadow-floating) backdrop-blur-sm xl:hidden">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[11px] text-(--fg-muted)">
              <ShoppingBag className="size-3.5" />
              <span>
                {cartItems.length} {cartItems.length === 1 ? 'producto' : 'productos'}
              </span>
            </div>
            <div className="font-mono text-base font-bold leading-tight tabular-nums text-(--fg-primary)">
              {formatUsd(preview.totalUsd)}
              {totalBsEquivalent !== null && (
                <span className="ml-1.5 text-[11px] font-normal text-(--fg-muted)">
                  ({formatBs(totalBsEquivalent)})
                </span>
              )}
            </div>
          </div>

          <Button
            variant="primary"
            size="md"
            onClick={() => setMobileSheetOpen(true)}
            className="min-h-10 shrink-0 px-4"
          >
            <ShoppingBag className="size-4" />
            {cartItems.length > 0 ? 'Carrito y cobro' : 'Ver carrito'}
          </Button>
        </div>
      </div>

      {/* BOTTOM SHEET MÓVIL/TABLET (< xl) */}
      {mobileSheetOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-50 flex flex-col justify-end xl:hidden" role="presentation">
            <div
              className="fixed inset-0 bg-(--bg-overlay) backdrop-blur-[2px] kora-animate-fade"
              onClick={() => setMobileSheetOpen(false)}
              aria-hidden="true"
            />
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Carrito y cobro de venta"
              data-presentation="cart-bottom-sheet"
              className="relative z-10 flex max-h-[90dvh] w-full flex-col rounded-t-2xl border-t border-(--border-subtle) bg-(--bg-surface-elevated) text-(--fg-primary) shadow-(--shadow-modal) kora-animate-sheet"
            >
              <div className="flex justify-center pt-2.5 pb-1" aria-hidden="true">
                <span className="h-1 w-10 rounded-full bg-(--border-strong)" />
              </div>

              <div className="flex items-center justify-between border-b border-(--border-subtle) px-4 pb-3 pt-1">
                <div>
                  <h3 className="text-sm font-semibold text-(--fg-primary)">
                    Resumen y cobro
                  </h3>
                  <p className="text-[11px] text-(--fg-muted)">
                    {cartItems.length} {cartItems.length === 1 ? 'producto' : 'productos'} · Total{' '}
                    {formatUsd(preview.totalUsd)}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Cerrar carrito"
                  onClick={() => setMobileSheetOpen(false)}
                  className="kora-pressable inline-flex size-10 items-center justify-center rounded-lg text-(--fg-muted) hover:bg-(--bg-surface-subtle) hover:text-(--fg-primary)"
                >
                  <X className="size-5" />
                </button>
              </div>

              <div className="overflow-y-auto px-4 pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
                {checkoutPanelContent}
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* DIÁLOGO DE CONFIRMACIÓN PREVIA A LA EMISIÓN */}
      <Dialog
        open={confirmOpen}
        onOpenChange={(next) => {
          if (!isPending) setConfirmOpen(next);
        }}
        title="Confirmar emisión de nota de entrega"
        description="Revisa los importes, productos y métodos de cobro antes de registrar la operación en el servidor."
        maxWidthClassName="max-w-lg"
      >
        <form
          onSubmit={(event) => {
            event.preventDefault();
            executeServerSubmit();
          }}
          className="space-y-4 text-xs"
        >
          <div className="grid grid-cols-2 gap-3 rounded-lg border border-(--border-subtle) bg-(--bg-surface-subtle)/70 p-3">
            <div>
              <div className="text-[11px] text-(--fg-muted)">Cliente</div>
              <div className="mt-0.5 font-semibold text-(--fg-primary)">
                {selectedCustomerName}
              </div>
              {selectedCustomer?.document_id && (
                <div className="mt-0.5 font-mono text-[11px] text-(--fg-secondary)">
                  {selectedCustomer.document_id}
                </div>
              )}
            </div>
            <div className="text-right">
              <div className="text-[11px] text-(--fg-muted)">Total a emitir</div>
              <div className="mt-0.5 font-mono text-base font-bold tabular-nums text-(--fg-primary)">
                {formatUsd(preview.totalUsd)}
              </div>
              {totalBsEquivalent !== null && (
                <div className="font-mono text-[11px] tabular-nums text-(--fg-muted)">
                  ≈ {formatBs(totalBsEquivalent)}
                </div>
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold text-(--fg-secondary)">
              Productos ({preview.lines.length})
            </div>
            <ul className="max-h-36 divide-y divide-(--border-subtle) overflow-y-auto rounded-lg border border-(--border-subtle)">
              {preview.lines.map(({ item, product, validQty, lineTotal }) =>
                product ? (
                  <li key={item.id} className="flex items-center justify-between gap-2 px-3 py-2">
                    <span className="truncate text-(--fg-primary)">
                      <strong className="font-mono">
                        {formatProductQuantity(validQty, product.quantity_decimals)} {product.unit}
                      </strong>{' '}
                      · {product.name}
                    </span>
                    <span className="shrink-0 font-mono font-medium tabular-nums text-(--fg-primary)">
                      {formatUsd(lineTotal)}
                    </span>
                  </li>
                ) : null
              )}
            </ul>
          </div>

          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold text-(--fg-secondary)">
              Pagos registrados ({preview.validPayments.length})
            </div>
            <ul className="divide-y divide-(--border-subtle) rounded-lg border border-(--border-subtle)">
              {preview.validPayments.map((payment, idx) => (
                <li key={idx} className="flex items-center justify-between gap-2 px-3 py-2">
                  <span className="text-(--fg-primary)">
                    {formatPaymentMethodLabel(payment.method, payment.currency)}
                    {payment.referenceCode ? (
                      <span className="ml-1.5 font-mono text-[11px] text-(--fg-muted)">
                        ({payment.referenceCode})
                      </span>
                    ) : null}
                  </span>
                  <span className="text-right font-mono font-medium tabular-nums text-(--fg-primary)">
                    {payment.amountOriginal.toFixed(2)} {payment.currency}
                    {payment.currency === 'BS' && payment.exchangeRateUsed > 0
                      ? ` @ ${payment.exchangeRateUsed} (≈ ${formatUsd(
                          convertToUsd(payment.amountOriginal, payment.exchangeRateUsed)
                        )})`
                      : ''}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          {preview.hasStockWarning && (
            <div className="rounded-lg border border-(--warning-border) bg-(--warning-bg) px-3 py-2 text-[11px] text-(--warning-fg)">
              Alguna línea supera el stock visible. El servidor validará el stock disponible exacto
              al confirmar.
            </div>
          )}

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end pt-1">
            <Button
              variant="secondary"
              size="md"
              onClick={() => setConfirmOpen(false)}
              disabled={isPending}
            >
              Volver a editar
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="md"
              loading={isPending}
            >
              {isPending
                ? 'Emitiendo...'
                : `Confirmar emisión · ${formatUsd(preview.totalUsd)}`}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
