#!/usr/bin/env node
/*
 * Compilador del libro: content/libro.md  →  docs/index.html (+ EPUB, PDF y QR)
 *
 * Es el núcleo de chillka; lo invoca la CLI (`chillka build`, ver bin/chillka.mjs).
 *
 * Sin dependencias de Node. Las reglas de escritura del manuscrito están en
 * docs/escribir-el-manuscrito.md; aquí solo se transforman en HTML.
 *
 * El HTML generado trae el libro completo como un flujo de bloques (#texto).
 * web/reader.js lo pagina en pantalla (doble hoja o una hoja) y, al imprimir,
 * web/book.css usa el mismo flujo con saltos de página de papel.
 */
import { readFileSync, writeFileSync, mkdirSync, cpSync, rmSync, existsSync } from 'node:fs';
import { join, resolve, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { crearEpub } from './epub.mjs';

// Carpeta del paquete chillka (lector, temas, tipografías y scripts de Python).
const PAQUETE = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const rutaLib = 'chillka';   // el lector se copia junto al libro, en <salida>/chillka/
// Dirección del repositorio de chillka, tomada de «repository.url» en package.json (única fuente).
const URL_CHILLKA = JSON.parse(readFileSync(join(PAQUETE, 'package.json'), 'utf8'))
  .repository.url.replace(/^git\+/, '').replace(/\.git$/, '');

// ---------------------------------------------------------------------------
// Front matter (subconjunto de YAML: «clave: valor» y listas «  - elemento»)

function leerPropiedades(texto) {
  const m = texto.match(/^---\n([\s\S]*?)\n---\n?/);
  if (!m) return { props: {}, cuerpo: texto };
  const props = {};
  let lista = null;
  for (const linea of m[1].split('\n')) {
    if (!linea.trim() || linea.trim().startsWith('#')) continue;
    const item = linea.match(/^\s+-\s+(.*)$/);
    if (item && lista) { props[lista].push(limpiarValor(item[1])); continue; }
    const kv = linea.match(/^([\w-]+):\s*(.*)$/);
    if (!kv) continue;
    if (kv[2] === '') { lista = kv[1]; props[lista] = []; }
    else { lista = null; props[kv[1]] = limpiarValor(kv[2]); }
  }
  return { props, cuerpo: texto.slice(m[0].length) };
}

function limpiarValor(v) {
  v = v.trim();
  if (/^".*"$|^'.*'$/.test(v)) v = v.slice(1, -1);
  return v;
}

// ---------------------------------------------------------------------------
// Limpieza de lo que es solo para el autor

function limpiarParaLibro(texto) {
  return texto
    .replace(/\r\n?/g, '\n')
    .replace(/%%[\s\S]*?%%/g, '')                       // comentarios de Obsidian
    .replace(/^> \[![\w-]+\][+-]?.*\n(?:>.*\n?)*/gm, ''); // callouts: notas del autor
}

// ---------------------------------------------------------------------------
// Markdown en línea

const escapar = (s) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function enLinea(s) {
  let h = escapar(s.trim());
  h = h.replace(/!?\[\[([^\]|#]*)(?:#([^\]|]*))?(?:\|([^\]]*))?\]\]/g, (_, d, a, alias) => alias || d || a || '');
  h = h.replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2">$1</a>');
  h = h.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  h = h.replace(/(^|[^*\w])\*(?!\s)(.+?)\*(?!\w)/g, '$1<em>$2</em>');
  return h;
}

const sinMarcas = (s) => s.replace(/\*+/g, '').trim();

// ---------------------------------------------------------------------------
// Reconocimiento de líneas especiales

const RE = {
  pieza: /^###\s+(.+)$/,                 // ### Título de pieza
  negrita: /^\*\*([^*]+)\*\*$/,          // **TÍTULO DE PIEZA**
  nota: /^\*\((.+)\)\*\s*:?$/,           // *(aclaración)*
  marca: /^(\d+)(?:\s*[-–—]\s*(.*))?$/,  // 3   ·   3 - *(aclaración)*
  salto: /^(?:-{3,}|\*{3,})$/,           // --- fuerza salto de página
  cursiva: /^\*[^*].*\*$/,               // *verso en cursiva*
  etiqueta: /^(?:\d+\s*[-–—]\s*)?\*[^*]+:\*:?\s*$|^(?:\d+\s*[-–—]\s*)?\*[^*]+\*:\s*$/, // *Estrella:*  ·  1 - *Lupchi:*
  romano: /^([IVXLC]+)\s*[-–—]\s*(.+)$/,
};

// ---------------------------------------------------------------------------
// Capítulos y bloques

function partirCapitulos(cuerpo) {
  const caps = [];
  let actual = null;
  for (const linea of cuerpo.split('\n')) {
    const h2 = linea.match(/^##\s+(.+?)\s*$/);
    if (h2) { actual = { titulo: h2[1], lineas: [] }; caps.push(actual); continue; }
    if (/^#\s/.test(linea)) continue; // un # suelto no forma parte del libro
    if (actual) actual.lineas.push(linea.replace(/\s+$/, ''));
  }
  return caps;
}

function partirBloques(lineas) {
  const bloques = [];
  let b = [];
  const cerrar = () => { if (b.length) bloques.push(b); b = []; };
  for (const l of lineas) {
    if (!l.trim()) { cerrar(); continue; }
    if (RE.pieza.test(l) || RE.salto.test(l.trim())) { cerrar(); bloques.push([l]); continue; }
    b.push(l);
  }
  cerrar();
  return bloques;
}

const norm = (s) => s.normalize('NFC').trim().toLowerCase();

function compilar(texto) {
  const { props, cuerpo } = leerPropiedades(texto);
  const enLista = (clave, titulo) => (props[clave] || []).some((t) => norm(t) === norm(titulo));
  const todos = partirCapitulos(limpiarParaLibro(cuerpo));
  // Una lista con un título que no existe casi siempre es un error de tipeo: se avisa en vez de ignorarlo.
  for (const clave of ['verso', 'omitir']) {
    for (const t of props[clave] || []) {
      if (!todos.some((c) => norm(c.titulo) === norm(t))) {
        console.warn(`Aviso: «${clave}» menciona «${t}», pero el libro no tiene un capítulo con ese título exacto.`);
      }
    }
  }
  const caps = todos.filter((c) => !enLista('omitir', c.titulo));

  const indice = [];
  const html = [];
  let id = 0;

  caps.forEach((cap, n) => {
    // Por defecto un capítulo es prosa; los capítulos de «verso» (front matter) conservan cada línea como un verso.
    const prosa = !enLista('verso', cap.titulo);
    const tipo = prosa ? 'prosa' : 'verso';
    const capId = 'cap-' + (n + 1);

    const rom = cap.titulo.match(RE.romano);
    const numero = rom ? rom[1] : '';
    const nombre = rom ? rom[2] : cap.titulo;
    indice.push({ id: capId, numero, nombre });
    html.push(
      `<h2 class="capitulo" id="${capId}" data-tipo="${tipo}">` +
      (numero ? `<span class="cap-numero">${numero}</span>` : '') +
      `<span class="cap-nombre">${enLinea(nombre)}</span></h2>`
    );

    let primero = true; // el primer párrafo tras un título no lleva sangría
    for (const bloque of partirBloques(cap.lineas)) {
      const lineas = [...bloque];

      if (lineas.length === 1 && RE.salto.test(lineas[0].trim())) { html.push('<hr class="salto">'); continue; }
      const h3 = lineas[0].match(RE.pieza);
      if (h3) { html.push(`<h3 class="pieza" id="p-${++id}" data-tipo="${tipo}">${enLinea(h3[1])}</h3>`); primero = true; continue; }

      // Encabezados que pueden venir pegados al inicio de un bloque.
      while (lineas.length) {
        const l = lineas[0].trim();
        let m;
        if ((m = l.match(RE.negrita))) {
          html.push(`<h3 class="pieza" id="p-${++id}" data-tipo="${tipo}">${enLinea(m[1])}</h3>`);
        } else if ((m = l.match(RE.nota))) {
          html.push(`<p class="nota" data-tipo="${tipo}">(${enLinea(m[1])})</p>`);
        } else if (lineas.length === 1 && (m = l.match(RE.marca))) {
          html.push(`<p class="marca" data-tipo="${tipo}"><span class="marca-num">${m[1]}</span>` +
            (m[2] ? ` <span class="marca-nota">${enLinea(m[2].replace(/:(\*?)\s*:?\s*$/, '$1'))}</span>` : '') + '</p>');
        } else break;
        lineas.shift();
        primero = true;
      }
      if (!lineas.length) continue;

      const todoCursiva = lineas.every((l) => RE.cursiva.test(l.trim()));
      if (prosa && !todoCursiva) {
        // Párrafo de prosa: las líneas cortadas a mano se unen.
        html.push(`<p class="parrafo${primero ? ' primero' : ''}" data-tipo="prosa">${enLinea(lineas.join(' ').replace(/\s+/g, ' '))}</p>`);
      } else {
        const vs = lineas.map((l) => {
          const t = l.trim();
          const esEtiqueta = RE.etiqueta.test(t);
          return `<span class="verso${esEtiqueta ? ' etiqueta' : ''}">${enLinea(t)}</span>`;
        });
        html.push(`<div class="estrofa" data-tipo="${tipo}">${vs.join('')}</div>`);
      }
      primero = false;
    }
  });

  return { props, indice, cuerpoHtml: html.join('\n') };
}

// ---------------------------------------------------------------------------
// Última página: enlaces de descarga (según chillka.yml) y firma de chillka

const FORMATOS = {
  pdf: { etiqueta: 'PDF para imprimir (A5)', extension: 'pdf' },
  epub: { etiqueta: 'EPUB para Kindle y otros lectores', extension: 'epub' },
};

/** «© 2026 Titular. CC BY-NC-ND 4.0», con enlace a la licencia si hay URL. */
function lineaLicencia(props) {
  if (!props.titular && !props.licencia) return '';
  const anio = props.anio || new Date().getFullYear();
  const lic = props.licencia ? (props.licencia_url ? `<a href="${escapar(props.licencia_url)}">${escapar(props.licencia)}</a>` : escapar(props.licencia)) : '';
  return `  <p class="licencia">${props.titular ? `© ${anio} ${escapar(props.titular)}.` : ''}${lic ? ` Obra bajo licencia ${lic}.` : ''}</p>\n`;
}

function bloqueDescargas(descargas, props = {}, qr = false) {
  const lista = descargas.map((d) => `    <li><a href="${escapar(d.archivo)}" download>${escapar(d.etiqueta)}</a></li>`).join('\n');
  return `<hr class="salto">
<section class="descargas" id="descargas">
${descargas.length ? `  <h2 class="descargas-titulo">Descargar este libro</h2>\n  <ul>\n${lista}\n  </ul>\n` : ''}${qr ? `  <img class="qr" src="qr.svg" alt="Código QR con la dirección del libro">\n  <p class="qr-leyenda">Escanea para abrir el libro</p>\n` : ''}${lineaLicencia(props)}  <p class="generado">Generado con <a class="chillka" href="${escapar(URL_CHILLKA)}">chillka</a></p>
</section>`;
}

const LOCALES = { es: 'es_ES', en: 'en_US', pt: 'pt_BR', fr: 'fr_FR', de: 'de_DE', it: 'it_IT' };
const localeOg = (idioma = 'es') => LOCALES[idioma] || idioma.replace('-', '_');

// Imágenes admitidas como portada (propiedad «portada» del libro).
const TIPOS_IMAGEN = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };

const nombreArchivo = (texto) => texto.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'libro';

// ---------------------------------------------------------------------------
// Página

function pagina({ props, indice, cuerpoHtml, descargas = [], qr = false, portadaImg = null }) {
  const t = (k, d = '') => escapar(props[k] || d);
  const titulo = props.titulo || 'Libro';
  const tituloHtml = escapar(titulo).replace(/\s+por\s+/, '<br><span class="titulo-por">por</span> ');
  const descripcion = [props.subtitulo, props.antetitulo].filter(Boolean).join('. ');
  const filaPortada = `<li><a href="#portada" data-ir="portada"><span class="ind-numero"></span><span class="ind-nombre">Portada</span><span class="ind-relleno"></span><span class="ind-pagina"></span></a></li>`;
  const nombreFinal = descargas.length || qr ? 'Descargas' : 'Licencia';
  const filaFinal = `<li><a href="#descargas" data-ir="descargas"><span class="ind-numero"></span><span class="ind-nombre">${nombreFinal}</span><span class="ind-relleno"></span><span class="ind-pagina"></span></a></li>`;
  const filasIndice = filaPortada + '\n' + indice.map((c) =>
    `<li><a href="#${c.id}" data-ir="${c.id}"><span class="ind-numero">${c.numero}</span>` +
    `<span class="ind-nombre">${enLinea(c.nombre)}</span><span class="ind-relleno"></span><span class="ind-pagina"></span></a></li>`).join('\n') + '\n' + filaFinal;

  return `<!DOCTYPE html>
<!-- ARCHIVO GENERADO por chillka. No editar a mano: editar el manuscrito y volver a compilar (chillka build). -->
<html lang="${t('idioma', 'es')}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${escapar(titulo)}</title>
<meta name="description" content="${escapar(props.descripcion || descripcion)}">
${props.url ? `<link rel="canonical" href="${t('url')}">\n<meta property="og:url" content="${t('url')}">` : ''}
<meta property="og:title" content="${escapar(titulo)}">
<meta property="og:description" content="${escapar(props.descripcion || props.subtitulo || '')}">
<meta property="og:type" content="book">
<meta property="og:locale" content="${escapar(localeOg(props.idioma))}">
${portadaImg && props.url ? `<meta property="og:image" content="${escapar(props.url + portadaImg.archivo)}">\n` : ''}<meta name="twitter:card" content="${portadaImg && props.url ? 'summary_large_image' : 'summary'}">
${props.licencia_url ? `<link rel="license" href="${t('licencia_url')}">\n` : ''}<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@type': 'Book', name: titulo, inLanguage: props.idioma || 'es', description: props.descripcion || props.subtitulo || '', genre: props.subtitulo || '', ...(props.url ? { url: props.url } : {}), ...(props.licencia_url ? { license: props.licencia_url } : {}) })}</script>
<meta name="theme-color" content="#f5efe2">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="${rutaLib}/book.css">
<link rel="stylesheet" href="${rutaLib}/themes/${escapar(props.tema || 'libro-antiguo')}.css">
<script>document.documentElement.classList.add('visor');</script>
</head>
<body>
<article id="texto" lang="${t('idioma', 'es')}">

${portadaImg ? `<section class="portada portada-imagen" id="portada"${/^#[0-9a-f]{3,8}$/i.test(props.portada_fondo || '') ? ` style="--portada-fondo: ${props.portada_fondo}"` : ''}>
  <h1 class="solo-lectores">${escapar(titulo)}</h1>
  <img class="portada-img" src="${escapar(portadaImg.archivo)}" alt="${escapar('Portada de «' + titulo + '»')}">
</section>` : `<section class="portada" id="portada">
  <div class="marco">
    <p class="antetitulo">${t('antetitulo')}</p>
    <div class="ornamento" aria-hidden="true">❦</div>
    <h1 class="titulo">${tituloHtml}</h1>
    <div class="filete" aria-hidden="true"></div>
    <p class="subtitulo">${t('subtitulo')}</p>
    ${props.autor ? `<p class="autor">${t('autor')}</p>` : ''}
    <div class="ornamento ornamento-pie" aria-hidden="true">✦ ✦ ✦</div>
    <p class="pie">${t('pie')}</p>
  </div>
</section>`}

<nav class="indice" id="indice" aria-label="Índice">
  <h2 class="indice-titulo">Índice</h2>
  <ol>
${filasIndice}
  </ol>
</nav>

${cuerpoHtml}

<p class="colofon">❦</p>

${bloqueDescargas(descargas, props, qr)}
</article>
<script src="https://cdn.jsdelivr.net/npm/page-flip@2.0.7/dist/js/page-flip.browser.js" integrity="sha384-L4eWrYFdqQ+LoGA0MMuqLqzV13x7SKkQaqacy4MED8e815dS37tTKlO/6xBEUpZW" crossorigin="anonymous"></script>
<script src="${rutaLib}/reader.js"></script>
</body>
</html>
`;
}

// ---------------------------------------------------------------------------

export function build({ carpeta = process.cwd(), sinPdf = false } = {}) {
  const raiz = resolve(carpeta);
  const rutaConfig = join(raiz, 'chillka.yml');
  const config = existsSync(rutaConfig) ? leerPropiedades(`---\n${readFileSync(rutaConfig, 'utf8')}\n---\n`).props : {};
  const fuente = resolve(raiz, config.libro || 'content/libro.md');
  if (!existsSync(fuente)) throw new Error(`No encuentro el manuscrito: ${fuente}\n¿Estás en la carpeta del libro? (se crea una con «chillka init»)`);
  let salida = '';
  const resultado = compilar(readFileSync(fuente, 'utf8'));
  const artefactos = (Array.isArray(config.artefactos) && config.artefactos.length ? config.artefactos : ['web']).map((a) => a.toLowerCase());
  const nombre = config.nombre || nombreArchivo(resultado.props.titulo || 'libro');
  resultado.qr = artefactos.includes('qr') && Boolean(resultado.props.url);
  if (artefactos.includes('qr') && !resultado.props.url) console.warn('Aviso: «qr» está activado pero falta «url» en libro.md; no se genera el QR.');
  resultado.descargas = artefactos.filter((a) => FORMATOS[a]).map((a) => ({
    formato: a, etiqueta: FORMATOS[a].etiqueta, archivo: `${nombre}.${FORMATOS[a].extension}`,
  }));

  const props = resultado.props;
  // «portada»: imagen de portada (ruta desde la carpeta del libro). Sin ella, la portada se compone con texto.
  if (props.portada) {
    const rutaImg = resolve(raiz, props.portada);
    if (!existsSync(rutaImg)) throw new Error(`No encuentro la imagen de portada: ${rutaImg}`);
    const ext = extname(rutaImg).toLowerCase();
    if (!TIPOS_IMAGEN[ext]) throw new Error(`La portada debe ser ${Object.keys(TIPOS_IMAGEN).join(', ')} (no «${ext}»).`);
    resultado.portadaImg = { archivo: `portada${ext}`, datos: readFileSync(rutaImg), tipo: TIPOS_IMAGEN[ext] };
  }
  // «salida»: carpeta que se publica (por defecto «docs», la que GitHub Pages puede servir).
  // Todo lo generado vive ahí dentro: el libro, robots.txt, sitemap.xml y una copia del lector.
  salida = (config.salida || props.salida || 'docs').replace(/^\.?\/+|\/+$/g, '') || '.';
  const dirSalida = resolve(raiz, salida);
  mkdirSync(dirSalida, { recursive: true });
  writeFileSync(join(dirSalida, 'index.html'), pagina(resultado));
  if (resultado.portadaImg) writeFileSync(join(dirSalida, resultado.portadaImg.archivo), resultado.portadaImg.datos);
  // GitHub Pages busca .nojekyll dentro de la carpeta publicada: sin él ejecuta Jekyll sobre el libro.
  writeFileSync(join(dirSalida, '.nojekyll'), '');

  // Copia del lector y de los temas: la carpeta publicada debe bastarse sola.
  const destino = join(dirSalida, rutaLib);
  rmSync(destino, { recursive: true, force: true });
  cpSync(join(PAQUETE, 'web'), destino, { recursive: true, filter: (o) => !o.endsWith('.DS_Store') });
  // El lector es código Apache 2.0: se entrega junto a su licencia y su aviso.
  for (const f of ['LICENSE', 'NOTICE']) cpSync(join(PAQUETE, f), join(destino, f));
  const temaElegido = join(destino, 'themes', `${props.tema || 'libro-antiguo'}.css`);
  if (!existsSync(temaElegido)) {
    // Tema propio del libro: carpeta «temas/» junto al manuscrito.
    const propio = join(raiz, 'temas', `${props.tema}.css`);
    if (props.tema && existsSync(propio)) cpSync(propio, temaElegido);
    else throw new Error(`No existe el tema «${props.tema}». Temas incluidos: libro-antiguo. Uno propio va en temas/${props.tema}.css`);
  }

  // «url» es la dirección pública del libro; al servirse desde la raíz del sitio, es también la del sitemap.
  const url = props.url;
  writeFileSync(join(dirSalida, 'robots.txt'), `User-agent: *\nAllow: /\n${url ? `Sitemap: ${url}sitemap.xml\n` : ''}`);
  if (url) writeFileSync(join(dirSalida, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${url}</loc></url>\n</urlset>\n`);
  console.log(`Escrito ${join(salida, 'index.html')} · ${resultado.indice.length} capítulos.`);

  if (resultado.qr) {
    // El QR lo genera un script de Python (proyecto uv, biblioteca segno).
    const r = spawnSync('uv', ['run', '--quiet', '--python', '>=3.11', join(PAQUETE, 'src', 'qr.py'), '--url', props.url, '--salida', salida], { cwd: raiz, stdio: 'inherit' });
    if (r.error || r.status !== 0) {
      console.error('No se pudo generar el QR. ¿Está instalado uv? (https://docs.astral.sh/uv/)');
      process.exitCode = 1;
    }
  }
  if (artefactos.includes('epub')) {
    const rutaQr = join(dirSalida, 'qr.png');
    const qrPng = resultado.qr && existsSync(rutaQr) ? readFileSync(rutaQr) : null;
    const epub = crearEpub(resultado, { nombre, url: props.url, qrPng, urlChillka: URL_CHILLKA });
    writeFileSync(join(dirSalida, `${nombre}.epub`), epub);
    console.log(`Escrito ${join(salida, `${nombre}.epub`)} · ${(epub.length / 1024).toFixed(0)} KB`);
  }
  if (artefactos.includes('pdf')) {
    if (sinPdf) {
      console.log('PDF omitido (--no-pdf).');
    } else {
      // El PDF lo arma un script de Python (proyecto uv) a partir del HTML recién escrito.
      const r = spawnSync('uv', ['run', '--quiet', '--python', '>=3.11', join(PAQUETE, 'src', 'pdf.py'), '--entrada', join(salida, 'index.html'),
        '--salida', join(salida, `${nombre}.pdf`), ...(props.fecha ? ['--fecha', props.fecha] : [])], { cwd: raiz, stdio: 'inherit' });
      if (r.error || r.status !== 0) {
        console.error('No se pudo generar el PDF. ¿Está instalado uv? (https://docs.astral.sh/uv/) Se sigue sin PDF.');
        process.exitCode = 1;
      }
    }
  }
  return { salida, ...resultado };
}
