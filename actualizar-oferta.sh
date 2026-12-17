#!/usr/bin/env bash
# Descarga la oferta de Ingeniería en Computación (ICOM, CUCEI) desde LEO con el scraper
# de scraper/ y la deja en public/oferta/ para que el organizador la lea.
#
# Uso:   ./actualizar-oferta.sh 2027-A
#
# Necesita tu sesión de LEO (cookie). Se pide aquí sin mostrarse y solo vive mientras corre
# el script: no se imprime ni se guarda en ningún archivo ni en el historial.
# Cómo copiarla: inicia sesión en https://leoalumnos.udg.mx → Oferta Académica → F12 →
# Network → haz una búsqueda → petición "horas-nrc" → Request Headers → valor de "Cookie".
set -euo pipefail

CICLO="${1:-}"
if [[ -z "$CICLO" ]]; then
  echo "Uso: $0 <ciclo>   (ej. $0 2027-A, escríbelo como en LEO, con guion)" >&2
  exit 1
fi

AQUI="$(cd "$(dirname "$0")" && pwd)"
SCRAPER="${LEO_SCRAPER_DIR:-$AQUI/scraper}"
PYTHON="${LEO_PYTHON:-python3}"
[[ -x "$AQUI/.venv/bin/python" && -z "${LEO_PYTHON:-}" ]] && PYTHON="$AQUI/.venv/bin/python"
DESTINO="$AQUI/public/oferta"

if [[ ! -f "$SCRAPER/horaria.py" ]]; then
  echo "No encontré el scraper en $SCRAPER (define LEO_SCRAPER_DIR con su ruta)." >&2
  exit 1
fi
mkdir -p "$DESTINO"

if [[ -z "${LEO_COOKIE:-}" ]]; then
  printf 'Pega tu cookie de LEO y presiona Enter (no se verá): '
  read -rs LEO_COOKIE
  echo
fi
export LEO_COOKIE

cd "$SCRAPER"
# --carrera ICOM: una sola petición en lugar de una por cada carrera del centro.
# El organizador ya filtra las materias que te faltan según tu malla.
"$PYTHON" horaria.py --ciclo "$CICLO" --carrera ICOM --web-dir "$DESTINO" --sin-raw

echo
echo "Listo. Recarga el organizador: la oferta $CICLO aparece en el panel «Oferta de LEO»."
