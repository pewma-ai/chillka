#!/usr/bin/env node
/* CLI de chillka: init, build, revisar. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from '../src/build.mjs';
import { init } from '../src/init.mjs';

const version = JSON.parse(readFileSync(fileURLToPath(new URL('../package.json', import.meta.url)), 'utf8')).version;

const AYUDA = `chillka ${version} · genera libros interactivos desde un manuscrito en Markdown

Uso:
  chillka init [carpeta]            crea un libro nuevo (con un manuscrito de ejemplo)
  chillka build [carpeta]           genera lo que pida chillka.yml: web, EPUB, PDF y QR
  chillka build --no-pdf            igual, sin regenerar el PDF (más rápido)
  chillka revisar [carpeta]         solo el recuento de versos; no escribe nada
  chillka --version | --help

La carpeta es la del libro (la que contiene chillka.yml). Por defecto, la actual.
Documentación: https://github.com/pewma-ai/chillka#readme`;

const [orden, ...resto] = process.argv.slice(2);
const banderas = resto.filter((a) => a.startsWith('--'));
const carpeta = resto.find((a) => !a.startsWith('--')) || '.';

try {
  if (!orden || orden === '--help' || orden === '-h' || orden === 'help') {
    console.log(AYUDA);
  } else if (orden === '--version' || orden === '-v') {
    console.log(version);
  } else if (orden === 'init') {
    const { destino, archivos } = init({ carpeta });
    console.log(`Libro creado en ${destino}\n${archivos.map((a) => `  ${a}`).join('\n')}\n\nSiguiente:\n  cd ${carpeta}\n  npm install\n  npm run build`);
  } else if (orden === 'build' || orden === 'revisar') {
    const raras = banderas.filter((b) => !['--no-pdf', '--sin-pdf', '--revisar'].includes(b));
    if (raras.length) throw new Error(`Opción desconocida: ${raras.join(' ')}\n\n${AYUDA}`);
    build({ carpeta, soloRevisar: orden === 'revisar' || banderas.includes('--revisar'), sinPdf: banderas.includes('--no-pdf') || banderas.includes('--sin-pdf') });
  } else {
    throw new Error(`Orden desconocida: ${orden}\n\n${AYUDA}`);
  }
} catch (e) {
  console.error(`chillka: ${e.message}`);
  process.exit(1);
}
