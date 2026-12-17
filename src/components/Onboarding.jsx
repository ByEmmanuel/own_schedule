import React, { useEffect, useMemo, useState } from 'react';
import { CURRICULUM, ROMAN, DEFAULT_STATUS } from '../data/curriculum';

const STEPS = [
  {
    key: 'done',
    title: '¿Qué materias ya cursaste?',
    help: 'Toca cada materia que ya aprobaste. Toca el nombre del semestre para marcarlo completo.',
  },
  {
    key: 'pending',
    title: '¿Cuáles quieres llevar el próximo ciclo?',
    help: 'Toca las materias que quieres meter a tu horario. Las que ya cursaste aparecen en verde y no se pueden elegir.',
  },
  {
    key: 'resumen',
    title: 'Así queda tu carrera',
    help: 'Revisa que todo esté bien. Puedes cambiarlo cuando quieras con «Editar mis materias».',
  },
];

const credits = (list) => list.reduce((a, s) => a + s.credits, 0);
const semesters = [...new Set(CURRICULUM.map(s => s.semester))];

/**
 * Asistente para marcar la malla: cursadas → las que quiero llevar → resumen de lo que falta.
 * Devuelve en onFinish el mapa { id: estado } sin las materias en 'falta'.
 */
export default function Onboarding({ initial, canClose, onClose, onFinish }) {
  const [step, setStep] = useState(0);
  const [map, setMap] = useState(() => {
    const m = {};
    for (const s of initial || []) if (s.status !== DEFAULT_STATUS) m[s.id] = s.status;
    return m;
  });

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && canClose) onClose(); };
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [canClose, onClose]);

  const statusOf = (id) => map[id] ?? DEFAULT_STATUS;
  const set = (ids, status) => setMap(prev => {
    const next = { ...prev };
    for (const id of ids) {
      if (status === DEFAULT_STATUS) delete next[id];
      else next[id] = status;
    }
    return next;
  });

  const mode = STEPS[step].key;

  const toggle = (s) => {
    const st = statusOf(s.id);
    if (mode === 'done') set([s.id], st === 'done' ? DEFAULT_STATUS : 'done');
    else if (mode === 'pending' && st !== 'done') set([s.id], st === 'pending' ? DEFAULT_STATUS : 'pending');
  };

  const toggleSemester = (sem) => {
    const items = CURRICULUM.filter(s => s.semester === sem);
    if (mode === 'done') {
      const all = items.every(s => statusOf(s.id) === 'done');
      set(items.map(s => s.id), all ? DEFAULT_STATUS : 'done');
    } else if (mode === 'pending') {
      const free = items.filter(s => statusOf(s.id) !== 'done');
      const all = free.length && free.every(s => statusOf(s.id) === 'pending');
      set(free.map(s => s.id), all ? DEFAULT_STATUS : 'pending');
    }
  };

  const groups = useMemo(() => {
    const by = { done: [], pending: [], falta: [], coordinacion: [] };
    for (const s of CURRICULUM) by[map[s.id] ?? DEFAULT_STATUS].push(s);
    return by;
  }, [map]);
  const total = credits(CURRICULUM);
  const pct = (n) => `${((n / total) * 100).toFixed(0)}%`;

  const counter = mode === 'done'
    ? `${groups.done.length} cursadas · ${credits(groups.done)} créditos`
    : `${groups.pending.length} elegidas · ${credits(groups.pending)} créditos`;

  return (
    <div className="wiz-overlay" role="dialog" aria-modal="true" aria-labelledby="wiz-title">
      <div className="wiz">
        <header className="wiz-head">
          <div>
            {!initial && step === 0 && <p className="wiz-hello">¡Hola! Configura tu malla en 3 pasos para armar tu horario.</p>}
            <ol className="wiz-steps" aria-label="Pasos">
              {STEPS.map((s, i) => (
                <li key={s.key} className={i === step ? 'is-current' : i < step ? 'is-past' : ''}>
                  <button onClick={() => setStep(i)} aria-current={i === step ? 'step' : undefined}>
                    <span className="wiz-n">{i < step ? '✓' : i + 1}</span>
                    <span className="wiz-step-label">{['Cursadas', 'Quiero llevar', 'Resumen'][i]}</span>
                  </button>
                </li>
              ))}
            </ol>
            <h2 id="wiz-title">{STEPS[step].title}</h2>
            <p className="subtitle">{STEPS[step].help}</p>
          </div>
          {canClose && <button className="dialog-x" onClick={onClose} aria-label="Cerrar sin guardar">×</button>}
        </header>

        <div className="wiz-body">
          {mode !== 'resumen' ? (
            <div className="wiz-malla">
              {semesters.map(sem => (
                <div key={sem} className="malla-col">
                  <button className="wiz-sem" onClick={() => toggleSemester(sem)} title="Marcar o desmarcar todo el semestre">
                    Semestre {ROMAN[sem]}
                  </button>
                  {CURRICULUM.filter(s => s.semester === sem).map(s => {
                    const st = statusOf(s.id);
                    const locked = mode === 'pending' && st === 'done';
                    const on = st === mode;
                    return (
                      <button
                        key={s.id}
                        className={`malla-cell wiz-cell st-${st} ${on ? 'is-on' : ''} ${locked ? 'is-locked' : ''}`}
                        onClick={() => toggle(s)}
                        disabled={locked}
                        aria-pressed={on}
                      >
                        <span className="malla-name">{s.name}</span>
                        <span className="malla-meta">
                          <span>{s.clave}</span>
                          <span>{on ? '✓ ' : ''}{s.credits} cr</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          ) : (
            <div className="wiz-summary">
              <div className="progress">
                <div className="progress-done" style={{ width: pct(credits(groups.done)) }} />
                <div className="progress-next" style={{ width: pct(credits(groups.pending)) }} />
              </div>
              <p className="subtitle">
                Llevas {pct(credits(groups.done))} de la carrera. Si apruebas lo que quieres llevar, llegarás a{' '}
                {pct(credits(groups.done) + credits(groups.pending))}.
              </p>
              <div className="wiz-cols">
                <SummaryCol tone="done" title="Ya cursaste" list={groups.done} compact />
                <SummaryCol tone="pending" title="Quieres llevar" list={groups.pending}
                  empty="No elegiste ninguna. Regresa al paso 2 si quieres armar horario." />
                <SummaryCol tone="falta" title="Te faltarían después" list={[...groups.falta, ...groups.coordinacion]}
                  empty="¡Nada! Con esto terminas la carrera." />
              </div>
            </div>
          )}
        </div>

        <footer className="wiz-foot">
          <span className="wiz-counter">{mode !== 'resumen' && counter}</span>
          <div className="wiz-actions">
            {step > 0 && <button className="btn-secondary" onClick={() => setStep(step - 1)}>Atrás</button>}
            {step < STEPS.length - 1
              ? <button className="btn-primary" onClick={() => setStep(step + 1)}>Siguiente</button>
              : <button className="btn-primary" onClick={() => onFinish(map)}>Guardar y armar mi horario</button>}
          </div>
        </footer>
      </div>
    </div>
  );
}

function SummaryCol({ tone, title, list, empty, compact }) {
  const bySem = semesters.map(sem => [sem, list.filter(s => s.semester === sem)]).filter(([, l]) => l.length);
  return (
    <section className={`wiz-col wiz-col-${tone}`}>
      <h3>
        {title} <span className="pill">{list.length} · {credits(list)} cr</span>
      </h3>
      {list.length === 0 ? (
        <p className="empty-state">{empty || 'Ninguna todavía.'}</p>
      ) : compact ? (
        <p className="subtitle">
          {bySem.map(([sem, l]) => `Sem ${ROMAN[sem]}: ${l.length}`).join(' · ')}
        </p>
      ) : (
        bySem.map(([sem, l]) => (
          <div key={sem} className="wiz-sem-group">
            <strong>Semestre {ROMAN[sem]}</strong>
            <ul>
              {l.map(s => <li key={s.id}><span className="chip chip-clave">{s.clave}</span> {s.name}</li>)}
            </ul>
          </div>
        ))
      )}
    </section>
  );
}
