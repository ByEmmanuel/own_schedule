# Organizador de materias (ICOM · CUCEI)

Web en React + Vite para marcar el avance en la malla curricular y armar horarios con la oferta de LEO (UdeG).
Incluye `scraper/horaria.py`, que descarga la oferta académica de LEO usando la sesión (cookie) del propio usuario.

## Configurar y abrir el proyecto

Cuando el usuario pida configurar, instalar, «hacer el setup», arrancar o abrir la página:

1. Corre `npm run setup` **en segundo plano** (deja el servidor encendido). El script revisa Node 20+ y Python 3.10+,
   hace `npm install`, crea `.venv` con lo del scraper y abre http://127.0.0.1:5173 en el navegador.
   - Si ya está instalado, basta `npm start`.
   - Si Python falta, la web funciona igual pero sin «Actualizar desde LEO»: dile cómo instalarlo (python.org,
     o `sudo apt install python3 python3-venv` en Debian/Ubuntu) y vuelve a correr `npm run setup`.
   - Si Node falta o es viejo: https://nodejs.org (versión LTS).
2. Cuando la salida muestre la URL, dile al usuario que la página ya está abierta y explícale el siguiente paso.

## Traer la oferta de LEO (la cookie)

La descarga se hace desde la propia página: panel «Oferta de LEO» → **«Actualizar desde LEO»**. El diálogo explica
cómo copiar la cookie (iniciar sesión en https://leoalumnos.udg.mx → Oferta académica → F12 → Network → petición
`horas-nrc` → Request Headers → `Cookie`).

- **El usuario pega su cookie él mismo en el diálogo.** Es su sesión de LEO: nunca la pidas en el chat, no la
  escribas en archivos, comandos ni variables de entorno, y no la teclees en el navegador por él.
- Alternativa por terminal (el usuario la corre y pega la cookie, que no se ve): `./actualizar-oferta.sh 2027-A`
  (en el prompt de Claude Code: `! ./actualizar-oferta.sh 2027-A`).
- La oferta descargada queda en `public/oferta/` y la página la lee sola.

## Estructura

- `src/` web (React). `src/data/curriculum.js` es la malla; `src/components/Onboarding.jsx` el asistente de inicio.
- `leo-bridge.js` plugin de Vite que expone `/api/leo/*` solo en el servidor local y llama al scraper.
- `scraper/horaria.py` extractor de LEO (Python, solo `requests`).
- El estado de cada usuario vive en `localStorage` del navegador; no hay backend.
- `npm run build` genera la versión para GitHub Pages (base `/own_schedule/`); ahí no existe el puente a LEO.
