import type { CustomerPurchaseSummaryRow, CustomerRow } from '@kora/db';
import { matchesNormalizedQuery } from '@/lib/search/normalize-search';
import {
  extractDigits,
  formatDocumentIdForStorage,
  normalizeDocumentIdKey,
} from '../../ventas/_lib/customer-lookup';

export const CUSTOMER_DOCUMENT_TYPES = [
  { value: 'V', label: 'V — Cédula venezolana', placeholder: '12345678' },
  { value: 'E', label: 'E — Cédula extranjero', placeholder: '81234567' },
  { value: 'J', label: 'J — RIF Jurídico', placeholder: '12345678-9' },
  { value: 'G', label: 'G — RIF Gubernamental', placeholder: '20000001-0' },
  { value: 'P', label: 'P — Pasaporte', placeholder: 'AB123456' },
  { value: 'OTHER', label: 'Otro documento', placeholder: 'Documento o código' },
] as const;

export type CustomerDocumentType = (typeof CUSTOMER_DOCUMENT_TYPES)[number]['value'];

export type CustomerStatusFilter = 'all' | 'active' | 'inactive';
export type CustomerActivityFilter =
  | 'all'
  | 'with_purchases'
  | 'without_purchases'
  | 'recent_30d';
export type CustomerSortKey =
  | 'name_asc'
  | 'name_desc'
  | 'created_desc'
  | 'created_asc'
  | 'purchases_desc'
  | 'spent_desc'
  | 'last_purchase_desc';

export interface CustomerMetrics {
  totalCustomers: number;
  activeCustomers: number;
  inactiveCustomers: number;
  recentCustomersCount: number;
  customersWithActivityCount: number;
  totalHistoricalRevenueUsd: number;
}

const KNOWN_PREFIXES = new Set<CustomerDocumentType>(['V', 'E', 'J', 'G', 'P']);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

export function parseDocumentIdParts(documentId: string | null | undefined): {
  type: CustomerDocumentType;
  number: string;
} {
  const trimmed = (documentId ?? '').trim();
  if (!trimmed) {
    return { type: 'V', number: '' };
  }
  const numericPrefixMatch = /^([VEJG])(?:[-.\s]+(\d.*)|(\d.*))$/i.exec(trimmed);
  if (numericPrefixMatch) {
    const prefix = numericPrefixMatch[1]!.toUpperCase() as CustomerDocumentType;
    const rest = (numericPrefixMatch[2] ?? numericPrefixMatch[3] ?? '').trim();
    if (KNOWN_PREFIXES.has(prefix) && rest) {
      return { type: prefix, number: rest };
    }
  }
  const passportMatch = /^P(?:[-.\s]+([A-Z0-9-]+)|(\d[A-Z0-9-]*))$/i.exec(trimmed);
  if (passportMatch) {
    const rest = (passportMatch[1] ?? passportMatch[2] ?? '').trim();
    if (rest) {
      return { type: 'P', number: rest };
    }
  }
  return { type: 'OTHER', number: trimmed };
}

export function composeDocumentId(type: CustomerDocumentType, numberRaw: string): string {
  const cleaned = numberRaw.trim();
  if (!cleaned) return '';
  if (type === 'OTHER') {
    return formatDocumentIdForStorage(cleaned);
  }
  const withoutRepeatedPrefix = cleaned.replace(new RegExp(`^${type}[-.\\s]*`, 'i'), '');
  if (!withoutRepeatedPrefix) return '';
  return formatDocumentIdForStorage(`${type}-${withoutRepeatedPrefix}`);
}

export function validateCustomerDocument(
  type: CustomerDocumentType,
  numberRaw: string
): { ok: true; formatted: string } | { ok: false; error: string } {
  const cleaned = numberRaw.trim();
  if (!cleaned) {
    return { ok: true, formatted: '' };
  }

  const formatted = composeDocumentId(type, cleaned);
  const compactKey = normalizeDocumentIdKey(formatted);

  if (compactKey.length < 4) {
    return {
      ok: false,
      error: 'El documento debe tener al menos 4 caracteres.',
    };
  }
  if (formatted.length > 40) {
    return {
      ok: false,
      error: 'El documento no puede superar los 40 caracteres.',
    };
  }

  if (type === 'V' || type === 'E' || type === 'J' || type === 'G') {
    const numberPart = formatted.replace(/^[VEJG]-/, '');
    if (!/^\d[\d-]*\d$/.test(numberPart) || extractDigits(numberPart).length < 5) {
      return {
        ok: false,
        error:
          type === 'J' || type === 'G'
            ? 'Ingresa un RIF válido (ej. 12345678-9).'
            : 'Ingresa un número de cédula válido (solo dígitos, mínimo 5).',
      };
    }
  }

  return { ok: true, formatted };
}

export function validateCustomerEmail(
  emailRaw: string
): { ok: true; value: string } | { ok: false; error: string } {
  const cleaned = emailRaw.trim();
  if (!cleaned) return { ok: true, value: '' };
  if (cleaned.length > 254 || !EMAIL_RE.test(cleaned)) {
    return { ok: false, error: 'Ingresa un correo electrónico válido (ej. nombre@dominio.com).' };
  }
  return { ok: true, value: cleaned };
}

export function findDuplicateCustomerByDocument<
  T extends Pick<CustomerRow, 'id' | 'name' | 'document_id'>,
>(
  customers: readonly T[],
  formattedDocument: string,
  excludeCustomerId?: string | null
): T | null {
  const key = normalizeDocumentIdKey(formattedDocument);
  if (!key) return null;
  return (
    customers.find((customer) => {
      if (excludeCustomerId && customer.id === excludeCustomerId) return false;
      return normalizeDocumentIdKey(customer.document_id) === key;
    }) ?? null
  );
}

export function buildCustomerSummaryMap(
  summaries: readonly CustomerPurchaseSummaryRow[]
): Map<string, CustomerPurchaseSummaryRow> {
  const map = new Map<string, CustomerPurchaseSummaryRow>();
  for (const row of summaries) {
    if (row.customer_id) {
      map.set(row.customer_id, row);
    }
  }
  return map;
}

export function computeCustomerMetrics(
  customers: readonly Pick<CustomerRow, 'id' | 'is_active' | 'created_at'>[],
  summaryByCustomerId: ReadonlyMap<string, CustomerPurchaseSummaryRow>,
  now: Date = new Date()
): CustomerMetrics {
  const cutoffMs = now.getTime() - THIRTY_DAYS_MS;
  let activeCustomers = 0;
  let inactiveCustomers = 0;
  let recentCustomersCount = 0;
  let customersWithActivityCount = 0;
  let totalHistoricalRevenueUsd = 0;

  for (const customer of customers) {
    if (customer.is_active) {
      activeCustomers += 1;
    } else {
      inactiveCustomers += 1;
    }

    const createdMs = new Date(customer.created_at).getTime();
    if (Number.isFinite(createdMs) && createdMs >= cutoffMs) {
      recentCustomersCount += 1;
    }

    const summary = summaryByCustomerId.get(customer.id);
    if (summary && Number(summary.completed_purchases ?? 0) > 0) {
      customersWithActivityCount += 1;
      totalHistoricalRevenueUsd += Number(summary.total_spent_usd ?? 0);
    }
  }

  return {
    totalCustomers: customers.length,
    activeCustomers,
    inactiveCustomers,
    recentCustomersCount,
    customersWithActivityCount,
    totalHistoricalRevenueUsd: Math.round(totalHistoricalRevenueUsd * 100) / 100,
  };
}

export interface CustomerFilterOptions {
  query?: string;
  status?: CustomerStatusFilter;
  activity?: CustomerActivityFilter;
  sort?: CustomerSortKey;
  now?: Date;
}

export function filterAndSortCustomers<T extends CustomerRow>(
  customers: readonly T[],
  summaryByCustomerId: ReadonlyMap<string, CustomerPurchaseSummaryRow>,
  options: CustomerFilterOptions
): T[] {
  const {
    query = '',
    status = 'all',
    activity = 'all',
    sort = 'name_asc',
    now = new Date(),
  } = options;

  const cutoffMs = now.getTime() - THIRTY_DAYS_MS;
  const trimmedQuery = query.trim();
  const queryDocKey = normalizeDocumentIdKey(trimmedQuery);
  const queryDigits = extractDigits(trimmedQuery);

  const filtered = customers.filter((customer) => {
    if (status === 'active' && !customer.is_active) return false;
    if (status === 'inactive' && customer.is_active) return false;

    const summary = summaryByCustomerId.get(customer.id);
    const purchasesCount = Number(summary?.completed_purchases ?? 0);

    if (activity === 'with_purchases' && purchasesCount <= 0) return false;
    if (activity === 'without_purchases' && purchasesCount > 0) return false;
    if (activity === 'recent_30d') {
      const createdMs = new Date(customer.created_at).getTime();
      if (!Number.isFinite(createdMs) || createdMs < cutoffMs) return false;
    }

    if (trimmedQuery) {
      const textHaystack = [
        customer.name,
        customer.document_id ?? '',
        customer.phone ?? '',
        customer.email ?? '',
        customer.address ?? '',
      ].join(' ');

      const textMatch = matchesNormalizedQuery(textHaystack, trimmedQuery);
      const docMatch =
        queryDocKey.length >= 2 &&
        normalizeDocumentIdKey(customer.document_id).includes(queryDocKey);
      const phoneDigitsMatch =
        queryDigits.length >= 3 && extractDigits(customer.phone).includes(queryDigits);
      const docDigitsMatch =
        queryDigits.length >= 3 && extractDigits(customer.document_id).includes(queryDigits);

      if (!textMatch && !docMatch && !phoneDigitsMatch && !docDigitsMatch) {
        return false;
      }
    }

    return true;
  });

  const sorted = [...filtered];
  sorted.sort((a, b) => {
    const sumA = summaryByCustomerId.get(a.id);
    const sumB = summaryByCustomerId.get(b.id);
    switch (sort) {
      case 'name_asc':
        return a.name.localeCompare(b.name, 'es', { sensitivity: 'base' });
      case 'name_desc':
        return b.name.localeCompare(a.name, 'es', { sensitivity: 'base' });
      case 'created_desc':
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      case 'created_asc':
        return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
      case 'purchases_desc':
        return (
          Number(sumB?.completed_purchases ?? 0) - Number(sumA?.completed_purchases ?? 0) ||
          a.name.localeCompare(b.name, 'es')
        );
      case 'spent_desc':
        return (
          Number(sumB?.total_spent_usd ?? 0) - Number(sumA?.total_spent_usd ?? 0) ||
          a.name.localeCompare(b.name, 'es')
        );
      case 'last_purchase_desc': {
        const lastA = sumA?.last_purchase_at ? new Date(sumA.last_purchase_at).getTime() : 0;
        const lastB = sumB?.last_purchase_at ? new Date(sumB.last_purchase_at).getTime() : 0;
        return lastB - lastA || a.name.localeCompare(b.name, 'es');
      }
      default:
        return 0;
    }
  });

  return sorted;
}

export function isCustomersFeatureEnabled(featuresSnapshot: unknown): boolean {
  if (!featuresSnapshot || typeof featuresSnapshot !== 'object' || Array.isArray(featuresSnapshot)) {
    return true;
  }
  const map = featuresSnapshot as Record<string, unknown>;
  if ('customers' in map && map.customers === false) {
    return false;
  }
  return true;
}

export function formatCustomerUsd(value: number | null | undefined): string {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num)) return '$0.00';
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}

export function formatCustomerDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('es-VE', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function formatCustomerDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('es-VE', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function getCustomerInitials(name: string | null | undefined): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'CL';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ''}${parts[1]![0] ?? ''}`.toUpperCase();
}
