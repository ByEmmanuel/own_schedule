import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { parseRawSubjects, findCollision, repairStoredSubject } from './utils/parser';
import { matchScheduled, copyToClipboard, loadState, saveState } from './utils/career';
import { syncWithOffer } from './utils/leo';
import { indexOffer } from './utils/generator';
import { CURRICULUM, STATUS_CYCLE, LEGACY_STATUS, DEFAULT_STATUS } from './data/curriculum';
import ScheduleGrid from './components/ScheduleGrid';
import SubjectCard from './components/SubjectCard';
import ToSchedulePanel from './components/ToSchedulePanel';
import CareerTracker from './components/CareerTracker';
import LeoOfferPanel from './components/LeoOfferPanel';
import ScheduleProgress from './components/ScheduleProgress';
import ScheduleBuilder from './components/ScheduleBuilder';
import CandidatePicker from './components/CandidatePicker';
import TimeSearch from './components/TimeSearch';
import Onboarding from './components/Onboarding';

const IS_DEV = import.meta.env.DEV;

// Estado de la malla: solo se guardan las materias que no están en 'falta'.
// La versión anterior guardaba cambios sobre el avance del autor; se convierte una vez.
function loadStatusMap() {
  const current = loadState('om.status.v2', null);
  if (current) return current;
  const legacy = loadState('om.status', null);
  if (!legacy) return {};
  const map = {};
  for (const s of CURRICULUM) {
    const st = legacy[s.id] ?? LEGACY_STATUS[s.id];
    if (st !== DEFAULT_STATUS) map[s.id] = st;
  }
  return map;
}

// Quien ya usaba la versión anterior no ve el asistente de bienvenida
function loadOnboarded() {
  const saved = loadState('om.onboarded', null);
  if (saved !== null) return saved;
  // 'om.status' solo lo escribía la versión anterior
  return localStorage.getItem('om.status') !== null;
}

export default function App() {
  const [rawText, setRawText] = useState('');
  // Al cargar se reparan nombres cortados por la versión anterior del lector
  const [pendingSubjects, setPendingSubjects] = useState(() => loadState('om.pending', []).map(repairStoredSubject));
  const [scheduledSubjects, setScheduledSubjects] = useState(() => loadState('om.scheduled', []).map(repairStoredSubject));
  const [statusOverrides, setStatusOverrides] = useState(loadStatusMap);
  const [onboarded, setOnboarded] = useState(loadOnboarded);
  const [wizardOpen, setWizardOpen] = useState(() => !loadOnboarded());
  const [extras, setExtras] = useState(() => loadState('om.extras', {}));
  // Candidatos a horario guardados desde «Armar horarios»
  const [candidates, setCandidates] = useState(() => loadState('om.candidates', []));
  const [view, setView] = useState('horario');
  const [offerDoc, setOfferDoc] = useState(null);
  const [toast, setToast] = useState(null);
  const toastTimer = useRef(null);

  useEffect(() => saveState('om.pending', pendingSubjects), [pendingSubjects]);
  useEffect(() => saveState('om.scheduled', scheduledSubjects), [scheduledSubjects]);
  useEffect(() => saveState('om.status.v2', statusOverrides), [statusOverrides]);
  useEffect(() => saveState('om.onboarded', onboarded), [onboarded]);
  useEffect(() => saveState('om.extras', extras), [extras]);
  useEffect(() => saveState('om.candidates', candidates), [candidates]);

  const curriculum = useMemo(
    () => CURRICULUM.map(s => ({ ...s, status: statusOverrides[s.id] ?? s.status })),
    [statusOverrides]
  );
  const matches = useMemo(() => matchScheduled(curriculum, scheduledSubjects), [curriculum, scheduledSubjects]);

  // Horario completo de un candidato, con los datos más recientes de la oferta de LEO
  const offerIndex = useMemo(() => indexOffer(offerDoc), [offerDoc]);
  const candidateSubjects = useCallback((c) => {
    const seen = new Set();
    return [...(c.fixed || []), ...c.subjects]
      .filter(x => !seen.has(x.nrc) && seen.add(x.nrc))
      .map(x => offerIndex.get(x.clave)?.find(o => o.nrc === x.nrc) || x);
  }, [offerIndex]);
  const nrcKey = (list) => list.map(x => x.nrc).sort().join(',');
  const activeCandidateId = useMemo(() => {
    const key = nrcKey(scheduledSubjects);
    return candidates.find(c => key && nrcKey(candidateSubjects(c)) === key)?.id ?? null;
  }, [candidates, scheduledSubjects, candidateSubjects]);

  const showToast = useCallback((message, type = 'error') => {
    clearTimeout(toastTimer.current);
    setToast({ message, type });
    toastTimer.current = setTimeout(() => setToast(null), 3500);
  }, []);
  const showError = useCallback((message) => showToast(message, 'error'), [showToast]);

  // Referencias a lo más reciente, para sincronizar sin re-crear el callback
  const scheduledRef = useRef(scheduledSubjects);
  const pendingRef = useRef(pendingSubjects);
  scheduledRef.current = scheduledSubjects;
  pendingRef.current = pendingSubjects;

  // Cada vez que se lee una oferta, el horario toma los datos reales de LEO
  const handleOfferLoaded = useCallback((doc) => {
    setOfferDoc(doc);
    const sched = syncWithOffer(scheduledRef.current, doc);
    const pend = syncWithOffer(pendingRef.current, doc);
    if (sched.changed || sched.missing) setScheduledSubjects(sched.list);
    if (pend.changed || pend.missing) setPendingSubjects(pend.list);

    const clashes = sched.list.filter(sub => findCollision(sub, sched.list)).length;
    const parts = [];
    if (sched.changed) parts.push(`${sched.changed} grupo(s) de tu horario cambiaron en LEO y ya se actualizaron`);
    if (sched.missing) parts.push(`${sched.missing} ya no aparecen en la oferta (marcados en rojo)`);
    if (clashes) parts.push(`ahora hay ${clashes} materia(s) que chocan`);
    if (parts.length) showToast(parts.join('; ') + '.', sched.missing || clashes ? 'error' : 'info');
  }, [showToast]);

  // Aplica una opción del generador: la suma a tu horario o lo reemplaza
  const handleApplyPreset = (subjects, keepCurrent) => {
    const nrcs = new Set(subjects.map(s => s.nrc));
    if (keepCurrent) {
      const fresh = subjects.filter(s => !scheduledSubjects.some(o => o.nrc === s.nrc));
      setScheduledSubjects(prev => [...prev, ...fresh]);
      setPendingSubjects(prev => prev.filter(s => !nrcs.has(s.nrc)));
      showToast(`${fresh.length} materia(s) agregadas a tu horario.`, 'success');
    } else {
      const replaced = scheduledSubjects.filter(s => !nrcs.has(s.nrc));
      if (replaced.length && !window.confirm(`¿Reemplazar tu horario actual con esta opción? Tus ${replaced.length} materia(s) actuales pasan a «Grupos por elegir».`)) return;
      setScheduledSubjects(subjects);
      setPendingSubjects(prev => [...prev.filter(s => !nrcs.has(s.nrc)), ...replaced.filter(s => !prev.some(p => p.nrc === s.nrc))]);
      showToast(`Horario listo con ${subjects.length} materia(s).`, 'success');
    }
    setView('horario');
  };

  // Cambia tu horario al de un candidato guardado
  const handleSelectCandidate = (c) => {
    const subjects = candidateSubjects(c);
    const nrcs = new Set(subjects.map(x => x.nrc));
    const replaced = scheduledSubjects.filter(x => !nrcs.has(x.nrc));
    // Sin preguntar si tu horario actual ya es otro candidato (no se pierde nada)
    if (replaced.length && !activeCandidateId &&
        !window.confirm(`Tu horario actual no está guardado como candidato. ¿Cambiarlo por «${c.label}»? Tus ${replaced.length} materia(s) actuales pasan a «Grupos por elegir».`)) return;
    setScheduledSubjects(subjects);
    setPendingSubjects(prev => [
      ...prev.filter(x => !nrcs.has(x.nrc)),
      ...(activeCandidateId ? [] : replaced.filter(x => !prev.some(p => p.nrc === x.nrc))),
    ]);
    showToast(`Horario cambiado a «${c.label}».`, 'success');
  };

  const handleClearSchedule = () => {
    if (!window.confirm('¿Vaciar tu horario y la lista de grupos por elegir? Tu malla y tus estados se conservan.')) return;
    setScheduledSubjects([]);
    setPendingSubjects([]);
    showToast('Horario vaciado.', 'info');
  };

  const handleResetAll = () => {
    if (!window.confirm('¿Restablecer todo? Se borran tu horario, los grupos por elegir, tu malla y los requisitos marcados. La oferta descargada se conserva.')) return;
    setScheduledSubjects([]);
    setPendingSubjects([]);
    setStatusOverrides({});
    setExtras({});
    setRawText('');
    setOnboarded(false);
    setWizardOpen(true);
    showToast('Todo restablecido: vuelve a marcar tu malla.', 'info');
  };

  const handleCopy = async (text, label) => {
    const ok = await copyToClipboard(text);
    showToast(ok ? `Copiado: ${label ?? text}` : 'No se pudo copiar al portapapeles', ok ? 'success' : 'error');
  };

  const handleCycleStatus = (id) => {
    const current = curriculum.find(s => s.id === id).status;
    const next = STATUS_CYCLE[(STATUS_CYCLE.indexOf(current) + 1) % STATUS_CYCLE.length];
    setStatusOverrides(prev => {
      const copy = { ...prev };
      if (next === DEFAULT_STATUS) delete copy[id];
      else copy[id] = next;
      return copy;
    });
  };

  const handleResetStatus = () => {
    if (window.confirm('¿Marcar todas las materias como «Me falta» y empezar la malla de cero?')) setStatusOverrides({});
  };

  const handleFinishOnboarding = (map) => {
    setStatusOverrides(map);
    setOnboarded(true);
    setWizardOpen(false);
    const want = Object.values(map).filter(v => v === 'pending').length;
    showToast(want ? `¡Listo! Ahora busca grupos para tus ${want} materia(s) en «Oferta de LEO» o en «Armar horarios».` : 'Malla guardada.', 'success');
  };

  const handleParse = () => {
    const parsed = parseRawSubjects(rawText);
    if (parsed.length === 0) {
      showToast('No se encontraron grupos. Pega el bloque completo: NRC, clave, nombre, profesor y horarios.', 'error');
      return;
    }
    
    // Solo agregar las que no están ya en pendiente o agendadas (por NRC)
    const existingNrcs = new Set([
      ...pendingSubjects.map(s => s.nrc),
      ...scheduledSubjects.map(s => s.nrc)
    ]);
    
    const newSubjects = parsed.filter(s => !existingNrcs.has(s.nrc));
    
    if (newSubjects.length > 0) {
      setPendingSubjects(prev => [...prev, ...newSubjects]);
      showToast(`${newSubjects.length} grupo(s) listos para elegir.`, 'success');
      setRawText('');
    } else {
      showToast('Esos grupos ya estaban en tu lista.', 'info');
    }
  };

  const handleAddSubject = (subject) => {
    if (scheduledSubjects.some(s => s.nrc === subject.nrc)) {
      showToast(`El grupo ${subject.nrc} ya está en tu horario.`, 'info');
      return;
    }
    const sameSubject = subject.clave && scheduledSubjects.find(s => s.clave === subject.clave);
    if (sameSubject) {
      showToast(`Ya tienes ${subject.name} en el grupo ${sameSubject.nrc}. Quítalo primero para cambiar de grupo.`, 'error');
      return;
    }
    if (subject.schedules.length === 0) {
      showToast(`${subject.name} (${subject.nrc}) aún no tiene horario publicado.`, 'error');
      return;
    }
    const clash = findCollision(subject, scheduledSubjects);
    if (clash) {
      showToast(`${subject.name} choca con ${clash.name}. Quita esa primero.`, 'error');
      return;
    }

    setPendingSubjects(prev => prev.filter(s => s.id !== subject.id));
    setScheduledSubjects(prev => [...prev, subject]);
    if (subject.source === 'leo') showToast(`${subject.name} (${subject.nrc}) agregada a tu horario.`, 'success');
  };

  const handleRemoveSubject = (subject) => {
    setScheduledSubjects(prev => prev.filter(s => s.id !== subject.id));
    setPendingSubjects(prev => [...prev.filter(s => s.id !== subject.id), subject]);
  };

  const handleDeleteSubject = (subject) => {
    setPendingSubjects(prev => prev.filter(s => s.id !== subject.id));
    setScheduledSubjects(prev => prev.filter(s => s.id !== subject.id));
    showToast(`Grupo ${subject.nrc} descartado.`, 'info');
  };

  return (
    <div className="app-container">
      {toast && (
        <div className={`toast toast-${toast.type}`}>
          {toast.message}
        </div>
      )}

      {wizardOpen && (
        <Onboarding
          initial={onboarded ? curriculum : null}
          canClose={onboarded}
          onClose={() => setWizardOpen(false)}
          onFinish={handleFinishOnboarding}
        />
      )}

      {/* Panel Izquierdo: Horario */}
      <div className="left-panel">
        <header className="main-header">
          <div>
            <h1>Organizador de materias</h1>
            <p>Ingeniería en Computación · arma tu horario y lleva la cuenta de tu carrera</p>
            <button className="btn-link edit-malla" onClick={() => setWizardOpen(true)}>Editar mis materias</button>
          </div>
          <nav className="tabs">
            <button className={view === 'horario' ? 'active' : ''} onClick={() => setView('horario')}>Horario</button>
            <button className={view === 'armar' ? 'active' : ''} onClick={() => setView('armar')}>Armar horarios</button>
            <button className={view === 'buscar' ? 'active' : ''} onClick={() => setView('buscar')}>Buscar por horario</button>
            <button className={view === 'carrera' ? 'active' : ''} onClick={() => setView('carrera')}>Mi carrera</button>
          </nav>
        </header>
        {view === 'horario' ? (
          <>
            <CandidatePicker
              candidates={candidates}
              activeId={activeCandidateId}
              hasSchedule={scheduledSubjects.length > 0}
              onSelect={handleSelectCandidate}
              onGoBuild={() => setView('armar')}
            />
            <ScheduleGrid
              scheduledSubjects={scheduledSubjects}
              onRemoveSubject={handleRemoveSubject}
              onDeleteSubject={handleDeleteSubject}
            />
            <ScheduleProgress
              curriculum={curriculum}
              matches={matches}
              scheduledSubjects={scheduledSubjects}
              onCycleStatus={handleCycleStatus}
            />
          </>
        ) : view === 'armar' ? (
          <ScheduleBuilder
            offerDoc={offerDoc}
            curriculum={curriculum}
            scheduledSubjects={scheduledSubjects}
            onApply={handleApplyPreset}
            onCopy={handleCopy}
            candidates={candidates}
            setCandidates={setCandidates}
          />
        ) : view === 'buscar' ? (
          <TimeSearch
            offerDoc={offerDoc}
            curriculum={curriculum}
            scheduledSubjects={scheduledSubjects}
            onAdd={handleAddSubject}
          />
        ) : (
          <CareerTracker
            curriculum={curriculum}
            matches={matches}
            scheduledSubjects={scheduledSubjects}
            onCycleStatus={handleCycleStatus}
            extras={extras}
            onToggleExtra={(id) => setExtras(prev => ({ ...prev, [id]: !prev[id] }))}
            onCopy={handleCopy}
            onReset={handleResetStatus}
          />
        )}
      </div>

      {/* Panel Derecho: Controles */}
      <div className="right-panel">
        <ToSchedulePanel curriculum={curriculum} matches={matches} onCopy={handleCopy} />

        <LeoOfferPanel
          curriculum={curriculum}
          scheduledSubjects={scheduledSubjects}
          onAdd={handleAddSubject}
          onError={showError}
          onOfferLoaded={handleOfferLoaded}
        />

        <div className="input-section glass-panel">
          <h3>Pegar oferta</h3>
          <p className="subtitle">Copia los grupos de la oferta del sistema escolar y pégalos aquí tal cual.</p>
          <textarea
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            placeholder={`Ejemplo:\nAprendizaje maquina\n\n236063  IL381 APRENDIZAJE MAQUINA 0/0\n• EMILIO BARAJAS GONZALEZ\nLun. 07:00-08:55\nMié. 07:00-08:55`}
            rows={8}
          ></textarea>
          <button className="btn-primary" onClick={handleParse}>Leer grupos</button>
        </div>

        <div className="pending-section glass-panel">
          <h3>Grupos por elegir ({pendingSubjects.length})</h3>
          <div className="pending-list">
            {pendingSubjects.length === 0 ? (
              <p className="empty-state">Aún no hay grupos. Pega la oferta arriba y aparecerán aquí para agregarlos al horario.</p>
            ) : (
              pendingSubjects.map(sub => (
                <SubjectCard 
                  key={sub.id} 
                  subject={sub} 
                  onAction={handleAddSubject}
                  onDelete={handleDeleteSubject}
                  actionType="add"
                />
              ))
            )}
          </div>
        </div>

        <div className="reset-section glass-panel">
          <h3>Reiniciar</h3>
          <p className="subtitle">
            Todo se guarda solo en este navegador. {IS_DEV ? 'La oferta se lee siempre de la última descarga de LEO. ' : ''}Usa esto si quieres empezar de cero.
          </p>
          <div className="reset-actions">
            <button className="btn-secondary" onClick={handleClearSchedule}>Vaciar horario</button>
            <button className="btn-danger" onClick={handleResetAll}>Restablecer todo</button>
          </div>
        </div>
      </div>
    </div>
  );
}
