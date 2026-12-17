import React from 'react';
import {
  OPTATIVE_MODULES,
  EXTRA_REQUIREMENTS,
} from '../data/curriculum';
import MallaGrid, { MallaLegend } from './MallaGrid';

export default function CareerTracker({
  curriculum,
  matches,
  scheduledSubjects,
  onCycleStatus,
  extras,
  onToggleExtra,
  onCopy,
  onReset,
}) {
  const extraTotal = EXTRA_REQUIREMENTS.reduce((a, r) => a + (r.credits || 0), 0);
  const extraDone = EXTRA_REQUIREMENTS.filter(r => extras[r.id]).reduce((a, r) => a + (r.credits || 0), 0);
  const totalCredits = curriculum.reduce((a, s) => a + s.credits, 0) + extraTotal;
  const doneCredits = curriculum.filter(s => s.status === 'done').reduce((a, s) => a + s.credits, 0) + extraDone;
  const inProgressCredits = curriculum
    .filter(s => s.status !== 'done' && matches.has(s.id))
    .reduce((a, s) => a + s.credits, 0);
  const doneCount = curriculum.filter(s => s.status === 'done').length;
  const pct = (n) => `${((n / totalCredits) * 100).toFixed(1)}%`;

  const optativeClavesTaken = new Set([...matches.values()].map(s => s.clave));

  return (
    <div className="career">
      <section className="career-summary">
        <div className="stats">
        <div className="stat">
          <span className="stat-value">{doneCredits}<small>/{totalCredits}</small></span>
          <span className="stat-label">créditos cursados</span>
        </div>
        <div className="stat">
          <span className="stat-value">{doneCount}<small>/{curriculum.length}</small></span>
          <span className="stat-label">materias cursadas</span>
        </div>
        <div className="stat">
          <span className="stat-value">{totalCredits - doneCredits}</span>
          <span className="stat-label">créditos restantes</span>
        </div>
        </div>
        <div className="progress-wrap">
          <div className="progress">
            <div className="progress-done" style={{ width: pct(doneCredits) }} />
            <div className="progress-next" style={{ width: pct(inProgressCredits) }} />
          </div>
          <div className="progress-legend">
            <span><i className="dot dot-done" /> Cursado {pct(doneCredits)}</span>
            <span><i className="dot dot-next" /> En tu horario +{pct(inProgressCredits)}</span>
            <span>Si apruebas lo de tu horario: {pct(doneCredits + inProgressCredits)}</span>
          </div>
        </div>
      </section>

      <MallaLegend />

      <MallaGrid
        curriculum={curriculum}
        matches={matches}
        scheduledSubjects={scheduledSubjects}
        onCycleStatus={onCycleStatus}
      />

      <div className="career-bottom">
        <section className="glass-sub">
          <h4>Opciones para Optativa</h4>
          <p className="subtitle">Toca una materia para copiar su clave. Conviene completar un mismo módulo.</p>
          <div className="modules">
            {OPTATIVE_MODULES.map(m => (
              <div key={m.name} className="module">
                <strong>{m.name}</strong>
                {m.subjects.map(sub => (
                  <button
                    key={sub.clave}
                    className={`module-item ${optativeClavesTaken.has(sub.clave) ? 'taken' : ''}`}
                    onClick={() => onCopy(sub.clave)}
                    title="Copiar clave"
                  >
                    <span className="chip chip-clave">{sub.clave}</span> {sub.name}
                  </button>
                ))}
              </div>
            ))}
          </div>
        </section>

        <section className="glass-sub">
          <h4>Otros requisitos de egreso</h4>
          {EXTRA_REQUIREMENTS.map(r => (
            <label key={r.id} className="extra">
              <input type="checkbox" checked={!!extras[r.id]} onChange={() => onToggleExtra(r.id)} />
              {r.name}{r.credits ? ` (${r.credits} créditos)` : ''}
            </label>
          ))}
          <button className="btn-link" onClick={onReset}>Restablecer estados de la malla</button>
        </section>
      </div>
    </div>
  );
}
