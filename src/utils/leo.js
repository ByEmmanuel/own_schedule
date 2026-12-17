// Lee la oferta que genera el scraper de LEO (../leo_scraper, formato horarios_<ciclo>.json)
// y la convierte al formato de materia que usa el organizador.

const DIAS = {
  LUN: ['Lunes', 'L'],
  MAR: ['Martes', 'M'],
  MIE: ['Miércoles', 'Mi'],
  JUE: ['Jueves', 'J'],
  VIE: ['Viernes', 'V'],
  SAB: ['Sábado', 'S'],
  DOM: ['Domingo', 'D'],
};

export function sectionToSubject(sec, ciclo = null) {
  const schedules = [];
  for (const ses of sec.sesiones || []) {
    if (!ses.hora_inicio || !ses.hora_fin) continue;
    for (const dia of ses.dias || []) {
      const [fullDay, simplifiedDay] = DIAS[dia] || [dia, dia];
      schedules.push({
        rawDay: dia,
        fullDay,
        simplifiedDay,
        startTime: ses.hora_inicio,
        endTime: ses.hora_fin,
        place: [ses.edificio, ses.aula].filter(Boolean).join(' '),
      });
    }
  }
  return {
    id: String(sec.nrc),
    nrc: String(sec.nrc),
    clave: sec.clave ? String(sec.clave).toUpperCase() : null,
    name: sec.materia,
    professor: sec.profesores?.length ? sec.profesores.join(', ') : 'Sin asignar',
    seccion: sec.seccion ?? null,
    cupo: sec.cupo ?? null,
    disponibles: sec.disponibles ?? null,
    schedules,
    source: 'leo',
    ciclo,
  };
}

/** Datasets reales disponibles en public/oferta (los sintéticos de ejemplo se ignoran). */
export async function loadOfferIndex() {
  const res = await fetch(`${import.meta.env.BASE_URL}oferta/index.json`, { cache: 'no-store' });
  if (!res.ok) return [];
  const idx = await res.json();
  return (idx.datasets || []).filter(d => !d.sintetico);
}

export async function loadOffer(archivo) {
  if (!/^horarios_[\w-]+\.json$/.test(archivo)) throw new Error('Nombre de archivo de oferta no válido');
  const res = await fetch(`${import.meta.env.BASE_URL}oferta/${archivo}`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`No se pudo leer ${archivo} (HTTP ${res.status})`);
  return res.json();
}

/** Valida un JSON cargado a mano (formato del scraper). */
export function isOfferDocument(doc) {
  return !!doc && Array.isArray(doc.secciones) && typeof doc.meta === 'object';
}

const plain = (s = '') => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toUpperCase();

const fingerprint = (sub) =>
  JSON.stringify([plain(sub.name), sub.professor, sub.schedules.map(s => [s.fullDay, s.startTime, s.endTime, s.place])]);

/**
 * Pone al día una lista de materias (horario o grupos por elegir) con la oferta descargada.
 * - Si el NRC sigue en la oferta, toma los datos nuevos (profesor, horario, cupo).
 * - Si es de LEO, del mismo ciclo, y ya no aparece, la marca como `stale`.
 * Devuelve { list, changed, missing }.
 */
export function syncWithOffer(list, doc) {
  const ciclo = doc?.meta?.ciclo ?? null;
  const byNrc = new Map((doc?.secciones || []).map(s => [String(s.nrc), s]));
  // Si LEO aún no publica horarios en todo el ciclo, no hay nada que comparar en horas
  const published = (doc?.secciones || []).some(s => s.sesiones?.length);
  let changed = 0;
  let missing = 0;
  const next = list.map(sub => {
    const sec = byNrc.get(String(sub.nrc));
    if (sec) {
      const fresh = sectionToSubject(sec, ciclo);
      if (fresh.schedules.length === 0 && sub.schedules.length > 0) {
        const named = { ...sub, name: fresh.name || sub.name, clave: fresh.clave || sub.clave };
        if (!published) {
          // Oferta sin horarios todavía: se conserva tu horario, solo se corrige el nombre
          if (plain(named.name) !== plain(sub.name) || sub.stale) changed++;
          delete named.stale;
          return named;
        }
        // El ciclo ya tiene horarios pero este grupo ya no: se conserva el anterior y se avisa
        if (sub.stale !== 'sin-horario') changed++;
        return { ...named, stale: 'sin-horario' };
      }
      if (fingerprint(fresh) !== fingerprint(sub) || sub.stale) changed++;
      return { ...fresh, id: sub.id };
    }
    if (sub.source === 'leo' && sub.ciclo === ciclo && ciclo) {
      if (sub.stale !== 'fuera') missing++;
      return { ...sub, stale: 'fuera' };
    }
    return sub;
  });
  return { list: next, changed, missing };
}
