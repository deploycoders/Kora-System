import type { AppRole } from '@kora/db';

export type SettingsSectionId =
  | 'business'
  | 'regional'
  | 'sales'
  | 'inventory'
  | 'appearance'
  | 'security';

export interface SettingsSectionMeta {
  id: SettingsSectionId;
  label: string;
  shortLabel: string;
  description: string;
  hasEditableForm: boolean;
}

export const SETTINGS_SECTIONS: readonly SettingsSectionMeta[] = [
  {
    id: 'business',
    label: 'Mi negocio',
    shortLabel: 'Negocio',
    description: 'Nombre comercial, identificación fiscal e identidad del establecimiento.',
    hasEditableForm: true,
  },
  {
    id: 'regional',
    label: 'Preferencias regionales',
    shortLabel: 'Regional',
    description: 'Moneda base contable, zona horaria y formato de presentación.',
    hasEditableForm: false,
  },
  {
    id: 'sales',
    label: 'Ventas',
    shortLabel: 'Ventas',
    description: 'IVA predeterminado y reglas comerciales vigentes en punto de venta.',
    hasEditableForm: true,
  },
  {
    id: 'inventory',
    label: 'Inventario',
    shortLabel: 'Inventario',
    description: 'Alertas de stock mínimo, unidades y estado actual del catálogo.',
    hasEditableForm: false,
  },
  {
    id: 'appearance',
    label: 'Apariencia',
    shortLabel: 'Apariencia',
    description: 'Tema claro, oscuro o automático del sistema para este dispositivo.',
    hasEditableForm: false,
  },
  {
    id: 'security',
    label: 'Seguridad y acceso',
    shortLabel: 'Seguridad',
    description: 'Tu sesión actual, permisos del rol y accesos rápidos de control.',
    hasEditableForm: false,
  },
] as const;

export const VALID_SETTINGS_SECTIONS = new Set<SettingsSectionId>(
  SETTINGS_SECTIONS.map((s) => s.id)
);

export function resolveInitialSettingsSection(
  rawSection: string | undefined
): SettingsSectionId {
  const cleaned = (rawSection ?? '').trim().toLowerCase() as SettingsSectionId;
  return VALID_SETTINGS_SECTIONS.has(cleaned) ? cleaned : 'business';
}

export interface BusinessFormValues {
  name: string;
  rif: string;
}

export interface BusinessFieldErrors {
  name?: string;
  rif?: string;
}

export function validateBusinessForm(
  values: BusinessFormValues
): { ok: true; normalized: BusinessFormValues } | { ok: false; errors: BusinessFieldErrors } {
  const errors: BusinessFieldErrors = {};
  const name = values.name.trim();
  const rif = values.rif.trim().toUpperCase();

  if (!name) {
    errors.name = 'El nombre comercial es obligatorio.';
  } else if (name.length > 120) {
    errors.name = 'El nombre comercial no puede superar los 120 caracteres.';
  }

  if (rif.length > 40) {
    errors.rif = 'El RIF o identificador fiscal no puede superar los 40 caracteres.';
  }

  if (errors.name || errors.rif) {
    return { ok: false, errors };
  }

  return { ok: true, normalized: { name, rif } };
}

export function buildBusinessDiffPayload(
  initial: BusinessFormValues,
  current: BusinessFormValues
): Record<'name' | 'rif', string> | Partial<Record<'name' | 'rif', string>> {
  const payload: Partial<Record<'name' | 'rif', string>> = {};
  const initName = initial.name.trim();
  const currName = current.name.trim();
  const initRif = initial.rif.trim();
  const currRif = current.rif.trim().toUpperCase();

  if (currName !== initName) {
    payload.name = currName;
  }
  if (currRif !== initRif) {
    payload.rif = currRif;
  }
  return payload;
}

export function isBusinessFormDirty(
  initial: BusinessFormValues,
  current: BusinessFormValues
): boolean {
  return Object.keys(buildBusinessDiffPayload(initial, current)).length > 0;
}

const STRICT_DECIMAL_RE = /^(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/;

export function validateDefaultIvaInput(
  rawValue: string
): { ok: true; value: number } | { ok: false; error: string } {
  const cleaned = rawValue.trim().replace(',', '.');
  if (!cleaned) {
    return { ok: false, error: 'Ingresa un porcentaje de IVA entre 0 y 100.' };
  }
  if (!STRICT_DECIMAL_RE.test(cleaned)) {
    return {
      ok: false,
      error: 'Usa un número válido entre 0 y 100 (máximo 2 decimales).',
    };
  }
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num < 0 || num > 100) {
    return { ok: false, error: 'El IVA predeterminado debe estar entre 0% y 100%.' };
  }
  return { ok: true, value: Math.round(num * 100) / 100 };
}

export function isSalesFormDirty(initialDefaultIva: number, rawIvaInput: string): boolean {
  const parsed = validateDefaultIvaInput(rawIvaInput);
  if (!parsed.ok) {
    return rawIvaInput.trim() !== String(initialDefaultIva);
  }
  return Math.abs(parsed.value - initialDefaultIva) > 0.0001;
}

export function getBusinessMonogram(businessName: string): string {
  const clean = businessName.trim();
  if (!clean) return 'KO';
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0]![0] ?? ''}${words[1]![0] ?? ''}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

export const SETTINGS_ROLE_LABELS: Record<
  AppRole,
  { label: string; scope: string; canManageSettings: boolean }
> = {
  owner: {
    label: 'Propietario',
    scope: 'Control total del negocio, configuración, equipo y bitácora.',
    canManageSettings: true,
  },
  admin: {
    label: 'Administrador',
    scope: 'Operación diaria y edición de parámetros generales del negocio.',
    canManageSettings: true,
  },
  cajero: {
    label: 'Cajero',
    scope: 'Operaciones de ventas y caja. Solo lectura en configuración.',
    canManageSettings: false,
  },
  almacen: {
    label: 'Almacén',
    scope: 'Operaciones de inventario y proveedores. Solo lectura en configuración.',
    canManageSettings: false,
  },
};

export function formatSettingsDate(isoString: string | null | undefined): string {
  if (!isoString) return '—';
  const parsed = Date.parse(isoString);
  if (!Number.isFinite(parsed)) return '—';
  return new Intl.DateTimeFormat('es-VE', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'America/Caracas',
  }).format(new Date(parsed));
}

export function formatSettingsUsd(amount: number): string {
  return `$${new Intl.NumberFormat('es-VE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount)}`;
}

export const LOGO_CAPABILITY_STATUS = {
  uploadSupported: false,
  headline: 'Logotipo personalizado pendiente de habilitar',
  description:
    'Actualmente Kora utiliza el monograma tipográfico, el nombre comercial y el RIF del negocio en la interfaz y en los reportes PDF/Excel.',
  missingRequirements: [
    'Columna de referencia de imagen en el modelo del negocio (tenants.logo_url).',
    'Bucket de almacenamiento configurado en Supabase Storage con políticas por negocio.',
  ],
} as const;

export function resolveSectionNavigationDecision(input: {
  currentSection: SettingsSectionId;
  targetSection: SettingsSectionId;
  hasUnsavedChanges: boolean;
}): { action: 'noop' } | { action: 'switch'; target: SettingsSectionId } | { action: 'confirm_discard'; target: SettingsSectionId } {
  if (input.currentSection === input.targetSection) {
    return { action: 'noop' };
  }
  if (input.hasUnsavedChanges) {
    return { action: 'confirm_discard', target: input.targetSection };
  }
  return { action: 'switch', target: input.targetSection };
}
