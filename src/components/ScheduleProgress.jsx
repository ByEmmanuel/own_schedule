import React, { useState } from 'react';
import MallaGrid, { MallaLegend } from './MallaGrid';

export default function ScheduleProgress({ curriculum, matches, scheduledSubjects, onCycleStatus }) {
  const [onlyPending, setOnlyPending] = useState(true);

  const mine = curriculum.filter(s => s.status === 'pending');
  const inSchedule = mine.filter(s => matches.has(s.id));
  const missing = mine.filter(s => !matches.has(s.id));
  const coord = curriculum.filter(s => s.status === 'coordinacion');
  const later = curriculum.filter(s => s.status === 'falta');
  const credits = (list) => list.reduce((a, s) => a + s.credits, 0);

  // Semestres donde todavía hay algo por cursar
  const visible = onlyPending
    ? (() => {
        const sems = new Set(curriculum.filter(s => s.status !== 'done').map(s => s.semester));
        return curriculum.filter(s => sems.has(s.semester));
      })()
    : curriculum;

  return (
    <section className="schedule-progress">
      <div className="sp-head">
        <h2>Tu malla con este horario</h2>
        <label className="sp-toggle">
          <input type="checkbox" checked={onlyPending} onChange={e => setOnlyPending(e.target.checked)} />
          Solo semestres con materias pendientes
        </label>
      </div>

      <div className="sp-stats">
        <div className="sp-stat is-in">
          <strong>{inSchedule.length}</strong>
          <span>en tu horario · {credits(inSchedule)} cr</span>
        </div>
        <div className="sp-stat is-missing">
          <strong>{missing.length}</strong>
          <span>quieres llevar y faltan en el horario · {credits(missing)} cr</span>
        </div>
        <div className="sp-stat is-later">
          <strong>{later.length}</strong>
          <span>te faltan para más adelante · {credits(later)} cr</span>
        </div>
        {coord.length > 0 && (
          <div className="sp-stat is-coord">
            <strong>{coord.length}</strong>
            <span>las agenda coordinación</span>
          </div>
        )}
      </div>

      {missing.length > 0 && (
        <p className="sp-missing">
          <b>Te falta meter al horario:</b> {missing.map(s => s.name).join(', ')}.
        </p>
      )}
      {missing.length === 0 && mine.length > 0 && (
        <p className="sp-missing">Ya metiste todas las materias que te tocan agendar.</p>
      )}

      <MallaLegend />
      <MallaGrid
        curriculum={visible}
        matches={matches}
        scheduledSubjects={scheduledSubjects}
        onCycleStatus={onCycleStatus}
        compact
      />
    </section>
  );
}
