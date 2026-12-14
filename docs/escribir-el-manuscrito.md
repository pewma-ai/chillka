# Escribir el manuscrito

El libro entero sale de **un solo archivo Markdown**, por defecto `content/libro.md`. Se edita ahí, se ejecuta `chillka build` y se regenera `docs/`: el libro web, el EPUB, el PDF y el QR que pida `chillka.yml`, junto con `robots.txt`, `sitemap.xml` y una copia del lector. Nada de eso se edita a mano.

## Propiedades del libro (front matter)

Van al inicio del archivo, entre dos líneas `---`. Es un subconjunto de YAML: `clave: valor` y listas con `  - elemento`.

| Propiedad | Para qué sirve |
| --- | --- |
| `titulo`, `antetitulo`, `subtitulo`, `autor`, `pie` | Textos de la portada. En el título, « por » se compone en cursiva y salta de línea. |
| `tema` | Tema visual (por defecto, `libro-antiguo`). Ver [configuración y temas](configuracion-y-temas.md). |
| `idioma`, `descripcion`, `url` | Metadatos para buscadores y redes. `url` es la dirección pública del libro (la del QR); genera el `canonical` y el sitemap, y debe terminar en `/`. |
| `fecha` | Fecha de edición `AAAA-MM-DD`. Va en los metadatos del EPUB y del PDF. Al ser fija, compilar dos veces da archivos idénticos; conviene actualizarla al publicar una versión nueva. |
| `titular`, `anio`, `licencia`, `licencia_url` | Autoría y licencia. Se muestran en la última página («© 2026 Titular. Obra bajo licencia …») y en los metadatos. `anio` es opcional (por defecto, el año actual). |
| `prosa` | Capítulos escritos en prosa: se justifican y las líneas se unen en párrafos. |
| `omitir` | Capítulos que no se publican (por ejemplo, un índice de trabajo del autor). |
| `fuera_de_recuento` | Capítulos que no cuentan para el recuento de versos (introducción, agradecimientos). |

Los nombres de las listas deben coincidir con el título del capítulo, sin importar mayúsculas.

## Estructura

| Marca en Markdown | Resultado |
| --- | --- |
| `## I - SONETO` | Capítulo: empieza en hoja nueva y entra al índice. Un número romano inicial se muestra grande. |
| `### Título` o `**TÍTULO**` | Pieza dentro de un capítulo. |
| `*(aclaración)*` | Nota en cursiva bajo el título. |
| `3` o `3 - *(aclaración)*` (línea sola) | Marca numerada, por ejemplo cada cueca o brindis. |
| Líneas seguidas, sin línea en blanco | Una estrofa: **nunca se corta** entre dos hojas. |
| Una línea en blanco | Separa estrofas (o párrafos, en los capítulos de prosa). |
| `*Estrella:*`, `1 - *Lupchi:*` (línea sola) | Quién habla; no cuenta como verso. |
| `---` | Salto de hoja forzado. |
| `*cursiva*`, `**negrita**`, `[texto](https://…)` | Énfasis y enlaces dentro del texto. |

Se ignoran al publicar: los callouts de Obsidian (`> [!note] …`), los comentarios `%% … %%` y los títulos de nivel 1. Sirven para dejar notas de trabajo en el manuscrito.

## Recuento de versos

`chillka revisar` muestra los versos por capítulo. Se cuentan los versos y las líneas de los cuentos, no los títulos, las marcas numeradas ni las aclaraciones entre paréntesis. Si `chillka.yml` define `meta`, también indica cuántos faltan.

## Lectura y papel

- **Laptop o pantalla ancha:** libro abierto con dos hojas; clic en la hoja derecha avanza y en la izquierda retrocede (también se arrastra desde la esquina). Teclas: → ← Inicio Fin, I índice, F pantalla completa, H ayuda.
- **Celular:** una hoja a la vez, sin animación: se toca el lado derecho para avanzar y el izquierdo para retroceder.
- **Papel:** `Cmd+P` desde el navegador, o el PDF generado. Hojas A5, márgenes de libro (más ancho junto al lomo), un capítulo por página nueva y estrofas sin cortar. En Chrome, desactiva «Encabezados y pies de página». `?imprimir` en la URL muestra ese texto continuo en pantalla.
