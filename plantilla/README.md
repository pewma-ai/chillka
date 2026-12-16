# {{nombre}}

Libro interactivo generado con [chillka](https://github.com/pewma-ai/chillka): el manuscrito está en Markdown y de él salen el libro web (hojas que se doblan), el PDF A5, el EPUB y un código QR.

## Escribir

1. Edita [`content/libro.md`](content/libro.md). Los datos del libro (título, autor, dirección pública, licencia) van en su front matter.
2. Genera el libro:

   ```bash
   npm install        # solo la primera vez
   npm run build      # web, EPUB, PDF y QR en docs/
   ```

3. Abre `docs/index.html` en el navegador (doble clic; no hace falta servidor).

El PDF y el QR necesitan [uv](https://docs.astral.sh/uv/) (`brew install uv`); si no lo tienes, `npm run build:rapido` genera el libro web y el EPUB sin ellos.

## Publicar

Sube el repositorio a GitHub y activa Pages sobre la carpeta `/docs` de `main`. Paso a paso: [publicar en GitHub Pages](https://github.com/pewma-ai/chillka/blob/main/docs/publicar-en-github-pages.md).

## Más

- Cómo escribir el manuscrito: [guía de chillka](https://github.com/pewma-ai/chillka/blob/main/docs/escribir-el-manuscrito.md).
- Portada con imagen propia: [guía de chillka](https://github.com/pewma-ai/chillka/blob/main/docs/escribir-el-manuscrito.md#portada-con-imagen).
- Hook de pre-commit opcional que regenera `docs/` solo: `git config core.hooksPath .githooks`.
