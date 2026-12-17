// Generador de horarios: a partir de la oferta de LEO, un rango de horas, los días
// permitidos y una lista de materias, arma varias combinaciones sin choques.
//
// Cada materia pedida puede ser:
//   - opcional: entra si cabe (se intenta meter el mayor número posible)
//   - obligatoria (`required`): toda opción generada la incluye
//   - con profesor fijo (`professor`): solo se usan grupos de ese profesor
import { sectionToSubject } from './leo.js';
import { toMinutes, sessionsOverlap } from './parser.js';

export const DAY_OPTIONS = [
  { id: 'Lunes', short: 'Lun' },
  { id: 'Martes', short: 'Mar' },
  { id: 'Miércoles', short: 'Mié' },
  { id: 'Jueves', short: 'Jue' },
  { id: 'Viernes', short: 'Vie' },
  { id: 'Sábado', short: 'Sáb' },
];

export const SORT_OPTIONS = [
  { id: 'huecos', label: 'Menos horas muertas' },
  { id: 'dias', label: 'Menos días de ir' },
  { id: 'temprano', label: 'Salir más temprano' },
  { id: 'tarde', label: 'Entrar más tarde' },
];

const MAX_NODES = 250000; // tope de búsqueda para que la página nunca se congele
const POOL = 400; // combinaciones que se guardan antes de elegir las finales
const BREAK = 10; // minutos entre clases que no cuentan como hueco (07:00-08:55 → 09:00)

/** Grupos de la oferta agrupados por clave, ya en formato de materia. */
export function indexOffer(doc) {
  const byClave = new Map();
  const ciclo = doc?.meta?.ciclo ?? null;
  for (const sec of doc?.secciones || []) {
    const clave = String(sec.clave || '').toUpperCase();
    if (!clave) continue;
    if (!byClave.has(clave)) byClave.set(clave, []);
    byClave.get(clave).push(sectionToSubject(sec, ciclo));
  }
  return byClave;
}

/** Profesores que dan una materia, con cuántos grupos tiene cada uno. */
export function professorsFor(sections = []) {
  const count = new Map();
  for (const s of sections) count.set(s.professor, (count.get(s.professor) || 0) + 1);
  return [...count].sort((a, b) => a[0].localeCompare(b[0], 'es')).map(([name, n]) => ({ name, n }));
}

const fits = (sub, { from, to, days }) =>
  sub.schedules.length > 0 &&
  sub.schedules.every(s => days.has(s.fullDay) && toMinutes(s.startTime) >= from && toMinutes(s.endTime) <= to);

const clashes = (a, b) => a.schedules.some(x => b.schedules.some(y => sessionsOverlap(x, y)));

const timeKey = (sub) =>
  sub.schedules.map(s => `${s.fullDay}${s.startTime}${s.endTime}`).sort().join('|');

/**
 * Grupos que sirven para una materia pedida. Si dos grupos tienen el mismo profesor y
 * el mismo horario, se deja solo el de más lugares (no aportan opciones distintas).
 */
function candidatesFor(item, sections, range) {
  const best = new Map();
  for (const sub of sections) {
    if (item.professor && sub.professor !== item.professor) continue;
    if (!fits(sub, range)) continue;
    const key = `${sub.professor}#${timeKey(sub)}`;
    const cur = best.get(key);
    if (!cur || (sub.disponibles ?? -1) > (cur.disponibles ?? -1)) best.set(key, sub);
  }
  return [...best.values()];
}

/** Estadísticas de una combinación, para ordenar y para mostrarlas. */
export function describe(subjects) {
  const byDay = new Map();
  for (const sub of subjects) {
    for (const s of sub.schedules) {
      if (!byDay.has(s.fullDay)) byDay.set(s.fullDay, []);
      byDay.get(s.fullDay).push([toMinutes(s.startTime), toMinutes(s.endTime)]);
    }
  }
  let gaps = 0;
  let start = Infinity;
  let end = 0;
  let latestStartSum = 0;
  let earliestEndSum = 0;
  for (const list of byDay.values()) {
    list.sort((a, b) => a[0] - b[0]);
    for (let i = 1; i < list.length; i++) {
      const gap = list[i][0] - list[i - 1][1];
      if (gap > BREAK) gaps += gap;
    }
    start = Math.min(start, list[0][0]);
    end = Math.max(end, ...list.map(x => x[1]));
    latestStartSum += list[0][0];
    earliestEndSum += Math.max(...list.map(x => x[1]));
  }
  const days = byDay.size;
  return {
    days,
    gaps,
    start: Number.isFinite(start) ? start : null,
    end: end || null,
    avgStart: days ? latestStartSum / days : 0,
    avgEnd: days ? earliestEndSum / days : 0,
  };
}

function compare(sort) {
  const tie = (a, b) => a.stats.gaps - b.stats.gaps || a.stats.days - b.stats.days || b.free - a.free;
  const by = {
    huecos: (a, b) => a.stats.gaps - b.stats.gaps || a.stats.days - b.stats.days || b.free - a.free,
    dias: (a, b) => a.stats.days - b.stats.days || tie(a, b),
    temprano: (a, b) => a.stats.avgEnd - b.stats.avgEnd || tie(a, b),
    tarde: (a, b) => b.stats.avgStart - a.stats.avgStart || tie(a, b),
  }[sort] || ((a, b) => tie(a, b));
  // Primero, la que mete más materias de las pedidas
  return (a, b) => b.count - a.count || by(a, b);
}

/**
 * Arma opciones de horario.
 * @param {object} p
 * @param {Map}    p.offer      indexOffer(doc)
 * @param {Array}  p.items      [{ clave, name, required, professor }]
 * @param {number} p.from,p.to  rango en minutos (ej. 7*60 y 15*60)
 * @param {Array}  p.days       días permitidos (fullDay)
 * @param {Array}  p.fixed      materias que ya están en el horario y se respetan
 * @param {string} p.sort       criterio de SORT_OPTIONS
 * @param {number} p.limit      cuántas opciones devolver
 * @returns {{ options, problems, truncated }}
 */
export function generateSchedules({ offer, items, from, to, days, fixed = [], sort = 'huecos', limit = 6 }) {
  const range = { from, to, days: new Set(days) };
  const problems = [];
  const fixedClaves = new Set(fixed.map(s => s.clave).filter(Boolean));

  const work = [];
  for (const item of items) {
    if (fixedClaves.has(item.clave)) continue; // ya la tienes en tu horario
    const sections = offer.get(item.clave) || [];
    const usable = sections.filter(s => !fixed.some(f => clashes(s, f)));
    const cands = candidatesFor(item, usable, range);
    if (!cands.length) {
      let why;
      if (!sections.length) why = 'no se ofrece en este ciclo';
      else if (!sections.some(s => s.schedules.length)) why = 'sus grupos aún no tienen horario';
      else if (item.professor && !sections.some(s => s.professor === item.professor)) why = `${item.professor} no la da`;
      else if (item.professor) why = `ningún grupo de ${item.professor} cabe en el rango y días elegidos`;
      else if (candidatesFor(item, sections, range).length) why = 'todos sus grupos chocan con tu horario actual';
      else why = 'ningún grupo cabe en el rango y días elegidos';
      problems.push({ clave: item.clave, name: item.name, required: !!item.required, why });
      continue;
    }
    work.push({ ...item, cands });
  }

  if (problems.some(p => p.required)) return { options: [], problems, truncated: false };

  // Obligatorias primero y, dentro de cada tipo, las de menos grupos (podan antes)
  work.sort((a, b) => (b.required ? 1 : 0) - (a.required ? 1 : 0) || a.cands.length - b.cands.length);

  const cmp = compare(sort);
  const pool = [];
  const chosen = [...fixed];
  const picked = [];
  let nodes = 0;
  let truncated = false;
  let bestCount = 0;

  const worstKept = () => (pool.length < POOL ? -1 : pool[pool.length - 1].count);

  const record = () => {
    if (!picked.length) return;
    const subjects = [...picked];
    const free = subjects.reduce((n, s) => n + (s.disponibles ?? 0), 0);
    const entry = { subjects, count: subjects.length, stats: describe([...fixed, ...subjects]), free };
    bestCount = Math.max(bestCount, entry.count);
    if (pool.length >= POOL && cmp(entry, pool[pool.length - 1]) >= 0) return;
    // Inserción ordenada (búsqueda binaria) en lugar de reordenar todo cada vez
    let lo = 0;
    let hi = pool.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cmp(pool[mid], entry) <= 0) lo = mid + 1;
      else hi = mid;
    }
    pool.splice(lo, 0, entry);
    if (pool.length > POOL) pool.pop();
  };

  const dfs = (i) => {
    if (++nodes > MAX_NODES) { truncated = true; return; }
    // Poda: aunque cupieran todas las que faltan, no superaría a las que ya guardé
    if (picked.length + (work.length - i) < Math.max(worstKept(), bestCount - 1)) return;
    if (i === work.length) { record(); return; }
    const item = work[i];
    for (const c of item.cands) {
      if (chosen.some(o => clashes(c, o))) continue;
      chosen.push(c); picked.push(c);
      dfs(i + 1);
      chosen.pop(); picked.pop();
      if (truncated) return;
    }
    if (!item.required) dfs(i + 1);
  };
  dfs(0);

  const requiredLeft = work.filter(w => w.required).length;
  if (!pool.length && requiredLeft) {
    problems.push({ clave: null, name: null, required: true, why: 'las materias obligatorias chocan entre sí en ese rango: no hay combinación posible' });
  }

  // Variedad: se evita mostrar dos opciones que solo cambian el profesor de una materia
  const options = [];
  const seenTimes = new Set();
  for (const pass of [true, false]) {
    for (const entry of pool) {
      if (options.length >= limit) break;
      if (options.includes(entry)) continue;
      const tk = entry.subjects.map(s => `${s.clave}:${timeKey(s)}`).sort().join(';');
      if (pass && seenTimes.has(tk)) continue;
      seenTimes.add(tk);
      options.push(entry);
    }
  }
  options.sort(cmp);

  const askedKeys = new Set(work.map(w => w.clave));
  return {
    options: options.map((o, i) => ({
      ...o,
      id: `op${i + 1}`,
      missing: [...askedKeys].filter(k => !o.subjects.some(s => s.clave === k)).map(k => work.find(w => w.clave === k)),
    })),
    problems,
    truncated,
  };
}

export const fmtMinutes = (m) => (m == null ? '—' : `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`);

export function fmtDuration(m) {
  if (!m) return 'sin horas muertas';
  const h = Math.floor(m / 60);
  const min = m % 60;
  return `${h ? `${h} h` : ''}${h && min ? ' ' : ''}${min ? `${min} min` : ''} muertas`;
}
