import assert from 'node:assert/strict';
import test from 'node:test';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.(ts|js|mjs)$/.test(entry.name) ? [path] : [];
  });
}

function calledOperations(): string[] {
  const operations = new Set<string>();
  const callPattern = /(?:reservationRpc|local_backend)\s*(?:<[^>]*>)?\s*\(\s*['"]([a-z_]+)['"]/g;
  for (const file of sourceFiles(join(root, 'api'))) {
    const source = readFileSync(file, 'utf8');
    for (const match of source.matchAll(callPattern)) operations.add(match[1]);
  }
  return [...operations].sort();
}

function implementedOperations(): Set<string> {
  const sql = readFileSync(join(root, 'migrations', '002_backend_functions_vps.sql'), 'utf8');
  const operations = new Set<string>();
  for (const match of sql.matchAll(/p_operation\s*=\s*'([a-z_]+)'/g)) operations.add(match[1]);
  for (const match of sql.matchAll(/p_operation\s+IN\s*\(([^)]+)\)/g)) {
    for (const item of match[1].matchAll(/'([a-z_]+)'/g)) operations.add(item[1]);
  }
  return operations;
}

test('toda operacao chamada por reservationRpc ou local_backend existe na migration da VPS', () => {
  const called = calledOperations();
  const implemented = implementedOperations();
  assert.ok(called.includes('session_create'), 'a auditoria precisa enxergar session_create');
  assert.ok(called.length >= 10, 'a auditoria precisa encontrar as operacoes do backend');
  const missing = called.filter((operation) => !implemented.has(operation));
  assert.deepEqual(missing, [], 'operacoes ausentes em migrations/002_backend_functions_vps.sql: ' + missing.join(', '));
});

test('a migration da VPS nao volta a referenciar telegram_sent', () => {
  const sql = readFileSync(join(root, 'migrations', '002_backend_functions_vps.sql'), 'utf8');
  assert.equal(sql.includes('telegram_sent'), false);
});
