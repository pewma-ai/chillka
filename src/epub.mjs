/*
 * Generador de EPUB 3 (sin dependencias): arma el .epub a partir del libro ya compilado por build.mjs.
 * Un EPUB es un zip de XHTML: aquí va incluido un escritor de zip mínimo.
 */
import { deflateRawSync } from 'node:zlib';
import { createHash } from 'node:crypto';

// --- zip mínimo -------------------------------------------------------------------------------

const TABLA_CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(buf) {
  let c = 0xFFFFFFFF;
  for (const b of buf) c = TABLA_CRC[(c ^ b) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

/** entradas: [{ nombre, datos, comprimir }]. «mimetype» debe ir primero y sin comprimir. */
function zip(entradas) {
  const locales = [];
  const centrales = [];
  let desplazamiento = 0;
  for (const e of entradas) {
    const nombre = Buffer.from(e.nombre, 'utf8');
    const datos = Buffer.isBuffer(e.datos) ? e.datos : Buffer.from(e.datos, 'utf8');
    const comprimir = e.comprimir !== false;
    const cuerpo = comprimir ? deflateRawSync(datos) : datos;
    const metodo = comprimir ? 8 : 0;
    const crc = crc32(datos);

    const loc = Buffer.alloc(30);
    loc.writeUInt32LE(0x04034b50, 0);
    loc.writeUInt16LE(20, 4);
    loc.writeUInt16LE(0x0800, 6);          // nombres en UTF-8
    loc.writeUInt16LE(metodo, 8);
    loc.writeUInt16LE(0x21, 12);           // fecha DOS: 1980-01-01 (el zip es reproducible)
    loc.writeUInt32LE(crc, 14);
    loc.writeUInt32LE(cuerpo.length, 18);
    loc.writeUInt32LE(datos.length, 22);
    loc.writeUInt16LE(nombre.length, 26);
    locales.push(loc, nombre, cuerpo);

    const cen = Buffer.alloc(46);
    cen.writeUInt32LE(0x02014b50, 0);
    cen.writeUInt16LE(20, 4);
    cen.writeUInt16LE(20, 6);
    cen.writeUInt16LE(0x0800, 8);
    cen.writeUInt16LE(metodo, 10);
    cen.writeUInt16LE(0x21, 14);
    cen.writeUInt32LE(crc, 16);
    cen.writeUInt32LE(cuerpo.length, 20);
    cen.writeUInt32LE(datos.length, 24);
    cen.writeUInt16LE(nombre.length, 28);
    cen.writeUInt32LE(desplazamiento, 42);
    centrales.push(cen, nombre);

    desplazamiento += 30 + nombre.length + cuerpo.length;
  }
  const tamDirectorio = centrales.reduce((s, b) => s + b.length, 0);
  const fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50, 0);
  fin.writeUInt16LE(entradas.length, 8);
  fin.writeUInt16LE(entradas.length, 10);
  fin.writeUInt32LE(tamDirectorio, 12);
  fin.writeUInt32LE(desplazamiento, 16);
  return Buffer.concat([...locales, ...centrales, fin]);
}

// --- XHTML ------------------------------------------------------------------------------------

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** El HTML del libro se pasa a XHTML (etiquetas vacías cerradas, entidades numéricas). */
const aXhtml = (html) => html
  .replace(/<br\s*>/g, '<br/>')
  .replace(/<hr([^>]*?)\s*>/g, '<hr$1/>')
  .replace(/&nbsp;/g, '&#160;');

function documento(titulo, cuerpo, idioma) {
  return `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="${idioma}" xml:lang="${idioma}">
<head>
<meta charset="utf-8"/>
<title>${esc(titulo)}</title>
<link rel="stylesheet" type="text/css" href="estilo.css"/>
</head>
<body>
${aXhtml(cuerpo)}
</body>
</html>
`;
}

const ESTILO = `html { font-family: Georgia, "Times New Roman", serif; }
body { margin: 0; line-height: 1.45; }
h1, h2, h3 { font-weight: normal; text-align: center; }
h2.capitulo { margin: 3em 0 1.4em; page-break-before: always; break-before: page; }
.cap-numero { display: block; font-size: 1.8em; margin-bottom: 0.2em; }
.cap-nombre { display: block; font-size: 1.1em; letter-spacing: 0.15em; }
h3.pieza { font-size: 0.95em; letter-spacing: 0.12em; margin: 1.6em 0 0.8em; page-break-after: avoid; }
p.parrafo { margin: 0; text-align: justify; text-indent: 1.4em; }
p.parrafo.primero { text-indent: 0; }
.estrofa { margin: 0 0 1em 0; text-align: center; page-break-inside: avoid; }
.verso { display: block; margin: 0; padding: 0; text-indent: 0; text-align: center; }
.verso.etiqueta { font-style: italic; }
p.nota { text-align: center; font-style: italic; margin: 0 0 1em; }
p.marca { text-align: center; margin: 1.4em 0 0.6em; letter-spacing: 0.08em; page-break-after: avoid; }
p.colofon { text-align: center; margin: 2em 0; }
.portada { text-align: center; margin-top: 22%; }
.portada-imagen { margin-top: 0; }
.portada-img { display: block; margin: 0 auto; max-width: 100%; max-height: 98vh; }
.solo-lectores { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
.portada .antetitulo, .portada .pie { letter-spacing: 0.2em; font-size: 0.75em; text-transform: uppercase; }
.portada h1 { font-size: 2.2em; margin: 0.8em 0 0.4em; line-height: 1.15; }
.portada .titulo-por, .portada .por { font-style: italic; font-size: 0.9em; }
.portada .subtitulo { font-style: italic; margin: 0.6em 0 1.6em; }
section.descargas { text-align: center; margin-top: 30%; }
.descargas-titulo { letter-spacing: 0.12em; font-size: 1em; text-transform: uppercase; }
.descargas ul { list-style: none; padding: 0; margin: 1.4em 0 2.4em; }
.descargas li { margin: 0.6em 0; }
.qr { width: 9em; height: 9em; margin: 0 auto; }
.qr-leyenda { font-size: 0.8em; font-style: italic; margin: 0.2em 0 2em; }
.licencia { font-size: 0.8em; margin: 0 0 1.4em; }
.generado { font-size: 0.85em; font-style: italic; }
`;

// --- EPUB -------------------------------------------------------------------------------------

/**
 * resultado: { props, indice, cuerpoHtml, descargas }   (lo que compila build.mjs)
 * opciones:  { nombre, url, qrPng, urlChillka }  (url = dirección pública del libro, con «/» final; puede faltar;
 *            urlChillka = repositorio de chillka, para la firma de la última página)
 */
export function crearEpub(resultado, { nombre, url, qrPng = null, urlChillka = '' }) {
  const { props, indice, cuerpoHtml, descargas } = resultado;
  const idioma = props.idioma || 'es';
  const titulo = props.titulo || 'Libro';
  const tituloHtml = esc(titulo).replace(/\s+por\s+/, '<br/><span class="por">por</span> ');

  const img = resultado.portadaImg;
  const portada = img ? `<section class="portada portada-imagen"><h1 class="solo-lectores">${esc(titulo)}</h1>
<img class="portada-img" src="${img.archivo}" alt="${esc('Portada de «' + titulo + '»')}"/>
</section>` : `<section class="portada">
<p class="antetitulo">${esc(props.antetitulo || '')}</p>
<h1 class="titulo">${tituloHtml}</h1>
<p class="subtitulo">${esc(props.subtitulo || '')}</p>
${props.autor ? `<p class="autor">${esc(props.autor)}</p>` : ''}
<p class="pie">${esc(props.pie || '')}</p>
</section>`;

  // Un archivo por capítulo: se corta antes de cada <h2 class="capitulo">.
  const partes = cuerpoHtml.split(/(?=<h2 class="capitulo")/).filter((p) => p.includes('class="capitulo"'));
  const capitulos = partes.map((html, i) => ({
    archivo: `cap-${i + 1}.xhtml`,
    id: `cap-${i + 1}`,
    nombre: (indice[i] && indice[i].nombre) || `Capítulo ${i + 1}`,
    numero: (indice[i] && indice[i].numero) || '',
    html,
  }));

  const enlaces = (descargas || []).map((d) => ({ etiqueta: d.etiqueta, href: url ? `${url}${d.archivo}` : '' })).filter((e) => e.href);
  const anio = props.anio || new Date().getFullYear();
  const licencia = (props.titular || props.licencia)
    ? `<p class="licencia">${props.titular ? `© ${anio} ${esc(props.titular)}.` : ''}${props.licencia ? ` Obra bajo licencia ${props.licencia_url ? `<a href="${esc(props.licencia_url)}">${esc(props.licencia)}</a>` : esc(props.licencia)}.` : ''}</p>\n`
    : '';
  const paginaDescargas = `<section class="descargas">
${enlaces.length ? `<h2 class="descargas-titulo">Descargar este libro</h2>\n<ul>\n${enlaces.map((e) => `<li><a href="${esc(e.href)}">${esc(e.etiqueta)}</a></li>`).join('\n')}\n</ul>` : ''}
${qrPng ? '<p><img class="qr" src="qr.png" alt="Código QR con la dirección del libro"/></p>\n<p class="qr-leyenda">Escanea para abrir el libro</p>\n' : ''}${licencia}<p class="generado">Generado con ${urlChillka ? `<a href="${esc(urlChillka)}">chillka</a>` : 'chillka'}</p>
</section>`;

  const nav = `<nav epub:type="toc" id="toc">
<h1>Índice</h1>
<ol>
${capitulos.map((c) => `<li><a href="${c.archivo}">${esc(c.numero ? `${c.numero} · ${c.nombre.replace(/\*+/g, '')}` : c.nombre.replace(/\*+/g, ''))}</a></li>`).join('\n')}
<li><a href="descargas.xhtml">${(descargas || []).length || qrPng ? 'Descargas' : 'Licencia'}</a></li>
</ol>
</nav>`;

  const hash = createHash('sha1').update(`${titulo}|${url || ''}`).digest('hex');
  const uuid = `${hash.slice(0, 8)}-${hash.slice(8, 12)}-${hash.slice(12, 16)}-${hash.slice(16, 20)}-${hash.slice(20, 32)}`;
  // Fecha fija (propiedad «fecha» del libro): así el build es reproducible y el hook no genera diferencias vacías.
  const modificado = `${/^\d{4}-\d{2}-\d{2}$/.test(props.fecha || '') ? props.fecha : '2000-01-01'}T00:00:00Z`;

  const opf = `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id" xml:lang="${idioma}">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
<dc:identifier id="id">urn:uuid:${uuid}</dc:identifier>
<dc:title>${esc(titulo)}</dc:title>
<dc:language>${idioma}</dc:language>
${props.autor ? `<dc:creator>${esc(props.autor)}</dc:creator>\n` : ''}${props.descripcion ? `<dc:description>${esc(props.descripcion)}</dc:description>\n` : ''}<meta property="dcterms:modified">${modificado}</meta>
${img ? '<meta name="cover" content="portada-img"/>\n' : ''}
</metadata>
<manifest>
<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
<item id="estilo" href="estilo.css" media-type="text/css"/>
<item id="portada" href="portada.xhtml" media-type="application/xhtml+xml"/>
${img ? `<item id="portada-img" href="${img.archivo}" media-type="${img.tipo}" properties="cover-image"/>\n` : ''}
${capitulos.map((c) => `<item id="${c.id}" href="${c.archivo}" media-type="application/xhtml+xml"/>`).join('\n')}
<item id="descargas" href="descargas.xhtml" media-type="application/xhtml+xml"/>
${qrPng ? '<item id="qr" href="qr.png" media-type="image/png"/>\n' : ''}
</manifest>
<spine>
<itemref idref="portada"/>
${capitulos.map((c) => `<itemref idref="${c.id}"/>`).join('\n')}
<itemref idref="descargas"/>
</spine>
</package>
`;

  const entradas = [
    { nombre: 'mimetype', datos: 'application/epub+zip', comprimir: false },
    { nombre: 'META-INF/container.xml', datos: `<?xml version="1.0" encoding="utf-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
<rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>
` },
    { nombre: 'OEBPS/content.opf', datos: opf },
    { nombre: 'OEBPS/nav.xhtml', datos: documento('Índice', nav, idioma) },
    { nombre: 'OEBPS/estilo.css', datos: ESTILO },
    { nombre: 'OEBPS/portada.xhtml', datos: documento(titulo, portada, idioma) },
    ...capitulos.map((c) => ({ nombre: `OEBPS/${c.archivo}`, datos: documento(c.nombre.replace(/\*+/g, ''), c.html, idioma) })),
    { nombre: 'OEBPS/descargas.xhtml', datos: documento('Descargas', paginaDescargas, idioma) },
    ...(img ? [{ nombre: `OEBPS/${img.archivo}`, datos: img.datos, comprimir: false }] : []),
    ...(qrPng ? [{ nombre: 'OEBPS/qr.png', datos: qrPng, comprimir: false }] : []),
  ];
  return zip(entradas);
}
