// Prueba de humo: crea un libro con `init`, lo compila y comprueba lo generado.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { build, init } from '../src/index.mjs';

const hayUv = spawnSync('uv', ['--version']).status === 0;
const silencio = (f) => { const l = console.log; console.log = () => {}; try { return f(); } finally { console.log = l; } };

test('init y build generan el libro web y el EPUB', () => {
  const dir = mkdtempSync(join(tmpdir(), 'chillka-'));
  try {
    const libro = join(dir, 'mi-libro');
    init({ carpeta: libro });
    assert.ok(existsSync(join(libro, 'chillka.yml')));
    assert.ok(existsSync(join(libro, '.gitignore')));
    assert.throws(() => init({ carpeta: libro }), /No se creó nada/);

    const r = silencio(() => build({ carpeta: libro, sinPdf: !hayUv }));
    const html = readFileSync(join(libro, 'docs', 'index.html'), 'utf8');
    assert.match(html, /<title>Mi libro por chillka<\/title>/);
    assert.ok(!html.includes('Los callouts como este'), 'los callouts no deben publicarse');
    assert.ok(existsSync(join(libro, 'docs', 'chillka', 'reader.js')));
    // La firma de la última página enlaza al repositorio de chillka (tomado de package.json).
    const repo = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).repository.url.replace(/^git\+|\.git$/g, '');
    assert.ok(html.includes(`Generado con <a class="chillka" href="${repo}">chillka</a>`), 'la firma debe enlazar a chillka');
    assert.ok(existsSync(join(libro, 'docs', 'mi-libro.epub')));
    assert.equal(r.indice.length, 4);
    if (hayUv) assert.ok(existsSync(join(libro, 'docs', 'mi-libro.pdf')));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('build falla con un mensaje claro si no hay manuscrito', () => {
  const dir = mkdtempSync(join(tmpdir(), 'chillka-'));
  try {
    assert.throws(() => build({ carpeta: dir }), /No encuentro el manuscrito/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
