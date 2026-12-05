'use client';

import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  ArrowLeftRight,
  BarChart3,
  Building2,
  ChevronDown,
  FileClock,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  Package,
  PanelLeft,
  PanelLeftClose,
  PanelLeftOpen,
  ReceiptText,
  Settings,
  User,
  UserCog,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import type { AppRole } from '@kora/db';
import { logoutAction } from '@/app/actions/auth';
import {
  Badge,
  Button,
  DropdownMenu,
  ThemeToggle,
  Tooltip,
  cn,
} from '@/components/ui';
import QuickRateCalculator, { type QuickRate } from './QuickRateCalculator';
import {
  ROLE_LABELS,
  resolveSectionTitle,
  type AuthorizedNavGroup,
  type NavIconKey,
} from '../_lib/navigation';

type SidebarMode = 'expanded' | 'collapsed' | 'hidden';
const SIDEBAR_STORAGE_KEY = 'kora_sidebar_mode';

const ICON_MAP: Record<NavIconKey, typeof LayoutDashboard> = {
  dashboard: LayoutDashboard,
  sales: ReceiptText,
  cash: Wallet,
  rates: ArrowLeftRight,
  inventory: Package,
  customers: Users,
  reports: BarChart3,
  team: UserCog,
  audit: FileClock,
  settings: Settings,
  profile: User,
};

function getInitials(name: string | null | undefined, email: string | null | undefined): string {
  const source = (name || email || 'K').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]![0]}${parts[1]![0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export default function DashboardShell({
  tenantName,
  tenantRif,
  userEmail,
  userFullName,
  role,
  subscriptionActive,
  navGroups,
  quickRates,
  children,
}: {
  tenantName: string;
  tenantRif: string | null;
  userEmail: string | null;
  userFullName: string | null;
  role: AppRole;
  subscriptionActive: boolean;
  navGroups: AuthorizedNavGroup[];
  quickRates: QuickRate[];
  children: ReactNode;
}) {
  const pathname = usePathname();
  const [sidebarMode, setSidebarMode] = useState<SidebarMode>('expanded');
  const [mobileOpen, setMobileOpen] = useState(false);
  const mobileDrawerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(SIDEBAR_STORAGE_KEY);
      if (saved === 'expanded' || saved === 'collapsed' || saved === 'hidden') {
        setSidebarMode(saved);
      }
    } catch {
      // Sin acceso a storage
    }
  }, []);

  const updateSidebarMode = (next: SidebarMode) => {
    setSidebarMode(next);
    try {
      window.localStorage.setItem(SIDEBAR_STORAGE_KEY, next);
    } catch {
      // Sin acceso a storage
    }
  };

  // Cerrar drawer móvil automáticamente al navegar
  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  // Manejo de teclado y bloqueo de scroll para drawer móvil
  useEffect(() => {
    if (!mobileOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    mobileDrawerRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileOpen(false);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [mobileOpen]);

  const isCollapsed = sidebarMode === 'collapsed';
  const isHidden = sidebarMode === 'hidden';
  const sectionTitle = resolveSectionTitle(pathname);
  const initials = getInitials(userFullName, userEmail);
  const displayName = userFullName?.trim() || userEmail || 'Usuario';

  const isRouteActive = (href: string) => {
    if (href === '/') return pathname === '/';
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  const renderNavContent = (collapsed: boolean, isMobile = false) => (
    <div className="flex h-full flex-col">
      {/* Cabecera de marca */}
      <div
        className={cn(
          'flex h-14 shrink-0 items-center border-b border-(--border-subtle)',
          collapsed ? 'justify-center px-2' : 'justify-between px-4'
        )}
      >
        <Link
          href="/"
          className={cn(
            'flex items-center gap-2.5 min-w-0 rounded-lg focus-visible:outline-2',
            collapsed && 'justify-center'
          )}
        >
          <span className="grid size-8 shrink-0 place-items-center rounded-[10px] bg-(--bg-primary) text-sm font-bold text-(--fg-on-primary)">
            K
          </span>
          {!collapsed && (
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-sm font-bold tracking-tight text-(--fg-primary)">
                  Kora
                </span>
                <span className="rounded bg-(--bg-surface-subtle) px-1.5 py-0.5 text-[11px] font-semibold text-(--fg-muted)">
                  POS
                </span>
              </div>
            </div>
          )}
        </Link>

        {isMobile ? (
          <Button
            variant="ghost"
            size="icon"
            aria-label="Cerrar menú de navegación"
            onClick={() => setMobileOpen(false)}
            className="h-9 w-9"
          >
            <X className="size-4" />
          </Button>
        ) : !collapsed ? (
          <div className="flex items-center gap-0.5">
            <Button
              variant="ghost"
              size="icon"
              tooltip="Contraer barra lateral"
              tooltipSide="bottom"
              aria-label="Contraer barra lateral"
              onClick={() => updateSidebarMode('collapsed')}
              className="h-7 w-7"
            >
              <PanelLeftClose className="size-4" strokeWidth={1.75} />
            </Button>
          </div>
        ) : null}
      </div>

      {/* Grupos de navegación */}
      <div className="flex-1 overflow-y-auto px-2.5 py-3 space-y-5">
        {navGroups.map((group) => (
          <div key={group.id} className="space-y-1">
            {!collapsed && (
              <div className="px-2.5 pb-1 text-[11px] font-medium text-(--fg-muted)">
                {group.label}
              </div>
            )}
            <nav aria-label={group.label} className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = ICON_MAP[item.icon];
                const active = isRouteActive(item.href);

                const linkElement = (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'group flex items-center rounded-lg text-[13px] font-medium transition-colors duration-150',
                      collapsed
                        ? 'h-10 w-10 mx-auto justify-center'
                        : 'min-h-9 gap-2.5 px-2.5 py-2',
                      isMobile && 'min-h-11',
                      active
                        ? 'bg-(--bg-primary) text-(--fg-on-primary)'
                        : item.lockedByPlan
                          ? 'text-(--fg-muted) hover:bg-(--bg-surface-subtle)'
                          : 'text-(--fg-secondary) hover:bg-(--bg-surface-subtle) hover:text-(--fg-primary)'
                    )}
                  >
                    <Icon
                      className={cn(
                        'size-4 shrink-0',
                        active
                          ? 'text-(--fg-on-primary)'
                          : 'text-(--fg-muted) group-hover:text-(--fg-primary)'
                      )}
                      strokeWidth={active ? 2 : 1.8}
                      aria-hidden="true"
                    />
                    {!collapsed && (
                      <>
                        <span className="truncate flex-1">{item.label}</span>
                        {item.lockedByPlan && (
                          <span
                            className={cn(
                              'inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium',
                              active
                                ? 'bg-white/15 text-(--fg-on-primary)'
                                : 'bg-(--bg-surface-subtle) text-(--fg-muted)'
                            )}
                          >
                            <Lock className="size-2.5" aria-hidden="true" />
                            Plan
                          </span>
                        )}
                      </>
                    )}
                  </Link>
                );

                if (collapsed && !isMobile) {
                  return (
                    <Tooltip
                      key={item.href}
                      content={
                        item.lockedByPlan
                          ? `${item.label} (No incluido en el plan)`
                          : item.label
                      }
                      side="right"
                      className="flex justify-center"
                    >
                      {linkElement}
                    </Tooltip>
                  );
                }

                return linkElement;
              })}
            </nav>
          </div>
        ))}
      </div>

      {/* Pie de barra lateral */}
      <div className="shrink-0 border-t border-(--border-subtle) p-2.5 space-y-1">
        {!isMobile && collapsed && (
          <div className="flex justify-center pb-1">
            <Button
              variant="ghost"
              size="icon"
              tooltip="Expandir barra lateral"
              tooltipSide="right"
              aria-label="Expandir barra lateral"
              onClick={() => updateSidebarMode('expanded')}
              className="h-9 w-9"
            >
              <PanelLeftOpen className="size-4" strokeWidth={1.8} />
            </Button>
          </div>
        )}

        {!isMobile && !collapsed && (
          <button
            type="button"
            onClick={() => updateSidebarMode('hidden')}
            className="flex w-full items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-xs font-medium text-(--fg-muted) hover:bg-(--bg-surface-subtle) hover:text-(--fg-primary) transition-colors"
          >
            <PanelLeft className="size-3.5 shrink-0" strokeWidth={1.8} />
            <span>Ocultar barra lateral</span>
          </button>
        )}

        {collapsed && !isMobile ? (
          <Tooltip content="Cambiar negocio" side="right" className="flex justify-center">
            <Link
              href="/select-tenant"
              aria-label="Cambiar negocio"
              className="flex h-10 w-10 items-center justify-center rounded-[10px] text-(--fg-secondary) hover:bg-(--bg-surface-subtle) hover:text-(--fg-primary) transition-colors"
            >
              <Building2 className="size-4" strokeWidth={1.8} />
            </Link>
          </Tooltip>
        ) : (
          <Link
            href="/select-tenant"
            className={cn(
              'flex items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-xs font-medium text-(--fg-secondary) hover:bg-(--bg-surface-subtle) hover:text-(--fg-primary) transition-colors',
              isMobile && 'min-h-11'
            )}
          >
            <Building2 className="size-3.5 shrink-0" strokeWidth={1.8} />
            <span className="truncate">Cambiar negocio</span>
          </Link>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-dvh w-full flex bg-(--bg-canvas) text-(--fg-primary)">
      {/* Sidebar escritorio (expandida / contraída / oculta) */}
      {!isHidden && (
        <aside
          aria-label="Navegación principal"
          className={cn(
            'hidden lg:flex shrink-0 flex-col sticky top-0 h-dvh border-r border-(--border-subtle) bg-(--bg-sidebar) transition-[width] duration-200 ease-out',
            isCollapsed ? 'w-17' : 'w-62'
          )}
        >
          {renderNavContent(isCollapsed, false)}
        </aside>
      )}

      {/* Drawer móvil / tablet (< lg) */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden" role="presentation">
          <div
            className="fixed inset-0 bg-(--bg-overlay) backdrop-blur-[2px] kora-animate-fade"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <div
            ref={mobileDrawerRef}
            role="dialog"
            aria-modal="true"
            aria-label="Menú de navegación"
            tabIndex={-1}
            className="relative z-10 flex h-full w-70 max-w-[84vw] flex-col bg-(--bg-sidebar) shadow-(--shadow-modal) kora-animate-drawer"
          >
            {renderNavContent(false, true)}
          </div>
        </div>
      )}

      {/* Contenedor principal */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Header compacto */}
        <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between gap-2 border-b border-(--border-subtle) bg-(--bg-surface)/95 px-4 backdrop-blur-sm sm:px-6 lg:px-7 xl:px-8 2xl:px-10">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            {/* Botón drawer móvil */}
            <Button
              variant="ghost"
              size="icon"
              aria-label="Abrir menú de navegación"
              aria-expanded={mobileOpen}
              onClick={() => setMobileOpen(true)}
              className="h-10 w-10 lg:hidden"
            >
              <Menu className="size-5" strokeWidth={1.85} />
            </Button>

            {/* Botón restaurar sidebar oculta en escritorio */}
            {isHidden && (
              <Button
                variant="ghost"
                size="icon"
                tooltip="Mostrar barra lateral"
                tooltipSide="bottom"
                aria-label="Mostrar barra lateral"
                onClick={() => updateSidebarMode('expanded')}
                className="hidden h-8 w-8 lg:inline-flex"
              >
                <PanelLeftOpen className="size-4" strokeWidth={1.85} />
              </Button>
            )}

            {/* Contexto del negocio y sección actual */}
            <div className="flex min-w-0 items-center gap-2">
              <span className="truncate text-sm font-semibold text-(--fg-primary) max-w-35 sm:max-w-60">
                {tenantName}
              </span>
              {tenantRif && (
                <span className="hidden md:inline-flex rounded-md border border-(--border-subtle) bg-(--bg-surface-subtle) px-2 py-0.5 font-mono text-[11px] text-(--fg-secondary)">
                  {tenantRif}
                </span>
              )}
              <span
                className="hidden lg:inline text-(--border-strong)"
                aria-hidden="true"
              >
                /
              </span>
              <span className="hidden lg:inline truncate text-xs font-medium text-(--fg-secondary)">
                {sectionTitle}
              </span>
            </div>
          </div>

          {/* Controles globales derechos */}
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <QuickRateCalculator rates={quickRates} />
            <div className="hidden sm:flex">
              <ThemeToggle />
            </div>

            <DropdownMenu
              align="right"
              trigger={({ open, toggle }) => (
                <button
                  type="button"
                  aria-label="Menú de usuario"
                  aria-expanded={open}
                  aria-haspopup="menu"
                  onClick={toggle}
                  className="inline-flex h-9 items-center gap-2 rounded-lg border border-transparent px-1.5 text-left transition-colors hover:bg-(--bg-surface-subtle)"
                >
                  <span className="grid size-7 shrink-0 place-items-center rounded-full bg-(--bg-primary) text-[11px] font-semibold text-(--fg-on-primary)">
                    {initials}
                  </span>
                  <div className="hidden xl:block min-w-0 max-w-37.5">
                    <div className="truncate text-xs font-semibold leading-tight text-(--fg-primary)">
                      {displayName}
                    </div>
                    <div className="truncate text-[11px] leading-tight text-(--fg-muted)">
                      {ROLE_LABELS[role]}
                    </div>
                  </div>
                  <ChevronDown
                    className={cn(
                      'hidden sm:block size-3.5 text-(--fg-muted) transition-transform duration-150',
                      open && 'rotate-180'
                    )}
                  />
                </button>
              )}
            >
              {({ close }) => (
                <div className="space-y-1">
                  <div className="border-b border-(--border-subtle) px-2.5 py-2">
                    <div className="truncate text-xs font-semibold text-(--fg-primary)">
                      {displayName}
                    </div>
                    {userEmail && (
                      <div className="truncate text-[11px] text-(--fg-muted)">
                        {userEmail}
                      </div>
                    )}
                    <div className="mt-1.5">
                      <Badge variant="neutral">{ROLE_LABELS[role]}</Badge>
                    </div>
                  </div>

                  {/* Selector de tema en móvil pequeño dentro del menú */}
                  <div className="flex items-center justify-between px-2.5 py-1.5 sm:hidden border-b border-(--border-subtle)">
                    <span className="text-xs text-(--fg-secondary)">Tema</span>
                    <ThemeToggle />
                  </div>

                  <Link
                    href="/perfil"
                    role="menuitem"
                    onClick={close}
                    className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-(--fg-secondary) hover:bg-(--bg-surface-subtle) hover:text-(--fg-primary)"
                  >
                    <User className="size-3.5" />
                    Mi Perfil
                  </Link>

                  <Link
                    href="/select-tenant"
                    role="menuitem"
                    onClick={close}
                    className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-(--fg-secondary) hover:bg-(--bg-surface-subtle) hover:text-(--fg-primary)"
                  >
                    <Building2 className="size-3.5" />
                    Cambiar Empresa
                  </Link>

                  <div className="border-t border-(--border-subtle) pt-1">
                    <form action={logoutAction}>
                      <button
                        type="submit"
                        role="menuitem"
                        className="flex w-full items-center gap-2 cursor-pointer rounded-lg px-2.5 py-2 text-left text-xs font-medium text-(--danger-fg) hover:bg-(--danger-bg) transition-colors"
                      >
                        <LogOut className="size-3.5" />
                        Cerrar Sesión
                      </button>
                    </form>
                  </div>
                </div>
              )}
            </DropdownMenu>
          </div>
        </header>

        {/* Área de contenido fluida de anchura completa */}
        <main className="flex-1 min-w-0 w-full px-4 py-5 sm:px-6 sm:py-6 lg:px-7 lg:py-6 xl:px-8 2xl:px-10">
          <div className="w-full min-w-0">
            {!subscriptionActive && (
              <div
                role="status"
                className="mb-5 rounded-xl border border-(--warning-border) bg-(--warning-bg) px-4 py-3 text-xs leading-relaxed text-(--warning-fg)"
              >
                La suscripción de este negocio no está activa o ha vencido. Solo están disponibles
                las operaciones correctivas autorizadas (cierre de caja, anulaciones y devoluciones).
              </div>
            )}
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
