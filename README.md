# Organizador de materias · Ingeniería en Computación (CUCEI)

Web para marcar tu avance en la malla curricular y armar tu horario con la oferta de LEO.

**Úsala aquí:** https://byemmanuel.github.io/own_schedule/

## Cómo se usa

1. La primera vez se abre un asistente de 3 pasos sobre la malla interactiva:
   1. **Cursadas**: toca las materias que ya aprobaste (o el nombre del semestre para marcarlo completo).
   2. **Quiero llevar**: toca las que quieres meter a tu horario el próximo ciclo.
   3. **Resumen**: ves lo que llevas, lo que vas a llevar y lo que te faltaría después.
2. En «Oferta de LEO» aparecen los grupos de las materias que elegiste; agrégalos al horario
   o usa «Armar horarios» para que te proponga combinaciones sin choques.
3. «Editar mis materias» (arriba) vuelve a abrir el asistente cuando quieras.

Todo se guarda **solo en tu navegador** (localStorage): no hay cuentas ni servidor, y nadie más ve tus materias.

## Usarlo en tu computadora (con lo de LEO)

La web publicada no puede usar tu cookie de LEO (es una página estática). Para descargar la oferta más reciente
con tu sesión, corre el proyecto en tu compu. Necesitas [Node 20+](https://nodejs.org) y
[Python 3.10+](https://www.python.org) (sin Python la web funciona, pero sin «Actualizar desde LEO»).

```bash
git clone https://github.com/ByEmmanuel/own_schedule.git
cd own_schedule
npm run setup
```

`npm run setup` instala todo (dependencias de la web y un `.venv` con el scraper) y abre http://127.0.0.1:5173.
Las siguientes veces basta con `npm start`.

**Con Claude Code:** abre `claude` dentro de la carpeta y escribe `/setup` (o «configura el proyecto»).
Claude lo instala, abre la página y te dice cómo seguir. Las instrucciones que sigue están en `CLAUDE.md`.

### Traer la oferta de LEO

En la página: panel **«Oferta de LEO» → «Actualizar desde LEO»**. Pega ahí tu cookie (el diálogo explica cómo copiarla:
inicia sesión en https://leoalumnos.udg.mx → Oferta académica → F12 → Network → petición `horas-nrc` →
Request Headers → `Cookie`).

- La cookie solo se usa para esa descarga: no se guarda en archivos ni en el navegador.
- Pégala tú en la página. **No se la pases a Claude ni a nadie por chat**: es tu sesión de LEO.
- También por terminal: `./actualizar-oferta.sh 2027-A` (Linux/Mac).

## Desarrollo

```bash
npm start          # web local + puente a LEO, abre el navegador
npm run build      # genera dist/ para GitHub Pages (base /own_schedule/)
```

- `src/`: la web (React). La malla está en `src/data/curriculum.js`.
- `scraper/horaria.py`: extractor de la oferta de LEO (Python, solo `requests`).
- `leo-bridge.js`: puente local de Vite entre la página y el scraper (solo existe en `npm start` / `npm run dev`).

Cada push a `main` publica la web con GitHub Actions (`.github/workflows/deploy.yml`). Para actualizar la oferta
de la versión publicada, descárgala en local y haz commit de `public/oferta/`.
