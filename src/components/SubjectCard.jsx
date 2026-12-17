import React from 'react';

export default function SubjectCard({ subject, onAction, actionType, onDelete, isScheduled = false, tone }) {
  // Agrupar horarios por hora para hacerlos más compactos (ej: L, Mi 07:00)
  const timeMap = {};
  subject.schedules.forEach(s => {
    if (!timeMap[s.startTime]) timeMap[s.startTime] = [];
    if (!timeMap[s.startTime].includes(s.simplifiedDay)) timeMap[s.startTime].push(s.simplifiedDay);
  });

  const simplifiedText = Object.entries(timeMap)
    .map(([time, days]) => `${days.join(', ')} ${time}`)
    .join('  ·  ');

  return (
    <div
      className={`subject-card ${isScheduled ? 'scheduled' : 'pending'} ${subject.stale ? 'is-stale' : ''}`}
      style={tone ? { '--hl': tone } : undefined}
    >
      <div className="card-header">
        <h4 title={subject.name}>{subject.name}</h4>
        <span className="nrc-badge" title="NRC">{subject.nrc}</span>
      </div>
      <div className="card-body">
        <p className="professor" title={subject.professor}>{subject.professor}</p>
        <p className="schedule-simplified">{simplifiedText}</p>
        {subject.stale === 'fuera' && <p className="stale-note">Ya no aparece en la oferta de LEO</p>}
        {subject.stale === 'sin-horario' && <p className="stale-note">LEO le quitó el horario</p>}
      </div>
      <div className="card-actions">
        {onAction && (
          <button
            className={`btn-action btn-${actionType}`}
            onClick={() => onAction(subject)}
            title={actionType === 'add' ? 'Agregar al horario' : 'Quitar del horario (vuelve a grupos por elegir)'}
          >
            {actionType === 'add' ? 'Agregar al horario' : 'Quitar'}
          </button>
        )}
        {onDelete && !isScheduled && (
          <button className="btn-action btn-delete" onClick={() => onDelete(subject)} title="Descartar este grupo">
            Descartar
          </button>
        )}
      </div>
    </div>
  );
}
