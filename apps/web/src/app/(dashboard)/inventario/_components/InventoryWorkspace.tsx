'use client';

import { useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
  DollarSign,
  ExternalLink,
  History,
  Layers,
  Package,
  PackageCheck,
  PackageX,
  Pencil,
  Plus,
  Power,
  ShieldAlert,
  Tag,
} from 'lucide-react';
import type {
  ManualInventoryMovementType,
  ProductCategoryRow,
  ProductRow,
  ProductStockAlertRow,
  SupplierRow,
} from '@kora/db';
import { setProductActiveAction } from '@/app/actions/inventory';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  SearchBox,
  Select,
  Tooltip,
  notify,
} from '@/components/ui';
import {
  classifyProductStock,
  computeInventoryMetrics,
  countProductsByCategory,
  filterAndSortInventoryCatalog,
  formatStockQty,
  formatUsd,
  getStockStatusMeta,
  type InventoryMovementWithRelations,
  type InventorySortKey,
  type InventoryStatusFilter,
  type InventoryStockLevelFilter,
} from '../_lib/inventory-helpers';
import ProductFormModal from './ProductFormModal';
import MovementFormModal from './MovementFormModal';
import CategoryManagerModal from './CategoryManagerModal';
import StockAlertsPanel from './StockAlertsPanel';
import KardexPanel from './KardexPanel';

const CATALOG_PAGE_SIZE = 20;

export type InventoryTab = 'catalog' | 'alerts' | 'kardex';

interface InventoryWorkspaceProps {
  products: ProductRow[];
  categories: ProductCategoryRow[];
  alerts: ProductStockAlertRow[];
  movements: InventoryMovementWithRelations[];
  suppliers: SupplierRow[];
  actorNames: Record<string, string>;
  canWriteInventory: boolean;
  readOnlyReason?: string | null;
  initialQuery?: string;
  initialCategory?: string;
  initialStockLevel?: InventoryStockLevelFilter;
  initialTab?: InventoryTab;
}

export default function InventoryWorkspace({
  products,
  categories,
  alerts,
  movements,
  suppliers,
  actorNames,
  canWriteInventory,
  readOnlyReason = null,
  initialQuery = '',
  initialCategory = 'all',
  initialStockLevel = 'all',
  initialTab = 'catalog',
}: InventoryWorkspaceProps) {
  const router = useRouter();
  const statusSubmittingRef = useRef(false);

  const [activeTab, setActiveTab] = useState<InventoryTab>(initialTab);
  const [searchQuery, setSearchQuery] = useState(initialQuery);
  const [statusFilter, setStatusFilter] = useState<InventoryStatusFilter>('all');
  const [stockFilter, setStockFilter] = useState<InventoryStockLevelFilter>(initialStockLevel);
  const [categoryFilter, setCategoryFilter] = useState<string>(initialCategory || 'all');
  const [sortKey, setSortKey] = useState<InventorySortKey>('name_asc');
  const [page, setPage] = useState(1);

  // Modals
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<ProductRow | null>(null);

  const [movementModalOpen, setMovementModalOpen] = useState(false);
  const [movementPreset, setMovementPreset] = useState<{
    productId: string | null;
    movementType: ManualInventoryMovementType;
    qty: string;
  }>({ productId: null, movementType: 'purchase_in', qty: '' });

  const [categoryModalOpen, setCategoryModalOpen] = useState(false);

  const [toggleTarget, setToggleTarget] = useState<ProductRow | null>(null);
  const [togglingStatus, setTogglingStatus] = useState(false);

  const categoryNameById = useMemo(
    () => new Map(categories.map((cat) => [cat.id, cat.name])),
    [categories]
  );

  const productCountsByCategory = useMemo(
    () => countProductsByCategory(products, categories),
    [products, categories]
  );

  const metrics = useMemo(() => computeInventoryMetrics(products), [products]);

  const filteredProducts = useMemo(
    () =>
      filterAndSortInventoryCatalog(products, {
        query: searchQuery,
        status: statusFilter,
        stockLevel: stockFilter,
        category: categoryFilter,
        sort: sortKey,
        categoryNameById,
      }),
    [products, searchQuery, statusFilter, stockFilter, categoryFilter, sortKey, categoryNameById]
  );

  const totalPages = Math.max(1, Math.ceil(filteredProducts.length / CATALOG_PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const paginatedProducts = useMemo(() => {
    const start = (currentPage - 1) * CATALOG_PAGE_SIZE;
    return filteredProducts.slice(start, start + CATALOG_PAGE_SIZE);
  }, [filteredProducts, currentPage]);

  const hasActiveFilters =
    Boolean(searchQuery.trim()) ||
    statusFilter !== 'all' ||
    stockFilter !== 'all' ||
    categoryFilter !== 'all';

  const resetFilters = () => {
    setSearchQuery('');
    setStatusFilter('all');
    setStockFilter('all');
    setCategoryFilter('all');
    setPage(1);
  };

  const openCreateProduct = () => {
    setEditingProduct(null);
    setProductModalOpen(true);
  };

  const openEditProduct = (product: ProductRow) => {
    setEditingProduct(product);
    setProductModalOpen(true);
  };

  const openMovementModal = (
    productId: string | null = null,
    movementType: ManualInventoryMovementType = 'purchase_in',
    qty = ''
  ) => {
    setMovementPreset({ productId, movementType, qty });
    setMovementModalOpen(true);
  };

  const applyProductStatusToggle = async (product: ProductRow) => {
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
        product.is_active ? 'Producto desactivado' : 'Producto activado',
        {
          description: product.is_active
            ? `${product.name} ya no aparecerá disponible para la venta en el POS.`
            : `${product.name} vuelve a estar disponible en el POS.`,
        }
      );
      setToggleTarget(null);
      router.refresh();
    } finally {
      statusSubmittingRef.current = false;
      setTogglingStatus(false);
    }
  };

  const handleStatusClick = (product: ProductRow) => {
    if (product.is_active) {
      // Confirmación explícita al desactivar para evitar ocultar productos por accidente
      setToggleTarget(product);
    } else {
      void applyProductStatusToggle(product);
    }
  };

  return (
    <div className="space-y-5">
      {/* Encabezado */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl font-semibold tracking-tight text-(--fg-primary)">
              Inventario
            </h1>
            {!canWriteInventory && (
              <Badge variant="neutral">Solo lectura</Badge>
            )}
          </div>
          <p className="text-xs text-(--fg-secondary)">
            Catálogo de productos, alertas de reposición y kardex de movimientos con trazabilidad por usuario.
          </p>
        </div>

        {canWriteInventory && (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setCategoryModalOpen(true)}
            >
              <Tag className="size-3.5" />
              Categorías
              {categories.length > 0 && (
                <span className="ml-0.5 text-(--fg-muted) tabular-nums">
                  ({categories.length})
                </span>
              )}
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={products.length === 0}
              onClick={() => openMovementModal(null, 'purchase_in')}
            >
              <ArrowLeftRight className="size-3.5" />
              Registrar movimiento
            </Button>
            <Button type="button" variant="primary" onClick={openCreateProduct}>
              <Plus className="size-3.5" />
              Nuevo producto
            </Button>
          </div>
        )}
      </div>

      {!canWriteInventory && readOnlyReason && (
        <div className="flex items-start gap-2.5 rounded-xl border border-(--border-subtle) bg-(--bg-surface-subtle) px-4 py-3 text-xs text-(--fg-secondary)">
          <ShieldAlert className="mt-0.5 size-4 shrink-0 text-(--fg-muted)" />
          <span>{readOnlyReason}</span>
        </div>
      )}

      {/* Resumen KPI compacto */}
      <section
        aria-label="Resumen de inventario"
        className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5"
      >
        <Card variant="hero" className="p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium opacity-80">Total productos</span>
            <Package className="size-4 opacity-75" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums">
            {metrics.totalProducts}
          </p>
          <p className="mt-1 text-[11px] opacity-75 tabular-nums">
            {metrics.activeProducts} activos · {metrics.inactiveProducts} inactivos
          </p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-(--fg-secondary)">
              Productos activos
            </span>
            <PackageCheck className="size-4 text-(--success-fg)" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-(--fg-primary)">
            {metrics.activeProducts}
          </p>
          <p className="mt-1 text-[11px] text-(--fg-muted)">
            Disponibles para ventas
          </p>
        </Card>

        <button
          type="button"
          onClick={() => {
            setActiveTab('catalog');
            setStockFilter('low');
            setStatusFilter('active');
            setPage(1);
          }}
          className="group text-left rounded-xl border border-(--border-subtle) bg-(--bg-surface) p-4 transition-colors hover:border-(--border-strong) hover:bg-(--bg-surface-hover)"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-(--fg-secondary)">Stock bajo</span>
            <AlertTriangle
              className={`size-4 ${
                metrics.lowStockCount > 0 ? 'text-(--warning-fg)' : 'text-(--fg-muted)'
              }`}
            />
          </div>
          <p
            className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${
              metrics.lowStockCount > 0 ? 'text-(--warning-fg)' : 'text-(--fg-primary)'
            }`}
          >
            {metrics.lowStockCount}
          </p>
          <p className="mt-1 text-[11px] text-(--fg-muted) group-hover:text-(--fg-secondary)">
            {metrics.lowStockCount > 0 ? 'Ver productos en alerta' : 'Sin productos en alerta'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveTab('catalog');
            setStockFilter('out');
            setStatusFilter('active');
            setPage(1);
          }}
          className="group text-left rounded-xl border border-(--border-subtle) bg-(--bg-surface) p-4 transition-colors hover:border-(--border-strong) hover:bg-(--bg-surface-hover)"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-(--fg-secondary)">
              Sin existencias
            </span>
            <PackageX
              className={`size-4 ${
                metrics.outOfStockCount > 0 ? 'text-(--danger-fg)' : 'text-(--fg-muted)'
              }`}
            />
          </div>
          <p
            className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${
              metrics.outOfStockCount > 0 ? 'text-(--danger-fg)' : 'text-(--fg-primary)'
            }`}
          >
            {metrics.outOfStockCount}
          </p>
          <p className="mt-1 text-[11px] text-(--fg-muted) group-hover:text-(--fg-secondary)">
            {metrics.outOfStockCount > 0 ? 'Filtrar agotados' : 'Todo con stock'}
          </p>
        </button>

        <Card className="col-span-2 p-4 sm:col-span-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-(--fg-secondary)">
              Valor inventario
            </span>
            <DollarSign className="size-4 text-(--fg-muted)" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-(--fg-primary)">
            {formatUsd(metrics.inventoryCostValueUsd)}
          </p>
          <p className="mt-1 text-[11px] text-(--fg-muted) tabular-nums">
            Base: costo unitario · Venta: {formatUsd(metrics.inventoryRetailValueUsd)}
          </p>
        </Card>
      </section>

      {/* Navegación interna de pestañas */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-(--border-subtle) pb-3">
        <div
          className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-(--border-subtle) bg-(--bg-surface) p-1"
          role="tablist"
          aria-label="Secciones de inventario"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'catalog'}
            onClick={() => setActiveTab('catalog')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
              activeTab === 'catalog'
                ? 'bg-(--bg-primary) text-(--fg-on-primary)'
                : 'text-(--fg-secondary) hover:bg-(--bg-surface-hover) hover:text-(--fg-primary)'
            }`}
          >
            <Layers className="size-3.5" />
            Catálogo
            <span className="font-mono text-[11px] opacity-80 tabular-nums">
              {products.length}
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'alerts'}
            onClick={() => setActiveTab('alerts')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
              activeTab === 'alerts'
                ? 'bg-(--bg-primary) text-(--fg-on-primary)'
                : 'text-(--fg-secondary) hover:bg-(--bg-surface-hover) hover:text-(--fg-primary)'
            }`}
          >
            <AlertTriangle className="size-3.5" />
            Alertas de stock
            {alerts.length > 0 && (
              <Badge
                variant={activeTab === 'alerts' ? 'neutral' : 'warning'}
                className="px-1.5 py-0"
              >
                {alerts.length}
              </Badge>
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'kardex'}
            onClick={() => setActiveTab('kardex')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
              activeTab === 'kardex'
                ? 'bg-(--bg-primary) text-(--fg-on-primary)'
                : 'text-(--fg-secondary) hover:bg-(--bg-surface-hover) hover:text-(--fg-primary)'
            }`}
          >
            <History className="size-3.5" />
            Kardex
            <span className="font-mono text-[11px] opacity-80 tabular-nums">
              {movements.length}
            </span>
          </button>
        </div>

        {activeTab === 'catalog' && (
          <p className="text-xs text-(--fg-muted) tabular-nums">
            Mostrando {filteredProducts.length} de {products.length}{' '}
            {products.length === 1 ? 'producto' : 'productos'}
          </p>
        )}
      </div>

      {/* TAB 1: CATÁLOGO */}
      {activeTab === 'catalog' && (
        <div className="space-y-3.5">
          {/* Barra de búsqueda, filtros y ordenamiento */}
          <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-1 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
              <div className="w-full sm:w-72">
                <SearchBox
                  value={searchQuery}
                  onChange={(value) => {
                    setSearchQuery(value);
                    setPage(1);
                  }}
                  placeholder="Buscar por nombre, SKU o categoría..."
                />
              </div>

              <div
                className="inline-flex items-center rounded-[10px] border border-(--border-subtle) bg-(--bg-surface) p-0.5"
                role="group"
                aria-label="Filtrar por estado"
              >
                {(
                  [
                    { key: 'all', label: 'Todos' },
                    { key: 'active', label: 'Activos' },
                    { key: 'inactive', label: 'Inactivos' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => {
                      setStatusFilter(item.key);
                      setPage(1);
                    }}
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                      statusFilter === item.key
                        ? 'bg-(--bg-surface-active) text-(--fg-primary)'
                        : 'text-(--fg-secondary) hover:text-(--fg-primary)'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <Select
                aria-label="Filtrar por nivel de stock"
                value={stockFilter}
                onChange={(e) => {
                  setStockFilter(e.target.value as InventoryStockLevelFilter);
                  setPage(1);
                }}
                className="sm:w-44"
              >
                <option value="all">Todo el stock</option>
                <option value="available">Disponible</option>
                <option value="low">Stock bajo</option>
                <option value="out">Sin existencias</option>
              </Select>

              <Select
                aria-label="Filtrar por categoría"
                value={categoryFilter}
                onChange={(e) => {
                  setCategoryFilter(e.target.value);
                  setPage(1);
                }}
                className="sm:w-48"
              >
                <option value="all">Todas las categorías</option>
                <option value="uncategorized">Sin categoría</option>
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name} ({productCountsByCategory[cat.id] ?? 0})
                  </option>
                ))}
              </Select>

              {hasActiveFilters && (
                <Button type="button" variant="ghost" size="sm" onClick={resetFilters}>
                  Limpiar filtros
                </Button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <Select
                aria-label="Ordenar catálogo"
                value={sortKey}
                onChange={(e) => setSortKey(e.target.value as InventorySortKey)}
                className="sm:w-48"
              >
                <option value="name_asc">Nombre (A–Z)</option>
                <option value="name_desc">Nombre (Z–A)</option>
                <option value="stock_asc">Stock (menor a mayor)</option>
                <option value="stock_desc">Stock (mayor a menor)</option>
                <option value="price_desc">Precio (mayor a menor)</option>
                <option value="price_asc">Precio (menor a mayor)</option>
                <option value="updated_desc">Actualizados recientes</option>
              </Select>
            </div>
          </div>

          {products.length === 0 ? (
            <Card className="p-6">
              <EmptyState
                icon={<Package className="size-6" />}
                title="Tu catálogo está vacío"
                description="Registra el primer producto de tu negocio para controlar existencias, alertas mínimas y ventas en el POS."
                action={
                  canWriteInventory ? (
                    <Button type="button" variant="primary" onClick={openCreateProduct}>
                      <Plus className="size-4" />
                      Registrar primer producto
                    </Button>
                  ) : undefined
                }
              />
            </Card>
          ) : filteredProducts.length === 0 ? (
            <Card className="p-6">
              <EmptyState
                icon={<Package className="size-5" />}
                title="No encontramos productos con esos filtros"
                description="Prueba con otro término de búsqueda o restablece los filtros activos."
                action={
                  <Button type="button" variant="secondary" size="sm" onClick={resetFilters}>
                    Limpiar filtros
                  </Button>
                }
              />
            </Card>
          ) : (
            <Card className="overflow-hidden">
              {/* Tabla desktop */}
              <div className="hidden overflow-x-auto lg:block">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-(--border-subtle) bg-(--bg-surface-subtle) text-[11px] font-medium text-(--fg-secondary)">
                      <th className="px-4 py-3">Producto</th>
                      <th className="px-4 py-3">SKU</th>
                      <th className="px-4 py-3">Categoría</th>
                      <th className="px-4 py-3 text-right">Existencias</th>
                      <th className="px-4 py-3 text-right">Stock mín.</th>
                      <th className="px-4 py-3 text-right">Precio USD</th>
                      <th className="px-4 py-3">Estado</th>
                      <th className="px-4 py-3 text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-(--border-subtle)">
                    {paginatedProducts.map((product) => {
                      const stockStatus = classifyProductStock(product);
                      const statusMeta = getStockStatusMeta(stockStatus);
                      const categoryName = product.category_id
                        ? categoryNameById.get(product.category_id)
                        : null;

                      return (
                        <tr
                          key={product.id}
                          className={`transition-colors hover:bg-(--bg-surface-hover) ${
                            !product.is_active ? 'opacity-70' : ''
                          }`}
                        >
                          <td className="px-4 py-3">
                            <Link
                              href={`/inventario/${product.id}`}
                              className="font-semibold text-(--fg-primary) hover:underline"
                            >
                              {product.name}
                            </Link>
                            <div className="mt-0.5 text-[11px] text-(--fg-muted)">
                              Unidad: {product.unit}
                              {product.quantity_decimals > 0
                                ? ` · ${product.quantity_decimals} dec.`
                                : ''}
                            </div>
                          </td>

                          <td className="px-4 py-3 font-mono text-(--fg-secondary)">
                            {product.sku || <span className="text-(--fg-muted)">—</span>}
                          </td>

                          <td className="px-4 py-3">
                            {categoryName ? (
                              <Badge variant="neutral">{categoryName}</Badge>
                            ) : (
                              <span className="text-(--fg-muted)">Sin categoría</span>
                            )}
                          </td>

                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex flex-col items-end">
                              <span
                                className={`font-mono font-semibold tabular-nums ${
                                  stockStatus === 'out_of_stock'
                                    ? 'text-(--danger-fg)'
                                    : stockStatus === 'low_stock'
                                      ? 'text-(--warning-fg)'
                                      : 'text-(--fg-primary)'
                                }`}
                              >
                                {formatStockQty(product.stock_qty, product.quantity_decimals)}{' '}
                                <span className="font-sans text-[11px] font-normal text-(--fg-muted)">
                                  {product.unit}
                                </span>
                              </span>
                              {(stockStatus === 'low_stock' || stockStatus === 'out_of_stock') && (
                                <span
                                  className={`mt-0.5 text-[11px] font-medium ${
                                    stockStatus === 'out_of_stock'
                                      ? 'text-(--danger-fg)'
                                      : 'text-(--warning-fg)'
                                  }`}
                                >
                                  {statusMeta.label}
                                </span>
                              )}
                            </div>
                          </td>

                          <td className="px-4 py-3 text-right font-mono tabular-nums text-(--fg-secondary)">
                            {Number(product.min_stock_alert) > 0
                              ? formatStockQty(product.min_stock_alert, product.quantity_decimals)
                              : '—'}
                          </td>

                          <td className="px-4 py-3 text-right font-mono tabular-nums">
                            <div className="font-semibold text-(--fg-primary)">
                              {formatUsd(product.price_usd)}
                            </div>
                            {Number(product.cost_usd) > 0 && (
                              <div className="mt-0.5 text-[11px] text-(--fg-muted)">
                                Costo: {formatUsd(product.cost_usd)}
                              </div>
                            )}
                          </td>

                          <td className="px-4 py-3">
                            <Badge variant={product.is_active ? 'success' : 'neutral'}>
                              {product.is_active ? 'Activo' : 'Inactivo'}
                            </Badge>
                          </td>

                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center justify-end gap-1">
                              <Tooltip content="Ver detalle y kardex">
                                <Link
                                  href={`/inventario/${product.id}`}
                                  aria-label={`Ver detalle de ${product.name}`}
                                  className="inline-flex size-8 items-center justify-center rounded-lg border border-transparent text-(--fg-secondary) transition-colors hover:border-(--border-subtle) hover:bg-(--bg-surface) hover:text-(--fg-primary)"
                                >
                                  <ExternalLink className="size-3.5" />
                                </Link>
                              </Tooltip>

                              {canWriteInventory && (
                                <>
                                  <Tooltip content="Registrar movimiento">
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="icon"
                                      className="size-8"
                                      aria-label={`Registrar movimiento de ${product.name}`}
                                      onClick={() => openMovementModal(product.id, 'purchase_in')}
                                    >
                                      <ArrowLeftRight className="size-3.5" />
                                    </Button>
                                  </Tooltip>

                                  <Tooltip content="Editar producto">
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="icon"
                                      className="size-8"
                                      aria-label={`Editar ${product.name}`}
                                      onClick={() => openEditProduct(product)}
                                    >
                                      <Pencil className="size-3.5" />
                                    </Button>
                                  </Tooltip>

                                  <Tooltip
                                    content={
                                      product.is_active
                                        ? 'Desactivar producto'
                                        : 'Reactivar producto'
                                    }
                                  >
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="icon"
                                      className={`size-8 ${
                                        product.is_active
                                          ? 'text-(--fg-secondary) hover:text-(--danger-fg)'
                                          : 'text-(--success-fg)'
                                      }`}
                                      aria-label={
                                        product.is_active
                                          ? `Desactivar ${product.name}`
                                          : `Activar ${product.name}`
                                      }
                                      onClick={() => handleStatusClick(product)}
                                    >
                                      <Power className="size-3.5" />
                                    </Button>
                                  </Tooltip>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Tarjetas móvil y tablet */}
              <ul className="divide-y divide-(--border-subtle) lg:hidden">
                {paginatedProducts.map((product) => {
                  const stockStatus = classifyProductStock(product);
                  const statusMeta = getStockStatusMeta(stockStatus);
                  const categoryName = product.category_id
                    ? categoryNameById.get(product.category_id)
                    : null;

                  return (
                    <li
                      key={product.id}
                      className={`p-4 space-y-3 ${!product.is_active ? 'opacity-75' : ''}`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <Link
                            href={`/inventario/${product.id}`}
                            className="block truncate text-sm font-semibold text-(--fg-primary) hover:underline"
                          >
                            {product.name}
                          </Link>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-(--fg-muted)">
                            <span className="font-mono">{product.sku || 'Sin SKU'}</span>
                            {categoryName && (
                              <>
                                <span>·</span>
                                <span>{categoryName}</span>
                              </>
                            )}
                          </div>
                        </div>

                        <Badge variant={statusMeta.badgeVariant}>{statusMeta.label}</Badge>
                      </div>

                      <div className="grid grid-cols-3 gap-2 rounded-lg bg-(--bg-surface-subtle) p-2.5 text-xs">
                        <div>
                          <span className="block text-[11px] text-(--fg-muted)">Existencias</span>
                          <span
                            className={`font-mono font-semibold tabular-nums ${
                              stockStatus === 'out_of_stock'
                                ? 'text-(--danger-fg)'
                                : stockStatus === 'low_stock'
                                  ? 'text-(--warning-fg)'
                                  : 'text-(--fg-primary)'
                            }`}
                          >
                            {formatStockQty(product.stock_qty, product.quantity_decimals)}{' '}
                            {product.unit}
                          </span>
                        </div>
                        <div>
                          <span className="block text-[11px] text-(--fg-muted)">Mínimo</span>
                          <span className="font-mono tabular-nums text-(--fg-secondary)">
                            {Number(product.min_stock_alert) > 0
                              ? formatStockQty(product.min_stock_alert, product.quantity_decimals)
                              : '—'}
                          </span>
                        </div>
                        <div className="text-right">
                          <span className="block text-[11px] text-(--fg-muted)">Precio</span>
                          <span className="font-mono font-semibold tabular-nums text-(--fg-primary)">
                            {formatUsd(product.price_usd)}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          href={`/inventario/${product.id}`}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-(--border-subtle) bg-(--bg-surface) px-2.5 text-xs font-medium text-(--fg-primary)"
                        >
                          Detalle
                        </Link>
                        {canWriteInventory && (
                          <>
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              onClick={() => openMovementModal(product.id, 'purchase_in')}
                            >
                              <ArrowLeftRight className="size-3.5" />
                              Movimiento
                            </Button>
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              onClick={() => openEditProduct(product)}
                            >
                              <Pencil className="size-3.5" />
                              Editar
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => handleStatusClick(product)}
                              className="ml-auto text-(--fg-secondary)"
                            >
                              {product.is_active ? 'Desactivar' : 'Activar'}
                            </Button>
                          </>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>

              {/* Paginación */}
              {totalPages > 1 && (
                <div className="flex items-center justify-between border-t border-(--border-subtle) px-4 py-3">
                  <span className="text-xs text-(--fg-muted) tabular-nums">
                    Página {currentPage} de {totalPages}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={currentPage <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      <ChevronLeft className="size-3.5" />
                      Anterior
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={currentPage >= totalPages}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    >
                      Siguiente
                      <ChevronRight className="size-3.5" />
                    </Button>
                  </div>
                </div>
              )}
            </Card>
          )}
        </div>
      )}

      {/* TAB 2: ALERTAS DE STOCK */}
      {activeTab === 'alerts' && (
        <StockAlertsPanel
          alerts={alerts}
          canWriteInventory={canWriteInventory}
          onRestock={(productId, suggestedQty) =>
            openMovementModal(productId, 'purchase_in', suggestedQty)
          }
        />
      )}

      {/* TAB 3: KARDEX / MOVIMIENTOS */}
      {activeTab === 'kardex' && (
        <KardexPanel
          movements={movements}
          actorNames={actorNames}
          emptyAction={
            canWriteInventory && products.length > 0 ? (
              <Button
                type="button"
                variant="primary"
                onClick={() => openMovementModal(null, 'purchase_in')}
              >
                <ArrowLeftRight className="size-4" />
                Registrar primer movimiento
              </Button>
            ) : undefined
          }
        />
      )}

      {/* Modales operativos */}
      {canWriteInventory && (
        <>
          <ProductFormModal
            open={productModalOpen}
            onOpenChange={setProductModalOpen}
            categories={categories}
            product={editingProduct}
          />

          <MovementFormModal
            open={movementModalOpen}
            onOpenChange={setMovementModalOpen}
            products={products}
            suppliers={suppliers}
            initialProductId={movementPreset.productId}
            initialMovementType={movementPreset.movementType}
            initialQty={movementPreset.qty}
          />

          <CategoryManagerModal
            open={categoryModalOpen}
            onOpenChange={setCategoryModalOpen}
            categories={categories}
            productCounts={productCountsByCategory}
          />

          <ConfirmDialog
            open={Boolean(toggleTarget)}
            onOpenChange={(next) => {
              if (!next && !togglingStatus) setToggleTarget(null);
            }}
            title="Desactivar producto"
            description={
              toggleTarget
                ? `¿Deseas desactivar "${toggleTarget.name}"? Dejará de mostrarse para nuevas ventas en el POS, pero conservará su historial y existencias.`
                : ''
            }
            confirmLabel="Desactivar producto"
            destructive
            loading={togglingStatus}
            onConfirm={() => {
              if (toggleTarget) {
                void applyProductStatusToggle(toggleTarget);
              }
            }}
          />
        </>
      )}
    </div>
  );
}
