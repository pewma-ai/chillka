#!/usr/bin/env python3
# /// script
# requires-python = ">=3.11"
# dependencies = ["segno>=1.6"]
# ///
"""Genera el código QR del libro (SVG vectorial y PNG) a partir de su URL pública.

Lo invoca `chillka build` con uv. Uso directo:
    uv run <chillka>/src/qr.py --url https://usuario.github.io/libro/ --salida docs

Escribe <salida>/qr.svg (para imprimir a cualquier tamaño) y <salida>/qr.png (para el EPUB).
Corrección de errores nivel Q (hasta ~25 % del código puede estar dañado) y zona de silencio de 4 módulos.
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

import segno

TINTA = "#1d1812"      # la tinta del tema; el contraste con el blanco es muy alto
PAPEL = "#ffffff"


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--url", required=True, help="dirección pública del libro")
    ap.add_argument("--salida", default="docs", help="carpeta donde se escriben qr.svg y qr.png")
    a = ap.parse_args()

    destino = Path(a.salida)
    destino.mkdir(parents=True, exist_ok=True)
    qr = segno.make(a.url, error="q", micro=False)
    qr.save(destino / "qr.svg", scale=10, border=4, dark=TINTA, light=PAPEL,
            title="Código QR con la dirección del libro", desc=a.url)
    qr.save(destino / "qr.png", scale=14, border=4, dark=TINTA, light=PAPEL)
    print(f"Escrito {destino / 'qr.svg'} y {destino / 'qr.png'} · versión {qr.version} · {a.url}")


if __name__ == "__main__":
    try:
        main()
    except Exception as e:  # mensaje claro en vez de un traceback
        sys.exit(f"No se pudo generar el QR: {e}")
