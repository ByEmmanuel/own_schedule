import React, { useEffect, useRef, useState } from 'react';

const STEPS = [
  {
    title: 'Inicia sesión en LEO',
    body: (
      <>
        Abre{' '}
        <a href="https://leoalumnos.udg.mx/oferta-academica" target="_blank" rel="noreferrer">
          leoalumnos.udg.mx/oferta-academica
        </a>{' '}
        en otra pestaña e inicia sesión como siempre.
      </>
    ),
  },
  {
    title: 'Abre las herramientas del navegador',
    body: <>Presiona <kbd>F12</kbd> (o clic derecho → Inspeccionar) y entra a la pestaña <b>Network</b> (Red).</>,
  },
  {
    title: 'Haz una búsqueda en Oferta Académica',
    body: <>Elige CUCEI, Ingeniería en Computación y el ciclo, y presiona Buscar. En Network aparece una petición llamada <code>horas-nrc</code>; escríbelo en el filtro si no la ves.</>,
  },
  {
    title: 'Copia la cookie',
    body: <>Haz clic en <code>horas-nrc</code> → <b>Headers</b> → <b>Request Headers</b> → busca <b>Cookie</b>. Clic derecho sobre su valor → <b>Copy value</b>.</>,
  },
  {
    title: 'Pégala aquí y descarga',
    body: <>Pega la cookie abajo, revisa el ciclo y presiona <b>Descargar oferta</b>. Tarda unos segundos.</>,
  },
];

const PROBLEMS = [
  {
    q: 'Dice «sesión vencida» o 401',
    a: 'La cookie caducó o se copió incompleta. Recarga LEO, vuelve a iniciar sesión si te lo pide y repite los pasos 3 y 4: copia una cookie nueva.',
  },
  {
    q: 'Dice 403 (prohibido)',
    a: 'LEO rechazó la petición fuera del navegador. Espera unos minutos y reintenta. Si sigue, usa el respaldo del scraper: copia la respuesta de horas-nrc desde Network a un archivo y córrelo con --input (README del scraper).',
  },
  {
    q: 'Dice 429 (demasiadas peticiones)',
    a: 'Se hicieron muchas consultas seguidas. Espera 5 a 10 minutos antes de volver a intentar.',
  },
  {
    q: '«No encontré el ciclo»',
    a: 'El ciclo se escribe como en LEO, con guion: 2027-A. Usa «Ver ciclos disponibles» para ver los que existen.',
  },
  {
    q: 'Descargó, pero dice «sin horario publicado»',
    a: 'LEO ya creó los grupos pero aún no les asigna días y horas. No es un error: vuelve a descargar en unos días.',
  },
  {
    q: 'No veo «Cookie» en Request Headers',
    a: 'Asegúrate de estar en la petición horas-nrc (no en la página). Si la lista está vacía, deja Network abierto y vuelve a presionar Buscar en LEO.',
  },
  {
    q: '«No se pudo ejecutar python3» o falta «requests»',
    a: 'Instala Python 3 y luego, en la carpeta leo_scraper, corre: pip install -r requirements.txt',
  },
  {
    q: 'El botón no responde o dice que no hay conexión con el scraper',
    a: 'La descarga solo funciona con la web abierta en tu computadora (npm start). Si no, usa la terminal: ./actualizar-oferta.sh 2027-A dentro de la carpeta del organizador.',
  },
];

const KIND_MSG = {
  sesion: 'LEO no aceptó tu sesión. Copia una cookie nueva (pasos 1 a 4) e intenta otra vez.',
  uso: 'Revisa los datos que escribiste.',
  error: 'La descarga falló. Lee el registro y busca el mensaje en «Si algo sale mal».',
};

async function callBridge(path, body) {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    /* respuesta no JSON */
  }
  if (!data) throw new Error('No hay conexión con el scraper. ¿La web está abierta con npm start?');
  return data;
}

export default function LeoUpdateDialog({ open, onClose, defaultCiclo, onDownloaded }) {
  const dialogRef = useRef(null);
  const [ciclo, setCiclo] = useState(defaultCiclo || '2027-A');
  const [cookie, setCookie] = useState('');
  const [busy, setBusy] = useState(null);
  const [result, setResult] = useState(null);
  const [bridge, setBridge] = useState('revisando');

  useEffect(() => {
    const d = dialogRef.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      fetch('/api/leo/estado')
        .then(r => r.json())
        .then(j => setBridge(j.ok && j.scraper ? 'ok' : 'sin-scraper'))
        .catch(() => setBridge('sin-servidor'));
    }
    if (!open && d.open) d.close();
  }, [open]);

  useEffect(() => {
    if (defaultCiclo) setCiclo(defaultCiclo);
  }, [defaultCiclo]);

  const close = () => {
    setCookie(''); // la cookie no se conserva al cerrar
    onClose();
  };

  const run = async (action) => {
    setBusy(action);
    setResult(null);
    try {
      const data = await callBridge(
        action === 'ciclos' ? '/api/leo/ciclos' : '/api/leo/actualizar',
        action === 'ciclos' ? { cookie } : { cookie, ciclo: ciclo.trim() }
      );
      setResult({ action, ...data });
      if (data.ok && action === 'actualizar') {
        setCookie('');
        onDownloaded();
      }
    } catch (e) {
      setResult({ action, ok: false, kind: 'error', error: e.message });
    } finally {
      setBusy(null);
    }
  };

  const ciclosLine = result?.action === 'ciclos' && result.ok
    ? (result.output.split('\n').find(l => l.startsWith('Ciclos disponibles')) || '')
    : '';

  return (
    <dialog ref={dialogRef} className="leo-dialog" onClose={close} aria-labelledby="leo-dialog-title">
      <div className="dialog-head">
        <h2 id="leo-dialog-title">Actualizar oferta desde LEO</h2>
        <button className="dialog-x" onClick={close} aria-label="Cerrar">×</button>
      </div>

      <div className="dialog-body">
        <section>
          <p className="subtitle">
            La descarga usa tu propia sesión de LEO. La cookie solo se usa para esta descarga: no se guarda en ningún archivo
            ni en el navegador, y se borra del campo al terminar.
          </p>
          <ol className="steps">
            {STEPS.map((s, i) => (
              <li key={s.title}>
                <span className="step-n" aria-hidden>{i + 1}</span>
                <div>
                  <strong>{s.title}</strong>
                  <p>{s.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section className="dialog-form">
          {bridge === 'sin-servidor' && (
            <div className="notice notice-error">
              No hay conexión con el scraper desde esta página. Ábrela con <code>npm run setup</code> (o <code>npm start</code>), o usa la terminal:{' '}
              <code>./actualizar-oferta.sh {ciclo || '2027-A'}</code>
            </div>
          )}
          {bridge === 'sin-scraper' && (
            <div className="notice notice-error">
              No encontré el scraper en <code>scraper/horaria.py</code>. Corre <code>npm run setup</code> o define <code>LEO_SCRAPER_DIR</code>.
            </div>
          )}

          <label className="field">
            <span>Ciclo</span>
            <input
              value={ciclo}
              onChange={e => setCiclo(e.target.value)}
              placeholder="2027-A"
              spellCheck={false}
              autoComplete="off"
            />
          </label>
          <label className="field">
            <span>Cookie de LEO</span>
            <input
              type="password"
              value={cookie}
              onChange={e => setCookie(e.target.value)}
              placeholder="Pega aquí el valor de Cookie"
              autoComplete="off"
              spellCheck={false}
            />
          </label>

          <div className="dialog-actions">
            <button className="btn-primary" disabled={!cookie.trim() || !ciclo.trim() || !!busy} onClick={() => run('actualizar')}>
              {busy === 'actualizar' ? 'Descargando…' : 'Descargar oferta'}
            </button>
            <button className="btn-secondary" disabled={!cookie.trim() || !!busy} onClick={() => run('ciclos')}>
              {busy === 'ciclos' ? 'Consultando…' : 'Ver ciclos disponibles'}
            </button>
          </div>

          {result && (
            <div className={`notice ${result.ok ? 'notice-ok' : 'notice-error'}`} role="status">
              {result.ok
                ? result.action === 'ciclos'
                  ? ciclosLine || 'Consulta lista.'
                  : 'Oferta descargada. El panel ya muestra los datos nuevos y tu horario se puso al día.'
                : result.error || KIND_MSG[result.kind] || KIND_MSG.error}
            </div>
          )}
          {result?.output && (
            <details className="log" open={!result.ok}>
              <summary>Registro del scraper</summary>
              <pre>{result.output}</pre>
            </details>
          )}

          <h3 className="problems-title">Si algo sale mal</h3>
          <div className="problems">
            {PROBLEMS.map(p => (
              <details key={p.q}>
                <summary>{p.q}</summary>
                <p>{p.a}</p>
              </details>
            ))}
          </div>
        </section>
      </div>
    </dialog>
  );
}
