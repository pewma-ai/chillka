#!/usr/bin/env python3
# /// script
# requires-python = ">=3.11"
# dependencies = ["fpdf2>=2.8", "pyphen>=0.16"]
# ///
"""Genera el PDF A5 del libro, sin navegador, a partir del HTML compilado por chillka.

Lo invoca `chillka build` con uv, que instala las dependencias declaradas arriba (PEP 723).
Uso directo, desde la carpeta del libro:
    uv run <chillka>/src/pdf.py                      lee docs/index.html y escribe docs/<titulo>.pdf
    uv run <chillka>/src/pdf.py --entrada X --salida Y.pdf

El HTML compilado es la única fuente de verdad: este script no vuelve a interpretar el Markdown.
Tipografía: busca EB Garamond en fonts/ del paquete chillka; si no está, usa Georgia del sistema.
"""
from __future__ import annotations

import argparse
import re
import sys
import unicodedata
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path

from fpdf import FPDF

try:
    import pyphen
    _SILABAS = pyphen.Pyphen(lang="es")
except Exception:  # pyphen es opcional: sin él, el texto justificado no separa palabras
    _SILABAS = None

AQUI = Path(__file__).resolve().parent
FECHA_DOC = datetime(2000, 1, 1, tzinfo=timezone.utc)   # fecha fija del PDF: el build es reproducible

# --- Diseño (mm y pt) --------------------------------------------------------------------------
PAGINA = (148.0, 210.0)   # A5, en mm
MARGEN_LOMO, MARGEN_EXTERIOR = 21.0, 16.0
MARGEN_SUPERIOR, MARGEN_INFERIOR = 18.0, 20.0
CUERPO_PT = 10.5
INTERLINEADO = 1.42
TINTA = (29, 24, 18)
TINTA_SUAVE = (107, 93, 76)
SANGRIA_VERSO = 6.0
ESPACIO_ESTROFA = 0.9      # en líneas

CLASES = ("antetitulo", "titulo", "subtitulo", "pie", "capitulo", "pieza", "nota", "marca",
          "parrafo", "colofon", "estrofa", "descargas-titulo", "generado", "licencia", "qr-leyenda")
CAMPOS = ("cap-numero", "cap-nombre", "marca-num", "marca-nota")

# --- Lectura del HTML --------------------------------------------------------------------------


class Lector(HTMLParser):
    """Convierte el HTML del libro en bloques: {'t': clase, 'campos': {...}, ...}."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.bloques: list[dict] = []
        self.indice: list[dict] = []
        self.meta: dict[str, str] = {}
        self._texto = self._nav = self._portada = self._por = self._desc = False
        self._b: dict | None = None
        self._tag = ""
        self._campo: str | None = None
        self._verso: dict | None = None
        self._li: dict | None = None
        self.carpeta: Path = Path(".")

    def _escribir(self, s: str) -> None:
        if self._verso is not None:
            self._verso["x"] += s
        elif self._b is not None:
            k = self._campo or "x"
            self._b["campos"][k] = self._b["campos"].get(k, "") + s

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        c = (a.get("class") or "").split()
        if tag == "article" and a.get("id") == "texto":
            self._texto = True
            return
        if not self._texto:
            return
        if self._nav:
            if tag == "li":
                self._li = {"ind-numero": "", "ind-nombre": "", "id": ""}
            elif tag == "a" and self._li is not None:
                self._li["id"] = (a.get("href") or "").lstrip("#")
            elif tag == "span" and self._li is not None:
                self._campo = next((k for k in ("ind-numero", "ind-nombre") if k in c), None)
            return
        if tag == "nav" and "indice" in c:
            self._nav = True
            return
        if tag == "section" and "portada" in c:
            self._portada = True
            return
        if tag == "section" and "descargas" in c:
            self._desc = True
            return
        if self._portada and tag == "img" and "portada-img" in c:
            self.bloques.append({"t": "portada-img", "src": a.get("src", ""), "portada": True})
            return
        if self._desc and tag == "img" and "qr" in c:
            self.bloques.append({"t": "qr", "src": a.get("src", ""), "portada": False})
            return
        if self._desc and tag == "a" and self._b is None:
            self._b = {"t": "enlace", "campos": {}, "href": a.get("href", ""), "portada": False}
            self._tag = "a"
            return
        if tag == "hr" and "salto" in c:
            self.bloques.append({"t": "salto"})
            return
        if self._b is None:
            clase = next((k for k in CLASES if k in c), None)
            if tag in ("h1", "h2", "h3", "p", "div") and clase:
                self._b = {"t": clase, "campos": {}, "id": a.get("id", ""), "clases": c, "portada": self._portada}
                if clase == "estrofa":
                    self._b["versos"] = []
                self._tag = tag
            return
        if tag == "a" and self._b["t"] == "generado":
            self._b["href"] = a.get("href", "")
        elif tag == "span":
            if "verso" in c and self._b["t"] == "estrofa":
                self._verso = {"x": "", "etiqueta": "etiqueta" in c}
                self._b["versos"].append(self._verso)
            elif "titulo-por" in c:
                self._escribir("__")
                self._por = True
            else:
                self._campo = next((k for k in CAMPOS if k in c), None)
        elif tag == "em":
            self._escribir("__")
        elif tag == "br":
            self._escribir("\n")

    def handle_endtag(self, tag):
        if not self._texto:
            return
        if tag == "article":
            self._texto = False
            return
        if self._nav:
            if tag == "li" and self._li is not None:
                self.indice.append(self._li)
                self._li = None
            elif tag == "span":
                self._campo = None
            elif tag == "nav":
                self._nav = False
            return
        if tag == "section":
            self._portada = False
            self._desc = False
        if self._b is None:
            return
        if tag == "span":
            if self._verso is not None:
                self._verso = None
            elif self._por:
                self._escribir("__")
                self._por = False
            else:
                self._campo = None
        elif tag == "em":
            self._escribir("__")
        elif tag == self._tag:
            self.bloques.append(self._b)
            self._b = None

    def handle_data(self, data):
        if not self._texto:
            return
        if self._nav:
            if self._li is not None and self._campo:
                self._li[self._campo] += data
            return
        if self._verso is not None:
            self._verso["x"] += data
        elif self._b is not None:
            self._escribir(re.sub(r"\s+", " ", data))

    def leer_meta(self, html: str) -> None:
        for k, patron in (("titulo", r"<title>(.*?)</title>"), ("idioma", r'<html lang="([^"]+)"'),
                          ("url", r'<link rel="canonical" href="([^"]+)"'),
                          ("licencia_url", r'<link rel="license" href="([^"]+)"')):
            m = re.search(patron, html, re.S)
            if m:
                self.meta[k] = re.sub(r"\s+", " ", m.group(1)).strip()


# --- Tipografía y texto ------------------------------------------------------------------------

def localizar_fuentes() -> tuple[str, dict[str, str]]:
    candidatos = [
        ("EB Garamond", AQUI.parent / "fonts", {"": "EBGaramond[wght].ttf", "I": "EBGaramond-Italic[wght].ttf", "B": "EBGaramond[wght].ttf"}),
        ("Georgia", Path("/System/Library/Fonts/Supplemental"), {"": "Georgia.ttf", "I": "Georgia Italic.ttf", "B": "Georgia Bold.ttf"}),
    ]
    for nombre, carpeta, archivos in candidatos:
        rutas = {e: str(carpeta / f) for e, f in archivos.items()}
        if all(Path(r).exists() for r in rutas.values()):
            return nombre, rutas
    sys.exit("No encuentro ninguna tipografía TrueType. Copia EBGaramond[wght].ttf y EBGaramond-Italic[wght].ttf en la carpeta fonts/ de chillka.")


def silabear(texto: str) -> str:
    """Inserta guiones blandos (U+00AD) en palabras largas para que el texto justificado respire."""
    if _SILABAS is None:
        return texto
    return re.sub(r"[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]{7,}", lambda m: _SILABAS.inserted(m.group(0), hyphen="­"), texto)


def limpio(s: str) -> str:
    """Evita que «**» o «--» del texto se confundan con marcas de formato."""
    return s.replace("**", "*").replace("--", "—")


def sin_marcas(s: str) -> str:
    return s.replace("__", "")


# --- Documento ---------------------------------------------------------------------------------

class Libro(FPDF):
    def __init__(self, rutas: dict[str, str], meta: dict[str, str]) -> None:
        super().__init__(orientation="P", unit="mm", format=PAGINA)
        self.F = "libro"
        for estilo, ruta in rutas.items():
            self.add_font(self.F, estilo, ruta)
        self.set_auto_page_break(False)
        self.set_title(meta.get("titulo", "Libro"))
        self.set_lang(meta.get("idioma", "es"))
        self.set_creator("chillka")
        self.set_creation_date(FECHA_DOC)
        self.set_text_color(*TINTA)
        self.lh = CUERPO_PT * 0.3528 * INTERLINEADO   # altura de línea, en mm

    def pagina_nueva(self) -> None:
        # Hoja impar (derecha): el lomo queda a la izquierda; hoja par: a la derecha.
        self.add_page()
        izq, der = (MARGEN_LOMO, MARGEN_EXTERIOR) if self.page_no() % 2 else (MARGEN_EXTERIOR, MARGEN_LOMO)
        self.set_margins(izq, MARGEN_SUPERIOR, der)
        self.set_xy(izq, MARGEN_SUPERIOR)

    def footer(self) -> None:
        if self.page_no() == 1:     # la portada no lleva número
            return
        self.set_font(self.F, "", 9.5)
        self.set_text_color(*TINTA_SUAVE)
        self.set_xy(self.l_margin, self.h - 13)
        self.cell(self.w - self.l_margin - self.r_margin, 5, str(self.page_no()), align="C")
        self.set_text_color(*TINTA)

    @property
    def util(self) -> float:
        return self.w - self.l_margin - self.r_margin

    @property
    def base(self) -> float:
        return self.h - MARGEN_INFERIOR

    def hay_espacio(self, alto: float) -> bool:
        return self.get_y() + alto <= self.base + 0.01

    def asegurar(self, alto: float) -> None:
        if not self.hay_espacio(alto):
            self.pagina_nueva()

    def cuerpo(self, estilo: str = "", pt: float = CUERPO_PT) -> None:
        self.set_font(self.F, estilo, pt)
        self.set_char_spacing(0)
        self.set_text_color(*TINTA)

    def estrella(self, cx: float, cy: float, r: float) -> None:
        k = r * 0.28
        self.set_fill_color(*TINTA_SUAVE)
        self.polygon([(cx, cy - r), (cx + k, cy - k), (cx + r, cy), (cx + k, cy + k),
                      (cx, cy + r), (cx - k, cy + k), (cx - r, cy), (cx - k, cy - k)], style="F")

    def ornamento(self, cy: float) -> None:
        cx = self.l_margin + self.util / 2
        self.estrella(cx, cy, 2.0)
        self.set_draw_color(*TINTA_SUAVE)
        self.set_line_width(0.2)
        self.line(cx - 9, cy, cx - 4.5, cy)
        self.line(cx + 4.5, cy, cx + 9, cy)


def lineas_de(pdf: Libro, texto: str, ancho: float) -> int:
    return len(pdf.multi_cell(ancho, pdf.lh, texto, markdown=True, align="L", dry_run=True, output="LINES"))


def dibujar_portada_imagen(pdf: Libro, ruta: Path) -> None:
    """Portada a página completa: la imagen a todo el alto, centrada; los costados se rellenan con el color de su borde."""
    from PIL import Image
    with Image.open(ruta) as im:
        ancho_px, alto_px = im.size
        muestra = im.convert("RGB").crop((0, 0, max(1, ancho_px // 40), max(1, alto_px // 40))).resize((1, 1))
        fondo = muestra.getpixel((0, 0))
    pdf.pagina_nueva()
    pdf.set_fill_color(*fondo)
    pdf.rect(0, 0, pdf.w, pdf.h, style="F")
    alto = pdf.h
    ancho = alto * ancho_px / alto_px
    if ancho > pdf.w:                     # más ancha que la hoja: se ajusta al ancho
        ancho, alto = pdf.w, pdf.w * alto_px / ancho_px
    pdf.image(str(ruta), x=(pdf.w - ancho) / 2, y=(pdf.h - alto) / 2, w=ancho, h=alto)
    pdf.set_fill_color(*TINTA)
    pdf.cuerpo()


def dibujar_portada(pdf: Libro, c: dict[str, dict], carpeta: Path) -> None:
    if "portada-img" in c:
        dibujar_portada_imagen(pdf, carpeta / c["portada-img"]["src"])
        return
    pdf.pagina_nueva()
    x, y, w, h = 14.0, 16.0, pdf.w - 14.0 - 12.0, 176.0
    pdf.set_draw_color(*TINTA)
    pdf.set_line_width(0.3)
    pdf.rect(x, y, w, h)
    pdf.set_line_width(0.15)
    pdf.rect(x + 1.2, y + 1.2, w - 2.4, h - 2.4)
    centro = x + w / 2

    def centrado(texto: str, yy: float, pt: float, estilo: str = "", espaciado: float = 0.0, color=TINTA):
        pdf.set_font(pdf.F, estilo, pt)
        pdf.set_char_spacing(espaciado)
        pdf.set_text_color(*color)
        pdf.set_xy(x, yy)
        pdf.cell(w, pt * 0.3528 * 1.3, texto, align="C", markdown=True)
        pdf.set_char_spacing(0)

    dato = lambda k: c.get(k, {"campos": {}})["campos"].get("x", "").strip()  # noqa: E731
    centrado(dato("antetitulo").upper(), y + 50, 8, espaciado=2.2, color=TINTA_SUAVE)
    pdf.estrella(centro, y + 63, 2.2)
    yy = y + 72
    for linea in dato("titulo").split("\n"):
        centrado(linea.strip(), yy, 30)
        yy += 13
    pdf.set_draw_color(*TINTA)
    pdf.set_line_width(0.25)
    pdf.line(centro - 20, yy + 3, centro + 20, yy + 3)
    centrado(dato("subtitulo"), yy + 8, 11, "I")
    for dx in (-6, 0, 6):
        pdf.estrella(centro + dx, yy + 24, 1.5)
    centrado(dato("pie").upper(), yy + 30, 7.5, espaciado=2.0, color=TINTA_SUAVE)
    pdf.cuerpo()


def dibujar_indice(pdf: Libro, indice: list[dict], paginas: dict[str, int]) -> None:
    pdf.pagina_nueva()
    pdf.set_y(MARGEN_SUPERIOR + 14)
    pdf.set_font(pdf.F, "", 13)
    pdf.set_char_spacing(2.4)
    pdf.cell(pdf.util, 8, "ÍNDICE", align="C", new_x="LMARGIN", new_y="NEXT")
    pdf.set_char_spacing(0)
    pdf.ln(9)
    for fila in indice:
        if fila["id"] == "portada":
            continue
        numero, nombre = fila["ind-numero"].strip(), fila["ind-nombre"].strip().upper()
        pag = str(paginas.get(fila["id"], ""))
        y = pdf.get_y()
        pdf.set_font(pdf.F, "", 10.5)
        pdf.set_text_color(*TINTA_SUAVE)
        pdf.set_xy(pdf.l_margin, y)
        pdf.cell(12, 6, numero, align="R")
        pdf.set_text_color(*TINTA)
        pdf.set_char_spacing(0.5)
        pdf.set_xy(pdf.l_margin + 15, y)
        pdf.cell(pdf.get_string_width(nombre) + 1, 6, nombre)
        pdf.set_char_spacing(0)
        x_fin = pdf.get_x()
        ancho_pag = pdf.get_string_width(pag) + 1
        x_num = pdf.w - pdf.r_margin - ancho_pag
        pdf.set_text_color(*TINTA_SUAVE)
        punto = pdf.get_string_width(". ")
        n = int((x_num - x_fin - 3) // punto)
        if n > 0:
            pdf.set_xy(x_fin + 2, y)
            pdf.cell(n * punto, 6, ". " * n)
        pdf.set_xy(x_num, y)
        pdf.cell(ancho_pag, 6, pag, align="R")
        pdf.set_text_color(*TINTA)
        pdf.set_y(y + 8.2)


def dibujar_capitulo(pdf: Libro, b: dict, paginas: dict[str, int]) -> None:
    pdf.pagina_nueva()
    paginas[b["id"]] = pdf.page_no()
    pdf.set_y(MARGEN_SUPERIOR + 24)
    num = b["campos"].get("cap-numero", "").strip()
    nombre = limpio(b["campos"].get("cap-nombre", "")).strip()
    if num:
        pdf.set_font(pdf.F, "", 24)
        pdf.cell(pdf.util, 11, num, align="C", new_x="LMARGIN", new_y="NEXT")
        pdf.ln(2)
    pdf.set_font(pdf.F, "", 11.5)
    pdf.set_char_spacing(2.2)
    pdf.multi_cell(pdf.util, 6, nombre.upper(), align="C", markdown=True, new_x="LMARGIN", new_y="NEXT")
    pdf.set_char_spacing(0)
    pdf.ornamento(pdf.get_y() + 7)
    pdf.set_y(pdf.get_y() + 17)
    pdf.cuerpo()


def dibujar_pieza(pdf: Libro, b: dict, paginas: dict[str, int]) -> None:
    nombre = limpio(b["campos"].get("x", "")).strip()
    pdf.asegurar(pdf.lh * 6)
    pdf.ln(pdf.lh * 0.9)
    paginas[b["id"]] = pdf.page_no()
    pdf.set_font(pdf.F, "", 10)
    pdf.set_char_spacing(1.6)
    pdf.multi_cell(pdf.util, pdf.lh, nombre.upper(), align="C", markdown=True, new_x="LMARGIN", new_y="NEXT")
    pdf.set_char_spacing(0)
    pdf.ln(pdf.lh * 0.6)
    pdf.cuerpo()


def dibujar_nota(pdf: Libro, b: dict) -> None:
    pdf.asegurar(pdf.lh * 4)
    pdf.set_text_color(*TINTA_SUAVE)
    pdf.set_font(pdf.F, "I", CUERPO_PT - 0.3)
    pdf.multi_cell(pdf.util, pdf.lh, sin_marcas(limpio(b["campos"].get("x", ""))).strip(),
                   align="C", new_x="LMARGIN", new_y="NEXT")
    pdf.ln(pdf.lh * 0.8)
    pdf.cuerpo()


def dibujar_marca(pdf: Libro, b: dict) -> None:
    num = b["campos"].get("marca-num", "").strip()
    nota = sin_marcas(b["campos"].get("marca-nota", "")).strip()
    pdf.asegurar(pdf.lh * 5)
    pdf.set_text_color(*TINTA_SUAVE)
    pdf.set_font(pdf.F, "", 9.5)
    pdf.set_char_spacing(1.2)
    pdf.cell(pdf.util, pdf.lh, limpio(num), align="C", new_x="LMARGIN", new_y="NEXT")
    pdf.set_char_spacing(0)
    if nota:
        pdf.set_font(pdf.F, "I", CUERPO_PT - 0.5)
        pdf.multi_cell(pdf.util, pdf.lh, limpio(nota), align="C", new_x="LMARGIN", new_y="NEXT")
    pdf.ln(pdf.lh * 0.5)
    pdf.cuerpo()


def dibujar_estrofa(pdf: Libro, b: dict) -> None:
    ancho = pdf.util - SANGRIA_VERSO
    pdf.cuerpo()
    # La estrofa no se parte entre páginas, salvo que sea más alta que una página.
    alto = sum(lineas_de(pdf, limpio(v["x"]), ancho) for v in b["versos"]) * pdf.lh
    if alto < pdf.base - MARGEN_SUPERIOR:
        pdf.asegurar(alto)
    for v in b["versos"]:
        if not pdf.hay_espacio(pdf.lh):
            pdf.pagina_nueva()
        if v["etiqueta"]:
            pdf.set_text_color(*TINTA_SUAVE)
        pdf.set_x(pdf.l_margin + SANGRIA_VERSO)
        pdf.multi_cell(ancho, pdf.lh, limpio(v["x"]), markdown=True, align="L", new_x="LMARGIN", new_y="NEXT")
        pdf.set_text_color(*TINTA)
    pdf.ln(pdf.lh * ESPACIO_ESTROFA)


def dibujar_parrafo(pdf: Libro, b: dict) -> None:
    texto = silabear(limpio(b["campos"].get("x", "")).strip())
    pdf.cuerpo()
    # Sangría de primera línea con espacios de no separación (los admite cualquier tipografía).
    sangria = "" if "primero" in b.get("clases", []) else "\u00a0" * 6
    if not pdf.hay_espacio(pdf.lh * 2):
        pdf.pagina_nueva()
    pdf.set_x(pdf.l_margin)
    pdf.multi_cell(pdf.util, pdf.lh, sangria + texto, align="J", markdown=True,
                   new_x="LMARGIN", new_y="NEXT")


def dibujar_colofon(pdf: Libro) -> None:
    pdf.asegurar(14)
    pdf.ln(pdf.lh * 1.5)
    pdf.ornamento(pdf.get_y() + 2)


def dibujar_descargas_titulo(pdf: Libro, b: dict, paginas: dict[str, int]) -> None:
    paginas["descargas"] = pdf.page_no()
    pdf.set_y(MARGEN_SUPERIOR + 42)
    pdf.set_font(pdf.F, "", 11.5)
    pdf.set_char_spacing(2.2)
    pdf.cell(pdf.util, 7, b["campos"].get("x", "").strip().upper(), align="C", new_x="LMARGIN", new_y="NEXT")
    pdf.set_char_spacing(0)
    pdf.ornamento(pdf.get_y() + 5)
    pdf.set_y(pdf.get_y() + 16)


def dibujar_enlace(pdf: Libro, b: dict, base: str) -> None:
    href = b.get("href", "")
    destino = href if re.match(r"^[a-z]+://", href) else (base + href)
    pdf.set_font(pdf.F, "", 11)
    pdf.set_text_color(*TINTA)
    pdf.cell(pdf.util, 6.5, b["campos"].get("x", "").strip(), align="C", link=destino, new_x="LMARGIN", new_y="NEXT")
    pdf.set_font(pdf.F, "I", 8.5)
    pdf.set_text_color(*TINTA_SUAVE)
    pdf.cell(pdf.util, 5, destino, align="C", link=destino, new_x="LMARGIN", new_y="NEXT")
    pdf.set_text_color(*TINTA)
    pdf.ln(5)


def dibujar_qr(pdf: Libro, b: dict, carpeta: Path) -> None:
    lado = 32.0
    ruta = carpeta / b["src"]
    png = ruta.with_suffix(".png")      # en el PDF se usa el PNG: más fiable que incrustar el SVG
    if png.exists():
        ruta = png
    if not ruta.exists():
        return
    pdf.set_y(pdf.get_y() + 2)
    x = pdf.l_margin + (pdf.util - lado) / 2
    pdf.image(str(ruta), x=x, y=pdf.get_y(), w=lado, h=lado)
    pdf.set_y(pdf.get_y() + lado + 1)


def dibujar_qr_leyenda(pdf: Libro, b: dict) -> None:
    pdf.set_font(pdf.F, "I", 8.5)
    pdf.set_text_color(*TINTA_SUAVE)
    pdf.cell(pdf.util, 5, b["campos"].get("x", "").strip(), align="C", new_x="LMARGIN", new_y="NEXT")
    pdf.set_text_color(*TINTA)


def dibujar_licencia(pdf: Libro, b: dict, url: str) -> None:
    pdf.set_y(max(pdf.get_y() + 6, pdf.base - 34))
    pdf.set_font(pdf.F, "", 9)
    pdf.set_text_color(*TINTA_SUAVE)
    pdf.multi_cell(pdf.util, 4.6, b["campos"].get("x", "").strip(), align="C", new_x="LMARGIN", new_y="NEXT")
    if url:
        pdf.set_font(pdf.F, "I", 8)
        pdf.cell(pdf.util, 4.4, url, align="C", link=url, new_x="LMARGIN", new_y="NEXT")
    pdf.set_text_color(*TINTA)


def dibujar_generado(pdf: Libro, b: dict, hay_enlaces: bool, paginas: dict[str, int]) -> None:
    paginas.setdefault("descargas", pdf.page_no())
    if not hay_enlaces:
        pdf.set_y(pdf.h / 2 - 10)
    else:
        pdf.set_y(max(pdf.get_y() + 10, pdf.base - 16))
    pdf.estrella(pdf.l_margin + pdf.util / 2, pdf.get_y(), 1.6)
    pdf.ln(5)
    pdf.set_font(pdf.F, "I", 9.5)
    pdf.set_text_color(*TINTA_SUAVE)
    # Con enlace (repositorio de chillka), toda la línea es clicable.
    pdf.cell(pdf.util, 5, b["campos"].get("x", "").strip(), align="C", link=b.get("href", ""),
             new_x="LMARGIN", new_y="NEXT")
    pdf.set_text_color(*TINTA)


def construir(lector: Lector, rutas: dict[str, str], paginas: dict[str, int]) -> Libro:
    pdf = Libro(rutas, lector.meta)
    portada = {b["t"]: b for b in lector.bloques if b.get("portada")}
    dibujar_portada(pdf, portada, lector.carpeta)
    dibujar_indice(pdf, lector.indice, paginas)
    forzar = False
    hay_enlaces = any(b["t"] == "enlace" for b in lector.bloques)
    base = lector.meta.get("url", "")
    for b in lector.bloques:
        if b.get("portada"):
            continue
        t = b["t"]
        if t == "salto":
            forzar = True
            continue
        if forzar and t != "capitulo":
            pdf.pagina_nueva()
        forzar = False
        if t == "capitulo":
            dibujar_capitulo(pdf, b, paginas)
        elif t == "pieza":
            dibujar_pieza(pdf, b, paginas)
        elif t == "nota":
            dibujar_nota(pdf, b)
        elif t == "marca":
            dibujar_marca(pdf, b)
        elif t == "estrofa":
            dibujar_estrofa(pdf, b)
        elif t == "parrafo":
            dibujar_parrafo(pdf, b)
        elif t == "colofon":
            dibujar_colofon(pdf)
        elif t == "descargas-titulo":
            dibujar_descargas_titulo(pdf, b, paginas)
        elif t == "enlace":
            dibujar_enlace(pdf, b, base)
        elif t == "qr":
            dibujar_qr(pdf, b, lector.carpeta)
        elif t == "qr-leyenda":
            dibujar_qr_leyenda(pdf, b)
        elif t == "licencia":
            dibujar_licencia(pdf, b, lector.meta.get("licencia_url", ""))
        elif t == "generado":
            dibujar_generado(pdf, b, hay_enlaces, paginas)
    return pdf


def nombre_archivo(titulo: str) -> str:
    s = unicodedata.normalize("NFKD", titulo).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-") or "libro"


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--entrada", default="docs/index.html", help="HTML compilado por chillka")
    ap.add_argument("--salida", help="PDF de salida (por defecto, junto al HTML, con el título como nombre)")
    ap.add_argument("--fecha", help="fecha de edición AAAA-MM-DD (por defecto, 2000-01-01); va en los metadatos del PDF")
    a = ap.parse_args()
    global FECHA_DOC
    if a.fecha:
        FECHA_DOC = datetime.strptime(a.fecha, "%Y-%m-%d").replace(tzinfo=timezone.utc)
    entrada = Path(a.entrada)
    if not entrada.exists():
        sys.exit(f"No existe {entrada}. Ejecuta primero: chillka build")
    html = entrada.read_text(encoding="utf-8")
    lector = Lector()
    lector.carpeta = entrada.parent
    lector.leer_meta(html)
    lector.feed(html)
    salida = Path(a.salida) if a.salida else entrada.parent / f"{nombre_archivo(lector.meta.get('titulo', 'libro'))}.pdf"
    fuente, rutas = localizar_fuentes()
    paginas: dict[str, int] = {}
    construir(lector, rutas, paginas)               # 1.ª pasada: averigua en qué página cae cada capítulo
    pdf = construir(lector, rutas, paginas)         # 2.ª pasada: el índice ya lleva los números
    salida.parent.mkdir(parents=True, exist_ok=True)
    pdf.output(str(salida))
    print(f"Escrito {salida} · {pdf.page_no()} páginas · tipografía {fuente}")


if __name__ == "__main__":
    main()
