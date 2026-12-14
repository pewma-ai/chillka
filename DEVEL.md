# Desarrollo de chillka

Guía para quien modifica chillka (no para quien escribe un libro con él: eso está en el [README](README.md)).

## Preparar el entorno

Se necesita Node 20 o superior y [uv](https://docs.astral.sh/uv/) (para el PDF y el QR).

```bash
git clone https://github.com/pewma-ai/chillka.git
cd chillka
npm test     # crea un libro en una carpeta temporal y lo compila
```

No hay dependencias que instalar. Para probar un cambio en un libro real, ejecuta la CLI directamente sobre su carpeta:

```bash
node bin/chillka.mjs build ../libro-de-ejemplo
```

## Versiones

Chillka usa [versionado semántico](https://semver.org/lang/es/) (`MAYOR.MENOR.PARCHE`). La versión vive en `package.json` y cada versión publicada es una etiqueta de Git `vX.Y.Z`. Los libros fijan esa etiqueta en su `package.json` (`github:pewma-ai/chillka#v0.1.0`), así que **una etiqueta publicada no se mueve ni se borra**: una corrección es siempre una versión nueva. La única excepción es la 0.1.0 mientras nadie dependa de ella: se mantiene en el código actual en vez de abrir la 0.2.0.

| Cambio | Sube | Ejemplo |
| --- | --- | --- |
| Corrección que no cambia cómo se usa | parche | 0.1.0 → 0.1.1 |
| Función nueva, o cambio que obliga a tocar los libros (mientras estemos en 0.x) | menor | 0.1.1 → 0.2.0 |
| Primera versión estable, cuando un libro real la haya usado sin problemas | 1.0.0 | 0.x → 1.0.0 |

Desde la 1.0.0, un cambio que rompe libros existentes sube el número mayor; una función nueva compatible, el menor; una corrección, el parche.

### Publicar una versión

Con el árbol limpio, la rama `main` al día y `npm test` en verde:

```bash
npm version patch          # o minor / major: sube package.json, hace el commit y crea la etiqueta vX.Y.Z
git push --follow-tags
```

Para ver qué cambió entre versiones: `git log v0.1.0..v0.2.0 --oneline`.

### Actualizar un libro a una versión nueva

En el libro, cambia la etiqueta de `chillka` en `package.json` y ejecuta:

```bash
npm install
npm run build
```

Revisa el `docs/` regenerado antes de hacer commit. La plantilla de `chillka init` toma la versión del paquete, así que los libros nuevos nacen con la última.

> [!note] Qué no se automatiza
> No hay publicación automática ni commits convencionales: con un solo mantenedor, los dos comandos de arriba bastan.

## Dónde está cada cosa

| Ruta | Rol |
| --- | --- |
| `src/build.mjs` | Compilador: Markdown → HTML, EPUB, PDF y QR. |
| `src/init.mjs`, `plantilla/` | `chillka init` y los archivos que crea. |
| `web/` | Lector, estilos y temas que se copian junto al libro publicado. |
| `src/pdf.py`, `src/qr.py` | Scripts de `uv` con sus dependencias declaradas en el propio archivo. |

Si cambias el aspecto o el marcado de `web/`, regenera y revisa un libro real en el navegador, no solo con la prueba de humo.
