# Publicar un libro en GitHub Pages

GitHub Pages sirve la carpeta `docs/` de la rama `main` tal cual, sin paso de compilación en el servidor: **lo que se publica es lo que generaste en tu computador**. Por eso `docs/` siempre se sube junto con el manuscrito, y publicar es hacer `git push`.

**Contenido de este documento:** [Antes de empezar](#antes-de-empezar) · [1. Fijar la dirección](#1-fijar-la-dirección) · [2. Subir el libro](#2-subir-el-libro) · [3. Activar Pages](#3-activar-pages) · [4. Comprobar](#4-comprobar) · [Cada publicación](#cada-publicación) · [Hook de pre-commit](#hook-de-pre-commit) · [Alternativa con GitHub Actions](#alternativa-con-github-actions) · [Solución de problemas](#solución-de-problemas)

## Antes de empezar

- Un libro creado con `chillka init` que ya compila (`npm run build`).
- Una cuenta de GitHub y, para desde la terminal, [`gh`](https://cli.github.com) con sesión iniciada (`gh auth login`).
- **Visibilidad:** GitHub Pages es gratis para repositorios **públicos**. En repositorios privados exige un plan de pago (Pro, Team o Enterprise). Un libro que se publica en Pages es público para quien tenga la dirección.

## 1. Fijar la dirección

La dirección pública de un repositorio es siempre:

```text
https://<usuario-u-organizacion>.github.io/<repositorio>/
```

Escríbela en la propiedad `url` de `content/libro.md` (con `/` al final) y vuelve a compilar. De ella salen el `canonical`, el `sitemap.xml` y el **código QR**.

> [!warning] La dirección no puede cambiar una vez impresa en el QR
> Renombrar el repositorio, cambiar de cuenta o desactivar Pages la rompe. Si vas a imprimir el QR, define primero el nombre definitivo del repositorio.

## 2. Subir el libro

Con el repositorio ya creado en tu computador (`git init`, o la carpeta que dejó `chillka init`):

```bash
git add .
git commit -m "Libro inicial"
gh repo create <usuario>/<repositorio> --public --source . --push
```

Comprueba que `docs/` quedó en el commit: ahí está lo que se va a publicar.

## 3. Activar Pages

**Desde la web:** *Settings → Pages → Build and deployment*. En *Source* elige **Deploy from a branch**; en *Branch*, `main` y la carpeta `/docs`; guarda.

**Desde la terminal:**

```bash
# Crea Pages sirviendo main:/docs
gh api -X POST repos/<usuario>/<repositorio>/pages -f 'source[branch]=main' -f 'source[path]=/docs'
```

Si Pages ya estaba activado y solo quieres cambiar la fuente, usa `-X PUT` en lugar de `-X POST`; cambiar la fuente no lanza un despliegue, así que pídelo a mano:

```bash
gh api -X POST repos/<usuario>/<repositorio>/pages/builds
```

## 4. Comprobar

```bash
gh api repos/<usuario>/<repositorio>/pages --jq .source                  # {"branch":"main","path":"/docs"}
gh api repos/<usuario>/<repositorio>/pages/builds/latest --jq .status    # building, luego built
```

Cuando el estado sea `built`, abre la dirección del paso 1. Escanea el QR con un celular para verificar que lleva al libro.

## Cada publicación

1. Edita `content/libro.md`.
2. `npm run build` y revisa `docs/index.html` en el navegador.
3. `git add -A && git commit && git push`. Pages construye solo, normalmente en menos de un minuto; mientras tanto el sitio sigue sirviendo la versión anterior.

Al publicar una versión nueva conviene actualizar la propiedad `fecha` del manuscrito.

## Hook de pre-commit

Un hook de Git que regenera `docs/` en cada commit evita publicar un libro desfasado del manuscrito. `chillka init` lo deja en `.githooks/pre-commit`; en un libro que ya existe, **cópialo** desde [`plantilla/.githooks/pre-commit`](../plantilla/.githooks/pre-commit) a la misma ruta de tu repositorio. Ejecuta `npm run build` y agrega `docs/` al commit cuando este toca `content/`, `temas/`, `chillka.yml` o `package.json`. Se activa una vez por equipo, porque Git no instala los hooks por sí solo:

```bash
git config core.hooksPath .githooks
```

- **Solo corre si hace falta:** un commit que no toca esas rutas (por ejemplo, solo el README) no compila nada.
- **Si la compilación falla, el commit se detiene** y muestra el error (manuscrito con problemas, falta `npm install`, `uv` sin instalar). Para saltarlo en un commit puntual: `git commit --no-verify`.
- **Compila el directorio de trabajo**, no solo lo preparado con `git add`: conviene commitear los cambios del libro completos.
- **Es reproducible:** las fechas del EPUB y del PDF salen de la propiedad `fecha` del manuscrito, no de la hora actual. Compilar dos veces sin cambios da archivos idénticos, así que el hook no ensucia los commits.

## Alternativa con GitHub Actions

Si prefieres que GitHub compile el libro en lugar de subir `docs/`, puedes usar un flujo de trabajo y quitar `docs/` del control de versiones. Es un camino distinto: la fuente de Pages pasa a ser **GitHub Actions** (*Settings → Pages → Source → GitHub Actions*). Ejemplo de `.github/workflows/pages.yml`:

```yaml
name: Publicar libro
on:
  push:
    branches: [main]
permissions:
  contents: read
  pages: write
  id-token: write
jobs:
  publicar:
    runs-on: ubuntu-latest
    environment:
      name: github-pages
      url: ${{ steps.despliegue.outputs.page_url }}
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22 }
      - uses: astral-sh/setup-uv@v5
      - run: npm ci
      - run: npm run build
      - uses: actions/upload-pages-artifact@v3
        with: { path: docs }
      - id: despliegue
        uses: actions/deploy-pages@v4
```

> [!note] Sin probar
> Esta alternativa no está probada en este repositorio; el camino de referencia es el de `docs/` en `main`.

## Solución de problemas

| Síntoma | Causa y solución |
| --- | --- |
| El sitio da 404 tras crear o mover Pages | Falta el primer despliegue: `gh api -X POST repos/<usuario>/<repositorio>/pages/builds`. |
| Tras hacer push, el sitio no cambia | Esperar el despliegue (ver «Comprobar»). Si cambió la fuente de Pages, pedir un build a mano. |
| `docs/` cambia sin haber tocado el libro | El build debe ser reproducible; revisa que `fecha` esté en el manuscrito. |
| El commit se detiene en el hook | La compilación falló: lee el error. Para saltarlo una vez, `git commit --no-verify`. |
| El hook no corre | No está activado en este equipo: `git config core.hooksPath .githooks`. |
| `chillka: command not found` o `npm run build` no encuentra chillka | Faltan las dependencias del libro: ejecuta `npm install`. |
| «No se pudo generar el PDF» o «el QR» | Falta `uv` (`brew install uv`) o compila con `npm run build:rapido`. |
| El libro se ve sin hojas que se doblan | No hay conexión: la animación se carga desde un CDN. El texto se lee igual. |
| Pages no aparece en un repositorio privado | Requiere un plan de pago de GitHub; con una cuenta gratuita, el repositorio debe ser público. |
