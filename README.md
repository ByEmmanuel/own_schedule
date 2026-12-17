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

## Desarrollo

```bash
npm install
npm run dev        # http://127.0.0.1:5173
npm run build      # genera dist/ para GitHub Pages (base /own_schedule/)
```

Cada push a `main` publica la web con GitHub Actions (`.github/workflows/deploy.yml`).

### Actualizar la oferta

La oferta vive en `public/oferta/` y la genera el scraper `leo_scraper` (no incluido):

```bash
./actualizar-oferta.sh 2027-A
```

En `npm run dev` también aparece el botón «Actualizar desde LEO», que usa ese scraper localmente.
En la web publicada ese botón no existe: sube los JSON nuevos de `public/oferta/` y haz push.
