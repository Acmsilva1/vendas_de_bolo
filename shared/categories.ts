export const ITEM_CATEGORIES = [
  { id: 'comum', label: 'Bolos' },
  { id: 'com_cobertura', label: 'Salgados' },
  { id: 'sobremesas', label: 'Sobremesas' }
] as const;

export type ItemCategory = typeof ITEM_CATEGORIES[number]['id'];

export const ITEM_CATEGORY_LABELS: Record<ItemCategory, string> = {
  comum: 'Bolos',
  com_cobertura: 'Salgados',
  sobremesas: 'Sobremesas'
};

export function isItemCategory(value: unknown): value is ItemCategory {
  return ITEM_CATEGORIES.some(category => category.id === value);
}
