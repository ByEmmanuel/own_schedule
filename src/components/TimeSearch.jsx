import React, { useEffect, useMemo, useState } from 'react';
import { SectionRow } from './LeoOfferPanel';
import { loadState, saveState } from '../utils/career';
import { DAY_OPTIONS, indexOffer } from '../utils/generator';
import { OPTATIVE_CLAVES } from '../data/curriculum';
import { toMinutes, findCollision } from '../utils/parser';

const HOURS = Array.from({ length: 16 }, (_, i) => i + 7); // 07 … 22
const pad = (h) => `${String(h).padStart(2, '0')}:00`;
const norm = (s = '') => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const MAX_SHOWN = 60;

const DEFAULTS = {
  from: 7,
  to: 15,
  days: ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes'],
  mode: 'todas', // 'todas': todas sus clases dentro · 'alguna': al menos una clase dentro
  scope: 'faltan', // 'faltan' | 'todas'
  hideBlocked: false,
  onlySeats: false,
  text: '',
};

// Buscar por tu cuenta: qué grupos de la oferta caen en un rango de horas y días
export default function TimeSearch({ offerDoc, curriculum, scheduledSubjects, onAdd }) {
  const [cfg, setCfg] = useState(() => ({ ...DEFAULTS, ...loadState('om.timesearch', {}) }));
  useEffect(() => saveState('om.timesearch', cfg), [cfg]);
  const set = (patch) => setCfg(c => ({ ...c, ...patch }));
  const toggleDay = (d) =>
    set({ days: cfg.days.includes(d) ? cfg.days.filter(x => x !== d) : DAY_OPTIONS.map(o => o.id).filter(x => x === d || cfg.days.includes(x)) });

  const offer = useMemo(() => indexOffer(offerDoc), [offerDoc]);

  // Claves que te faltan de la malla (las optativas cuentan si aún te falta alguna)
  const missingClaves = useMemo(() => {
    const set = new Set();
    const missing = curriculum.filter(s => s.status !== 'done');
    for (const s of missing) if (s.kind !== 'optativa' && s.kind !== 'selectiva') set.add(s.clave);
    if (missing.some(s => s.kind === 'optativa')) for (const c of OPTATIVE_CLAVES) set.add(c);
    return set;
  }, [curriculum]);

  const valid = cfg.days.length > 0 && cfg.to > cfg.from;

  const groups = useMemo(() => {
    if (!valid) return [];
    const from = cfg.from * 60;
    const to = cfg.to * 60;
    const days = new Set(cfg.days);
    const q = norm(cfg.text.trim());
    const inside = (s) => days.has(s.fullDay) && toMinutes(s.startTime) >= from && toMinutes(s.endTime) <= to;
    const matches = (sub) =>
      sub.schedules.length > 0 &&
      (cfg.mode === 'todas' ? sub.schedules.every(inside) : sub.schedules.some(inside));

    const out = [];
    for (const [clave, secs] of offer) {
      if (cfg.scope === 'faltan' && !missingClaves.has(clave)) continue;
      if (q && !norm(`${clave} ${secs[0].name}`).includes(q) && !secs.some(s => norm(s.professor).includes(q))) continue;
      const hasIt = scheduledSubjects.some(s => s.clave === clave);
      const list = secs.filter(sub => {
        if (!matches(sub)) return false;
        if (cfg.onlySeats && !(sub.disponibles > 0)) return false;
        if (cfg.hideBlocked) {
          if (scheduledSubjects.some(s => s.nrc === sub.nrc)) return false;
          if (hasIt || findCollision(sub, scheduledSubjects)) return false;
        }
        return true;
      });
      if (!list.length) continue;
      list.sort((a, b) => (a.schedules[0]?.startTime || '').localeCompare(b.schedules[0]?.startTime || ''));
      out.push({ clave, name: secs[0].name, sections: list, missing: missingClaves.has(clave), optativa: OPTATIVE_CLAVES.has(clave), hasIt });
    }
    // Primero lo que te falta, luego por nombre
    out.sort((a, b) => (b.missing - a.missing) || a.name.localeCompare(b.name, 'es'));
    return out;
  }, [offer, cfg, valid, missingClaves, scheduledSubjects]);

  const totalSections = groups.reduce((a, g) => a + g.sections.length, 0);
  const shown = groups.slice(0, MAX_SHOWN);
  const openAll = groups.length <= 8;

  return (
    <div className="builder time-search">
      <p className="subtitle">
        Elige un rango de horas y los días que te acomodan; te enseño qué grupos de la oferta caen ahí para que los agregues tú.
      </p>

      {!offerDoc && <div className="notice">Aún no hay oferta cargada. Descárgala en «Oferta de LEO» (panel derecho).</div>}

      <section className="builder-step">
        <div className="ts-filters">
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
        </div>
        {cfg.to <= cfg.from && <p className="field-error">La hora final debe ser después de la inicial.</p>}
        {cfg.days.length === 0 && <p className="field-error">Elige al menos un día.</p>}

        <div className="ts-filters">
          <label>
            Coincidencia
            <select className="leo-select" value={cfg.mode} onChange={e => set({ mode: e.target.value })}>
              <option value="todas">Todas sus clases dentro del rango</option>
              <option value="alguna">Al menos una clase dentro del rango</option>
            </select>
          </label>
          <label>
            Materias
            <select className="leo-select" value={cfg.scope} onChange={e => set({ scope: e.target.value })}>
              <option value="faltan">Solo las que me faltan</option>
              <option value="todas">Toda la oferta</option>
            </select>
          </label>
          <input
            type="search"
            className="leo-input ts-text"
            placeholder="Filtrar por nombre, clave o profesor (opcional)"
            value={cfg.text}
            onChange={e => set({ text: e.target.value })}
          />
        </div>

        <div className="ts-filters">
          <label className="check-line">
            <input type="checkbox" checked={cfg.hideBlocked} onChange={e => set({ hideBlocked: e.target.checked })} />
            Ocultar los que no puedo agregar (chocan con mi horario o ya llevo la materia)
          </label>
          <label className="check-line">
            <input type="checkbox" checked={cfg.onlySeats} onChange={e => set({ onlySeats: e.target.checked })} />
            Solo con lugares disponibles
          </label>
        </div>
      </section>

      {offerDoc && valid && (
        <section className="ts-results">
          <h3>
            {groups.length
              ? `${groups.length} materia${groups.length === 1 ? '' : 's'} · ${totalSections} grupo${totalSections === 1 ? '' : 's'}`
              : 'Nada coincide'}
          </h3>
          {groups.length === 0 && (
            <p className="hint">Prueba ampliar el rango de horas, agregar días o cambiar a «Al menos una clase dentro del rango».</p>
          )}
          <div className="leo-groups">
            {shown.map(g => (
              <details key={g.clave} className="leo-group" open={openAll}>
                <summary>
                  <span className="chip">{g.clave}</span>
                  <span className="leo-group-title">
                    {g.name}
                    {g.optativa && <em className="ts-tag"> · optativa</em>}
                    {g.missing && !g.optativa && <em className="ts-tag"> · te falta</em>}
                    {g.hasIt && <em className="ts-tag"> · ya en tu horario</em>}
                  </span>
                  <span className="leo-count">{g.sections.length} grupo{g.sections.length === 1 ? '' : 's'}</span>
                </summary>
                <ul className="leo-rows">
                  {g.sections.map(sub => (
                    <SectionRow key={sub.nrc} subject={sub} scheduledSubjects={scheduledSubjects} onAdd={onAdd} />
                  ))}
                </ul>
              </details>
            ))}
          </div>
          {groups.length > MAX_SHOWN && (
            <p className="hint">Se muestran las primeras {MAX_SHOWN} de {groups.length}. Usa el filtro de texto para acotar.</p>
          )}
        </section>
      )}
    </div>
  );
}
