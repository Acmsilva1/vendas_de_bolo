import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { adminStockPulseClass, CRITICAL_STOCK_PULSE_CLASS, CRITICAL_STOCK_THRESHOLD, isCriticalStock } from '../web/features/admin/criticalStock';
import type { Cake } from '../web/types';

const cake = (id: number, stock_quantity: number, extra: Partial<Cake> = {}): Cake => ({
  id, name: 'Item ' + id, ingredients: [], category: 'comum', price: 20,
  stock_quantity, image_url: '', is_active: true, ...extra
});

test('somente itens ativos com 1 ou 2 unidades recebem o pulso', () => {
  assert.equal(CRITICAL_STOCK_THRESHOLD, 2);
  for (const category of ['comum', 'com_cobertura', 'sobremesas', 'coberturas'] as const) {
    for (const stock of [-1, 0, 1, 2, 3, 10]) {
      const active = cake(1, stock, { category });
      assert.equal(adminStockPulseClass(active, [active]), stock > 0 && stock <= 2 ? CRITICAL_STOCK_PULSE_CLASS : '', category + ': ' + stock);
      const inactive = { ...active, is_active: false };
      assert.equal(adminStockPulseClass(inactive, [inactive]), '');
    }
    assert.equal(isCriticalStock(0), false);
  }
});

test('bolo especial pulsa conforme estoque derivado e disponibilidade da composição', () => {
  const base = cake(1, 2);
  const coverage = cake(2, 1, { category: 'coberturas' });
  const special = cake(3, 1, { category: 'bolos_cobertura', base_cake_id: 1, coverage_id: 2 });
  assert.equal(adminStockPulseClass(special, [base, coverage, special]), CRITICAL_STOCK_PULSE_CLASS);
  assert.equal(adminStockPulseClass({ ...special, stock_quantity: 0 }, [base, coverage]), '');
  assert.equal(adminStockPulseClass({ ...special, stock_quantity: 3 }, [base, coverage]), '');
  assert.equal(adminStockPulseClass(special, [{ ...base, is_active: false }, coverage]), '');
  assert.equal(adminStockPulseClass(special, [base, { ...coverage, is_active: false }]), '');
  assert.equal(adminStockPulseClass(special, [{ ...base, stock_quantity: 0 }, coverage]), '');
  assert.equal(adminStockPulseClass(special, [base, { ...coverage, stock_quantity: 0 }]), '');
});

test('linha compartilhada do Admin mobile e desktop usa o pulso e respeita movimento reduzido', () => {
  const admin = readFileSync(new URL('../web/features/admin/AdminDashboard.tsx', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');
  assert.match(admin, /const criticalPulseClass = adminStockPulseClass\(cake, cakes\);/);
  assert.match(admin, /<tr key=\{cake\.id\} className=\{`hover:bg-violet-50\/40 transition-colors\$\{criticalPulseClass/);
  assert.match(css, /tr\.admin-critical-stock-pulse \{\s*animation: admin-critical-stock-pulse 2\.4s ease-in-out infinite;/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\s*\.admin-dashboard \.mobile-stock-table tbody tr\.admin-critical-stock-pulse \{\s*animation: none;/);
});
