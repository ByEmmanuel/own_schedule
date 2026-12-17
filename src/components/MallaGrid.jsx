import React from 'react';
import { STATUS_LABELS, ROMAN } from '../data/curriculum';
import { toneFor } from '../utils/tones';

/**
 * Malla curricular por semestre.
 * - Cursada: verde tenue.
 * - En el horario que armas: tinta oscura + franja del mismo color que su bloque del horario.
 * - Quieres llevarla y aún no está en el horario: hueco punteado amarillo.
 * - Te falta, pero más adelante: gris.
 * - La agenda coordinación: lila.
 */
export default function MallaGrid({ curriculum, matches, scheduledSubjects, onCycleStatus, compact = false }) {
  const semesters = [...new Set(curriculum.map(s => s.semester))];

  return (
    <div className={`malla ${compact ? 'malla-compact' : ''}`}>
      {semesters.map(sem => (
        <div key={sem} className="malla-col">
          <div className="malla-head">{compact ? `Sem ${ROMAN[sem]}` : `Semestre ${ROMAN[sem]}`}</div>
          {curriculum
            .filter(s => s.semester === sem)
            .map(s => {
              const match = s.status !== 'done' ? matches.get(s.id) : null;
              const tone = match ? toneFor(match, scheduledSubjects) : null;
              const state = match ? 'en horario' : STATUS_LABELS[s.status];
              // En optativas/selectivas se muestra qué materia concreta ocupa el hueco
              const filledWith = match && match.clave !== s.clave ? match.name : null;
              return (
                <button
                  key={s.id}
                  className={`malla-cell st-${s.status} ${match ? 'st-scheduled' : ''}`}
                  style={tone ? { '--tone': tone } : undefined}
                  onClick={() => onCycleStatus(s.id)}
                  title={`${s.clave} · ${s.name} · ${state}${match ? ` (NRC ${match.nrc})` : ''}\nClic para cambiar su estado`}
                >
                  <span className="malla-name">{s.name}</span>
                  {filledWith && <span className="malla-fill">{filledWith}</span>}
                  <span className="malla-meta">
                    {match ? <span>✓ NRC {match.nrc}</span> : <span>{s.clave}</span>}
                    <span>{s.credits} cr</span>
                  </span>
                </button>
              );
            })}
        </div>
      ))}
    </div>
  );
}

export function MallaLegend({ hint = true }) {
  return (
    <div className="legend">
      <span><i className="dot dot-done" /> {STATUS_LABELS.done}</span>
      <span><i className="dot dot-scheduled" /> En el horario que armas</span>
      <span><i className="dot dot-pending" /> Quieres llevarla (falta meterla al horario)</span>
      <span><i className="dot dot-falta" /> {STATUS_LABELS.falta}</span>
      <span><i className="dot dot-coord" /> {STATUS_LABELS.coordinacion}</span>
      {hint && <span className="legend-hint">Toca una materia para cambiar su estado</span>}
    </div>
  );
}
