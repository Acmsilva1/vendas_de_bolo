import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

const migration = readFileSync(new URL('../migrations/002_backend_functions_vps.sql', import.meta.url), 'utf8');
const catalog = readFileSync(new URL('../web/features/catalog/CakeCatalog.tsx', import.meta.url), 'utf8');

test('consulta pública de bolo individual usa alias válido e filtra produtos ativos', () => {
  const start = migration.indexOf("IF p_operation = 'cake' THEN");
  const end = migration.indexOf("IF p_operation = 'cake_update' THEN", start);
  assert.ok(start >= 0 && end > start);
  const operation = migration.slice(start, end);
  assert.match(operation, /SELECT b\.\* INTO c FROM vendas_de_bolo\.bolos b WHERE b\.id = \(p_data->>'id'\)::integer AND vendas_de_bolo\.cake_is_active\(b\);/);
  assert.doesNotMatch(migration, /cake_is_active\(vendas_de_bolo\.bolos\)/);
  assert.match(operation, /store_row\.aberta/);
});

test('vitrine e seleção de cobertura usam imagem alternativa quando o carregamento falha', () => {
  assert.equal((catalog.match(/<CatalogImage/g) || []).length, 2);
  assert.match(catalog, /<CatalogImage\s+src=\{selectedCoverage\?\.image_url \|\| cake\.image_url\}/);
  assert.match(catalog, /<CatalogImage src=\{option\.image_url\}/);
});
