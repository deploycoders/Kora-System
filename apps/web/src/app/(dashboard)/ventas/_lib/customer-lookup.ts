import type { CustomerRow } from '@kora/db';
import {
  matchesNormalizedQuery,
  normalizeSearchText,
} from '@/lib/search/normalize-search';

export type CustomerLookupCandidate = Pick<
  CustomerRow,
  'id' | 'name' | 'document_id' | 'phone' | 'address' | 'email' | 'is_active'
>;

export type CustomerLookupResult = {
  mode: 'idle' | 'exact_document' | 'matches' | 'not_found';
  exactMatch: CustomerLookupCandidate | null;
  matches: CustomerLookupCandidate[];
  queryIsDocument: boolean;
  formattedDocumentDraft: string;
};

/**
 * Normaliza un número de documento para comparación (elimina espacios, puntos y guiones,
 * y convierte a mayúsculas). Ej.: "v-12.345.678" -> "V12345678".
 */
export function normalizeDocumentIdKey(raw: string | null | undefined): string {
  if (!raw) return '';
  return raw
    .trim()
    .toUpperCase()
    .replace(/[\s.\-_]/g, '');
}

/**
 * Extrae únicamente dígitos de un documento o teléfono para comparaciones numéricas exactas.
 */
export function extractDigits(raw: string | null | undefined): string {
  if (!raw) return '';
  return raw.replace(/\D/g, '');
}

/**
 * Normaliza el formato visible/almacenable de `customers.document_id` preservando
 * prefijos venezolanos comunes (V, E, J, G, P) con guion cuando el usuario los indica,
 * sin inventar prefijos si solo escribió números.
 */
export function formatDocumentIdForStorage(raw: string): string {
  const compact = raw
    .trim()
    .toUpperCase()
    .replace(/[.\s]+/g, '');
  if (!compact) return '';

  // Ej. V12345678 -> V-12345678 ; J12345678-9 -> J-12345678-9 ; V--12345 -> V-12345
  const venezuelanPrefix = /^([VEJGP])-?(\d[\d-]*)$/.exec(compact);
  if (venezuelanPrefix) {
    const [, prefix, rest] = venezuelanPrefix;
    const cleanedRest = rest.replace(/-+/g, '-').replace(/^-|-$/g, '');
    return cleanedRest ? `${prefix}-${cleanedRest}` : `${prefix}-`;
  }

  return compact.replace(/-+/g, '-');
}

/**
 * Determina si una consulta ingresada por el cajero corresponde a una identificación
 * (cédula / RIF / pasaporte) en lugar de un nombre.
 */
export function isLikelyDocumentQuery(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  // Prefijo venezolano + al menos un dígito (ej. V-123, J12345678)
  if (/^[vejgpVEJGP][\s.-]?\d[\d.\s-]*$/.test(trimmed)) return true;
  // Solo números, puntos o guiones con al menos 4 dígitos (ej. 12.345.678 o 12345678)
  if (/^[\d.\s-]+$/.test(trimmed) && extractDigits(trimmed).length >= 4) return true;
  return false;
}

/**
 * Búsqueda priorizada de clientes activos para el POS:
 * 1. Coincidencia exacta por `document_id` normalizado (cédula/RIF).
 * 2. Coincidencia exacta por dígitos de `document_id` cuando el cajero omitió el prefijo
 *    (solo se considera match único si existe exactamente 1 cliente con esos dígitos).
 * 3. Búsqueda alternativa por nombre (sin acentos ni mayúsculas) y teléfono (columna real `phone`).
 *
 * Nunca selecciona automáticamente una coincidencia parcial ambigua.
 */
export function searchPosCustomers(
  customers: readonly CustomerLookupCandidate[],
  rawQuery: string
): CustomerLookupResult {
  const trimmed = rawQuery.trim();
  if (!trimmed) {
    return {
      mode: 'idle',
      exactMatch: null,
      matches: [],
      queryIsDocument: false,
      formattedDocumentDraft: '',
    };
  }

  const activeCustomers = customers.filter((c) => c.is_active);
  const queryIsDocument = isLikelyDocumentQuery(trimmed);
  const docKey = normalizeDocumentIdKey(trimmed);
  const queryDigits = extractDigits(trimmed);
  const formattedDocumentDraft = queryIsDocument ? formatDocumentIdForStorage(trimmed) : '';

  // 1. Coincidencia exacta por documento completo normalizado (incluyendo prefijo si existe)
  if (docKey.length >= 4) {
    const exactDocMatches = activeCustomers.filter((customer) => {
      const candidateKey = normalizeDocumentIdKey(customer.document_id);
      return candidateKey !== '' && candidateKey === docKey;
    });
    if (exactDocMatches.length === 1) {
      return {
        mode: 'exact_document',
        exactMatch: exactDocMatches[0],
        matches: exactDocMatches,
        queryIsDocument,
        formattedDocumentDraft,
      };
    }
    if (exactDocMatches.length > 1) {
      return {
        mode: 'matches',
        exactMatch: null,
        matches: exactDocMatches,
        queryIsDocument,
        formattedDocumentDraft,
      };
    }
  }

  // 2. Si el cajero escribió solo dígitos (ej. "12345678"), buscar coincidencia exacta de dígitos en `document_id`
  const digitsOnlyQuery = /^[\d.\s-]+$/.test(trimmed) && queryDigits.length >= 4;
  if (digitsOnlyQuery) {
    const exactDigitDocMatches = activeCustomers.filter((customer) => {
      const candidateDigits = extractDigits(customer.document_id);
      return candidateDigits !== '' && candidateDigits === queryDigits;
    });
    if (exactDigitDocMatches.length === 1) {
      return {
        mode: 'exact_document',
        exactMatch: exactDigitDocMatches[0],
        matches: exactDigitDocMatches,
        queryIsDocument: true,
        formattedDocumentDraft,
      };
    }
    if (exactDigitDocMatches.length > 1) {
      return {
        mode: 'matches',
        exactMatch: null,
        matches: exactDigitDocMatches,
        queryIsDocument: true,
        formattedDocumentDraft,
      };
    }
  }

  // 3. Coincidencias explícitas (sin auto-selección): prefijo/parcial de documento, nombre sin acentos o teléfono
  const normalizedNameQuery = normalizeSearchText(trimmed);
  const matches = activeCustomers.filter((customer) => {
    const candidateDocKey = normalizeDocumentIdKey(customer.document_id);
    if (docKey.length >= 3 && candidateDocKey.includes(docKey)) {
      return true;
    }
    if (queryDigits.length >= 4 && extractDigits(customer.document_id).includes(queryDigits)) {
      return true;
    }
    if (normalizedNameQuery && matchesNormalizedQuery(customer.name, trimmed)) {
      return true;
    }
    if (normalizedNameQuery && customer.email && matchesNormalizedQuery(customer.email, trimmed)) {
      return true;
    }
    if (queryDigits.length >= 4 && extractDigits(customer.phone).includes(queryDigits)) {
      return true;
    }
    return false;
  });

  if (matches.length > 0) {
    return {
      mode: 'matches',
      exactMatch: null,
      matches: matches.slice(0, 8),
      queryIsDocument,
      formattedDocumentDraft,
    };
  }

  return {
    mode: 'not_found',
    exactMatch: null,
    matches: [],
    queryIsDocument,
    formattedDocumentDraft,
  };
}
