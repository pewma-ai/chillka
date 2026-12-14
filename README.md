# chillka

Generador de **libros interactivos** a partir de un manuscrito en Markdown. De un solo archivo `.md` salen:

| Artefacto | Qué es |
| --- | --- |
| **Libro web** | Página estática con hojas que se doblan al pasar (doble hoja en laptop, una hoja en celular), índice, tamaño de letra ajustable, metadatos para buscadores y `sitemap.xml`. |
| **PDF A5** | Listo para imprimir, con tipografía EB Garamond y separación silábica en español. |
| **EPUB 3** | Para Kindle y otros lectores. |
| **Código QR** | SVG vectorial y PNG con la dirección pública del libro. |

Pensado para poesía, sonetos, cuecas, diálogos y cuentos, pero sirve para cualquier texto corto. Nació para un libro homenaje de poesía criolla.

**Contenido de este documento:** [Inicio rápido](#inicio-rápido) · [Guías](#guías) · [Requisitos](#requisitos) · [Comandos](#comandos) · [Un libro por repositorio](#un-libro-por-repositorio) · [Como biblioteca de JavaScript](#como-biblioteca-de-javascript) · [Cómo funciona](#cómo-funciona) · [Estructura del repositorio](#estructura-del-repositorio) · [Limitaciones](#limitaciones) · [Desarrollo](#desarrollo) · [Autor](#autor) · [Acerca de PEWMA.AI](#acerca-de-pewmaai) · [Licencia](#licencia)

## Inicio rápido

```bash
npx github:pewma-ai/chillka init mi-libro
cd mi-libro
npm install
npm run build
```

Abre `mi-libro/docs/index.html` en el navegador (doble clic; no hace falta servidor). Para cambiar el contenido, edita `content/libro.md` y vuelve a ejecutar `npm run build`.

> [!note] Repositorio privado
> Mientras `chillka` sea un repositorio privado, `npx github:…` y la dependencia de GitHub del libro necesitan acceso: tener sesión de Git con permiso sobre `pewma-ai/chillka`. Cuando se publique en npm, bastará `npx chillka init mi-libro` y la dependencia pasará a `"chillka": "^0.1.0"`.

Para ver el resultado en un libro completo: [libro de ejemplo](https://github.com/jpgil/libro-de-ejemplo).

## Guías

| Guía | Para qué |
| --- | --- |
| [Escribir el manuscrito](docs/escribir-el-manuscrito.md) | Marcas de Markdown (capítulos, estrofas, diálogos, prosa) y propiedades del libro. |
| [Publicar en GitHub Pages](docs/publicar-en-github-pages.md) | Paso a paso para dejar el libro en línea, con el QR incluido. |
| [Configuración y temas](docs/configuracion-y-temas.md) | `chillka.yml`, temas visuales propios y uso como biblioteca. |
| [Desarrollo y versiones](DEVEL.md) | Para quien modifica chillka: pruebas y cómo publicar una versión. |

---

> [!info] De aquí en adelante, el documento es técnico
> Lo que sigue es referencia: requisitos, comandos, arquitectura y límites.

## Requisitos

| Herramienta | Para qué | Cómo instalarla |
| --- | --- | --- |
| [Node.js](https://nodejs.org) 20 o superior | Libro web y EPUB (no hay otras dependencias de Node) | Instalador oficial |
| [uv](https://docs.astral.sh/uv/) | PDF y QR. Descarga solo Python 3.11 o superior y las bibliotecas (`fpdf2`, `pyphen`, `segno`) | `brew install uv` |

Sin `uv`, `chillka build --no-pdf` genera el libro web y el EPUB; el QR se omite con un aviso.

## Comandos

```bash
chillka init [carpeta]       # crea un libro nuevo con un manuscrito de ejemplo
chillka build [carpeta]      # genera lo que pida chillka.yml
chillka build --no-pdf       # igual, sin regenerar el PDF (más rápido)
```

## Un libro por repositorio

Cada libro vive en **su propio repositorio**, y `chillka` es una dependencia suya. Es la forma que recomienda este proyecto:

- El libro solo contiene lo suyo: `content/libro.md`, `chillka.yml` y lo generado en `docs/`. No lleva una copia del código.
- Actualizar el motor es cambiar una versión en `package.json` (`"chillka": "github:pewma-ai/chillka#v0.1.0"`); cada libro se actualiza cuando quiere.
- Se publica con GitHub Pages desde `docs/`, sin servidor ni paso de compilación en la nube: lo que se ve es lo que se generó en tu computador. Ver [publicar en GitHub Pages](docs/publicar-en-github-pages.md).
- `chillka init` deja el repositorio listo, con un hook de Git opcional que regenera `docs/` en cada commit.

## Como biblioteca de JavaScript

```js
import { build, init } from 'chillka';

init({ carpeta: 'mi-libro' });
build({ carpeta: 'mi-libro', sinPdf: false });
```

## Cómo funciona

```mermaid
%%{init: {"flowchart": {"useMaxWidth": true}, "theme": "neutral", "themeVariables": {"fontSize": "11px"}}}%%
flowchart LR
    A[content/libro.md<br/>manuscrito] --> B[chillka build]
    K[chillka.yml<br/>qué se genera] --> B
    B --> C[docs/index.html<br/>libro web]
    B --> F[docs/nombre.epub]
    B --> Q[docs/qr.svg y qr.png<br/>uv + segno]
    C --> G[PDF A5<br/>uv + fpdf2]
    G --> H[docs/nombre.pdf]
    C --> D[chillka/reader.js<br/>hojas en pantalla]
```

El libro es un sitio **estático**: el compilador embebe el texto completo en `index.html` y `reader.js` lo pagina en el navegador. El EPUB y el PDF salen del mismo HTML compilado, así que el manuscrito se interpreta una sola vez. Si JavaScript falla, el libro se lee como una columna normal.

## Estructura del repositorio

| Ruta | Rol |
| --- | --- |
| `bin/chillka.mjs` | La orden `chillka`. |
| `src/` | `build.mjs` (compilador), `epub.mjs` (EPUB sin dependencias), `init.mjs`, `pdf.py` y `qr.py` (scripts de `uv` con sus dependencias declaradas en el propio archivo). |
| `web/` | Lo que se copia junto al libro publicado: `reader.js`, `book.css` y `themes/`. |
| `fonts/` | EB Garamond para el PDF (no se publica con el libro). |
| `plantilla/` | Lo que crea `chillka init`. |
| `docs/` | Guías de uso. |
| `test/` | Prueba de humo: crea un libro y lo compila. |
| `DEVEL.md` | Guía para desarrollar chillka y publicar versiones. |

## Limitaciones

> [!warning] Dependencias externas en el navegador
> El lector carga [StPageFlip](https://github.com/Nodlik/StPageFlip) (MIT) desde jsDelivr y la tipografía del tema desde Google Fonts. Sin conexión, el libro se lee igual, pero en modo texto y sin animación de hojas.

- Los textos de la interfaz del lector (botones, ayuda) están solo en español.
- El PDF y el QR requieren `uv`.

## Desarrollo

```bash
npm test     # crea un libro en una carpeta temporal y lo compila (EPUB y web; PDF si hay uv)
```

Versionado y publicación de versiones: [DEVEL.md](DEVEL.md).

## Autor

**Juan Pablo Gil**  
[![Email](https://img.shields.io/badge/Email-juanpablogil%40gmail.com-blue?style=flat-square&logo=gmail)](mailto:juanpablogil@gmail.com)

Coautoría: el código fue generado con la asistencia de **Claude Sonnet 5.5** (Anthropic).

## Acerca de PEWMA.AI

Este proyecto está respaldado por **PEWMA.AI**, un laboratorio de innovación dedicado a la creación de herramientas y soluciones basadas en inteligencia artificial para el Sur Global.

🌐 [pewma.ai](https://pewma.ai)

## Licencia

Este proyecto está licenciado bajo la licencia **Apache 2.0**. Ver el archivo [LICENSE](LICENSE) para más detalles.

La tipografía EB Garamond (`fonts/`) va bajo [SIL OFL 1.1](fonts/OFL.txt); ver [NOTICE](NOTICE). Los libros que generes son tuyos: chillka no impone licencia sobre el contenido ni sobre lo generado.
