#!/usr/bin/env node
// Configura el proyecto y abre la web: `npm run setup` (o `node scripts/setup.mjs`).
// Funciona en Linux, macOS y Windows; no necesita dependencias propias.
//
//   1. Revisa Node y Python.
//   2. Instala las dependencias de la web (npm install).
//   3. Crea .venv e instala lo que pide el scraper de LEO (scraper/requirements.txt).
//   4. Arranca la web en http://127.0.0.1:5173 y la abre en el navegador.
//
// Opciones: --sin-abrir (no abre el navegador)  --solo-instalar (no arranca la web)
import { spawnSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WIN = process.platform === 'win32';
const args = new Set(process.argv.slice(2));

const step = (msg) => console.log(`\n▶ ${msg}`);
const ok = (msg) => console.log(`  ✓ ${msg}`);
const warn = (msg) => console.log(`  ! ${msg}`);
const fail = (msg) => { console.error(`\n✗ ${msg}`); process.exit(1); };

function run(cmd, cmdArgs, opts = {}) {
  const r = spawnSync(cmd, cmdArgs, { cwd: ROOT, stdio: 'inherit', shell: WIN, ...opts });
  return r.status === 0;
}

function probe(cmd, cmdArgs) {
  const r = spawnSync(cmd, cmdArgs, { encoding: 'utf8', shell: WIN });
  return r.status === 0 ? (r.stdout || r.stderr).trim() : null;
}

// 1. Node
step('Revisando Node');
const [major] = process.versions.node.split('.').map(Number);
if (major < 20) fail(`Necesitas Node 20 o más nuevo (tienes ${process.version}). Descárgalo de https://nodejs.org`);
ok(`Node ${process.version}`);

// 2. Dependencias de la web
step('Instalando dependencias de la web (npm install)');
if (!run('npm', ['install', '--no-fund', '--no-audit'])) fail('Falló npm install.');
ok('Dependencias listas');

// 3. Python + scraper de LEO (opcional: sin él la web funciona, solo sin «Actualizar desde LEO»)
step('Preparando el scraper de LEO (Python)');
const candidates = WIN ? [['py', ['-3']], ['python', []]] : [['python3', []], ['python', []]];
let python = null;
for (const [cmd, pre] of candidates) {
  const v = probe(cmd, [...pre, '--version']);
  const m = v && v.match(/Python (\d+)\.(\d+)/);
  if (m && (Number(m[1]) > 3 || (Number(m[1]) === 3 && Number(m[2]) >= 10))) { python = [cmd, pre, v]; break; }
}
const venvPython = WIN ? path.join(ROOT, '.venv', 'Scripts', 'python.exe') : path.join(ROOT, '.venv', 'bin', 'python');
let scraperOk = false;
if (!python) {
  warn('No encontré Python 3.10+. La web funciona igual, pero sin «Actualizar desde LEO».');
  warn('Instálalo desde https://www.python.org y vuelve a correr: npm run setup');
} else {
  ok(python[2]);
  if (!fs.existsSync(venvPython)) {
    if (!run(python[0], [...python[1], '-m', 'venv', '.venv'])) warn('No se pudo crear .venv (en Debian/Ubuntu: sudo apt install python3-venv).');
  }
  if (fs.existsSync(venvPython)) {
    scraperOk = run(venvPython, ['-m', 'pip', 'install', '--quiet', '--disable-pip-version-check', '-r', path.join('scraper', 'requirements.txt')]);
    if (scraperOk) ok('Scraper listo en .venv');
    else warn('Falló pip install; «Actualizar desde LEO» no funcionará hasta resolverlo.');
  }
}

if (args.has('--solo-instalar')) {
  console.log('\nTodo instalado. Arranca la web con: npm start');
  process.exit(0);
}

// 4. Web
step('Arrancando la web en http://127.0.0.1:5173');
console.log('  Para detenerla presiona Ctrl+C.');
if (scraperOk) console.log('  Para traer la oferta: «Oferta de LEO» → «Actualizar desde LEO» y pega tu cookie ahí.');
const viteArgs = ['vite', ...(args.has('--sin-abrir') ? [] : ['--open'])];
const child = spawn('npx', viteArgs, { cwd: ROOT, stdio: 'inherit', shell: WIN });
child.on('exit', code => process.exit(code ?? 0));
