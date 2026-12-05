'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Building2,
  Globe,
  Package,
  Palette,
  Receipt,
  Shield,
  ShieldAlert,
} from 'lucide-react';
import type { AppRole } from '@kora/db';
import { Badge, ConfirmDialog, Select } from '@/components/ui';
import {
  SETTINGS_SECTIONS,
  resolveSectionNavigationDecision,
  type SettingsSectionId,
} from '../_lib/settings-helpers';
import BusinessSettingsSection from './BusinessSettingsSection';
import SalesSettingsSection from './SalesSettingsSection';
import {
  AppearanceSettingsSection,
  InventorySettingsSection,
  RegionalSettingsSection,
  SecurityAccessSection,
} from './ReadOnlySettingsSections';

function SectionIcon({
  id,
  className = 'size-4',
}: {
  id: SettingsSectionId;
  className?: string;
}) {
  switch (id) {
    case 'business':
      return <Building2 className={className} />;
    case 'regional':
      return <Globe className={className} />;
    case 'sales':
      return <Receipt className={className} />;
    case 'inventory':
      return <Package className={className} />;
    case 'appearance':
      return <Palette className={className} />;
    case 'security':
      return <Shield className={className} />;
  }
}

export interface SettingsWorkspaceProps {
  initialSection: SettingsSectionId;
  tenant: {
    name: string;
    rif: string | null;
    defaultIva: number;
    isActive: boolean;
    createdAt: string;
    updatedAt: string;
  };
  subscription: {
    planName: string | null;
    maxUsers: number | null;
    status: string | null;
    active: boolean;
  };
  actor: {
    role: AppRole;
    fullName: string | null;
    email: string;
  };
  canEdit: boolean;
  disabledReason: string | null;
  regional: {
    latestUsdRate: number | null;
    latestUsdRateDate: string | null;
  };
  inventory: {
    enabled: boolean;
    activeProductsCount: number;
    productsWithAlertCount: number;
    lowStockProductsCount: number;
    categoriesCount: number;
  };
}

export default function SettingsWorkspace({
  initialSection,
  tenant,
  subscription,
  actor,
  canEdit,
  disabledReason,
  regional,
  inventory,
}: SettingsWorkspaceProps) {
  const [activeSection, setActiveSection] = useState<SettingsSectionId>(initialSection);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [pendingSection, setPendingSection] = useState<SettingsSectionId | null>(null);
  const [resetSignal, setResetSignal] = useState(0);

  // Advertencia al cerrar o recargar pestaña si hay cambios sin guardar
  useEffect(() => {
    if (!hasUnsavedChanges) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [hasUnsavedChanges]);

  const commitSectionChange = useCallback((nextSection: SettingsSectionId) => {
    setActiveSection(nextSection);
    setHasUnsavedChanges(false);
    setPendingSection(null);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (nextSection === 'business') {
        url.searchParams.delete('seccion');
      } else {
        url.searchParams.set('seccion', nextSection);
      }
      window.history.replaceState({}, '', url.toString());
    }
  }, []);

  const requestSectionChange = useCallback(
    (targetSection: SettingsSectionId) => {
      const decision = resolveSectionNavigationDecision({
        currentSection: activeSection,
        targetSection,
        hasUnsavedChanges,
      });

      if (decision.action === 'noop') return;
      if (decision.action === 'confirm_discard') {
        setPendingSection(decision.target);
        return;
      }
      commitSectionChange(decision.target);
    },
    [activeSection, hasUnsavedChanges, commitSectionChange]
  );

  const handleConfirmDiscard = () => {
    if (!pendingSection) return;
    setResetSignal((prev) => prev + 1);
    commitSectionChange(pendingSection);
  };

  const activeMeta =
    SETTINGS_SECTIONS.find((s) => s.id === activeSection) ?? SETTINGS_SECTIONS[0]!;

  return (
    <div className="space-y-5">
      {/* Encabezado */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl font-semibold tracking-tight text-(--fg-primary)">
              Configuración
            </h1>
            {!canEdit && <Badge variant="neutral">Solo lectura</Badge>}
          </div>
          <p className="text-xs text-(--fg-secondary)">
            Administra los datos de tu negocio, parámetros de venta, apariencia y accesos de
            seguridad desde un solo lugar.
          </p>
        </div>
      </div>

      {/* Aviso de solo lectura cuando corresponda */}
      {disabledReason && (
        <div className="flex items-start gap-2.5 rounded-xl border border-(--border-subtle) bg-(--bg-surface-subtle) px-4 py-3 text-xs text-(--fg-secondary)">
          <ShieldAlert className="mt-0.5 size-4 shrink-0 text-(--fg-muted)" />
          <span>{disabledReason}</span>
        </div>
      )}

      {/* Selector de categoría móvil / tablet */}
      <div className="lg:hidden space-y-2">
        <label
          htmlFor="settings-mobile-section"
          className="block text-xs font-medium text-(--fg-secondary)"
        >
          Categoría de configuración
        </label>
        <Select
          id="settings-mobile-section"
          aria-label="Seleccionar categoría de configuración"
          value={activeSection}
          onChange={(event) =>
            requestSectionChange(event.target.value as SettingsSectionId)
          }
        >
          {SETTINGS_SECTIONS.map((section) => (
            <option key={section.id} value={section.id}>
              {section.label}
              {section.id === activeSection && hasUnsavedChanges ? ' (sin guardar)' : ''}
            </option>
          ))}
        </Select>
      </div>

      {/* Layout principal: navegación lateral interna (desktop) + contenido */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[240px_minmax(0,1fr)] lg:items-start">
        <nav
          aria-label="Categorías de configuración"
          className="hidden lg:sticky lg:top-6 lg:block"
        >
          <ul className="space-y-1">
            {SETTINGS_SECTIONS.map((section) => {
              const isActive = section.id === activeSection;
              return (
                <li key={section.id}>
                  <button
                    type="button"
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => requestSectionChange(section.id)}
                    className={`group flex w-full items-center justify-between gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-medium transition-colors ${
                      isActive
                        ? 'bg-(--bg-primary) text-(--fg-on-primary) shadow-xs'
                        : 'text-(--fg-secondary) hover:bg-(--bg-surface) hover:text-(--fg-primary)'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <SectionIcon
                        id={section.id}
                        className={`size-4 shrink-0 ${
                          isActive
                            ? 'text-(--fg-on-primary)'
                            : 'text-(--fg-muted) group-hover:text-(--fg-primary)'
                        }`}
                      />
                      <span className="truncate">{section.label}</span>
                    </span>

                    {isActive && hasUnsavedChanges && (
                      <span
                        title="Cambios sin guardar"
                        aria-label="Cambios sin guardar"
                        className="size-2 shrink-0 rounded-full bg-(--warning-dot)"
                      />
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>

        {/* Contenido de la sección activa */}
        <section aria-label={activeMeta.label} className="min-w-0 space-y-5">
          {activeSection === 'business' && (
            <BusinessSettingsSection
              initialName={tenant.name}
              initialRif={tenant.rif}
              createdAt={tenant.createdAt}
              updatedAt={tenant.updatedAt}
              isActive={tenant.isActive}
              planName={subscription.planName}
              maxUsers={subscription.maxUsers}
              subscriptionStatus={subscription.status}
              subscriptionActive={subscription.active}
              canEdit={canEdit}
              resetSignal={resetSignal}
              onDirtyChange={setHasUnsavedChanges}
            />
          )}

          {activeSection === 'regional' && (
            <RegionalSettingsSection
              latestUsdRate={regional.latestUsdRate}
              latestUsdRateDate={regional.latestUsdRateDate}
            />
          )}

          {activeSection === 'sales' && (
            <SalesSettingsSection
              initialDefaultIva={tenant.defaultIva}
              canEdit={canEdit}
              resetSignal={resetSignal}
              onDirtyChange={setHasUnsavedChanges}
            />
          )}

          {activeSection === 'inventory' && (
            <InventorySettingsSection
              inventoryEnabled={inventory.enabled}
              activeProductsCount={inventory.activeProductsCount}
              productsWithAlertCount={inventory.productsWithAlertCount}
              lowStockProductsCount={inventory.lowStockProductsCount}
              categoriesCount={inventory.categoriesCount}
            />
          )}

          {activeSection === 'appearance' && <AppearanceSettingsSection />}

          {activeSection === 'security' && (
            <SecurityAccessSection
              userFullName={actor.fullName}
              userEmail={actor.email}
              actorRole={actor.role}
            />
          )}
        </section>
      </div>

      {/* Confirmación antes de descartar cambios sin guardar al cambiar de categoría */}
      <ConfirmDialog
        open={Boolean(pendingSection)}
        onOpenChange={(open) => {
          if (!open) setPendingSection(null);
        }}
        destructive
        title="Tienes cambios sin guardar"
        description={`Si cambias de sección ahora se perderán las modificaciones realizadas en ${activeMeta.label}.`}
        note="Puedes cancelar para volver al formulario y guardar tus cambios primero."
        cancelLabel="Seguir editando"
        confirmLabel="Descartar cambios"
        onConfirm={handleConfirmDiscard}
      />
    </div>
  );
}
