import React from 'react';
import { fmtMinutes, fmtDuration } from '../utils/generator';

// Barra en la pestaña «Horario» para cambiar entre los candidatos guardados
export default function CandidatePicker({ candidates, activeId, hasSchedule, onSelect, onGoBuild }) {
  if (candidates.length === 0) {
    return (
      <div className="candidate-picker is-empty">
        <span className="hint">
          Aún no tienes candidatos. Guarda los horarios que te gusten en «Armar horarios» y aquí podrás cambiar entre ellos.
        </span>
        <button className="btn-link" type="button" onClick={onGoBuild}>Ir a Armar horarios</button>
      </div>
    );
  }

  return (
    <div className="candidate-picker">
      <div className="candidate-picker-head">
        <strong>★ Candidatos</strong>
        <span className="hint">
          {activeId
            ? 'Toca otro para cambiar tu horario.'
            : hasSchedule
              ? 'Tu horario actual no coincide con ningún candidato.'
              : 'Toca uno para ponerlo como tu horario.'}
        </span>
      </div>
      <div className="candidate-chips" role="radiogroup" aria-label="Candidatos guardados">
        {candidates.map(c => (
          <button
            key={c.id}
            type="button"
            role="radio"
            aria-checked={c.id === activeId}
            className={`candidate-chip ${c.id === activeId ? 'active' : ''}`}
            onClick={() => c.id !== activeId && onSelect(c)}
            title={[...new Set(c.subjects.map(s => s.professor).filter(Boolean))].join('\n')}
          >
            <span className="candidate-chip-name">{c.id === activeId ? '● ' : ''}{c.label}</span>
            <span className="candidate-chip-meta">
              {c.stats.days} día{c.stats.days === 1 ? '' : 's'} · {fmtMinutes(c.stats.start)}–{fmtMinutes(c.stats.end)} · {fmtDuration(c.stats.gaps)}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
