import React from 'react';

export default function ToSchedulePanel({ curriculum, matches, onCopy }) {
  const mine = curriculum.filter(s => s.status === 'pending');
  const coord = curriculum.filter(s => s.status === 'coordinacion');
  const scheduledCount = mine.filter(s => matches.has(s.id)).length;
  const missing = mine.filter(s => !matches.has(s.id));

  const copyAll = () => {
    const text = missing.map(s => `${s.clave}\t${s.name.toUpperCase()}`).join('\n');
    onCopy(text, `${missing.length} materia(s) copiadas`);
  };

  return (
    <div className="to-schedule glass-panel">
      <div className="section-title">
        <h3>Quiero llevar</h3>
        <span className="pill">{scheduledCount}/{mine.length} en horario</span>
      </div>
      <p className="subtitle">
        {mine.length
          ? 'Toca la clave o el nombre para copiarlo y buscarlo en la oferta.'
          : 'Aún no eliges materias para el próximo ciclo. Usa «Editar mis materias» arriba o toca la malla.'}
      </p>

      <ul className="todo-list">
        {mine.map(s => {
          const match = matches.get(s.id);
          return (
            <li key={s.id} className={`todo-item ${match ? 'is-done' : ''}`}>
              <span className="todo-check" aria-label={match ? 'En tu horario' : 'Sin agendar'}>{match ? '✓' : ''}</span>
              <button className="chip chip-clave" title="Copiar clave" onClick={() => onCopy(s.clave)}>
                {s.clave}
              </button>
              <button className="todo-name" title="Copiar nombre" onClick={() => onCopy(s.name.toUpperCase())}>
                <span>{s.name}</span>
                {match && <small>NRC {match.nrc} · {match.name}</small>}
                {!match && s.kind === 'optativa' && <small>Cualquier materia de un módulo, ver Mi carrera</small>}
              </button>
              <span className="todo-credits">{s.credits} cr</span>
            </li>
          );
        })}
      </ul>

      {missing.length > 0 && (
        <button className="btn-secondary" onClick={copyAll}>Copiar las {missing.length} que faltan</button>
      )}

      {coord.length > 0 && (
        <>
          <h4 className="coord-title">Las agenda coordinación</h4>
          <ul className="todo-list">
            {coord.map(s => (
              <li key={s.id} className="todo-item is-coord">
                <span className="todo-check" aria-hidden />
                <span className="chip chip-clave">{s.clave}</span>
                <span className="todo-name static"><span>{s.name}</span></span>
                <span className="todo-credits">{s.credits} cr</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
