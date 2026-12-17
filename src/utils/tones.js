// Marcatextos del horario: cada materia agendada tiene uno; la malla usa el mismo
// para que se vea qué bloque del horario corresponde a qué materia de la carrera.
export const TONES = [
  'var(--hl-yellow)', 'var(--hl-blue)', 'var(--hl-pink)', 'var(--hl-green)',
  'var(--hl-orange)', 'var(--hl-lilac)', 'var(--hl-mint)',
];

export function toneFor(subject, scheduledSubjects) {
  const i = scheduledSubjects.findIndex(s => s.id === subject.id);
  return i < 0 ? null : TONES[i % TONES.length];
}
