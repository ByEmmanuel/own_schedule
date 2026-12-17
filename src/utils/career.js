import { OPTATIVE_CLAVES, SELECTIVE_CLAVES } from '../data/curriculum.js';

const normalize = (str = '') =>
  str
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9 ]/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

/**
 * Relaciona las materias de la malla que me faltan con las que ya están en el horario.
 * Devuelve un Map<curriculumId, scheduledSubject>.
 */
export function matchScheduled(curriculum, scheduledSubjects) {
  const result = new Map();
  const used = new Set();
  const missing = curriculum.filter(s => s.status !== 'done');

  const take = (item, predicate) => {
    const found = scheduledSubjects.find(sub => !used.has(sub.id) && predicate(sub));
    if (found) {
      used.add(found.id);
      result.set(item.id, found);
    }
  };

  // 1) Coincidencia exacta por clave o nombre
  for (const item of missing) {
    take(item, sub =>
      (sub.clave && sub.clave === item.clave) || normalize(sub.name) === normalize(item.name)
    );
  }

  // 2) Optativas / selectivas: cualquier materia válida ocupa el siguiente hueco libre
  for (const item of missing) {
    if (result.has(item.id)) continue;
    if (item.kind === 'optativa') take(item, sub => sub.clave && OPTATIVE_CLAVES.has(sub.clave));
    if (item.kind === 'selectiva') take(item, sub => sub.clave && SELECTIVE_CLAVES.has(sub.clave));
  }

  return result;
}

export async function copyToClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  }
}

export function loadState(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export function saveState(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* almacenamiento lleno o bloqueado: se ignora */
  }
}
