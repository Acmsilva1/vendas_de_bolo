export const ITEM_CATEGORIES = [
  { id: 'comum', label: 'Bolos' },
  { id: 'com_cobertura', label: 'Salgados' },
  { id: 'sobremesas', label: 'Sobremesas' }
] as const;

export const ADMIN_ITEM_CATEGORIES = [
  ...ITEM_CATEGORIES,
  { id: 'coberturas', label: 'Coberturas' },
  { id: 'bolos_cobertura', label: 'Bolos com cobertura' }
] as const;

export type ItemCategory = typeof ADMIN_ITEM_CATEGORIES[number]['id'];

export const ITEM_CATEGORY_LABELS: Record<ItemCategory, string> = {
  comum: 'Bolos',
  com_cobertura: 'Salgados',
  sobremesas: 'Sobremesas',
  coberturas: 'Coberturas',
  bolos_cobertura: 'Bolos com cobertura'
};

export function isItemCategory(value: unknown): value is ItemCategory {
  return ADMIN_ITEM_CATEGORIES.some(category => category.id === value);
}

export function orderCategoriesByItems<T>(categories: readonly T[], getCount: (category: T) => number): T[] {
  const populated: T[] = [];
  const empty: T[] = [];
  for (const category of categories) {
    if (getCount(category) > 0) populated.push(category);
    else empty.push(category);
  }
  return [...populated, ...empty];
}
