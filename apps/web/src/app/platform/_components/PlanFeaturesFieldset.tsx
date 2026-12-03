'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  ALL_ENABLED_PLAN_FEATURES,
  PLAN_FEATURE_CATALOG,
  POS_BASIC_PLAN_FEATURES,
  computePlanConfigurationWarnings,
  featureCheckboxFieldName,
  type CanonicalPlanFeatures,
  type PlanFeatureDefinition,
  type PlanFeatureKey,
} from '@kora/domain';

type PlanFeaturesFieldsetProps = {
  initialFeatures: CanonicalPlanFeatures;
  maxUsers: number;
  idPrefix: string;
  preservedUnknownKeysCount?: number;
};

function areFeaturesEqual(a: CanonicalPlanFeatures, b: Readonly<CanonicalPlanFeatures>): boolean {
  return (
    a.sales === b.sales &&
    a.inventory === b.inventory &&
    a.cash_register === b.cash_register &&
    a.exchange_rates === b.exchange_rates &&
    a.customers === b.customers &&
    a.team === b.team &&
    a.suppliers === b.suppliers
  );
}

const CORE_POS_FEATURES = PLAN_FEATURE_CATALOG.filter((item) => item.group === 'core_pos');
const COMPLEMENTARY_FEATURES = PLAN_FEATURE_CATALOG.filter(
  (item) => item.group === 'complementary'
);

export function PlanFeaturesFieldset({
  initialFeatures,
  maxUsers,
  idPrefix,
  preservedUnknownKeysCount = 0,
}: PlanFeaturesFieldsetProps) {
  const serializedInitial = JSON.stringify(initialFeatures);
  const [features, setFeatures] = useState<CanonicalPlanFeatures>(initialFeatures);

  useEffect(() => {
    setFeatures(JSON.parse(serializedInitial) as CanonicalPlanFeatures);
  }, [serializedInitial]);

  const warnings = useMemo(
    () => computePlanConfigurationWarnings(features, maxUsers),
    [features, maxUsers]
  );

  const isPosBasicSelected = areFeaturesEqual(features, POS_BASIC_PLAN_FEATURES);
  const isAllSelected = areFeaturesEqual(features, ALL_ENABLED_PLAN_FEATURES);

  function toggleFeature(key: PlanFeatureKey, checked: boolean) {
    setFeatures((prev) => ({ ...prev, [key]: checked }));
  }

  function renderFeatureItem(item: PlanFeatureDefinition) {
    const inputId = `${idPrefix}-feature-${item.key}`;
    const checked = features[item.key];

    return (
      <label
        key={item.key}
        htmlFor={inputId}
        className={`flex cursor-pointer items-start gap-3 rounded-md border p-3 transition ${
          checked
            ? 'border-slate-300 bg-white shadow-2xs'
            : 'border-slate-200 bg-slate-50/70 text-slate-600'
        }`}
      >
        <input
          id={inputId}
          type="checkbox"
          name={featureCheckboxFieldName(item.key)}
          value="true"
          checked={checked}
          onChange={(event) => toggleFeature(item.key, event.target.checked)}
          className="mt-0.5 h-4 w-4 rounded border-slate-300 text-slate-900 focus:ring-slate-500"
        />
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-1.5">
            <span className="text-sm font-medium text-slate-900">{item.label}</span>
            {item.essential && (
              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-slate-600">
                Esencial POS
              </span>
            )}
            {!item.hasDedicatedScreen && (
              <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-900">
                Sin pantalla dedicada
              </span>
            )}
          </span>
          <span className="mt-0.5 block text-xs text-slate-600">{item.description}</span>
          {!item.hasDedicatedScreen && (
            <span className="mt-1 block text-[11px] text-amber-800">
              Proveedores todavía no cuenta con una pantalla dedicada en el panel del negocio; habilita únicamente las operaciones de backend asociadas.
            </span>
          )}
        </span>
      </label>
    );
  }

  return (
    <fieldset className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/50 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <legend className="text-xs font-semibold uppercase tracking-wide text-slate-700">
            Funcionalidades del plan
          </legend>
          <p className="mt-0.5 text-xs text-slate-500">
            Selecciona los módulos incluidos. El servidor validará y guardará los entitlements automáticamente.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setFeatures({ ...POS_BASIC_PLAN_FEATURES })}
            className={`rounded-md border px-2.5 py-1 text-xs font-medium transition ${
              isPosBasicSelected
                ? 'border-slate-900 bg-slate-900 text-white'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
            }`}
          >
            POS Básico
          </button>
          <button
            type="button"
            onClick={() => setFeatures({ ...ALL_ENABLED_PLAN_FEATURES })}
            className={`rounded-md border px-2.5 py-1 text-xs font-medium transition ${
              isAllSelected
                ? 'border-slate-900 bg-slate-900 text-white'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
            }`}
          >
            Todas las funcionalidades
          </button>
        </div>
      </div>

      <div className="space-y-3">
        <div>
          <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Funcionalidades POS principales
          </p>
          <div className="grid gap-2 sm:grid-cols-2">{CORE_POS_FEATURES.map(renderFeatureItem)}</div>
        </div>

        <div>
          <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Funcionalidades complementarias
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            {COMPLEMENTARY_FEATURES.map(renderFeatureItem)}
          </div>
        </div>
      </div>

      {warnings.length > 0 && (
        <div
          role="status"
          className="space-y-1 rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900"
        >
          {warnings.map((warning) => (
            <p key={warning}>{warning}</p>
          ))}
        </div>
      )}

      {preservedUnknownKeysCount > 0 && (
        <p className="text-[11px] text-slate-500">
          Este plan conserva {preservedUnknownKeysCount} clave(s) adicional(es) previa(s) en base de datos que se mantendrán sin afectar las 7 funcionalidades canónicas.
        </p>
      )}
    </fieldset>
  );
}
