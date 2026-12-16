# Escribir el manuscrito

El libro entero sale de **un solo archivo Markdown**, por defecto `content/libro.md`. Se edita ahí, se ejecuta `chillka build` y se regenera `docs/`: el libro web, el EPUB, el PDF y el QR que pida `chillka.yml`, junto con `robots.txt`, `sitemap.xml` y una copia del lector. Nada de eso se edita a mano.

## Propiedades del libro (front matter)

Van al inicio del archivo, entre dos líneas `---`. Es un subconjunto de YAML: `clave: valor` y listas con `  - elemento`.

| Propiedad | Para qué sirve |
| --- | --- |
| `titulo`, `antetitulo`, `subtitulo`, `autor`, `pie` | Textos de la portada. En el título, « por » se compone en cursiva y salta de línea. |
| `portada` | Imagen de portada (`.jpg`, `.png` o `.webp`), con la ruta desde la carpeta del libro, por ejemplo `content/portada.jpg`. Reemplaza la portada de texto en el libro web, el PDF y el EPUB, así que la imagen debe traer el título. Proporción ideal 2:3; ancho de unos 1400 px (más pesa sin necesidad). |
| `portada_fondo` | Color (`#d1af7f`) con que se rellena la hoja del libro web cuando la pantalla no tiene la proporción de la imagen (celulares). Opcional; conviene el color del borde de la portada. |
| `tema` | Tema visual (por defecto, `libro-antiguo`). Ver [configuración y temas](configuracion-y-temas.md). |
| `idioma`, `descripcion`, `url` | Metadatos para buscadores y redes. `url` es la dirección pública del libro (la del QR); genera el `canonical` y el sitemap, y debe terminar en `/`. |
| `fecha` | Fecha de edición `AAAA-MM-DD`. Va en los metadatos del EPUB y del PDF. Al ser fija, compilar dos veces da archivos idénticos; conviene actualizarla al publicar una versión nueva. |
| `titular`, `anio`, `licencia`, `licencia_url` | Autoría y licencia. Se muestran en la última página («© 2026 Titular. Obra bajo licencia …») y en los metadatos. `anio` es opcional (por defecto, el año actual). |
| `verso` | Capítulos escritos en verso. Por defecto un capítulo es **prosa**: el texto se justifica y las líneas seguidas se unen en un párrafo. Los capítulos listados en `verso` conservan cada línea como un verso, con estrofas que nunca se parten entre hojas. |
| `omitir` | Capítulos que no se publican (por ejemplo, un índice de trabajo del autor). |

Los nombres de las listas deben coincidir con el título del capítulo, sin importar mayúsculas. Si un nombre no coincide con ningún capítulo, `chillka build` lo avisa.

## Portada con imagen

Por defecto la portada se compone con texto (`titulo`, `antetitulo`, `subtitulo`, `autor`, `pie`). Para usar una imagen propia (un diseño, un grabado, una foto):

1. **Prepara la imagen.** Debe traer el título y los adornos que quieras, porque **reemplaza** la portada de texto. Formato `.jpg`, `.png` o `.webp`, proporción 2:3 (por ejemplo 1400×2100 px). Una imagen de varios megabytes hace lento el libro web y engorda el EPUB y el PDF; apunta a menos de 1 MB. En macOS se reduce y comprime con:

   ```bash
   sips -Z 1500 -s format jpeg -s formatOptions 80 original.jpeg --out content/portada.jpg
   ```

2. **Guárdala en el repositorio del libro**, por ejemplo en `content/portada.jpg`.
3. **Indícala en el front matter** de `content/libro.md`:

   ```yaml
   portada: content/portada.jpg
   portada_fondo: "#d1af7f"   # opcional: color del borde de la imagen
   ```

4. **Compila** con `chillka build` y revisa el libro web (en laptop y en celular), el PDF y el EPUB.

Cómo se ve en cada salida:

| Salida | Resultado |
| --- | --- |
| Libro web | Hoja de portada con la imagen completa, sin recortar. Si la pantalla no tiene la proporción de la imagen (celulares), sobran franjas arriba y abajo: `portada_fondo` las pinta del color del borde para que se disimulen. También se usa como imagen al compartir el enlace (`og:image`). |
| PDF | Primera página completa: la imagen a todo el alto, centrada; los costados se rellenan con el color de su borde. |
| EPUB | Es la cubierta del libro (la que muestran Kindle y los lectores en la biblioteca) y la primera página. |

El título del libro (`titulo`) sigue siendo el que aparece en la pestaña, el índice y el EPUB: conviene que coincida con el que dice la imagen. Para volver a la portada de texto basta quitar la línea `portada`.

## Estructura

| Marca en Markdown | Resultado |
| --- | --- |
| `## I - SONETO` | Capítulo: empieza en hoja nueva y entra al índice. Un número romano inicial se muestra grande. |
| `### Título` o `**TÍTULO**` | Pieza dentro de un capítulo. |
| `*(aclaración)*` | Nota en cursiva bajo el título. |
| `3` o `3 - *(aclaración)*` (línea sola) | Marca numerada, por ejemplo cada cueca o brindis. |
| Líneas seguidas, sin línea en blanco | Una estrofa: **nunca se corta** entre dos hojas. |
| Una línea en blanco | Separa estrofas (o párrafos, en los capítulos de prosa, que es lo habitual). |
| `*Estrella:*`, `1 - *Lupchi:*` (línea sola) | Quién habla (se compone como etiqueta). |
| `---` | Salto de hoja forzado. |
| `*cursiva*`, `**negrita**`, `[texto](https://…)` | Énfasis y enlaces dentro del texto. |

Se ignoran al publicar: los callouts de Obsidian (`> [!note] …`), los comentarios `%% … %%` y los títulos de nivel 1. Sirven para dejar notas de trabajo en el manuscrito.

## Lectura y papel

- **Laptop o pantalla ancha:** libro abierto con dos hojas; clic en la hoja derecha avanza y en la izquierda retrocede (también se arrastra desde la esquina). Teclas: → ← Inicio Fin, I índice, F pantalla completa, H ayuda.
- **Celular:** una hoja a la vez, sin animación: se toca el lado derecho para avanzar y el izquierdo para retroceder.
- **Papel:** `Cmd+P` desde el navegador, o el PDF generado. Hojas A5, márgenes de libro (más ancho junto al lomo), un capítulo por página nueva y estrofas sin cortar. En Chrome, desactiva «Encabezados y pies de página». `?imprimir` en la URL muestra ese texto continuo en pantalla.
