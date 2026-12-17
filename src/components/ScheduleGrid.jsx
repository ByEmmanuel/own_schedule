import React from 'react';
import SubjectCard from './SubjectCard';
import { toMinutes } from '../utils/parser';
import { toneFor as toneOf } from '../utils/tones';

const WEEKDAYS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes'];
const FIRST_HOUR = 7;
const LAST_BASE_HOUR = 19; // de 7:00 a 19:00 siempre se muestra

const pad = (h) => `${String(h).padStart(2, '0')}:00`;

export default function ScheduleGrid({ scheduledSubjects, onRemoveSubject, onDeleteSubject }) {
  const allSessions = scheduledSubjects.flatMap(s => s.schedules);

  // Sábado y horas nocturnas solo si alguna materia las usa
  const days = allSessions.some(s => s.fullDay === 'Sábado') ? [...WEEKDAYS, 'Sábado'] : WEEKDAYS;
  const latestEnd = Math.max(LAST_BASE_HOUR * 60, ...allSessions.map(s => toMinutes(s.endTime)));
  const earliest = Math.min(FIRST_HOUR * 60, ...allSessions.map(s => toMinutes(s.startTime)));
  const firstHour = Math.floor(earliest / 60);
  const blocks = [];
  for (let h = firstHour - ((firstHour - FIRST_HOUR) % 2 === 0 ? 0 : 1); h * 60 < latestEnd; h += 2) {
    blocks.push({ startHour: h, start: pad(h), end: `${String(h + 1).padStart(2, '0')}:55` });
  }

  // Una materia aparece en cada bloque de 2 h con el que se encima su sesión
  const getSubjectsForSlot = (day, blockStartHour) => {
    const from = blockStartHour * 60;
    const to = from + 120;
    return scheduledSubjects.filter(sub =>
      sub.schedules.some(s => s.fullDay === day && toMinutes(s.startTime) < to && from < toMinutes(s.endTime))
    );
  };

  const toneFor = (sub) => toneOf(sub, scheduledSubjects);

  return (
    <div className="schedule-container">
      <div
        className="schedule-grid"
        style={{
          gridTemplateColumns: `64px repeat(${days.length}, minmax(120px, 1fr))`,
          gridTemplateRows: `34px repeat(${blocks.length}, minmax(104px, 1fr))`,
        }}
      >
        <div className="grid-header time-col">Hora</div>
        {days.map(day => (
          <div key={day} className="grid-header day-col">{day}</div>
        ))}

        {blocks.map(block => (
          <React.Fragment key={block.startHour}>
            <div className="grid-cell time-label">
              <span>{block.start}</span>
              <span>{block.end}</span>
            </div>
            {days.map(day => (
              <div key={`${day}-${block.startHour}`} className="grid-cell slot">
                {getSubjectsForSlot(day, block.startHour).map(sub => (
                  <SubjectCard
                    key={sub.id}
                    subject={sub}
                    onAction={onRemoveSubject}
                    onDelete={onDeleteSubject}
                    actionType="remove"
                    isScheduled={true}
                    tone={toneFor(sub)}
                  />
                ))}
              </div>
            ))}
          </React.Fragment>
        ))}
      </div>
    </div>
  );
}
