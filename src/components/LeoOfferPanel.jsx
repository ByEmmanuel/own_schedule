import React, { useEffect, useMemo, useRef, useState } from 'react';
import LeoUpdateDialog from './LeoUpdateDialog';
import { loadOfferIndex, loadOffer, sectionToSubject, isOfferDocument } from '../utils/leo';
import { findCollision } from '../utils/parser';
import { OPTATIVE_CLAVES } from '../data/curriculum';

const fmtDate = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' });
};

const norm = (s = '') => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

function scheduleText(subject) {
  const byTime = new Map();
  for (const s of subject.schedules) {
    const key = `${s.startTime}–${s.endTime}${s.place ? ` · ${s.place}` : ''}`;
    if (!byTime.has(key)) byTime.set(key, []);
    if (!byTime.get(key).includes(s.simplifiedDay)) byTime.get(key).push(s.simplifiedDay);
  }
  return [...byTime].map(([k, d]) => `${d.join(', ')} ${k}`).join('  /  ');
}

export function SectionRow({ subject, scheduledSubjects, onAdd }) {
  const inSchedule = scheduledSubjects.some(s => s.nrc === subject.nrc);
  const noTime = subject.schedules.length === 0;
  const sameSubject = !inSchedule && subject.clave ? scheduledSubjects.find(s => s.clave === subject.clave) : null;
  const clash = !inSchedule && !sameSubject && !noTime ? findCollision(subject, scheduledSubjects) : null;

  let reason = null;
  if (inSchedule) reason = 'En tu horario';
  else if (sameSubject) reason = `Ya tienes el grupo ${sameSubject.nrc}`;
  else if (noTime) reason = 'Sin horario publicado';
  else if (clash) reason = `Choca con ${clash.name}`;

  return (
    <li className={`leo-row ${inSchedule ? 'is-in' : ''}`}>
      <div className="leo-row-main">
        <span className="leo-row-id">
          <span className="chip">{subject.nrc}</span>
          {subject.seccion && <span className="leo-sec">{subject.seccion}</span>}
        </span>
        <span className="leo-prof" title={subject.professor}>{subject.professor}</span>
        <span className="leo-time">{noTime ? 'Horario aún no publicado' : scheduleText(subject)}</span>
        <span className="leo-cupo">
          {subject.cupo ? `${subject.disponibles ?? '?'} de ${subject.cupo} lugares` : 'Cupo aún sin asignar'}
        </span>
      </div>
      {reason ? (
        <span className={`leo-reason ${clash ? 'is-clash' : ''}`} title={reason}>{reason}</span>
      ) : (
        <button className="btn-action btn-add" onClick={() => onAdd(subject)}>Agregar</button>
      )}
    </li>
  );
}

export default function LeoOfferPanel({ curriculum, scheduledSubjects, onAdd, onError, onOfferLoaded }) {
  const [datasets, setDatasets] = useState([]);
  const [archivo, setArchivo] = useState(null);
  const [doc, setDoc] = useState(null);
  const [status, setStatus] = useState('cargando');
  const [query, setQuery] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);
  const preferRef = useRef(false); // true justo después de descargar
  const loadedRef = useRef(onOfferLoaded);
  loadedRef.current = onOfferLoaded;

  // Índice de ofertas: al inicio, al recargar y después de una descarga
  useEffect(() => {
    let alive = true;
    loadOfferIndex()
      .then(list => {
        if (!alive) return;
        setDatasets(list);
        if (!list.length) {
          setArchivo(null);
          setStatus('vacio');
          return;
        }
        // Tras una descarga se muestra la oferta más reciente (el índice viene ordenado así)
        const pick = preferRef.current ? list[0] : null;
        preferRef.current = null;
        setArchivo(cur => (pick ? pick.archivo : list.some(d => d.archivo === cur) ? cur : list[0].archivo));
      })
      .catch(() => alive && setStatus('vacio'));
    return () => { alive = false; };
  }, [reloadToken]);

  // Oferta seleccionada (se vuelve a leer del disco en cada recarga)
  useEffect(() => {
    if (!archivo) return;
    let alive = true;
    setStatus('cargando');
    loadOffer(archivo)
      .then(d => {
        if (!alive) return;
        setDoc(d);
        setStatus('listo');
        loadedRef.current?.(d);
      })
      .catch(e => { if (alive) { setStatus('vacio'); onError?.(e.message); } });
    return () => { alive = false; };
  }, [archivo, reloadToken, onError]);

  const reload = () => setReloadToken(t => t + 1);

  const handleDownloaded = () => {
    preferRef.current = true;
    reload();
  };

  const handleFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const d = JSON.parse(await file.text());
      if (!isOfferDocument(d)) throw new Error('El archivo no tiene el formato del scraper (horarios_<ciclo>.json).');
      setArchivo(null);
      setDoc(d);
      setStatus('listo');
      loadedRef.current?.(d);
    } catch (err) {
      onError?.(err.message || 'No se pudo leer el archivo.');
    }
  };

  // Materias que me faltan y agendo yo (las de coordinación no se muestran)
  const groups = useMemo(() => {
    if (!doc) return [];
    const byClave = new Map();
    for (const sec of doc.secciones) {
      const clave = String(sec.clave || '').toUpperCase();
      if (!byClave.has(clave)) byClave.set(clave, []);
      byClave.get(clave).push(sec);
    }
    const mine = curriculum.filter(s => s.status === 'pending');
    const result = [];
    for (const item of mine) {
      if (item.kind === 'optativa' || item.kind === 'selectiva') continue;
      result.push({ key: item.id, title: item.name, clave: item.clave, sections: byClave.get(item.clave) || [] });
    }
    const optPending = mine.filter(s => s.kind === 'optativa').length;
    if (optPending) {
      const secs = [...OPTATIVE_CLAVES].flatMap(c => byClave.get(c) || []);
      result.push({ key: 'optativas', title: `Optativas (te faltan ${optPending})`, clave: 'Módulos', sections: secs, multi: true });
    }
    return result;
  }, [doc, curriculum]);

  const selectivasPending = curriculum.filter(s => s.status === 'pending' && s.kind === 'selectiva').length;

  const searchResults = useMemo(() => {
    const q = norm(query.trim());
    if (!doc || q.length < 3) return [];
    return doc.secciones
      .filter(s => norm(`${s.clave} ${s.materia}`).includes(q))
      .slice(0, 40);
  }, [doc, query]);

  const meta = doc?.meta || {};
  const withTime = doc ? doc.secciones.filter(s => s.sesiones?.length).length : 0;

  return (
    <div className="leo-panel glass-panel">
      <div className="section-title">
        <h3>Oferta de LEO</h3>
        {datasets.length > 1 ? (
          <select className="leo-select" value={archivo ?? ''} onChange={e => setArchivo(e.target.value)}>
            {datasets.map(d => <option key={d.archivo} value={d.archivo}>{d.ciclo} · {d.carrera?.id}</option>)}
          </select>
        ) : (
          meta.ciclo && <span className="pill">Ciclo {meta.ciclo}</span>
        )}
      </div>

      <div className="leo-actions">
        {import.meta.env.DEV && (
          <button className="btn-primary btn-small" onClick={() => setDialogOpen(true)}>Actualizar desde LEO</button>
        )}
        <button className="btn-secondary btn-small" onClick={reload} title="Vuelve a leer la oferta descargada y pone al día tu horario">
          Recargar oferta
        </button>
      </div>

      {status === 'cargando' && <p className="subtitle">Leyendo la oferta…</p>}

      {status === 'vacio' && (
        <p className="subtitle">
          {import.meta.env.DEV
            ? <>No hay oferta descargada. Presiona «Actualizar desde LEO» y sigue los pasos, o carga un <code>horarios_*.json</code> del scraper.</>
            : <>Todavía no hay oferta publicada aquí. Puedes pegar los grupos a mano en «Pegar oferta».</>}
        </p>
      )}

      {status === 'listo' && doc && (
        <>
          <p className="subtitle">
            Solo las materias que quieres llevar. Descargada el {fmtDate(meta.generado) || 'día desconocido'}
            {meta.carrera?.id ? `, carrera ${meta.carrera.id}` : ''}.
          </p>

          {withTime === 0 && (
            <div className="notice">
              LEO todavía no publicaba horarios cuando se descargó esta oferta: ya ves qué grupos existen, pero no se pueden
              agregar al horario.
            </div>
          )}

          <div className="leo-groups">
            {groups.map(g => (
              <details key={g.key} className="leo-group">
                <summary>
                  <span className="chip">{g.clave}</span>
                  <span className="leo-group-title">{g.title}</span>
                  <span className="leo-count">{g.sections.length ? `${g.sections.length} grupos` : 'No se ofrece'}</span>
                </summary>
                {g.sections.length > 0 && (
                  <ul className="leo-rows">
                    {g.sections.map(sec => {
                      const subject = sectionToSubject(sec, meta.ciclo);
                      return (
                        <React.Fragment key={subject.nrc}>
                          {g.multi && <li className="leo-subhead">{subject.clave} · {subject.name}</li>}
                          <SectionRow subject={subject} scheduledSubjects={scheduledSubjects} onAdd={onAdd} />
                        </React.Fragment>
                      );
                    })}
                  </ul>
                )}
              </details>
            ))}
          </div>

          {selectivasPending > 0 && (
            <div className="leo-search">
              <h4>Selectivas (te faltan {selectivasPending})</h4>
              <p className="subtitle">
                No aparecen con las claves IL387–IL389 en la oferta. Busca la materia que te autorizaron por nombre o clave.
                La pestaña «Mi avance» del scraper te dice cuáles cuentan como selectiva.
              </p>
              <input
                type="search"
                className="leo-input"
                placeholder="Nombre o clave, mínimo 3 letras"
                value={query}
                onChange={e => setQuery(e.target.value)}
              />
              {query.trim().length >= 3 && (
                <ul className="leo-rows">
                  {searchResults.length === 0 && <li className="empty-state">Nada coincide con «{query}».</li>}
                  {searchResults.map(sec => {
                    const subject = sectionToSubject(sec, meta.ciclo);
                    return (
                      <React.Fragment key={subject.nrc}>
                        <li className="leo-subhead">{subject.clave} · {subject.name}</li>
                        <SectionRow subject={subject} scheduledSubjects={scheduledSubjects} onAdd={onAdd} />
                      </React.Fragment>
                    );
                  })}
                </ul>
              )}
            </div>
          )}
        </>
      )}

      {!import.meta.env.DEV && (
        <p className="subtitle leo-local-hint">
          ¿Quieres descargar la oferta más reciente con tu cookie de LEO? Eso solo funciona con el proyecto abierto en tu
          compu: <a href="https://github.com/ByEmmanuel/own_schedule#usarlo-en-tu-computadora-con-lo-de-leo" target="_blank" rel="noreferrer">
          cómo instalarlo</a>.
        </p>
      )}

      <label className="btn-link leo-file">
        Cargar otro archivo de oferta
        <input type="file" accept="application/json,.json" onChange={handleFile} hidden />
      </label>

      {import.meta.env.DEV && <LeoUpdateDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        defaultCiclo={meta.ciclo && !/EJEMPLO|PRUEBA/.test(meta.ciclo) ? meta.ciclo : '2027-A'}
        onDownloaded={handleDownloaded}
      />}
    </div>
  );
}
