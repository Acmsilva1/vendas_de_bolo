import type { Cake } from '../../types';

export const CRITICAL_STOCK_THRESHOLD = 2;
export const CRITICAL_STOCK_PULSE_CLASS = 'admin-critical-stock-pulse';

export function isCriticalStock(stock: number): boolean {
  return stock > 0 && stock <= CRITICAL_STOCK_THRESHOLD;
}

export function adminStockPulseClass(cake: Cake, cakes: readonly Cake[] = []): string {
  if (!isCriticalStock(cake.stock_quantity)) return '';
  let active = cake.is_active;
  if (cake.category === 'bolos_cobertura') {
    const base = cakes.find(item => item.id === cake.base_cake_id);
    const coverage = cakes.find(item => item.id === cake.coverage_id);
    if (base && coverage) {
      active = base.is_active && coverage.is_active;
      if (base.stock_quantity <= 0 || coverage.stock_quantity <= 0) return '';
    } else if (cakes.length > 0) {
      active = false;
    }
  }
  return active ? CRITICAL_STOCK_PULSE_CLASS : '';
}
