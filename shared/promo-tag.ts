export const MAX_PROMO_TAG_LENGTH = 40;

export function normalizePromoTag(category: string, value: unknown): { value: string; error?: string } {
  if (category !== 'bolos_cobertura' || value === undefined || value === null) return { value: '' };
  if (typeof value !== 'string') return { value: '', error: 'A tag promocional deve ser um texto.' };
  const tag = value.trim();
  if (Array.from(tag).length > MAX_PROMO_TAG_LENGTH) {
    return { value: '', error: 'A tag promocional deve ter no máximo 40 caracteres.' };
  }
  return { value: tag };
}
