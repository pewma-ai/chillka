# Varios libros en un solo repositorio

Lo habitual es un libro por repositorio (ver el [README](../README.md)). Si prefieres reunir varios libros en uno, chillka lo permite: `chillka build` recibe la carpeta de cada libro y cada una tiene su propio `chillka.yml` y su manuscrito. No hay un comando especial; esta guía muestra cómo organizarlo.

**Contenido de este documento:** [Estructura](#estructura) · [Paso a paso](#paso-a-paso) · [Qué hay que saber](#qué-hay-que-saber)

## Estructura

Todos los libros se publican bajo una misma dirección de GitHub Pages, cada uno en su subcarpeta de `docs/`:

```text
mis-libros/
├── package.json            # una sola dependencia de chillka para todos
├── libros/
│   ├── uno/
│   │   ├── chillka.yml     # salida: ../../docs/uno
│   │   └── content/libro.md
│   └── dos/
│       ├── chillka.yml     # salida: ../../docs/dos
│       └── content/libro.md
└── docs/                   # lo que publica Pages (generado)
    ├── .nojekyll
    ├── index.html          # opcional: lista de libros, escrita a mano
    ├── uno/
    └── dos/
```

## Paso a paso

1. **Crear el repositorio y la dependencia**, una sola vez en la raíz:

   ```bash
   mkdir mis-libros && cd mis-libros
   git init
   npm init -y
   npm install --save-dev github:pewma-ai/chillka
   ```

2. **Crear cada libro** con `chillka init`:

   ```bash
   npx chillka init libros/uno
   npx chillka init libros/dos
   ```

   `init` deja en cada carpeta archivos pensados para un repositorio de un solo libro. Borra de cada una `package.json`, `README.md`, `.gitignore` y `.githooks/`: en este caso van solo en la raíz. Quedan `chillka.yml` y `content/libro.md`.

3. **Apuntar la salida de cada libro a `docs/`**, y poner su dirección pública. En `libros/uno/chillka.yml`:

   ```yaml
   salida: ../../docs/uno
   ```

   y en el front matter de `libros/uno/content/libro.md` (con `/` al final, y la subcarpeta incluida):

   ```yaml
   url: https://<usuario>.github.io/mis-libros/uno/
   ```

   Lo mismo con `dos`. De `url` salen el QR y el sitemap de cada libro.

4. **Agregar los scripts** al `package.json` de la raíz:

   ```json
   "scripts": {
     "build": "chillka build libros/uno && chillka build libros/dos",
     "build:uno": "chillka build libros/uno"
   }
   ```

5. **Compilar y marcar la carpeta publicada:**

   ```bash
   npm run build
   touch docs/.nojekyll
   ```

   Cada libro escribe su propio `.nojekyll` dentro de su carpeta, pero Pages necesita uno en la raíz de lo publicado (`docs/`).

6. **Publicar:** sigue [Publicar en GitHub Pages](publicar-en-github-pages.md) con la carpeta `/docs` del repositorio. Cada libro queda en `https://<usuario>.github.io/mis-libros/uno/`.

## Qué hay que saber

- **Una sola dirección base.** Todos los libros comparten el sitio de Pages del repositorio. Si necesitas direcciones separadas, usa un repositorio por libro.
- **No hay página de inicio.** Sin un `docs/index.html`, la raíz del sitio da 404; los libros se abren por su dirección. Si quieres una lista, escribe ese archivo a mano (unos enlaces bastan). Chillka no lo genera.
- **El hook de pre-commit de la plantilla** vigila `content/`, `temas/` y `chillka.yml` en la raíz. Si lo copias a un repositorio de varios libros, cambia esa línea por `libros` para que dispare con los cambios de cualquier libro.
- **Temas propios:** `temas/<nombre>.css` se busca junto a cada libro (`libros/uno/temas/`), no en la raíz.
- **Versión de chillka:** al ser una sola dependencia, todos los libros se actualizan juntos.
- **Sin probar de extremo a extremo.** La compilación de dos libros hacia `docs/uno` y `docs/dos` se probó localmente; la publicación en Pages de esta estructura, no.
