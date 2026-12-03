/**
 * Normaliza una cadena para búsqueda insensible a mayúsculas, acentos y diacríticos
 * utilizando descomposición Unicode NFD.
 * Ejemplo: "Café Molido — Azúcar" -> "cafe molido — azucar"
 */
export function normalizeSearchText(value: string | null | undefined): string {
  if (!value) return '';
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Evalúa si el texto objetivo coincide con la consulta usando normalización
 * Unicode sin acentos ni distinción de mayúsculas. Soporta múltiples términos
 * separados por espacio (AND lógico).
 */
export function matchesNormalizedQuery(
  haystack: string | null | undefined,
  query: string | null | undefined
): boolean {
  const normalizedQuery = normalizeSearchText(query);
  if (!normalizedQuery) return true;
  const normalizedTarget = normalizeSearchText(haystack);
  if (!normalizedTarget) return false;
  const targetNoDots = normalizedTarget.replace(/\./g, '');
  const tokens = normalizedQuery.split(' ');
  return tokens.every(
    (token) =>
      normalizedTarget.includes(token) ||
      targetNoDots.includes(token.replace(/\./g, ''))
  );
}

/**
 * Filtra una colección de datos reales usando campos extraídos de cada elemento.
 */
export function filterItemsByNormalizedQuery<T>(
  items: readonly T[],
  query: string,
  getSearchableText: (item: T) => string
): T[] {
  const normalizedQuery = normalizeSearchText(query);
  if (!normalizedQuery) return [...items];
  return items.filter((item) => matchesNormalizedQuery(getSearchableText(item), normalizedQuery));
}
