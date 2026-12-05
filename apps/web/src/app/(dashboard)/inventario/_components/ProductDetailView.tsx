'use client';

import { useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowLeft,
  ArrowLeftRight,
  DollarSign,
  Package,
  PackageX,
  Pencil,
  Power,
  Tag,
  TrendingUp,
} from 'lucide-react';
import type {
  ManualInventoryMovementType,
  ProductCategoryRow,
  ProductRow,
  SupplierRow,
} from '@kora/db';
import { setProductActiveAction } from '@/app/actions/inventory';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  ConfirmDialog,
  notify,
} from '@/components/ui';
import {
  classifyProductStock,
  computeMarginPct,
  formatInventoryDateTime,
  formatStockQty,
  formatUsd,
  getStockStatusMeta,
  type InventoryMovementWithRelations,
} from '../_lib/inventory-helpers';
import ProductFormModal from './ProductFormModal';
import MovementFormModal from './MovementFormModal';
import KardexPanel from './KardexPanel';

interface ProductDetailViewProps {
  product: ProductRow;
  categories: ProductCategoryRow[];
  movements: InventoryMovementWithRelations[];
  suppliers: SupplierRow[];
  actorNames: Record<string, string>;
  canWriteInventory: boolean;
}

export default function ProductDetailView({
  product,
  categories,
  movements,
  suppliers,
  actorNames,
  canWriteInventory,
}: ProductDetailViewProps) {
  const router = useRouter();
  const statusSubmittingRef = useRef(false);

  const [editOpen, setEditOpen] = useState(false);
  const [movementOpen, setMovementOpen] = useState(false);
  const [movementPreset, setMovementPreset] = useState<{
    type: ManualInventoryMovementType;
    qty: string;
  }>({ type: 'purchase_in', qty: '' });
  const [confirmDeactivate, setConfirmDeactivate] = useState(false);
  const [togglingStatus, setTogglingStatus] = useState(false);

  const categoryName = useMemo(
    () => categories.find((c) => c.id === product.category_id)?.name ?? 'Sin categoría',
    [categories, product.category_id]
  );

  const stockStatus = classifyProductStock(product);
  const stockMeta = getStockStatusMeta(stockStatus);
  const stockQty = Number(product.stock_qty ?? 0);
  const minStockAlert = Number(product.min_stock_alert ?? 0);
  const costUsd = Number(product.cost_usd ?? 0);
  const priceUsd = Number(product.price_usd ?? 0);
  const marginPct = computeMarginPct(costUsd, priceUsd);
  const stockCostValue = stockQty > 0 && costUsd > 0 ? stockQty * costUsd : 0;
  const missingQty =
    minStockAlert > 0 && stockQty < minStockAlert
      ? Math.round((minStockAlert - stockQty) * 10000) / 10000
      : 0;

  const openMovement = (type: ManualInventoryMovementType = 'purchase_in', qty = '') => {
    setMovementPreset({ type, qty });
    setMovementOpen(true);
  };

  const applyStatusToggle = async () => {
    if (statusSubmittingRef.current) return;
    statusSubmittingRef.current = true;
    setTogglingStatus(true);
    try {
      const formData = new FormData();
      formData.set('product_id', product.id);
      formData.set('is_active', product.is_active ? 'false' : 'true');
      const result = await setProductActiveAction(null, formData);
      if (result.error) {
        notify.error(result.error);
        return;
      }
      notify.success(
        product.is_active ? 'Producto desactivado' : 'Producto reactivado',
        {
          description: product.is_active
            ? `${product.name} dejó de estar disponible en el POS.`
            : `${product.name} vuelve a estar disponible en el POS.`,
        }
      );
      setConfirmDeactivate(false);
      router.refresh();
    } finally {
      statusSubmittingRef.current = false;
      setTogglingStatus(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Navegación de regreso */}
      <div>
        <Link
          href="/inventario"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-(--fg-secondary) transition-colors hover:text-(--fg-primary)"
        >
          <ArrowLeft className="size-3.5" />
          Volver a Inventario
        </Link>
      </div>

      {/* Encabezado del producto */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight text-(--fg-primary) wrap-break-word">
              {product.name}
            </h1>
            <Badge variant={product.is_active ? 'success' : 'neutral'}>
              {product.is_active ? 'Activo' : 'Inactivo'}
            </Badge>
            {product.is_active && (
              <Badge variant={stockMeta.badgeVariant}>{stockMeta.label}</Badge>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-(--fg-secondary)">
            <span className="font-mono">{product.sku ? `SKU: ${product.sku}` : 'Sin SKU'}</span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1">
              <Tag className="size-3 text-(--fg-muted)" />
              {categoryName}
            </span>
            <span aria-hidden="true">·</span>
            <span>Unidad: {product.unit}</span>
          </div>
        </div>

        {canWriteInventory && (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="primary"
              onClick={() => openMovement('purchase_in')}
            >
              <ArrowLeftRight className="size-3.5" />
              Registrar movimiento
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setEditOpen(true)}
            >
              <Pencil className="size-3.5" />
              Editar
            </Button>
            <Button
              type="button"
              variant="ghost"
              loading={togglingStatus}
              onClick={() => {
                if (product.is_active) {
                  setConfirmDeactivate(true);
                } else {
                  void applyStatusToggle();
                }
              }}
              className={product.is_active ? 'text-(--danger-fg) hover:bg-(--danger-bg)' : ''}
            >
              <Power className="size-3.5" />
              {product.is_active ? 'Desactivar' : 'Activar'}
            </Button>
          </div>
        )}
      </div>

      {/* Aviso de alerta de stock cuando corresponde */}
      {product.is_active && (stockStatus === 'out_of_stock' || stockStatus === 'low_stock') && (
        <div
          className={`flex flex-col gap-3 rounded-xl border px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between ${
            stockStatus === 'out_of_stock'
              ? 'border-(--danger-border) bg-(--danger-bg)'
              : 'border-(--warning-border) bg-(--warning-bg)'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {stockStatus === 'out_of_stock' ? (
              <PackageX className="mt-0.5 size-4 shrink-0 text-(--danger-fg)" />
            ) : (
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-(--warning-fg)" />
            )}
            <div className="text-xs">
              <p
                className={`font-semibold ${
                  stockStatus === 'out_of_stock' ? 'text-(--danger-fg)' : 'text-(--warning-fg)'
                }`}
              >
                {stockStatus === 'out_of_stock'
                  ? 'Producto sin existencias'
                  : 'Producto en nivel de stock bajo'}
              </p>
              <p className="mt-0.5 text-(--fg-secondary)">
                Stock actual:{' '}
                <span className="font-mono font-semibold text-(--fg-primary)">
                  {formatStockQty(stockQty, product.quantity_decimals)} {product.unit}
                </span>
                {minStockAlert > 0 && (
                  <>
                    {' '}· Mínimo configurado:{' '}
                    <span className="font-mono font-semibold text-(--fg-primary)">
                      {formatStockQty(minStockAlert, product.quantity_decimals)} {product.unit}
                    </span>
                    {missingQty > 0 && (
                      <>
                        {' '}· Faltan{' '}
                        <span className="font-mono font-semibold text-(--fg-primary)">
                          {formatStockQty(missingQty, product.quantity_decimals)} {product.unit}
                        </span>
                      </>
                    )}
                  </>
                )}
              </p>
            </div>
          </div>

          {canWriteInventory && (
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={() =>
                openMovement('purchase_in', missingQty > 0 ? String(missingQty) : '')
              }
            >
              <ArrowDownLeft className="size-3.5" />
              Registrar entrada
            </Button>
          )}
        </div>
      )}

      {/* Métricas del producto */}
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card variant="hero" className="p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium opacity-80">Existencias actuales</span>
            <Package className="size-4 opacity-75" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums">
            {formatStockQty(stockQty, product.quantity_decimals)}{' '}
            <span className="font-sans text-sm font-normal opacity-80">{product.unit}</span>
          </p>
          <p className="mt-1 text-[11px] opacity-75 tabular-nums">
            {minStockAlert > 0
              ? `Mínimo configurado: ${formatStockQty(minStockAlert, product.quantity_decimals)} ${product.unit}`
              : 'Sin stock mínimo configurado'}
          </p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-(--fg-secondary)">
              Precio de venta
            </span>
            <DollarSign className="size-4 text-(--fg-muted)" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-(--fg-primary)">
            {formatUsd(priceUsd)}
          </p>
          <p className="mt-1 text-[11px] text-(--fg-muted)">
            Precio unitario vigente en POS
          </p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-(--fg-secondary)">
              Costo unitario
            </span>
            <TrendingUp className="size-4 text-(--fg-muted)" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-(--fg-primary)">
            {formatUsd(costUsd)}
          </p>
          <p className="mt-1 text-[11px] text-(--fg-muted)">
            {marginPct !== null
              ? `Margen sobre precio: ${marginPct >= 0 ? '+' : ''}${marginPct}%`
              : 'Sin margen calculable'}
          </p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-(--fg-secondary)">
              Valor en stock
            </span>
            <DollarSign className="size-4 text-(--fg-muted)" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-(--fg-primary)">
            {formatUsd(stockCostValue)}
          </p>
          <p className="mt-1 text-[11px] text-(--fg-muted) tabular-nums">
            Base: costo · Venta: {formatUsd(stockQty > 0 ? stockQty * priceUsd : 0)}
          </p>
        </Card>
      </section>

      {/* Ficha general */}
      <Card>
        <CardHeader>
          <CardTitle>Datos generales del producto</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid grid-cols-2 gap-4 text-xs sm:grid-cols-3 lg:grid-cols-6">
            <div>
              <dt className="text-[11px] text-(--fg-muted)">SKU / Código</dt>
              <dd className="mt-1 font-mono font-medium text-(--fg-primary)">
                {product.sku || '—'}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-(--fg-muted)">Categoría</dt>
              <dd className="mt-1 font-medium text-(--fg-primary)">{categoryName}</dd>
            </div>
            <div>
              <dt className="text-[11px] text-(--fg-muted)">Unidad</dt>
              <dd className="mt-1 font-medium text-(--fg-primary)">{product.unit}</dd>
            </div>
            <div>
              <dt className="text-[11px] text-(--fg-muted)">Decimales permitidos</dt>
              <dd className="mt-1 font-mono font-medium text-(--fg-primary)">
                {product.quantity_decimals === 0
                  ? '0 (enteros)'
                  : `${product.quantity_decimals} dec.`}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-(--fg-muted)">Stock mínimo alerta</dt>
              <dd className="mt-1 font-mono font-medium text-(--fg-primary)">
                {minStockAlert > 0
                  ? `${formatStockQty(minStockAlert, product.quantity_decimals)} ${product.unit}`
                  : 'Desactivada'}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-(--fg-muted)">Última actualización</dt>
              <dd className="mt-1 font-medium text-(--fg-primary) tabular-nums">
                {formatInventoryDateTime(product.updated_at)}
              </dd>
            </div>
          </dl>
        </CardContent>
      </Card>

      {/* Kardex del producto */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-(--fg-primary)">
              Historial de movimientos (Kardex)
            </h2>
            <p className="text-xs text-(--fg-muted)">
              Registro cronológico de entradas, salidas, ventas y ajustes de este producto.
            </p>
          </div>
          {canWriteInventory && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => openMovement('purchase_in')}
            >
              <ArrowLeftRight className="size-3.5" />
              Nuevo movimiento
            </Button>
          )}
        </div>

        <KardexPanel
          movements={movements}
          actorNames={actorNames}
          hideProductColumn
          productQuantityDecimals={product.quantity_decimals}
          emptyAction={
            canWriteInventory ? (
              <Button
                type="button"
                variant="primary"
                onClick={() => openMovement('purchase_in')}
              >
                <ArrowDownLeft className="size-4" />
                Registrar primer movimiento
              </Button>
            ) : undefined
          }
        />
      </section>

      {/* Modales */}
      {canWriteInventory && (
        <>
          <ProductFormModal
            open={editOpen}
            onOpenChange={setEditOpen}
            categories={categories}
            product={product}
          />

          <MovementFormModal
            open={movementOpen}
            onOpenChange={setMovementOpen}
            products={[product]}
            suppliers={suppliers}
            initialProductId={product.id}
            initialMovementType={movementPreset.type}
            initialQty={movementPreset.qty}
            lockProduct
          />

          <ConfirmDialog
            open={confirmDeactivate}
            onOpenChange={(next) => {
              if (!next && !togglingStatus) setConfirmDeactivate(false);
            }}
            title="Desactivar producto"
            description={`¿Deseas desactivar "${product.name}"? No podrá agregarse a nuevas ventas en el POS, pero conservará su historial y existencias.`}
            confirmLabel="Desactivar producto"
            destructive
            loading={togglingStatus}
            onConfirm={() => {
              void applyStatusToggle();
            }}
          />
        </>
      )}
    </div>
  );
}
