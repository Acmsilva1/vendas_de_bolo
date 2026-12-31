import assert from 'node:assert/strict';
import test from 'node:test';
import { ADMIN_ITEM_CATEGORIES, ITEM_CATEGORIES, ITEM_CATEGORY_LABELS, isItemCategory, orderCategoriesByItems } from '../shared/categories';

test('exibe os rótulos comerciais e preserva os identificadores existentes', () => {
  assert.equal(isItemCategory('sobremesas'), true);
  assert.equal(isItemCategory('com_cobertura'), true);
  assert.equal(ITEM_CATEGORY_LABELS.comum, 'Bolos');
  assert.equal(ITEM_CATEGORY_LABELS.com_cobertura, 'Salgados');
  assert.equal(ITEM_CATEGORIES.length, 3);
});

test('rejeita categorias fora do contrato e valores que não são strings', () => {
  for (const value of ['doces', 'cobertura', '', null, undefined, {}, 1]) {
    assert.equal(isItemCategory(value), false);
  }
});

test('ordena categorias com itens antes das vazias e reage a inclusões e exclusões', () => {
  let items: string[] = ['bolos_cobertura', 'comum', 'coberturas', 'comum'];
  const original = ADMIN_ITEM_CATEGORIES.map(category => category.id);
  const ordered = () => orderCategoriesByItems(
    ADMIN_ITEM_CATEGORIES,
    category => items.filter(item => item === category.id).length
  ).map(category => category.id);

  assert.deepEqual(ordered(), ['comum', 'coberturas', 'bolos_cobertura', 'com_cobertura', 'sobremesas']);

  items = [...items, 'sobremesas'];
  assert.deepEqual(ordered(), ['comum', 'sobremesas', 'coberturas', 'bolos_cobertura', 'com_cobertura']);

  items = items.filter(item => item !== 'comum');
  assert.deepEqual(ordered(), ['sobremesas', 'coberturas', 'bolos_cobertura', 'comum', 'com_cobertura']);

  items = [];
  assert.deepEqual(ordered(), original);
  assert.deepEqual(ADMIN_ITEM_CATEGORIES.map(category => category.id), original);
});
