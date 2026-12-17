import React, { useEffect, useMemo, useState } from 'react';
import ScheduleGrid from './ScheduleGrid';
import { loadState, saveState } from '../utils/career';
import {
  DAY_OPTIONS, SORT_OPTIONS, indexOffer, professorsFor, generateSchedules, fmtMinutes, fmtDuration,
} from '../utils/generator';
import { OPTATIVE_CLAVES } from '../data/curriculum';
import { toMinutes as toMin } from '../utils/parser';

const HOURS = Array.from({ length: 16 }, (_, i) => i + 7); // 07 … 22
const pad = (h) => `${String(h).padStart(2, '0')}:00`;
const norm = (s = '') => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const DEFAULTS = {
  picks: [],
  from: 7,
  to: 15,
  days: ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes'],
  keepCurrent: false,
  sort: 'huecos',
  limit: 6,
};

const daysText = (sub) => {
  const byTime = new Map();
  for (const s of sub.schedules) {
    const k = `${s.startTime}–${s.endTime}`;
    if (!byTime.has(k)) byTime.set(k, []);
    if (!byTime.get(k).includes(s.simplifiedDay)) byTime.get(k).push(s.simplifiedDay);
  }
  return [...byTime].map(([k, d]) => `${d.join(', ')} ${k}`).join(' / ');
};

export default function ScheduleBuilder({ offerDoc, curriculum, scheduledSubjects, onApply, onCopy, candidates, setCandidates }) {
  const [cfg, setCfg] = useState(() => ({ ...DEFAULTS, ...loadState('om.generator', {}) }));
  const [query, setQuery] = useState('');
  const [result, setResult] = useState(null);
  const [activeId, setActiveId] = useState(null);

  useEffect(() => saveState('om.generator', cfg), [cfg]);
  const set = (patch) => setCfg(c => ({ ...c, ...patch }));

  const offer = useMemo(() => indexOffer(offerDoc), [offerDoc]);
  const hasTimes = useMemo(() => [...offer.values()].some(l => l.some(s => s.schedules.length)), [offer]);

  // Sugerencias: lo que te falta de la malla y que sí se ofrece
  const suggestions = useMemo(() => {
    const mine = curriculum.filter(s => s.status === 'pending');
    const list = mine
      .filter(s => s.kind !== 'optativa' && s.kind !== 'selectiva')
      .map(s => ({ clave: s.clave, name: s.name, n: offer.get(s.clave)?.length || 0 }));
    if (mine.some(s => s.kind === 'optativa')) {
      for (const c of OPTATIVE_CLAVES) {
        const secs = offer.get(c);
        if (secs?.length) list.push({ clave: c, name: secs[0].name, n: secs.length, optativa: true });
      }
    }
    return list;
  }, [curriculum, offer]);

  const searchResults = useMemo(() => {
    const q = norm(query.trim());
    if (q.length < 3) return [];
    const out = [];
    for (const [clave, secs] of offer) {
      if (norm(`${clave} ${secs[0].name}`).includes(q)) out.push({ clave, name: secs[0].name, n: secs.length });
      if (out.length >= 25) break;
    }
    return out;
  }, [offer, query]);

  const picked = new Set(cfg.picks.map(p => p.clave));

  const addPick = (s) => {
    if (picked.has(s.clave)) return;
    set({ picks: [...cfg.picks, { clave: s.clave, name: s.name, required: false, professor: null }] });
  };
  const updatePick = (clave, patch) => set({ picks: cfg.picks.map(p => (p.clave === clave ? { ...p, ...patch } : p)) });
  const removePick = (clave) => set({ picks: cfg.picks.filter(p => p.clave !== clave) });
  const toggleDay = (d) =>
    set({ days: cfg.days.includes(d) ? cfg.days.filter(x => x !== d) : DAY_OPTIONS.map(o => o.id).filter(x => x === d || cfg.days.includes(x)) });

  const range = { from: cfg.from * 60, to: cfg.to * 60, days: new Set(cfg.days) };
  const inRange = (sub) =>
    sub.schedules.length > 0 &&
    sub.schedules.every(s => range.days.has(s.fullDay) && toMin(s.startTime) >= range.from && toMin(s.endTime) <= range.to);

  const canGenerate = cfg.picks.length > 0 && cfg.days.length > 0 && cfg.to > cfg.from;

  const generate = () => {
    const r = generateSchedules({
      offer,
      items: cfg.picks,
      from: range.from,
      to: range.to,
      days: cfg.days,
      fixed: cfg.keepCurrent ? scheduledSubjects.filter(s => s.schedules.length) : [],
      sort: cfg.sort,
      limit: cfg.limit,
    });
    setResult(r);
    setActiveId(r.options[0]?.id ?? null);
  };

  const nrcKey = (subjects) => subjects.map(x => x.nrc).sort().join(',');

  // Al verlo de nuevo, cada grupo guardado toma los datos actuales de la oferta (cupo, horario)
  const refresh = (sub) => offer.get(sub.clave)?.find(x => x.nrc === sub.nrc) || { ...sub, gone: offer.size > 0 };

  const savedActive = candidates.find(c => c.id === activeId);
  const genActive = result?.options.find(o => o.id === activeId);
  const active = savedActive
    ? { ...savedActive, subjects: savedActive.subjects.map(refresh), missing: savedActive.missing.map(name => ({ name })) }
    : genActive || null;
  const activeKeepCurrent = savedActive ? savedActive.keepCurrent : cfg.keepCurrent;
  const previewSubjects = active ? [...(activeKeepCurrent ? scheduledSubjects : []), ...active.subjects] : [];
  const savedKeys = new Set(candidates.map(c => nrcKey(c.subjects)));
  const activeSaved = active && savedKeys.has(nrcKey(active.subjects));

  const saveCandidate = (o) => {
    if (savedKeys.has(nrcKey(o.subjects))) return;
    const n = candidates.length + 1;
    const c = {
      id: `cand-${Date.now()}`,
      label: `Candidato ${n}`,
      savedAt: new Date().toISOString(),
      keepCurrent: cfg.keepCurrent,
      // si la opción se armó respetando tu horario, se guarda también esa base para poder elegirla completa
      fixed: cfg.keepCurrent ? scheduledSubjects.filter(x => !o.subjects.some(y => y.nrc === x.nrc)) : [],
      subjects: o.subjects,
      missing: o.missing.map(m => m.name),
      count: o.count,
      stats: o.stats,
    };
    setCandidates(prev => [...prev, c]);
  };
  const removeCandidate = (id) => {
    setCandidates(prev => prev.filter(c => c.id !== id));
    if (activeId === id) setActiveId(result?.options[0]?.id ?? null);
  };
  const renameCandidate = (id, label) => setCandidates(prev => prev.map(c => (c.id === id ? { ...c, label } : c)));

  const profsText = (subjects) => [...new Set(subjects.map(x => x.professor).filter(Boolean))]
    .map(p => p.split(' ').slice(0, 2).join(' ')).join(' · ');

  return (
    <div className="builder">
      <p className="subtitle">
        Dime en qué horas puedes ir y qué materias quieres; te armo varias opciones sin choques con la oferta de LEO.
        Marca <strong>Debe ir</strong> en las que no pueden faltar y, si quieres, elige al profesor.
      </p>

      {!offerDoc && <div className="notice">Aún no hay oferta cargada. Descárgala en «Oferta de LEO» (panel derecho).</div>}
      {offerDoc && !hasTimes && (
        <div className="notice">
          La oferta {offerDoc.meta?.ciclo ? `${offerDoc.meta.ciclo} ` : ''}todavía no trae horarios publicados, así que no se pueden armar
          opciones. Puedes ir eligiendo materias y profesores; cuando LEO publique horarios, usa «Actualizar desde LEO» y genera.
        </div>
      )}

      <div className="builder-config">
        {/* 1. Rango */}
        <section className="builder-step">
          <h3><span className="step-n">1</span> ¿Cuándo puedes ir?</h3>
          <div className="builder-range">
            <label>
              Desde
              <select className="leo-select" value={cfg.from} onChange={e => set({ from: Number(e.target.value) })}>
                {HOURS.slice(0, -1).map(h => <option key={h} value={h}>{pad(h)}</option>)}
              </select>
            </label>
            <label>
              Hasta
              <select className="leo-select" value={cfg.to} onChange={e => set({ to: Number(e.target.value) })}>
                {HOURS.slice(1).map(h => <option key={h} value={h} disabled={h <= cfg.from}>{pad(h)}</option>)}
              </select>
            </label>
          </div>
          <div className="day-toggles" role="group" aria-label="Días">
            {DAY_OPTIONS.map(d => (
              <button
                key={d.id}
                type="button"
                className={`day-toggle ${cfg.days.includes(d.id) ? 'on' : ''}`}
                aria-pressed={cfg.days.includes(d.id)}
                onClick={() => toggleDay(d.id)}
              >
                {d.short}
              </button>
            ))}
          </div>
          {cfg.to <= cfg.from && <p className="field-error">La hora final debe ser después de la inicial.</p>}
          {cfg.days.length === 0 && <p className="field-error">Elige al menos un día.</p>}
          <label className="check-line">
            <input type="checkbox" checked={cfg.keepCurrent} onChange={e => set({ keepCurrent: e.target.checked })} />
            Respetar lo que ya tengo en mi horario ({scheduledSubjects.length})
          </label>
        </section>

        {/* 2. Materias */}
        <section className="builder-step">
          <h3><span className="step-n">2</span> ¿Qué materias?</h3>
          {suggestions.length > 0 && (
            <>
              <p className="hint">Te faltan (toca para agregar):</p>
              <div className="suggest-list">
                {suggestions.map(s => (
                  <button
                    key={s.clave}
                    type="button"
                    className={`suggest ${picked.has(s.clave) ? 'is-picked' : ''}`}
                    disabled={!s.n || picked.has(s.clave)}
                    title={s.n ? `${s.n} grupos en la oferta` : 'No se ofrece en este ciclo'}
                    onClick={() => addPick(s)}
                  >
                    <span className="chip">{s.clave}</span> {s.name}
                    {s.optativa && <em> · optativa</em>}
                    {!s.n && <em> · no se ofrece</em>}
                  </button>
                ))}
              </div>
            </>
          )}
          <input
            type="search"
            className="leo-input"
            placeholder="Buscar otra materia por nombre o clave (mín. 3 letras)"
            value={query}
            onChange={e => setQuery(e.target.value)}
          />
          {query.trim().length >= 3 && (
            <ul className="search-drop">
              {searchResults.length === 0 && <li className="empty-state">Nada coincide con «{query}».</li>}
              {searchResults.map(s => (
                <li key={s.clave}>
                  <button type="button" disabled={picked.has(s.clave)} onClick={() => { addPick(s); setQuery(''); }}>
                    <span className="chip">{s.clave}</span> {s.name} <span className="leo-count">{s.n} grupos</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {cfg.picks.length > 0 && (
        <section className="builder-step">
          <div className="section-title">
            <h3><span className="step-n">3</span> Tus materias ({cfg.picks.length})</h3>
            <button className="btn-link" type="button" onClick={() => set({ picks: [] })}>Quitar todas</button>
          </div>
          <ul className="pick-list">
            {cfg.picks.map(p => {
              const secs = offer.get(p.clave) || [];
              const profs = professorsFor(secs);
              const fitting = secs.filter(s => (!p.professor || s.professor === p.professor) && inRange(s)).length;
              return (
                <li key={p.clave} className={`pick ${p.required ? 'is-required' : ''}`}>
                  <div className="pick-name">
                    <span className="chip">{p.clave}</span>
                    <span title={p.name}>{p.name}</span>
                  </div>
                  <label className="must-toggle" title="Toda opción generada la incluirá">
                    <input type="checkbox" checked={p.required} onChange={e => updatePick(p.clave, { required: e.target.checked })} />
                    Debe ir
                  </label>
                  <select
                    className="leo-select pick-prof"
                    value={p.professor ?? ''}
                    onChange={e => updatePick(p.clave, { professor: e.target.value || null })}
                  >
                    <option value="">Cualquier profesor</option>
                    {profs.map(pr => <option key={pr.name} value={pr.name}>{pr.name}{pr.n > 1 ? ` (${pr.n} grupos)` : ''}</option>)}
                    {p.professor && !profs.some(pr => pr.name === p.professor) && (
                      <option value={p.professor}>{p.professor} (ya no aparece)</option>
                    )}
                  </select>
                  <span className={`pick-fit ${fitting ? '' : 'is-none'}`}>
                    {!secs.length ? 'No se ofrece' : fitting ? `${fitting} grupo${fitting > 1 ? 's' : ''} en tu rango` : 'Ninguno en tu rango'}
                  </span>
                  <button className="pick-remove" type="button" aria-label={`Quitar ${p.name}`} onClick={() => removePick(p.clave)}>×</button>
                </li>
              );
            })}
          </ul>

          <div className="builder-go">
            <label>
              Ordenar por
              <select className="leo-select" value={cfg.sort} onChange={e => set({ sort: e.target.value })}>
                {SORT_OPTIONS.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
              </select>
            </label>
            <label>
              Opciones
              <select className="leo-select" value={cfg.limit} onChange={e => set({ limit: Number(e.target.value) })}>
                {[3, 6, 9, 12].map(n => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
            <button className="btn-primary" type="button" disabled={!canGenerate || !hasTimes} onClick={generate}>
              Generar opciones
            </button>
          </div>
        </section>
      )}

      {candidates.length > 0 && (
        <section className="builder-step saved-candidates">
          <div className="section-title">
            <h3>★ Candidatos guardados ({candidates.length})</h3>
            <span className="hint">Se quedan aunque vuelvas a generar. También puedes cambiar entre ellos desde la pestaña «Horario».</span>
          </div>
          <div className="option-list">
            {candidates.map(c => (
              <div key={c.id} className="candidate-wrap">
                <button
                  className={`option-card candidate ${c.id === activeId ? 'active' : ''}`}
                  onClick={() => setActiveId(c.id)}
                  title={profsText(c.subjects)}
                >
                  <span className="option-title">★ {c.label}</span>
                  <span>{c.count} materia{c.count === 1 ? '' : 's'}</span>
                  <span>{c.stats.days} día{c.stats.days === 1 ? '' : 's'} · {fmtMinutes(c.stats.start)}–{fmtMinutes(c.stats.end)}</span>
                  <span className={c.stats.gaps ? '' : 'is-good'}>{fmtDuration(c.stats.gaps)}</span>
                  <span className="candidate-profs">{profsText(c.subjects)}</span>
                </button>
                <button
                  className="candidate-remove"
                  type="button"
                  aria-label={`Quitar ${c.label}`}
                  title="Quitar de candidatos"
                  onClick={() => removeCandidate(c.id)}
                >×</button>
              </div>
            ))}
          </div>
        </section>
      )}

      {result && (
        <section className="builder-results">
          {result.problems.length > 0 && (
            <div className={`notice ${result.options.length ? '' : 'notice-error'}`}>
              {result.options.length === 0 && <strong>No se pudo armar ningún horario. </strong>}
              <ul className="problem-list">
                {result.problems.map((p, i) => (
                  <li key={i}>
                    {p.name ? <><strong>{p.name}</strong>{p.required ? ' (debe ir)' : ''}: </> : ''}{p.why}.
                  </li>
                ))}
              </ul>
              {result.options.length === 0 && <span>Prueba ampliar el rango de horas, agregar días o quitar el profesor fijo.</span>}
            </div>
          )}
          {result.truncated && (
            <p className="hint">Hay demasiadas combinaciones; se muestran las mejores que encontré. Marca más materias como «Debe ir» o fija profesores para afinar.</p>
          )}

          {result.options.length > 0 && (
            <>
              <h3>Opciones ({result.options.length})</h3>
              <div className="option-list" role="tablist">
                {result.options.map((o, i) => (
                  <button
                    key={o.id}
                    role="tab"
                    aria-selected={o.id === activeId}
                    className={`option-card ${o.id === activeId ? 'active' : ''}`}
                    onClick={() => setActiveId(o.id)}
                  >
                    <span className="option-title">Opción {i + 1}{savedKeys.has(nrcKey(o.subjects)) ? ' ★' : ''}</span>
                    <span>{o.count} de {o.count + o.missing.length} materias</span>
                    <span>{o.stats.days} día{o.stats.days === 1 ? '' : 's'} · {fmtMinutes(o.stats.start)}–{fmtMinutes(o.stats.end)}</span>
                    <span className={o.stats.gaps ? '' : 'is-good'}>{fmtDuration(o.stats.gaps)}</span>
                  </button>
                ))}
              </div>
            </>
          )}
        </section>
      )}

      {active && (
        <div className="option-detail">
          <div className="option-actions">
            {savedActive && (
              <input
                className="leo-input candidate-name"
                value={savedActive.label}
                aria-label="Nombre del candidato"
                onChange={e => renameCandidate(savedActive.id, e.target.value)}
              />
            )}
            <button className="btn-primary btn-small" onClick={() => onApply(active.subjects, activeKeepCurrent)}>
              Usar este horario
            </button>
            {savedActive ? (
              <button className="btn-secondary btn-small" onClick={() => removeCandidate(savedActive.id)}>
                Quitar de candidatos
              </button>
            ) : (
              <button className="btn-secondary btn-small" disabled={activeSaved} onClick={() => saveCandidate(active)}>
                {activeSaved ? '★ Ya está en candidatos' : '☆ Guardar candidato'}
              </button>
            )}
            <button
              className="btn-secondary btn-small"
              onClick={() => onCopy(active.subjects.map(s => s.nrc).join(', '), 'NRCs de la opción')}
            >
              Copiar NRCs
            </button>
            {active.missing.length > 0 && (
              <span className="hint">No cupo: {active.missing.map(m => m.name).join(', ')}</span>
            )}
          </div>
          <ul className="option-subjects">
            {active.subjects.map(s => (
              <li key={s.nrc}>
                <span className="chip">{s.nrc}</span>
                <strong>{s.name}</strong>
                <span>{s.professor}</span>
                <span className="leo-time">{daysText(s)}</span>
                {s.gone && <span className="field-error">Ya no aparece en la oferta</span>}
                <span className="leo-cupo">{s.cupo ? `${s.disponibles ?? '?'} de ${s.cupo} lugares` : 'Cupo sin asignar'}</span>
              </li>
            ))}
          </ul>
          <ScheduleGrid scheduledSubjects={previewSubjects} />
        </div>
      )}
    </div>
  );
}

