/*
 * `chillka init`: crea la carpeta de un libro nuevo a partir de plantilla/.
 * No pisa nada: si algún archivo de la plantilla ya existe, se detiene y avisa.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { join, resolve, dirname, relative, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const PAQUETE = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PLANTILLA = join(PAQUETE, 'plantilla');

function archivos(dir) {
  return readdirSync(dir).flatMap((n) => {
    const r = join(dir, n);
    return statSync(r).isDirectory() ? archivos(r) : [r];
  });
}

// En la plantilla, «gitignore» se llama sin punto porque npm no publica los .gitignore.
const nombreFinal = (r) => (r === 'gitignore' ? '.gitignore' : r);

export function init({ carpeta = '.' } = {}) {
  const destino = resolve(carpeta);
  const version = JSON.parse(readFileSync(join(PAQUETE, 'package.json'), 'utf8')).version;
  const nombre = basename(destino).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'mi-libro';
  const lista = archivos(PLANTILLA).map((r) => relative(PLANTILLA, r)).filter((r) => !r.endsWith('.DS_Store'));
  const existentes = lista.map(nombreFinal).filter((r) => existsSync(join(destino, r)));
  if (existentes.length) {
    throw new Error(`No se creó nada: ya existen ${existentes.join(', ')} en ${destino}.\nUsa una carpeta vacía.`);
  }
  for (const r of lista) {
    const salida = join(destino, nombreFinal(r));
    mkdirSync(dirname(salida), { recursive: true });
    const texto = readFileSync(join(PLANTILLA, r), 'utf8')
      .replaceAll('{{nombre}}', nombre)
      .replaceAll('{{version}}', version);
    writeFileSync(salida, texto, { mode: statSync(join(PLANTILLA, r)).mode });
  }
  return { destino, archivos: lista.map(nombreFinal) };
}
