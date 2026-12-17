// Puente local entre la web y el scraper de LEO (scraper/horaria.py).
// Solo existe mientras corre `npm run dev` (o `npm run preview`) en tu máquina.
//
// Seguridad:
// - Solo responde a peticiones de la propia página (mismo origen, host local).
// - La cookie viaja en el cuerpo de la petición y se entrega al scraper como variable
//   de entorno del proceso hijo: no se escribe en disco, no se registra y se borra de
//   cualquier salida antes de devolverla.

import { spawn } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
// El scraper viene en scraper/; LEO_SCRAPER_DIR permite usar otra copia
const SCRAPER_DIR = path.resolve(process.env.LEO_SCRAPER_DIR || path.join(ROOT, 'scraper'));
const OFFER_DIR = path.join(ROOT, 'public', 'oferta');
// Python del entorno que crea `npm run setup` (.venv); si no existe, el del sistema
const VENV_PYTHON = process.platform === 'win32'
  ? path.join(ROOT, '.venv', 'Scripts', 'python.exe')
  : path.join(ROOT, '.venv', 'bin', 'python');
const PYTHON = process.env.LEO_PYTHON || (fs.existsSync(VENV_PYTHON) ? VENV_PYTHON
  : process.platform === 'win32' ? 'python' : 'python3');
const CARRERA = 'ICOM';
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const TIMEOUT_MS = 10 * 60 * 1000;

let running = false;

function hostOk(req) {
  const host = String(req.headers.host || '').replace(/:\d+$/, '');
  if (!LOCAL_HOSTS.has(host)) return false;
  const origin = req.headers.origin;
  if (origin) {
    try {
      const o = new URL(origin);
      if (!LOCAL_HOSTS.has(o.hostname)) return false;
      if (o.host !== req.headers.host) return false;
    } catch {
      return false;
    }
  }
  return req.headers['sec-fetch-site'] ? req.headers['sec-fetch-site'] === 'same-origin' : true;
}

function readJson(req, limit = 16 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', c => {
      size += c.length;
      if (size > limit) {
        reject(new Error('Petición demasiado grande.'));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'));
      } catch {
        reject(new Error('JSON inválido.'));
      }
    });
    req.on('error', reject);
  });
}

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

function cleanCookie(raw) {
  const cookie = String(raw || '').trim();
  if (!cookie) throw new Error('Falta la cookie de LEO.');
  if (/[\r\n]/.test(cookie)) throw new Error('La cookie no puede tener saltos de línea: copia solo el valor del encabezado Cookie.');
  if (cookie.length > 8000) throw new Error('La cookie es demasiado larga; revisa que copiaste solo el encabezado Cookie.');
  return cookie;
}

function runScraper(args, cookie) {
  return new Promise(resolve => {
    const child = spawn(PYTHON, ['horaria.py', ...args], {
      cwd: SCRAPER_DIR,
      env: { ...process.env, LEO_COOKIE: cookie, PYTHONIOENCODING: 'utf-8' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let out = '';
    const add = d => { out += d.toString('utf8'); if (out.length > 200_000) out = out.slice(-200_000); };
    child.stdout.on('data', add);
    child.stderr.on('data', add);
    const timer = setTimeout(() => child.kill('SIGTERM'), TIMEOUT_MS);
    child.on('error', e => {
      clearTimeout(timer);
      resolve({ code: -1, output: `No se pudo ejecutar ${PYTHON}: ${e.message}` });
    });
    child.on('close', code => {
      clearTimeout(timer);
      // Nunca devolver la cookie, aunque algo la imprimiera
      const value = cookie.includes('=') ? cookie : `LEO_WEB_SESSION=${cookie}`;
      let safe = out;
      for (const piece of new Set([cookie, value, ...value.split(';').map(p => p.split('=').slice(1).join('=').trim())])) {
        if (piece && piece.length >= 8) safe = safe.split(piece).join('[cookie oculta]');
      }
      // Rutas absolutas -> relativas, para que el registro se lea mejor
      safe = safe.split(ROOT + path.sep).join('').split(SCRAPER_DIR + path.sep).join('scraper/');
      resolve({ code, output: safe.trim() });
    });
  });
}

// El scraper sale con 3 ante 401/403 (sesión), 2 ante errores de uso, 1 otros
const KIND = { 0: 'ok', 2: 'uso', 3: 'sesion' };

async function handle(req, res, action) {
  if (req.method !== 'POST') return send(res, 405, { ok: false, error: 'Usa POST.' });
  if (!hostOk(req)) return send(res, 403, { ok: false, error: 'Solo se acepta desde esta misma página en tu computadora.' });
  if (!String(req.headers['content-type'] || '').startsWith('application/json')) {
    return send(res, 415, { ok: false, error: 'Se esperaba JSON.' });
  }
  if (!fs.existsSync(path.join(SCRAPER_DIR, 'horaria.py'))) {
    return send(res, 500, { ok: false, kind: 'scraper', error: `No encontré el scraper en ${SCRAPER_DIR}. Corre «npm run setup» o define LEO_SCRAPER_DIR con su ruta.` });
  }
  if (running) return send(res, 409, { ok: false, error: 'Ya hay una descarga en curso; espera a que termine.' });

  let body;
  let cookie;
  try {
    body = await readJson(req);
    cookie = cleanCookie(body.cookie);
  } catch (e) {
    return send(res, 400, { ok: false, kind: 'uso', error: e.message });
  }

  let args;
  if (action === 'ciclos') {
    args = ['--listar', 'ciclos', '--carrera', CARRERA];
  } else {
    const ciclo = String(body.ciclo || '').trim();
    if (!/^[A-Za-z0-9_-]{1,20}$/.test(ciclo)) {
      return send(res, 400, { ok: false, kind: 'uso', error: 'Escribe el ciclo como en LEO, por ejemplo 2027-A.' });
    }
    fs.mkdirSync(OFFER_DIR, { recursive: true });
    args = ['--ciclo', ciclo, '--carrera', CARRERA, '--web-dir', OFFER_DIR, '--sin-raw'];
  }

  running = true;
  try {
    const { code, output } = await runScraper(args, cookie);
    send(res, 200, { ok: code === 0, code, kind: KIND[code] || 'error', output });
  } finally {
    running = false;
  }
}

export default function leoBridge() {
  const mount = (server) => {
    // La oferta se sirve directo del disco: así un archivo recién descargado se ve
    // sin reiniciar el servidor (Vite solo conoce los archivos de public/ del arranque).
    server.middlewares.use('/oferta', (req, res, next) => {
      const name = decodeURIComponent((req.url || '').split('?')[0].replace(/^\//, ''));
      if (!/^(index|horarios_[\w-]+)\.json$/.test(name)) return next();
      const file = path.join(OFFER_DIR, name);
      fs.readFile(file, (err, data) => {
        if (err) return send(res, 404, { ok: false, error: 'No existe ' + name });
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.end(data);
      });
    });
    server.middlewares.use('/api/leo/actualizar', (req, res) => handle(req, res, 'actualizar'));
    server.middlewares.use('/api/leo/ciclos', (req, res) => handle(req, res, 'ciclos'));
    server.middlewares.use('/api/leo/estado', (req, res) => {
      if (!hostOk(req)) return send(res, 403, { ok: false });
      send(res, 200, { ok: true, scraper: fs.existsSync(path.join(SCRAPER_DIR, 'horaria.py')), running });
    });
  };
  return {
    name: 'leo-bridge',
    configureServer: mount,
    configurePreviewServer: mount,
  };
}
