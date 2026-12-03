import type { AppRole, TenantSubscription } from '@kora/db';

export type NavIconKey =
  | 'dashboard'
  | 'sales'
  | 'cash'
  | 'rates'
  | 'inventory'
  | 'customers'
  | 'reports'
  | 'team'
  | 'audit'
  | 'settings'
  | 'profile';

export type PlanFeatureFlag =
  | 'sales'
  | 'inventory'
  | 'cash_register'
  | 'exchange_rates'
  | 'customers'
  | 'team';

export type NavItemDefinition = {
  href: string;
  label: string;
  shortLabel?: string;
  icon: NavIconKey;
  roles: readonly AppRole[];
  featureKey?: PlanFeatureFlag;
};

export type NavGroupDefinition = {
  id: string;
  label: string;
  items: readonly NavItemDefinition[];
};

export type AuthorizedNavItem = {
  href: string;
  label: string;
  shortLabel?: string;
  icon: NavIconKey;
  lockedByPlan: boolean;
};

export type AuthorizedNavGroup = {
  id: string;
  label: string;
  items: AuthorizedNavItem[];
};

const ALL_ROLES: readonly AppRole[] = ['owner', 'admin', 'cajero', 'almacen'];
const COMMERCIAL_ROLES: readonly AppRole[] = ['owner', 'admin', 'cajero'];
const MANAGER_ROLES: readonly AppRole[] = ['owner', 'admin'];

export const DASHBOARD_NAV_GROUPS: readonly NavGroupDefinition[] = [
  {
    id: 'operacion',
    label: 'Operación',
    items: [
      { href: '/', label: 'Inicio', icon: 'dashboard', roles: ALL_ROLES },
      {
        href: '/ventas',
        label: 'Ventas y Notas',
        shortLabel: 'Ventas',
        icon: 'sales',
        roles: COMMERCIAL_ROLES,
        featureKey: 'sales',
      },
      {
        href: '/caja',
        label: 'Caja y Arqueo',
        shortLabel: 'Caja',
        icon: 'cash',
        roles: COMMERCIAL_ROLES,
        featureKey: 'cash_register',
      },
      {
        href: '/tasas',
        label: 'Tasas de Cambio',
        shortLabel: 'Tasas',
        icon: 'rates',
        roles: ALL_ROLES,
        featureKey: 'exchange_rates',
      },
    ],
  },
  {
    id: 'catalogo',
    label: 'Catálogo',
    items: [
      {
        href: '/inventario',
        label: 'Inventario',
        icon: 'inventory',
        roles: ALL_ROLES,
        featureKey: 'inventory',
      },
      {
        href: '/clientes',
        label: 'Clientes',
        icon: 'customers',
        roles: COMMERCIAL_ROLES,
        featureKey: 'customers',
      },
    ],
  },
  {
    id: 'gestion',
    label: 'Gestión',
    items: [
      {
        href: '/reportes',
        label: 'Reportes',
        icon: 'reports',
        roles: COMMERCIAL_ROLES,
        featureKey: 'sales',
      },
      {
        href: '/equipo',
        label: 'Equipo',
        icon: 'team',
        roles: MANAGER_ROLES,
        featureKey: 'team',
      },
      {
        href: '/bitacora',
        label: 'Bitácora',
        icon: 'audit',
        roles: MANAGER_ROLES,
      },
      {
        href: '/configuracion',
        label: 'Configuración',
        icon: 'settings',
        roles: MANAGER_ROLES,
      },
    ],
  },
];

function isFeatureDisabledInPlan(
  subscription: Pick<TenantSubscription, 'features_snapshot'> | null,
  featureKey?: PlanFeatureFlag
): boolean {
  if (!featureKey || !subscription) return false;
  const snapshot = subscription.features_snapshot;
  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) return false;
  return (snapshot as Record<string, unknown>)[featureKey] === false;
}

/**
 * Filtra los grupos de navegación según los permisos reales del rol del usuario.
 * Nunca muestra rutas de administración a roles sin acceso (p. ej. cajero/almacén).
 */
export function getAuthorizedNavigationGroups(
  role: AppRole,
  subscription: Pick<TenantSubscription, 'features_snapshot'> | null
): AuthorizedNavGroup[] {
  const groups: AuthorizedNavGroup[] = [];

  for (const group of DASHBOARD_NAV_GROUPS) {
    const allowedItems: AuthorizedNavItem[] = [];
    for (const item of group.items) {
      if (!item.roles.includes(role)) continue;
      allowedItems.push({
        href: item.href,
        label: item.label,
        shortLabel: item.shortLabel,
        icon: item.icon,
        lockedByPlan: isFeatureDisabledInPlan(subscription, item.featureKey),
      });
    }
    if (allowedItems.length > 0) {
      groups.push({
        id: group.id,
        label: group.label,
        items: allowedItems,
      });
    }
  }

  return groups;
}

const ROUTE_TITLES: ReadonlyArray<{ prefix: string; title: string }> = [
  { prefix: '/ventas', title: 'Ventas y Notas' },
  { prefix: '/caja', title: 'Caja y Arqueo' },
  { prefix: '/tasas', title: 'Tasas de Cambio' },
  { prefix: '/inventario', title: 'Inventario' },
  { prefix: '/clientes', title: 'Clientes' },
  { prefix: '/reportes', title: 'Reportes' },
  { prefix: '/equipo', title: 'Equipo' },
  { prefix: '/bitacora', title: 'Bitácora' },
  { prefix: '/configuracion', title: 'Configuración' },
  { prefix: '/perfil', title: 'Mi Perfil' },
];

export function resolveSectionTitle(pathname: string): string {
  if (pathname === '/' || pathname === '') return 'Resumen General';
  const match = ROUTE_TITLES.find((route) => pathname.startsWith(route.prefix));
  return match?.title ?? 'Kora POS';
}

export const ROLE_LABELS: Record<AppRole, string> = {
  owner: 'Propietario',
  admin: 'Administrador',
  cajero: 'Cajero',
  almacen: 'Almacén',
};
