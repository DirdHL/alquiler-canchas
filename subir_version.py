"""Pone la misma versión (?v=...) a todos los .js y .css propios que cargan las páginas .html.

Así, cuando publicas cambios, los celulares descargan juntos los archivos nuevos en vez de
mezclar archivos viejos guardados en el navegador con archivos nuevos.

Úsalo antes de cada commit que cambie algún .js o .css:
    python subir_version.py
"""
import re
from datetime import datetime
from pathlib import Path

RAIZ = Path(__file__).resolve().parent

# src="js/comun.js" o href="css/style.css", con o sin ?v=... Solo archivos propios, no los de internet.
PATRON = re.compile(r'\b(src|href)="(?!https?:|//)([\w./-]+\.(?:js|css))(?:\?v=[^"]*)?"')


def main():
    version = datetime.now().strftime('%Y%m%d%H%M')
    paginas = sorted(RAIZ.glob('*.html'))
    total = 0
    faltantes = []

    for pagina in paginas:
        # Se lee y escribe en bytes para no cambiar los saltos de línea del archivo
        texto = pagina.read_bytes().decode('utf-8')

        def poner_version(m):
            if not (RAIZ / m.group(2)).is_file():
                faltantes.append(f'{pagina.name} carga "{m.group(2)}", que no existe')
            return f'{m.group(1)}="{m.group(2)}?v={version}"'

        nuevo, cambios = PATRON.subn(poner_version, texto)
        if nuevo != texto:
            pagina.write_bytes(nuevo.encode('utf-8'))
        total += cambios

    print(f'Versión {version} puesta en {total} archivos de {len(paginas)} páginas.')
    for aviso in faltantes:
        print(f'  OJO: {aviso}')


if __name__ == '__main__':
    main()
