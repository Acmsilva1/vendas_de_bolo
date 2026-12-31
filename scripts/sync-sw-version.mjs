import { createHash } from 'node:crypto';
import { readdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const EXCLUDED_FILES = new Set(['sw.js', 'server.cjs', 'server.cjs.map']);
const CACHE_NAME_PATTERN = /^const CACHE_NAME = (['"])[^'"\r\n]*\1;/gm;
const DEFAULT_DIST = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');

async function listFiles(root, relative = '') {
  const entries = await readdir(path.join(root, relative), { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const child = relative ? relative + '/' + entry.name : entry.name;
    if (entry.isDirectory()) {
      files.push(...await listFiles(root, child));
    } else if (entry.isFile()) {
      if (!EXCLUDED_FILES.has(child)) files.push(child);
    } else {
      throw new Error('Tipo de arquivo não suportado no build: ' + child);
    }
  }
  return files;
}

export async function syncServiceWorkerVersion(distDir = DEFAULT_DIST) {
  const swPath = path.join(distDir, 'sw.js');
  let swStat;
  try {
    swStat = await stat(swPath);
  } catch (error) {
    if (error && error.code === 'ENOENT') {
      throw new Error('Service Worker não encontrado: ' + swPath);
    }
    throw error;
  }
  if (!swStat.isFile()) {
    throw new Error('Service Worker não é um arquivo: ' + swPath);
  }

  const source = await readFile(swPath, 'utf8');
  const matches = [...source.matchAll(CACHE_NAME_PATTERN)];
  if (matches.length !== 1) {
    throw new Error('Esperada exatamente uma declaração const CACHE_NAME em ' + swPath);
  }

  const files = (await listFiles(distDir)).sort();
  const hash = createHash('sha256');
  for (const file of files) {
    const content = await readFile(path.join(distDir, file));
    hash.update(Buffer.byteLength(file).toString() + ':' + file);
    hash.update(':' + content.length + ':');
    hash.update(content);
  }

  const cacheName = 'delicias-da-ju-shell-' + hash.digest('hex').slice(0, 12);
  const updated = source.replace(new RegExp(CACHE_NAME_PATTERN.source, 'gm'), () => "const CACHE_NAME = '" + cacheName + "';");
  await writeFile(swPath, updated, 'utf8');
  return cacheName;
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  syncServiceWorkerVersion(process.argv[2] ? path.resolve(process.argv[2]) : DEFAULT_DIST)
    .then(cacheName => {
      console.log('Service Worker: ' + cacheName);
    })
    .catch(error => {
      console.error('Falha ao versionar o Service Worker: ' + error.message);
      process.exitCode = 1;
    });
}
