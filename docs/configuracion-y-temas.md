# Configuración y temas

## `chillka.yml`

Vive en la raíz del libro y decide **qué se genera y dónde**. Los datos del libro (título, url, licencia) van en el front matter del manuscrito. Si el archivo no existe, se usan los valores por defecto.

| Propiedad | Para qué sirve | Por defecto |
| --- | --- | --- |
| `libro` | Ruta del manuscrito. | `content/libro.md` |
| `salida` | Carpeta publicada; todo lo generado va dentro. | `docs` |
| `nombre` | Base del nombre de los archivos descargables (`nombre.pdf`, `nombre.epub`). | El título del libro, sin tildes ni espacios |
| `meta` | Cantidad de versos que se quiere alcanzar; el recuento muestra cuántos faltan. | Sin meta |
| `artefactos` | Lista de lo que se genera: `web` (siempre), `epub`, `pdf`, `qr`. | Solo `web` |

El `qr` requiere la propiedad `url` en el manuscrito. La última página del libro enlaza a los PDF y EPUB activados, muestra el QR y firma «Generado con chillka».

## Temas

El aspecto vive en un archivo CSS que se carga después de `book.css` (que solo trae la estructura: paginación, visor, barra e impresión A5). Se elige con la propiedad `tema` del manuscrito.

- **Incluido:** `libro-antiguo` (papel marfil, tinta sepia, EB Garamond, versalitas y adornos).
- **Propio:** crea `temas/<nombre>.css` en la carpeta del libro y pon `tema: <nombre>` en el front matter. Conviene partir de una copia de [`web/themes/libro-antiguo.css`](../web/themes/libro-antiguo.css) y cambiar sus variables (`--papel`, `--tinta`, `--serif`, `--sombra`…) y los adornos.

El PDF y el EPUB usan su propia composición tipográfica y no leen el tema.

## Como biblioteca de JavaScript

```js
import { build, init } from 'chillka';

init({ carpeta: 'mi-libro' });                                     // crea un libro nuevo
const r = build({ carpeta: 'mi-libro', sinPdf: true });           // compila
console.log(r.salida, r.recuento);                                 // carpeta publicada y recuento por capítulo
```

`build` escribe los archivos, imprime el recuento y lanza un error con un mensaje claro si falta el manuscrito o el tema.
