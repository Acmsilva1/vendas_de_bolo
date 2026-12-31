import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { syncServiceWorkerVersion } from '../scripts/sync-sw-version.mjs';

const script = fileURLToPath(new URL('../scripts/sync-sw-version.mjs', import.meta.url));
const initial = "const CACHE_NAME = 'delicias-da-ju-shell-v7';\nself.addEventListener('install', () => {});\n";

async function withBuild(run: (dir: string) => Promise<void>) {
  const dir = await mkdtemp(path.join(tmpdir(), 'delicias-sw-'));
  try {
    await mkdir(path.join(dir, 'assets'));
    await writeFile(path.join(dir, 'sw.js'), initial);
    await writeFile(path.join(dir, 'index.html'), '<html>Delícias da Jú</html>');
    await writeFile(path.join(dir, 'assets', 'app.js'), 'console.log(1);');
    await run(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test('gera versão determinística com hash curto do build', async () => {
  await withBuild(async dir => {
    const first = await syncServiceWorkerVersion(dir);
    assert.match(first, /^delicias-da-ju-shell-[a-f0-9]{12,16}$/);
    const content = await readFile(path.join(dir, 'sw.js'), 'utf8');
    assert.ok(content.startsWith("const CACHE_NAME = '" + first + "';"));
    assert.ok(content.includes("self.addEventListener('install', () => {});"));
    assert.equal(await syncServiceWorkerVersion(dir), first);

    await writeFile(path.join(dir, 'server.cjs'), 'servidor alterado');
    await writeFile(path.join(dir, 'server.cjs.map'), '{}');
    assert.equal(await syncServiceWorkerVersion(dir), first);
  });
});

test('muda a versão quando um asset muda, é adicionado ou removido', async () => {
  await withBuild(async dir => {
    const first = await syncServiceWorkerVersion(dir);
    await writeFile(path.join(dir, 'assets', 'app.js'), 'console.log(2);');
    const changed = await syncServiceWorkerVersion(dir);
    assert.notEqual(changed, first);

    await writeFile(path.join(dir, 'assets', 'app.css'), 'body{}');
    const added = await syncServiceWorkerVersion(dir);
    assert.notEqual(added, changed);

    await rm(path.join(dir, 'assets', 'app.css'));
    assert.equal(await syncServiceWorkerVersion(dir), changed);
  });
});

test('falha quando o marcador CACHE_NAME desaparece', async () => {
  await withBuild(async dir => {
    const invalid = "const OTHER_CACHE = 'teste';\n";
    await writeFile(path.join(dir, 'sw.js'), invalid);
    await assert.rejects(syncServiceWorkerVersion(dir), /CACHE_NAME/);
    assert.equal(await readFile(path.join(dir, 'sw.js'), 'utf8'), invalid);

    const result = spawnSync(process.execPath, [script, dir], { encoding: 'utf8' });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /CACHE_NAME/);
  });
});

test('falha quando o Service Worker não existe no build', async () => {
  await withBuild(async dir => {
    await rm(path.join(dir, 'sw.js'));
    await assert.rejects(syncServiceWorkerVersion(dir), /Service Worker não encontrado/);
  });
});
