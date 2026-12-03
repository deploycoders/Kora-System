import { z } from 'zod';

const uuidSchema = z.string().uuid();

export type ParsedInventoryCategoryFilter =
  | { kind: 'all'; categoryId: undefined; isValid: true }
  | { kind: 'uncategorized'; categoryId: null; isValid: true }
  | { kind: 'category'; categoryId: string; isValid: true }
  | { kind: 'invalid'; categoryId: undefined; isValid: false };

export function parseInventoryCategoryFilter(raw?: string | null): ParsedInventoryCategoryFilter {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) {
    return { kind: 'all', categoryId: undefined, isValid: true };
  }
  if (trimmed === 'uncategorized') {
    return { kind: 'uncategorized', categoryId: null, isValid: true };
  }
  if (uuidSchema.safeParse(trimmed).success) {
    return { kind: 'category', categoryId: trimmed, isValid: true };
  }
  return { kind: 'invalid', categoryId: undefined, isValid: false };
}
