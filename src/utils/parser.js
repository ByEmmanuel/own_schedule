import { NAME_BY_CLAVE } from '../data/curriculum.js';

const CLAVE_RE = /^[A-Z]{1,3}\d{3,4}$/i;
const DAY_RE = /^(Lun\.|Mar\.|Mié\.|Jue\.|Vie\.|Sáb\.|Dom\.)/;

// ¿La línea anterior al NRC puede ser el nombre de la materia?
function looksLikeTitle(line) {
  if (!line) return false;
  if (/^\d{5,6}\s+/.test(line) || line.startsWith('•') || DAY_RE.test(line)) return false;
  if (/\d{1,2}\/\w{3}\/\d{4}/.test(line)) return false; // rango de fechas 17/ago/2026 - ...
  return /\p{L}{3,}/u.test(line);
}

export function parseRawSubjects(rawText) {
  if (!rawText || !rawText.trim()) return [];
  
  const lines = rawText.split('\n').map(l => l.trim()).filter(l => l.length > 0);
  const subjects = [];
  let currentSubject = null;
  
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    
    // Si encontramos una línea que empieza con 5 o 6 números (NRC)
    // Formato: NRC  CLAVE  NOMBRE DE LA MATERIA  [cupo como 0/0]
    if (/^\d{5,6}\s+/.test(line)) {
      const parts = line.split(/\s+/);
      const nrc = parts[0];
      const hasClave = CLAVE_RE.test(parts[1] || '');
      const clave = hasClave ? parts[1].toUpperCase() : null;
      const nameTokens = parts.slice(hasClave ? 2 : 1);
      // Solo se quita el cupo si de verdad viene al final (ej. 0/0, 12/40)
      while (nameTokens.length && /^\d+\/\d+$/.test(nameTokens[nameTokens.length - 1])) nameTokens.pop();
      const sameLineName = nameTokens.join(' ').trim();
      const prev = i > 0 ? lines[i - 1] : '';
      const catalogName = clave && NAME_BY_CLAVE.get(clave);
      const name =
        sameLineName ||
        (looksLikeTitle(prev) ? prev : '') ||
        (catalogName ? catalogName.toUpperCase() : '') ||
        clave ||
        `NRC ${nrc}`;

      currentSubject = {
        id: crypto.randomUUID(),
        name: name,
        nrc: nrc,
        clave,
        professor: 'Sin asignar',
        schedules: []
      };
      subjects.push(currentSubject);
    } 
    // Si encontramos al profesor
    else if (line.startsWith('•') && currentSubject) {
      currentSubject.professor = line.replace('•', '').trim();
    } 
    // Si encontramos horarios
    else if (/^(Lun\.|Mar\.|Mié\.|Jue\.|Vie\.|Sáb\.|Dom\.)\s+\d{2}:\d{2}-\d{2}:\d{2}/.test(line) && currentSubject) {
      const parts = line.split(/\s+/);
      const dayMap = {
        'Lun.': 'L',
        'Mar.': 'M',
        'Mié.': 'Mi',
        'Jue.': 'J',
        'Vie.': 'V',
        'Sáb.': 'S',
        'Dom.': 'D'
      };
      const dayLetterMap = {
        'Lun.': 'Lunes',
        'Mar.': 'Martes',
        'Mié.': 'Miércoles',
        'Jue.': 'Jueves',
        'Vie.': 'Viernes',
        'Sáb.': 'Sábado',
        'Dom.': 'Domingo'
      };
      
      const timePart = parts[1]; // "07:00-08:55"
      const [start, end] = timePart.split('-');
      
      currentSubject.schedules.push({
        rawDay: parts[0],
        fullDay: dayLetterMap[parts[0]] || parts[0],
        simplifiedDay: dayMap[parts[0]] || parts[0],
        startTime: start,
        endTime: end
      });
    }
  }
  
  return subjects;
}

export function getBlockIndex(startTime) {
  const hour = parseInt(startTime.split(':')[0], 10);
  if (hour >= 7 && hour < 9) return 7;
  if (hour >= 9 && hour < 11) return 9;
  if (hour >= 11 && hour < 13) return 11;
  if (hour >= 13 && hour < 15) return 13;
  if (hour >= 15 && hour < 17) return 15;
  if (hour >= 17 && hour < 19) return 17;
  return null;
}

export const toMinutes = (hhmm) => {
  const [h, m] = String(hhmm).split(':').map(Number);
  return h * 60 + (m || 0);
};

/** ¿Dos sesiones del mismo día se enciman? (intervalos [inicio, fin)) */
export function sessionsOverlap(a, b) {
  return (
    a.fullDay === b.fullDay &&
    toMinutes(a.startTime) < toMinutes(b.endTime) &&
    toMinutes(b.startTime) < toMinutes(a.endTime)
  );
}

/** Devuelve la primera materia agendada que choca con `subject`, o null. */
export function findCollision(subject, scheduledSubjects) {
  for (const other of scheduledSubjects) {
    if (other.id === subject.id) continue;
    if (subject.schedules.some(a => other.schedules.some(b => sessionsOverlap(a, b)))) return other;
  }
  return null;
}

const normName = (s = '') =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toUpperCase();

/**
 * Repara materias guardadas con el error anterior del lector, que cortaba la última
 * palabra del nombre (o lo dejaba vacío). Si el nombre guardado es un pedazo del nombre
 * oficial de esa clave, se usa el oficial. También quita la marca «sin horario» que la
 * sincronización ponía por error cuando la oferta aún no publicaba horarios.
 */
export function repairStoredSubject(sub) {
  let next = sub;
  const official = sub.clave && NAME_BY_CLAVE.get(sub.clave);
  if (official) {
    const have = normName(sub.name);
    const want = normName(official);
    if (!have || have === sub.clave || (have !== want && want.startsWith(have))) {
      next = { ...next, name: official.toUpperCase() };
    }
  }
  if (next.stale === 'sin-horario') {
    next = { ...next };
    delete next.stale;
  }
  return next;
}
