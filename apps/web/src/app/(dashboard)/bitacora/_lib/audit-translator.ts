import type { AuditLogWithActor, TenantMember } from '@kora/db';
import { resolveAuditActorLabel } from '@/lib/audit/actor-display';
import { matchesNormalizedQuery } from '@/lib/search/normalize-search';

export type AuditCategoryKey =
  | 'sales'
  | 'cash'
  | 'inventory'
  | 'customers'
  | 'team'
  | 'settings'
  | 'other';

export type AuditSeverity = 'normal' | 'important' | 'critical';

export type AuditPeriodPreset = 'all' | 'today' | '7d' | '30d' | 'month' | 'custom';

export interface AuditChangeItem {
  label: string;
  before: string;
  after: string;
}

export interface AuditFactItem {
  label: string;
  value: string;
}

export interface TranslatedAuditEvent {
  id: string;
  occurredAt: string;
  timeLabel: string;
  fullDateTimeLabel: string;
  dateGroupKey: string;
  dateGroupLabel: string;
  actorName: string;
  actorInitials: string;
  actorKind: 'member' | 'system' | 'platform';
  category: AuditCategoryKey;
  categoryLabel: string;
  severity: AuditSeverity;
  severityLabel: string | null;
  actionLabel: string;
  headline: string;
  summary: string | null;
  entityTypeLabel: string | null;
  entityName: string | null;
  changes: AuditChangeItem[];
  facts: AuditFactItem[];
  searchText: string;
}

export interface AuditEntityLookup {
  membersById?: ReadonlyMap<string, Pick<TenantMember, 'full_name' | 'email' | 'role'>>;
  productsById?: ReadonlyMap<string, string>;
  productUnitsById?: ReadonlyMap<string, string>;
  customersById?: ReadonlyMap<string, string>;
  suppliersById?: ReadonlyMap<string, string>;
  categoriesById?: ReadonlyMap<string, string>;
  deliveryNotesById?: ReadonlyMap<string, string>;
}

export interface AuditCategoryMeta {
  key: AuditCategoryKey;
  label: string;
  shortLabel: string;
  description: string;
  actions: readonly string[];
}

export const AUDIT_CATEGORIES: readonly AuditCategoryMeta[] = [
  {
    key: 'sales',
    label: 'Ventas y cobros',
    shortLabel: 'Ventas',
    description: 'Registro de ventas, anulaciones, devoluciones y abonos.',
    actions: [
      'sale.created',
      'sale.voided',
      'sale.refund_registered',
      'delivery_note.created',
      'delivery_note.cancelled',
      'delivery_note.voided',
      'customer.payment_registered',
    ],
  },
  {
    key: 'cash',
    label: 'Caja',
    shortLabel: 'Caja',
    description: 'Aperturas y cierres de turnos de caja.',
    actions: ['cash_register.opened', 'cash_register_closed', 'cash_register.closed'],
  },
  {
    key: 'inventory',
    label: 'Inventario y productos',
    shortLabel: 'Inventario',
    description: 'Productos, categorías, entradas, ajustes, mermas y proveedores.',
    actions: [
      'product.created',
      'product.updated',
      'product.activated',
      'product.deactivated',
      'product.deleted',
      'product_category.created',
      'product_category.updated',
      'product_category.deleted',
      'inventory.purchase_in',
      'inventory.waste',
      'inventory.internal_use',
      'inventory.adjustment',
      'supplier.created',
      'supplier.updated',
      'supplier.activated',
      'supplier.deactivated',
    ],
  },
  {
    key: 'customers',
    label: 'Clientes',
    shortLabel: 'Clientes',
    description: 'Altas, actualizaciones y cambios de estado de clientes.',
    actions: [
      'customer.created',
      'customer.updated',
      'customer.activated',
      'customer.deactivated',
      'customer.payment_registered',
    ],
  },
  {
    key: 'team',
    label: 'Equipo y permisos',
    shortLabel: 'Equipo',
    description: 'Invitaciones, activaciones, cambios de rol y revocación de accesos.',
    actions: [
      'membership.created',
      'membership.role_changed',
      'membership.activated',
      'membership.deactivated',
      'member.added',
      'member.role_updated',
      'member.activated',
      'member.deactivated',
      'member.invited',
      'member.invitation_accepted',
      'member.invitation_revoked',
      'member.invitation_rejected',
      'owner.activation_completed',
      'tenant.ownership_transferred',
    ],
  },
  {
    key: 'settings',
    label: 'Negocio y tasas',
    shortLabel: 'Negocio',
    description: 'Configuración fiscal, tasas de cambio y solicitudes comerciales.',
    actions: [
      'exchange_rate.created',
      'tenant.settings_updated',
      'subscription.upgrade_requested',
      'subscription.renewal_requested',
      'subscription.assigned',
      'subscription.replaced',
      'subscription.status_changed',
    ],
  },
] as const;

export const AUDIT_CATEGORY_MAP: Record<AuditCategoryKey, AuditCategoryMeta> = {
  sales: AUDIT_CATEGORIES[0]!,
  cash: AUDIT_CATEGORIES[1]!,
  inventory: AUDIT_CATEGORIES[2]!,
  customers: AUDIT_CATEGORIES[3]!,
  team: AUDIT_CATEGORIES[4]!,
  settings: AUDIT_CATEGORIES[5]!,
  other: {
    key: 'other',
    label: 'Otra actividad',
    shortLabel: 'Otros',
    description: 'Otras acciones registradas en el negocio.',
    actions: [],
  },
};

export function getActionsForCategory(category: string | null | undefined): readonly string[] | undefined {
  if (!category || category === 'all') return undefined;
  const meta = AUDIT_CATEGORY_MAP[category as AuditCategoryKey];
  return meta && meta.actions.length > 0 ? meta.actions : undefined;
}

const CARACAS_TZ = 'America/Caracas';
const CARACAS_OFFSET = '-04:00';
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ROLE_LABELS: Record<string, string> = {
  owner: 'Propietario',
  admin: 'Administrador',
  cajero: 'Cajero',
  almacen: 'Almacén',
};

const PAYMENT_METHOD_LABELS: Record<string, string> = {
  cash_usd: 'Efectivo USD',
  cash_bs: 'Efectivo Bs.',
  pago_movil: 'Pago Móvil',
  transfer_bs: 'Transferencia Bs.',
  card: 'Tarjeta',
  usdt: 'USDT',
};

const CURRENCY_LABELS: Record<string, string> = {
  USD: 'USD',
  BS: 'Bs.',
  VES: 'Bs.',
  USDT: 'USDT',
  EUR: 'EUR',
};

const BILLING_PERIOD_LABELS: Record<string, string> = {
  monthly: 'Mensual',
  quarterly: 'Trimestral',
  semiannual: 'Semestral',
  annual: 'Anual',
};

const SUBSCRIPTION_STATUS_LABELS: Record<string, string> = {
  active: 'Activa',
  trialing: 'En prueba',
  scheduled: 'Programada',
  past_due: 'Vencida',
  suspended: 'Suspendida',
  cancelled: 'Cancelada',
  canceled: 'Cancelada',
  expired: 'Expirada',
};

const SUBSCRIPTION_MODE_LABELS: Record<string, string> = {
  immediate: 'Aplicación inmediata',
  scheduled: 'Programado al finalizar el período actual',
};

const ENTITY_TYPE_LABELS: Record<string, string> = {
  product: 'Producto',
  product_category: 'Categoría',
  customer: 'Cliente',
  supplier: 'Proveedor',
  delivery_note: 'Venta',
  delivery_note_refund: 'Devolución',
  cash_register_session: 'Sesión de caja',
  exchange_rate: 'Tasa de cambio',
  tenant: 'Negocio',
  tenant_membership: 'Miembro del equipo',
  tenant_invitation: 'Invitación',
  tenant_subscription: 'Suscripción',
};

const FIELD_LABELS: Record<string, string> = {
  name: 'Nombre',
  sku: 'Código interno',
  unit: 'Unidad',
  cost_usd: 'Costo',
  price_usd: 'Precio',
  min_stock_alert: 'Stock mínimo',
  quantity_decimals: 'Decimales en cantidad',
  category_id: 'Categoría',
  description: 'Descripción',
  document_id: 'Documento',
  rif_or_id: 'RIF o documento',
  rif: 'RIF',
  default_iva: 'IVA predeterminado',
  phone: 'Teléfono',
  email: 'Correo electrónico',
  address: 'Dirección',
  notes: 'Notas',
  is_active: 'Estado',
  role: 'Rol',
};

const HIDDEN_METADATA_KEYS = new Set([
  'id',
  'tenant_id',
  'user_id',
  'actor_id',
  'entity_id',
  'movement_id',
  'closure_id',
  'payment_id',
  'invitation_id',
  'delivery_note_id',
  'supplier_id',
  'plan_id',
  'billing_option_id',
  'previous_subscription_id',
  'replaced_pending_subscription_id',
  'previous_owner_user_id',
  'new_owner_user_id',
  'token',
  'token_hash',
  'invite_token',
  'activation_code',
  'password',
  'secret',
  'created_by_platform_admin',
  'delivery_channel',
  'activation_mode',
  'subscription_max_users',
  'active_members_before',
  'last_cash_usd',
  'movement_type',
  'before',
  'after',
]);

type ActionDescriptor = {
  category: AuditCategoryKey;
  severity: AuditSeverity;
  actionLabel: string;
  verbPhrase: string;
  entityTypeLabel: string | null;
  withEntityPhrase?: (entityName: string) => string;
};

const ACTION_CATALOG: Record<string, ActionDescriptor> = {
  // Ventas y cobros
  'sale.created': {
    category: 'sales',
    severity: 'normal',
    actionLabel: 'Venta registrada',
    verbPhrase: 'registró una venta',
    entityTypeLabel: 'Venta',
    withEntityPhrase: (entity) => `registró la ${entity}`,
  },
  'delivery_note.created': {
    category: 'sales',
    severity: 'normal',
    actionLabel: 'Venta registrada',
    verbPhrase: 'registró una venta',
    entityTypeLabel: 'Venta',
    withEntityPhrase: (entity) => `registró la ${entity}`,
  },
  'sale.voided': {
    category: 'sales',
    severity: 'critical',
    actionLabel: 'Venta anulada',
    verbPhrase: 'anuló una venta',
    entityTypeLabel: 'Venta',
    withEntityPhrase: (entity) => `anuló la ${entity}`,
  },
  'delivery_note.cancelled': {
    category: 'sales',
    severity: 'critical',
    actionLabel: 'Venta anulada',
    verbPhrase: 'anuló una venta',
    entityTypeLabel: 'Venta',
    withEntityPhrase: (entity) => `anuló la ${entity}`,
  },
  'delivery_note.voided': {
    category: 'sales',
    severity: 'critical',
    actionLabel: 'Venta anulada',
    verbPhrase: 'anuló una venta',
    entityTypeLabel: 'Venta',
    withEntityPhrase: (entity) => `anuló la ${entity}`,
  },
  'sale.refund_registered': {
    category: 'sales',
    severity: 'important',
    actionLabel: 'Devolución registrada',
    verbPhrase: 'registró una devolución',
    entityTypeLabel: 'Devolución',
    withEntityPhrase: (entity) => `registró una devolución en la ${entity}`,
  },
  'customer.payment_registered': {
    category: 'sales',
    severity: 'normal',
    actionLabel: 'Abono registrado',
    verbPhrase: 'registró un abono de cliente',
    entityTypeLabel: 'Cliente',
    withEntityPhrase: (entity) => `registró un abono de ${entity}`,
  },

  // Caja
  'cash_register.opened': {
    category: 'cash',
    severity: 'normal',
    actionLabel: 'Apertura de caja',
    verbPhrase: 'abrió la caja',
    entityTypeLabel: 'Caja',
  },
  cash_register_closed: {
    category: 'cash',
    severity: 'important',
    actionLabel: 'Cierre de caja',
    verbPhrase: 'cerró la caja',
    entityTypeLabel: 'Caja',
  },
  'cash_register.closed': {
    category: 'cash',
    severity: 'important',
    actionLabel: 'Cierre de caja',
    verbPhrase: 'cerró la caja',
    entityTypeLabel: 'Caja',
  },

  // Productos y categorías
  'product.created': {
    category: 'inventory',
    severity: 'normal',
    actionLabel: 'Producto agregado',
    verbPhrase: 'agregó un producto',
    entityTypeLabel: 'Producto',
    withEntityPhrase: (entity) => `agregó el producto ${entity}`,
  },
  'product.updated': {
    category: 'inventory',
    severity: 'normal',
    actionLabel: 'Producto actualizado',
    verbPhrase: 'actualizó un producto',
    entityTypeLabel: 'Producto',
    withEntityPhrase: (entity) => `actualizó el producto ${entity}`,
  },
  'product.activated': {
    category: 'inventory',
    severity: 'normal',
    actionLabel: 'Producto activado',
    verbPhrase: 'activó un producto',
    entityTypeLabel: 'Producto',
    withEntityPhrase: (entity) => `activó el producto ${entity}`,
  },
  'product.deactivated': {
    category: 'inventory',
    severity: 'important',
    actionLabel: 'Producto desactivado',
    verbPhrase: 'desactivó un producto',
    entityTypeLabel: 'Producto',
    withEntityPhrase: (entity) => `desactivó el producto ${entity}`,
  },
  'product.deleted': {
    category: 'inventory',
    severity: 'critical',
    actionLabel: 'Producto eliminado',
    verbPhrase: 'eliminó un producto',
    entityTypeLabel: 'Producto',
    withEntityPhrase: (entity) => `eliminó el producto ${entity}`,
  },
  'product_category.created': {
    category: 'inventory',
    severity: 'normal',
    actionLabel: 'Categoría creada',
    verbPhrase: 'creó una categoría de productos',
    entityTypeLabel: 'Categoría',
    withEntityPhrase: (entity) => `creó la categoría ${entity}`,
  },
  'product_category.updated': {
    category: 'inventory',
    severity: 'normal',
    actionLabel: 'Categoría actualizada',
    verbPhrase: 'actualizó una categoría de productos',
    entityTypeLabel: 'Categoría',
    withEntityPhrase: (entity) => `actualizó la categoría ${entity}`,
  },
  'product_category.deleted': {
    category: 'inventory',
    severity: 'critical',
    actionLabel: 'Categoría eliminada',
    verbPhrase: 'eliminó una categoría de productos',
    entityTypeLabel: 'Categoría',
    withEntityPhrase: (entity) => `eliminó la categoría ${entity}`,
  },

  // Movimientos de inventario
  'inventory.purchase_in': {
    category: 'inventory',
    severity: 'normal',
    actionLabel: 'Entrada de mercancía',
    verbPhrase: 'registró una entrada de mercancía',
    entityTypeLabel: 'Producto',
    withEntityPhrase: (entity) => `registró entrada de stock para ${entity}`,
  },
  'inventory.waste': {
    category: 'inventory',
    severity: 'important',
    actionLabel: 'Merma de inventario',
    verbPhrase: 'registró una merma de inventario',
    entityTypeLabel: 'Producto',
    withEntityPhrase: (entity) => `registró una merma en ${entity}`,
  },
  'inventory.internal_use': {
    category: 'inventory',
    severity: 'normal',
    actionLabel: 'Consumo interno',
    verbPhrase: 'registró un consumo interno',
    entityTypeLabel: 'Producto',
    withEntityPhrase: (entity) => `registró consumo interno de ${entity}`,
  },
  'inventory.adjustment': {
    category: 'inventory',
    severity: 'important',
    actionLabel: 'Ajuste de inventario',
    verbPhrase: 'ajustó el stock de un producto',
    entityTypeLabel: 'Producto',
    withEntityPhrase: (entity) => `ajustó el stock de ${entity}`,
  },

  // Proveedores
  'supplier.created': {
    category: 'inventory',
    severity: 'normal',
    actionLabel: 'Proveedor registrado',
    verbPhrase: 'registró un proveedor',
    entityTypeLabel: 'Proveedor',
    withEntityPhrase: (entity) => `registró al proveedor ${entity}`,
  },
  'supplier.updated': {
    category: 'inventory',
    severity: 'normal',
    actionLabel: 'Proveedor actualizado',
    verbPhrase: 'actualizó un proveedor',
    entityTypeLabel: 'Proveedor',
    withEntityPhrase: (entity) => `actualizó al proveedor ${entity}`,
  },
  'supplier.activated': {
    category: 'inventory',
    severity: 'normal',
    actionLabel: 'Proveedor activado',
    verbPhrase: 'activó un proveedor',
    entityTypeLabel: 'Proveedor',
    withEntityPhrase: (entity) => `activó al proveedor ${entity}`,
  },
  'supplier.deactivated': {
    category: 'inventory',
    severity: 'important',
    actionLabel: 'Proveedor desactivado',
    verbPhrase: 'desactivó un proveedor',
    entityTypeLabel: 'Proveedor',
    withEntityPhrase: (entity) => `desactivó al proveedor ${entity}`,
  },

  // Clientes
  'customer.created': {
    category: 'customers',
    severity: 'normal',
    actionLabel: 'Cliente registrado',
    verbPhrase: 'registró un cliente',
    entityTypeLabel: 'Cliente',
    withEntityPhrase: (entity) => `registró al cliente ${entity}`,
  },
  'customer.updated': {
    category: 'customers',
    severity: 'normal',
    actionLabel: 'Cliente actualizado',
    verbPhrase: 'actualizó los datos de un cliente',
    entityTypeLabel: 'Cliente',
    withEntityPhrase: (entity) => `actualizó los datos de ${entity}`,
  },
  'customer.activated': {
    category: 'customers',
    severity: 'normal',
    actionLabel: 'Cliente activado',
    verbPhrase: 'reactivó un cliente',
    entityTypeLabel: 'Cliente',
    withEntityPhrase: (entity) => `reactivó al cliente ${entity}`,
  },
  'customer.deactivated': {
    category: 'customers',
    severity: 'important',
    actionLabel: 'Cliente desactivado',
    verbPhrase: 'desactivó un cliente',
    entityTypeLabel: 'Cliente',
    withEntityPhrase: (entity) => `desactivó al cliente ${entity}`,
  },

  // Equipo y permisos
  'membership.created': {
    category: 'team',
    severity: 'normal',
    actionLabel: 'Miembro incorporado',
    verbPhrase: 'incorporó un miembro al equipo',
    entityTypeLabel: 'Miembro',
    withEntityPhrase: (entity) => `incorporó a ${entity} al equipo`,
  },
  'member.added': {
    category: 'team',
    severity: 'normal',
    actionLabel: 'Miembro incorporado',
    verbPhrase: 'incorporó un miembro al equipo',
    entityTypeLabel: 'Miembro',
    withEntityPhrase: (entity) => `incorporó a ${entity} al equipo`,
  },
  'membership.role_changed': {
    category: 'team',
    severity: 'important',
    actionLabel: 'Cambio de rol',
    verbPhrase: 'cambió el rol de un miembro',
    entityTypeLabel: 'Miembro',
    withEntityPhrase: (entity) => `cambió el rol de ${entity}`,
  },
  'member.role_updated': {
    category: 'team',
    severity: 'important',
    actionLabel: 'Cambio de rol',
    verbPhrase: 'cambió el rol de un miembro',
    entityTypeLabel: 'Miembro',
    withEntityPhrase: (entity) => `cambió el rol de ${entity}`,
  },
  'membership.activated': {
    category: 'team',
    severity: 'normal',
    actionLabel: 'Acceso reactivado',
    verbPhrase: 'reactivó el acceso de un miembro',
    entityTypeLabel: 'Miembro',
    withEntityPhrase: (entity) => `reactivó el acceso de ${entity}`,
  },
  'member.activated': {
    category: 'team',
    severity: 'normal',
    actionLabel: 'Acceso reactivado',
    verbPhrase: 'reactivó el acceso de un miembro',
    entityTypeLabel: 'Miembro',
    withEntityPhrase: (entity) => `reactivó el acceso de ${entity}`,
  },
  'membership.deactivated': {
    category: 'team',
    severity: 'critical',
    actionLabel: 'Acceso revocado',
    verbPhrase: 'revocó el acceso de un miembro',
    entityTypeLabel: 'Miembro',
    withEntityPhrase: (entity) => `revocó el acceso de ${entity}`,
  },
  'member.deactivated': {
    category: 'team',
    severity: 'critical',
    actionLabel: 'Acceso revocado',
    verbPhrase: 'revocó el acceso de un miembro',
    entityTypeLabel: 'Miembro',
    withEntityPhrase: (entity) => `revocó el acceso de ${entity}`,
  },
  'member.invited': {
    category: 'team',
    severity: 'normal',
    actionLabel: 'Invitación emitida',
    verbPhrase: 'invitó a un miembro al equipo',
    entityTypeLabel: 'Invitación',
    withEntityPhrase: (entity) => `invitó a ${entity} al equipo`,
  },
  'member.invitation_accepted': {
    category: 'team',
    severity: 'normal',
    actionLabel: 'Acceso activado',
    verbPhrase: 'activó su acceso al negocio',
    entityTypeLabel: 'Miembro',
  },
  'member.invitation_revoked': {
    category: 'team',
    severity: 'important',
    actionLabel: 'Invitación revocada',
    verbPhrase: 'revocó una invitación pendiente',
    entityTypeLabel: 'Invitación',
    withEntityPhrase: (entity) => `revocó la invitación de ${entity}`,
  },
  'member.invitation_rejected': {
    category: 'team',
    severity: 'normal',
    actionLabel: 'Invitación rechazada',
    verbPhrase: 'rechazó una invitación',
    entityTypeLabel: 'Invitación',
  },
  'owner.activation_code_issued': {
    category: 'team',
    severity: 'important',
    actionLabel: 'Código de propietario emitido',
    verbPhrase: 'generó el código de activación del propietario',
    entityTypeLabel: 'Invitación',
    withEntityPhrase: (entity) => `generó el código de propietario para ${entity}`,
  },
  'owner.activation_completed': {
    category: 'team',
    severity: 'important',
    actionLabel: 'Propietario activado',
    verbPhrase: 'completó su activación como propietario',
    entityTypeLabel: 'Propietario',
  },
  'tenant.ownership_transferred': {
    category: 'team',
    severity: 'critical',
    actionLabel: 'Propiedad transferida',
    verbPhrase: 'transfirió la propiedad del negocio',
    entityTypeLabel: 'Negocio',
    withEntityPhrase: (entity) => `transfirió la propiedad del negocio a ${entity}`,
  },

  // Negocio, tasas y suscripción
  'exchange_rate.created': {
    category: 'settings',
    severity: 'normal',
    actionLabel: 'Tasa de cambio registrada',
    verbPhrase: 'registró una nueva tasa de cambio',
    entityTypeLabel: 'Tasa de cambio',
    withEntityPhrase: (entity) => `registró una tasa de cambio (${entity})`,
  },
  'tenant.settings_updated': {
    category: 'settings',
    severity: 'important',
    actionLabel: 'Configuración actualizada',
    verbPhrase: 'actualizó la configuración del negocio',
    entityTypeLabel: 'Negocio',
  },
  'tenant.created': {
    category: 'settings',
    severity: 'normal',
    actionLabel: 'Negocio creado',
    verbPhrase: 'creó el negocio',
    entityTypeLabel: 'Negocio',
    withEntityPhrase: (entity) => `creó el negocio ${entity}`,
  },
  'tenant.activated': {
    category: 'settings',
    severity: 'important',
    actionLabel: 'Negocio activado',
    verbPhrase: 'activó el negocio',
    entityTypeLabel: 'Negocio',
  },
  'tenant.deactivated': {
    category: 'settings',
    severity: 'critical',
    actionLabel: 'Negocio desactivado',
    verbPhrase: 'desactivó el negocio',
    entityTypeLabel: 'Negocio',
  },
  'subscription.upgrade_requested': {
    category: 'settings',
    severity: 'normal',
    actionLabel: 'Solicitud de mejora de plan',
    verbPhrase: 'solicitó una mejora de plan',
    entityTypeLabel: 'Suscripción',
  },
  'subscription.renewal_requested': {
    category: 'settings',
    severity: 'normal',
    actionLabel: 'Solicitud de renovación',
    verbPhrase: 'solicitó la renovación de la suscripción',
    entityTypeLabel: 'Suscripción',
  },
  'subscription.assigned': {
    category: 'settings',
    severity: 'normal',
    actionLabel: 'Plan asignado',
    verbPhrase: 'asignó el plan de suscripción',
    entityTypeLabel: 'Suscripción',
  },
  'subscription.replaced': {
    category: 'settings',
    severity: 'important',
    actionLabel: 'Plan actualizado',
    verbPhrase: 'actualizó el plan de suscripción',
    entityTypeLabel: 'Suscripción',
  },
  'subscription.status_changed': {
    category: 'settings',
    severity: 'important',
    actionLabel: 'Estado de suscripción',
    verbPhrase: 'cambió el estado de la suscripción',
    entityTypeLabel: 'Suscripción',
  },
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function asCleanString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || UUID_RE.test(trimmed)) return null;
  return trimmed;
}

function asFiniteNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

export function formatCurrencyAmount(amount: number, currency: string = 'USD'): string {
  const normalized = currency.toUpperCase();
  const formatted = new Intl.NumberFormat('es-VE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);

  if (normalized === 'USD') return `$${formatted}`;
  if (normalized === 'BS' || normalized === 'VES') return `Bs. ${formatted}`;
  if (normalized === 'USDT') return `${formatted} USDT`;
  if (normalized === 'EUR') return `€${formatted}`;
  return `${formatted} ${CURRENCY_LABELS[normalized] ?? normalized}`;
}

export function formatQuantity(value: number, showSign = false): string {
  const formatted = new Intl.NumberFormat('es-VE', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 3,
  }).format(Math.abs(value));
  if (showSign) {
    if (value > 0) return `+${formatted}`;
    if (value < 0) return `-${formatted}`;
  }
  return value < 0 ? `-${formatted}` : formatted;
}

function formatDateReadable(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return 'Fecha no disponible';
  return new Intl.DateTimeFormat('es-VE', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: CARACAS_TZ,
  }).format(new Date(ms));
}

function formatDateTimeReadable(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return 'Fecha no disponible';
  return new Intl.DateTimeFormat('es-VE', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: CARACAS_TZ,
  }).format(new Date(ms));
}

function formatTimeReadable(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  return new Intl.DateTimeFormat('es-VE', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: CARACAS_TZ,
  }).format(new Date(ms));
}

export function getCaracasDateKey(dateInput: Date | string | number): string {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(date.getTime())) return 'unknown';
  const parts = new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: CARACAS_TZ,
  }).formatToParts(date);
  const year = parts.find((p) => p.type === 'year')?.value ?? '1970';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

export function caracasDayStartIso(dateKey: string): string {
  return new Date(`${dateKey}T00:00:00${CARACAS_OFFSET}`).toISOString();
}

export function caracasNextDayStartIso(dateKey: string): string {
  const startMs = Date.parse(`${dateKey}T00:00:00${CARACAS_OFFSET}`);
  return new Date(startMs + 24 * 60 * 60 * 1000).toISOString();
}

export function resolveAuditPeriodRange(
  preset: AuditPeriodPreset,
  customFrom: string,
  customTo: string,
  nowMs: number = Date.now()
): {
  preset: AuditPeriodPreset;
  from: string;
  to: string;
  fromIso?: string;
  toIso?: string;
  label: string;
} {
  const todayKey = getCaracasDateKey(nowMs);
  const todayStartMs = Date.parse(`${todayKey}T00:00:00${CARACAS_OFFSET}`);

  if (preset === 'today') {
    return {
      preset,
      from: todayKey,
      to: todayKey,
      fromIso: new Date(todayStartMs).toISOString(),
      toIso: new Date(todayStartMs + 24 * 60 * 60 * 1000).toISOString(),
      label: 'Hoy',
    };
  }

  if (preset === '7d') {
    const startKey = getCaracasDateKey(todayStartMs - 6 * 24 * 60 * 60 * 1000);
    return {
      preset,
      from: startKey,
      to: todayKey,
      fromIso: caracasDayStartIso(startKey),
      toIso: caracasNextDayStartIso(todayKey),
      label: 'Últimos 7 días',
    };
  }

  if (preset === '30d') {
    const startKey = getCaracasDateKey(todayStartMs - 29 * 24 * 60 * 60 * 1000);
    return {
      preset,
      from: startKey,
      to: todayKey,
      fromIso: caracasDayStartIso(startKey),
      toIso: caracasNextDayStartIso(todayKey),
      label: 'Últimos 30 días',
    };
  }

  if (preset === 'month') {
    const startKey = `${todayKey.slice(0, 7)}-01`;
    return {
      preset,
      from: startKey,
      to: todayKey,
      fromIso: caracasDayStartIso(startKey),
      toIso: caracasNextDayStartIso(todayKey),
      label: 'Mes actual',
    };
  }

  const validFrom = customFrom && DATE_RE.test(customFrom) ? customFrom : '';
  const validTo = customTo && DATE_RE.test(customTo) ? customTo : '';

  if (validFrom || validTo) {
    const label =
      validFrom && validTo
        ? `${formatDateReadable(`${validFrom}T12:00:00${CARACAS_OFFSET}`)} – ${formatDateReadable(`${validTo}T12:00:00${CARACAS_OFFSET}`)}`
        : validFrom
          ? `Desde ${formatDateReadable(`${validFrom}T12:00:00${CARACAS_OFFSET}`)}`
          : `Hasta ${formatDateReadable(`${validTo}T12:00:00${CARACAS_OFFSET}`)}`;
    return {
      preset: 'custom',
      from: validFrom,
      to: validTo,
      fromIso: validFrom ? caracasDayStartIso(validFrom) : undefined,
      toIso: validTo ? caracasNextDayStartIso(validTo) : undefined,
      label,
    };
  }

  return {
    preset: 'all',
    from: '',
    to: '',
    label: 'Todo el historial',
  };
}

export function resolveDateGroup(
  isoString: string,
  nowMs: number = Date.now()
): { key: string; label: string } {
  const eventKey = getCaracasDateKey(isoString);
  if (eventKey === 'unknown') {
    return { key: 'earlier', label: 'Fechas anteriores' };
  }

  const todayKey = getCaracasDateKey(nowMs);
  if (eventKey === todayKey) {
    return { key: 'today', label: 'Hoy' };
  }

  const todayStartMs = Date.parse(`${todayKey}T00:00:00${CARACAS_OFFSET}`);
  const yesterdayKey = getCaracasDateKey(todayStartMs - 24 * 60 * 60 * 1000);
  if (eventKey === yesterdayKey) {
    return { key: 'yesterday', label: 'Ayer' };
  }

  const eventStartMs = Date.parse(`${eventKey}T00:00:00${CARACAS_OFFSET}`);
  const diffDays = Math.round((todayStartMs - eventStartMs) / (24 * 60 * 60 * 1000));
  if (diffDays > 1 && diffDays <= 6) {
    return { key: 'this_week', label: 'Esta semana' };
  }

  const formatted = new Intl.DateTimeFormat('es-VE', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: CARACAS_TZ,
  }).format(new Date(eventStartMs + 12 * 60 * 60 * 1000));

  return {
    key: eventKey,
    label: formatted.charAt(0).toUpperCase() + formatted.slice(1),
  };
}

function getInitials(label: string): string {
  const clean = label.trim();
  if (!clean) return 'ME';
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]![0] ?? ''}${parts[1]![0] ?? ''}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

function resolveHumanActor(
  log: Pick<AuditLogWithActor, 'actor_id' | 'action' | 'metadata' | 'profiles'>,
  lookup: AuditEntityLookup
): { name: string; initials: string; kind: 'member' | 'system' | 'platform' } {
  const resolved = resolveAuditActorLabel(log, lookup.membersById);
  if (resolved === 'Sistema') {
    return { name: 'Sistema', initials: 'SI', kind: 'system' };
  }
  if (resolved === 'Administrador de plataforma') {
    return { name: 'Administrador de plataforma', initials: 'AP', kind: 'platform' };
  }
  if (resolved === 'Usuario del sistema' || UUID_RE.test(resolved)) {
    return { name: 'Un miembro del equipo', initials: 'ME', kind: 'member' };
  }
  return { name: resolved, initials: getInitials(resolved), kind: 'member' };
}

function resolveMemberNameByUserId(
  userId: unknown,
  lookup: AuditEntityLookup
): string | null {
  if (typeof userId !== 'string' || !lookup.membersById) return null;
  const member = lookup.membersById.get(userId);
  if (!member) return null;
  const name = member.full_name?.trim();
  if (name && !UUID_RE.test(name)) return name;
  const email = member.email?.trim();
  if (email) return email;
  return null;
}

function resolveEntityName(
  log: Pick<AuditLogWithActor, 'action' | 'entity_type' | 'entity_id' | 'metadata'>,
  meta: Record<string, unknown>,
  lookup: AuditEntityLookup
): string | null {
  const after = isPlainObject(meta.after) ? meta.after : null;
  const before = isPlainObject(meta.before) ? meta.before : null;

  // Ventas
  if (
    log.action.startsWith('sale.') ||
    log.action.startsWith('delivery_note.') ||
    log.entity_type === 'delivery_note'
  ) {
    const correlative = asFiniteNumber(meta.correlative_number);
    if (correlative !== null) {
      return `venta #${correlative}`;
    }
    const noteId =
      typeof meta.delivery_note_id === 'string'
        ? meta.delivery_note_id
        : log.entity_type === 'delivery_note'
          ? log.entity_id
          : null;
    if (noteId && lookup.deliveryNotesById?.has(noteId)) {
      return lookup.deliveryNotesById.get(noteId) ?? null;
    }
  }

  // Tasas de cambio
  if (log.action === 'exchange_rate.created' || log.entity_type === 'exchange_rate') {
    const code = asCleanString(meta.currency_code);
    const rate = asFiniteNumber(meta.rate_value);
    if (code && rate !== null) {
      const formattedRate = new Intl.NumberFormat('es-VE', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 4,
      }).format(rate);
      return `${CURRENCY_LABELS[code.toUpperCase()] ?? code.toUpperCase()} a Bs. ${formattedRate}`;
    }
    if (code) return CURRENCY_LABELS[code.toUpperCase()] ?? code.toUpperCase();
  }

  // Equipo y transferencias
  if (log.action === 'tenant.ownership_transferred') {
    return resolveMemberNameByUserId(meta.new_owner_user_id, lookup);
  }
  if (
    log.entity_type === 'tenant_membership' ||
    log.action.startsWith('membership.') ||
    log.action.startsWith('member.') ||
    log.action.startsWith('owner.')
  ) {
    const memberName = resolveMemberNameByUserId(meta.user_id, lookup);
    if (memberName) return memberName;
    const email = asCleanString(meta.email);
    if (email) return email;
  }

  // Nombre directo en metadata (after > root > before)
  const directName =
    asCleanString(after?.name) ?? asCleanString(meta.name) ?? asCleanString(before?.name);
  if (directName) return directName;

  // Lookup por tabla de entidad (sin N+1, resuelto en lote)
  if (log.entity_id) {
    if (log.entity_type === 'product') {
      return lookup.productsById?.get(log.entity_id) ?? null;
    }
    if (log.entity_type === 'customer') {
      return lookup.customersById?.get(log.entity_id) ?? null;
    }
    if (log.entity_type === 'supplier') {
      return lookup.suppliersById?.get(log.entity_id) ?? null;
    }
    if (log.entity_type === 'product_category') {
      return lookup.categoriesById?.get(log.entity_id) ?? null;
    }
  }

  return null;
}

function resolveProductUnitForEvent(
  log: Pick<AuditLogWithActor, 'entity_type' | 'entity_id'>,
  meta: Record<string, unknown>,
  lookup: AuditEntityLookup,
  side?: 'before' | 'after'
): string | null {
  const before = isPlainObject(meta.before) ? meta.before : null;
  const after = isPlainObject(meta.after) ? meta.after : null;
  const preferred = side === 'before' ? before : side === 'after' ? after : null;

  const candidates = [
    preferred?.unit,
    after?.unit,
    meta.unit,
    before?.unit,
    log.entity_type === 'product' && log.entity_id
      ? lookup.productUnitsById?.get(log.entity_id)
      : null,
  ];
  for (const candidate of candidates) {
    const clean = asCleanString(candidate);
    if (clean) return clean;
  }
  return null;
}

function formatQuantityWithUnit(num: number, unit: string | null, signed = false): string {
  return `${formatQuantity(num, signed)} ${unit ?? 'unidades'}`;
}

function formatFieldValue(
  key: string,
  value: unknown,
  lookup: AuditEntityLookup,
  unitOverride?: string | null
): string {
  if (value === null || value === undefined || value === '') {
    return 'Sin definir';
  }

  if (key === 'category_id') {
    if (typeof value === 'string') {
      return lookup.categoriesById?.get(value) ?? 'Categoría asignada';
    }
    return 'Sin categoría';
  }

  if (key === 'cost_usd' || key === 'price_usd') {
    const num = asFiniteNumber(value);
    return num !== null ? formatCurrencyAmount(num, 'USD') : 'Sin definir';
  }

  if (key === 'default_iva') {
    const num = asFiniteNumber(value);
    return num !== null ? `${formatQuantity(num)}%` : 'Sin definir';
  }

  if (key === 'min_stock_alert') {
    const num = asFiniteNumber(value);
    return num !== null ? formatQuantityWithUnit(num, unitOverride ?? null) : 'Sin alerta';
  }

  if (key === 'quantity_decimals') {
    const num = asFiniteNumber(value);
    if (num === 0) return 'Números enteros';
    return num !== null ? `${num} decimales` : 'Sin definir';
  }

  if (key === 'is_active') {
    return value === true ? 'Activo' : 'Inactivo';
  }

  if (key === 'role' && typeof value === 'string') {
    return ROLE_LABELS[value] ?? 'Miembro';
  }

  if (typeof value === 'boolean') {
    return value ? 'Sí' : 'No';
  }

  if (typeof value === 'number') {
    return formatQuantity(value);
  }

  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return 'Sin definir';
    if (UUID_RE.test(trimmed)) return 'Elemento relacionado';
    return trimmed;
  }

  return 'Actualizado';
}

function formatStatusValue(value: unknown, isSubscription = false): string {
  if (typeof value === 'boolean') {
    return value ? 'Activo' : 'Inactivo';
  }
  if (typeof value === 'string') {
    const lower = value.trim().toLowerCase();
    if (isSubscription && SUBSCRIPTION_STATUS_LABELS[lower]) {
      return SUBSCRIPTION_STATUS_LABELS[lower]!;
    }
    if (lower === 'active' || lower === 'true') return 'Activo';
    if (lower === 'inactive' || lower === 'false') return 'Inactivo';
    if (SUBSCRIPTION_STATUS_LABELS[lower]) return SUBSCRIPTION_STATUS_LABELS[lower]!;
  }
  return 'Actualizado';
}

function extractReadableChanges(
  log: Pick<AuditLogWithActor, 'action' | 'entity_type' | 'entity_id'>,
  meta: Record<string, unknown>,
  lookup: AuditEntityLookup
): AuditChangeItem[] {
  const changes: AuditChangeItem[] = [];
  const beforeUnit = resolveProductUnitForEvent(log, meta, lookup, 'before');
  const afterUnit = resolveProductUnitForEvent(log, meta, lookup, 'after');
  const eventUnit = afterUnit ?? beforeUnit;

  // 1. Pares before / after estructurados
  if (isPlainObject(meta.before) && isPlainObject(meta.after)) {
    const keys = new Set([...Object.keys(meta.before), ...Object.keys(meta.after)]);
    for (const key of keys) {
      if (HIDDEN_METADATA_KEYS.has(key)) continue;
      if (key.endsWith('_id') && key !== 'category_id' && key !== 'document_id' && key !== 'rif_or_id') {
        continue;
      }

      const rawBefore = meta.before[key];
      const rawAfter = meta.after[key];

      // Si category_id no se puede resolver en ninguno de los dos lados y ambos son UUID, omitir para no mostrar nada técnico
      if (key === 'category_id') {
        const hasBeforeLookup =
          rawBefore == null ||
          (typeof rawBefore === 'string' && Boolean(lookup.categoriesById?.has(rawBefore)));
        const hasAfterLookup =
          rawAfter == null ||
          (typeof rawAfter === 'string' && Boolean(lookup.categoriesById?.has(rawAfter)));
        if (!hasBeforeLookup && !hasAfterLookup) continue;
      }

      const normBefore = rawBefore ?? null;
      const normAfter = rawAfter ?? null;
      if (String(normBefore) === String(normAfter)) continue;

      const label = FIELD_LABELS[key];
      if (!label) continue;

      changes.push({
        label,
        before: formatFieldValue(key, rawBefore, lookup, beforeUnit),
        after: formatFieldValue(key, rawAfter, lookup, afterUnit),
      });
    }
  }

  // 2. Stock anterior / nuevo
  const stockBefore = asFiniteNumber(meta.stock_before);
  const stockAfter = asFiniteNumber(meta.stock_after);
  if (stockBefore !== null && stockAfter !== null && stockBefore !== stockAfter) {
    changes.push({
      label: 'Existencia',
      before: formatQuantityWithUnit(stockBefore, eventUnit),
      after: formatQuantityWithUnit(stockAfter, eventUnit),
    });
  }

  // 3. Cambio de rol
  if (typeof meta.previous_role === 'string' && typeof meta.new_role === 'string') {
    changes.push({
      label: 'Rol',
      before: ROLE_LABELS[meta.previous_role] ?? 'Rol anterior',
      after: ROLE_LABELS[meta.new_role] ?? 'Nuevo rol',
    });
  }

  // 4. Cambio de estado
  if (meta.previous_status !== undefined && meta.new_status !== undefined) {
    const isSub = log.entity_type === 'tenant_subscription' || log.action.startsWith('subscription.');
    changes.push({
      label: 'Estado',
      before: formatStatusValue(meta.previous_status, isSub),
      after: formatStatusValue(meta.new_status, isSub),
    });
  }

  // 5. Transferencia de propiedad
  if (log.action === 'tenant.ownership_transferred') {
    if (typeof meta.previous_target_role === 'string' && typeof meta.new_owner_role === 'string') {
      changes.push({
        label: 'Rol del nuevo propietario',
        before: ROLE_LABELS[meta.previous_target_role] ?? 'Miembro',
        after: ROLE_LABELS[meta.new_owner_role] ?? 'Propietario',
      });
    }
    if (typeof meta.previous_owner_new_role === 'string') {
      changes.push({
        label: 'Rol del propietario anterior',
        before: 'Propietario',
        after: ROLE_LABELS[meta.previous_owner_new_role] ?? 'Administrador',
      });
    }
  }

  return changes;
}

function extractReadableFacts(
  log: Pick<AuditLogWithActor, 'action' | 'entity_type' | 'entity_id'>,
  meta: Record<string, unknown>,
  lookup: AuditEntityLookup
): AuditFactItem[] {
  const facts: AuditFactItem[] = [];
  const push = (label: string, value: string | null | undefined) => {
    const clean = value?.trim();
    if (!clean || UUID_RE.test(clean)) return;
    facts.push({ label, value: clean });
  };

  // Ventas
  if (log.action === 'sale.created' || log.action === 'delivery_note.created') {
    const total = asFiniteNumber(meta.total_usd);
    const paid = asFiniteNumber(meta.paid_usd);
    const cash = asFiniteNumber(meta.cash_usd);
    const electronic = asFiniteNumber(meta.electronic_usd);
    const changeUsd = asFiniteNumber(meta.change_usd);
    const changeOriginal = asFiniteNumber(meta.change_amount_original);
    const changeCurrency = asCleanString(meta.change_currency);

    if (total !== null) push('Total de la venta', formatCurrencyAmount(total, 'USD'));
    if (paid !== null) push('Monto cobrado', formatCurrencyAmount(paid, 'USD'));
    if (cash !== null && cash > 0) push('Cobrado en efectivo', formatCurrencyAmount(cash, 'USD'));
    if (electronic !== null && electronic > 0) {
      push('Cobrado por medios electrónicos', formatCurrencyAmount(electronic, 'USD'));
    }
    if (changeOriginal !== null && changeOriginal > 0 && changeCurrency) {
      push('Vuelto entregado', formatCurrencyAmount(changeOriginal, changeCurrency));
    } else if (changeUsd !== null && changeUsd > 0) {
      push('Vuelto entregado', formatCurrencyAmount(changeUsd, 'USD'));
    }
    return facts;
  }

  if (
    log.action === 'sale.voided' ||
    log.action === 'delivery_note.cancelled' ||
    log.action === 'delivery_note.voided'
  ) {
    const total = asFiniteNumber(meta.total_usd);
    const reason = asCleanString(meta.void_reason) ?? asCleanString(meta.reason);
    if (total !== null) push('Monto de la venta anulada', formatCurrencyAmount(total, 'USD'));
    if (reason) push('Motivo de anulación', reason);
    return facts;
  }

  if (log.action === 'sale.refund_registered') {
    const amountOrig = asFiniteNumber(meta.amount_original);
    const currency = asCleanString(meta.currency) ?? 'USD';
    const amountUsd = asFiniteNumber(meta.amount_usd_equivalent);
    const method = asCleanString(meta.method);
    const reason = asCleanString(meta.reason);

    if (amountOrig !== null) push('Monto devuelto', formatCurrencyAmount(amountOrig, currency));
    if (amountUsd !== null && currency.toUpperCase() !== 'USD') {
      push('Equivalente en dólares', formatCurrencyAmount(amountUsd, 'USD'));
    }
    if (method) push('Medio de devolución', PAYMENT_METHOD_LABELS[method] ?? 'Medio registrado');
    if (reason) push('Motivo de devolución', reason);
    return facts;
  }

  // Abono de cliente
  if (log.action === 'customer.payment_registered') {
    const amount = asFiniteNumber(meta.amount_usd);
    const applied = asFiniteNumber(meta.applied_to_debt_usd);
    const over = asFiniteNumber(meta.added_to_overpayment_usd);
    if (amount !== null) push('Monto recibido', formatCurrencyAmount(amount, 'USD'));
    if (applied !== null && applied > 0) {
      push('Aplicado a saldo pendiente', formatCurrencyAmount(applied, 'USD'));
    }
    if (over !== null && over > 0) {
      push('Saldo a favor', formatCurrencyAmount(over, 'USD'));
    }
    return facts;
  }

  // Caja
  if (log.action === 'cash_register.opened') {
    const openUsd = asFiniteNumber(meta.opening_cash_usd);
    const openBs = asFiniteNumber(meta.opening_cash_bs);
    const rate = asFiniteNumber(meta.opening_rate_bcv_usd);
    if (openUsd !== null) push('Fondo inicial en dólares', formatCurrencyAmount(openUsd, 'USD'));
    if (openBs !== null) push('Fondo inicial en bolívares', formatCurrencyAmount(openBs, 'BS'));
    if (rate !== null && rate > 0) {
      push('Tasa de referencia al abrir', formatCurrencyAmount(rate, 'BS'));
    }
    return facts;
  }

  if (log.action === 'cash_register_closed' || log.action === 'cash_register.closed') {
    const expected = asFiniteNumber(meta.total_expected_usd);
    const counted = asFiniteNumber(meta.total_counted_usd);
    const diff = asFiniteNumber(meta.total_diff_usd);
    const rate = asFiniteNumber(meta.closing_rate_bcv_usd);
    if (expected !== null) push('Total esperado', formatCurrencyAmount(expected, 'USD'));
    if (counted !== null) push('Total contado en arqueo', formatCurrencyAmount(counted, 'USD'));
    if (diff !== null) {
      const diffText =
        Math.abs(diff) < 0.005
          ? 'Cuadrado ($0,00)'
          : `${diff > 0 ? 'Sobrante de ' : 'Faltante de '}${formatCurrencyAmount(Math.abs(diff), 'USD')}`;
      push('Resultado del arqueo', diffText);
    }
    if (rate !== null && rate > 0) {
      push('Tasa de cierre', formatCurrencyAmount(rate, 'BS'));
    }
    return facts;
  }

  // Inventario
  if (log.action.startsWith('inventory.')) {
    const delta = asFiniteNumber(meta.qty_delta);
    const unitCost = asFiniteNumber(meta.unit_cost_usd);
    const supplierId = typeof meta.supplier_id === 'string' ? meta.supplier_id : null;
    const notes = asCleanString(meta.notes);
    const unit = resolveProductUnitForEvent(log, meta, lookup);

    if (delta !== null) {
      push('Variación de cantidad', formatQuantityWithUnit(delta, unit, true));
    }
    if (unitCost !== null) push('Costo unitario', formatCurrencyAmount(unitCost, 'USD'));
    if (supplierId && lookup.suppliersById?.has(supplierId)) {
      push('Proveedor', lookup.suppliersById.get(supplierId));
    }
    if (notes) push('Observaciones', notes);
    return facts;
  }

  // Creación de producto
  if (log.action === 'product.created') {
    const price = asFiniteNumber(meta.price_usd);
    const cost = asFiniteNumber(meta.cost_usd);
    const sku = asCleanString(meta.sku);
    const unit = resolveProductUnitForEvent(log, meta, lookup);
    const minAlert = asFiniteNumber(meta.min_stock_alert);
    const categoryId = typeof meta.category_id === 'string' ? meta.category_id : null;

    if (price !== null) push('Precio de venta', formatCurrencyAmount(price, 'USD'));
    if (cost !== null) push('Costo', formatCurrencyAmount(cost, 'USD'));
    if (sku) push('Código interno', sku);
    if (unit) push('Unidad de medida', unit);
    if (minAlert !== null) push('Stock mínimo', formatQuantityWithUnit(minAlert, unit));
    if (categoryId && lookup.categoriesById?.has(categoryId)) {
      push('Categoría', lookup.categoriesById.get(categoryId));
    }
    return facts;
  }

  // Creación de cliente o proveedor o categoría
  if (log.action === 'customer.created') {
    push('Documento', asCleanString(meta.document_id));
    return facts;
  }

  if (log.action === 'supplier.created') {
    push('RIF o documento', asCleanString(meta.rif_or_id));
    return facts;
  }

  if (log.action === 'product_category.created' || log.action === 'product_category.deleted') {
    push('Descripción', asCleanString(meta.description));
    return facts;
  }

  // Tasas de cambio
  if (log.action === 'exchange_rate.created') {
    const code = asCleanString(meta.currency_code);
    const rate = asFiniteNumber(meta.rate_value);
    const sourceNote = asCleanString(meta.source_note);
    if (code) push('Moneda', CURRENCY_LABELS[code.toUpperCase()] ?? code.toUpperCase());
    if (rate !== null) {
      push(
        'Valor registrado',
        `Bs. ${new Intl.NumberFormat('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 4 }).format(rate)}`
      );
    }
    if (sourceNote) push('Referencia', sourceNote);
    return facts;
  }

  // Equipo e invitaciones
  if (
    log.action.startsWith('member.') ||
    log.action.startsWith('membership.') ||
    log.action.startsWith('owner.')
  ) {
    const email = asCleanString(meta.email);
    const role = asCleanString(meta.role);
    const expiresAt = asCleanString(meta.expires_at);
    if (email) push('Correo', email);
    if (role && ROLE_LABELS[role]) push('Rol asignado', ROLE_LABELS[role]);
    if (expiresAt) push('Vigencia hasta', formatDateReadable(expiresAt));
    return facts;
  }

  // Suscripción y negocio
  if (log.action.startsWith('subscription.') || log.action.startsWith('tenant.')) {
    const mode = asCleanString(meta.mode);
    const billingPeriod = asCleanString(meta.billing_period);
    const status = asCleanString(meta.status);
    const reason = asCleanString(meta.reason);
    const startsAt = asCleanString(meta.starts_at);
    const expiresAt = asCleanString(meta.expires_at);
    const rif = asCleanString(meta.rif);
    const iva = asFiniteNumber(meta.default_iva);

    if (mode && SUBSCRIPTION_MODE_LABELS[mode]) push('Modalidad', SUBSCRIPTION_MODE_LABELS[mode]);
    if (billingPeriod && BILLING_PERIOD_LABELS[billingPeriod]) {
      push('Período de facturación', BILLING_PERIOD_LABELS[billingPeriod]);
    }
    if (status && SUBSCRIPTION_STATUS_LABELS[status.toLowerCase()]) {
      push('Estado', SUBSCRIPTION_STATUS_LABELS[status.toLowerCase()]);
    }
    if (startsAt) push('Inicio de vigencia', formatDateReadable(startsAt));
    if (expiresAt) push('Fin de vigencia', formatDateReadable(expiresAt));
    if (rif) push('RIF', rif);
    if (iva !== null) push('IVA predeterminado', `${formatQuantity(iva)}%`);
    if (reason) push('Motivo', reason);
    return facts;
  }

  return facts;
}

function buildCompactSummary(
  changes: readonly AuditChangeItem[],
  facts: readonly AuditFactItem[]
): string | null {
  if (changes.length > 0) {
    const first = changes[0]!;
    const suffix = changes.length > 1 ? ` (+${changes.length - 1} cambio${changes.length > 2 ? 's' : ''})` : '';
    return `${first.label}: ${first.before} → ${first.after}${suffix}`;
  }

  if (facts.length > 0) {
    return facts
      .slice(0, 2)
      .map((item) => `${item.label}: ${item.value}`)
      .join(' · ');
  }

  return null;
}

function resolveFallbackDescriptor(entityType: string | null | undefined): ActionDescriptor {
  const entityLabel = entityType ? (ENTITY_TYPE_LABELS[entityType] ?? null) : null;
  if (entityLabel) {
    return {
      category:
        entityType === 'product' || entityType === 'product_category' || entityType === 'supplier'
          ? 'inventory'
          : entityType === 'customer'
            ? 'customers'
            : entityType === 'delivery_note' || entityType === 'delivery_note_refund'
              ? 'sales'
              : entityType === 'cash_register_session'
                ? 'cash'
                : entityType === 'tenant_membership' || entityType === 'tenant_invitation'
                  ? 'team'
                  : entityType === 'tenant' ||
                      entityType === 'exchange_rate' ||
                      entityType === 'tenant_subscription'
                    ? 'settings'
                    : 'other',
      severity: 'normal',
      actionLabel: `Actividad en ${entityLabel.toLowerCase()}`,
      verbPhrase: `realizó una actualización en ${entityLabel.toLowerCase()}`,
      entityTypeLabel: entityLabel,
    };
  }
  return {
    category: 'other',
    severity: 'normal',
    actionLabel: 'Actividad del negocio',
    verbPhrase: 'realizó una actividad en el negocio',
    entityTypeLabel: null,
  };
}

/**
 * Traduce un registro técnico de `audit_logs` a una actividad completamente
 * comprensible en español para propietarios y administradores.
 * Nunca expone nombres técnicos de acciones, columnas, tablas, UUID ni JSON crudo.
 */
export function translateAuditEvent(
  log: AuditLogWithActor,
  lookup: AuditEntityLookup = {},
  nowMs: number = Date.now()
): TranslatedAuditEvent {
  const meta = isPlainObject(log.metadata) ? log.metadata : {};
  const actor = resolveHumanActor(log, lookup);
  const descriptor = ACTION_CATALOG[log.action] ?? resolveFallbackDescriptor(log.entity_type);
  const entityName = resolveEntityName(log, meta, lookup);

  const actionSentence =
    entityName && descriptor.withEntityPhrase
      ? descriptor.withEntityPhrase(entityName)
      : descriptor.verbPhrase;
  const headline = `${actor.name} ${actionSentence}`;

  const changes = extractReadableChanges(log, meta, lookup);
  const facts = extractReadableFacts(log, meta, lookup);
  const summary = buildCompactSummary(changes, facts);

  const dateGroup = resolveDateGroup(log.created_at, nowMs);
  const categoryMeta = AUDIT_CATEGORY_MAP[descriptor.category];
  const severityLabel =
    descriptor.severity === 'critical'
      ? 'Acción sensible'
      : descriptor.severity === 'important'
        ? 'Relevante'
        : null;

  const searchText = [
    actor.name,
    headline,
    descriptor.actionLabel,
    categoryMeta.label,
    entityName,
    summary,
    ...changes.map((c) => `${c.label} ${c.before} ${c.after}`),
    ...facts.map((f) => `${f.label} ${f.value}`),
  ]
    .filter(Boolean)
    .join(' ');

  return {
    id: log.id,
    occurredAt: log.created_at,
    timeLabel: formatTimeReadable(log.created_at),
    fullDateTimeLabel: formatDateTimeReadable(log.created_at),
    dateGroupKey: dateGroup.key,
    dateGroupLabel: dateGroup.label,
    actorName: actor.name,
    actorInitials: actor.initials,
    actorKind: actor.kind,
    category: descriptor.category,
    categoryLabel: categoryMeta.label,
    severity: descriptor.severity,
    severityLabel,
    actionLabel: descriptor.actionLabel,
    headline,
    summary,
    entityTypeLabel: descriptor.entityTypeLabel,
    entityName,
    changes,
    facts,
    searchText,
  };
}

export function filterTranslatedEventsByQuery(
  events: readonly TranslatedAuditEvent[],
  query: string
): TranslatedAuditEvent[] {
  const trimmed = query.trim();
  if (!trimmed) return [...events];
  return events.filter((event) => matchesNormalizedQuery(event.searchText, trimmed));
}

export interface AuditDateGroup {
  key: string;
  label: string;
  events: TranslatedAuditEvent[];
}

export function groupEventsByDate(
  events: readonly TranslatedAuditEvent[]
): AuditDateGroup[] {
  const groups: AuditDateGroup[] = [];
  const byKey = new Map<string, AuditDateGroup>();

  for (const event of events) {
    let group = byKey.get(event.dateGroupKey);
    if (!group) {
      group = {
        key: event.dateGroupKey,
        label: event.dateGroupLabel,
        events: [],
      };
      byKey.set(event.dateGroupKey, group);
      groups.push(group);
    }
    group.events.push(event);
  }

  return groups;
}
