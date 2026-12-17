// Malla curricular — Ingeniería en Computación (CUCEI, plan modular, enero 2023)
// Fuente: ing_computacion_mallacurricular.pdf
//
// Estados de cada materia:
//   'done'        -> ya cursada
//   'pending'     -> quiero llevarla el próximo ciclo (la agendo yo)
//   'falta'       -> me falta, pero no la llevaré todavía
//   'coordinacion'-> me falta pero la agenda la coordinación (no la agendo yo)
//
// Un usuario nuevo empieza con todo en 'falta' y elige en el asistente.
// El campo `status` de cada fila es el avance del autor (LEGACY_STATUS): solo se usa para
// migrar el estado guardado por la versión anterior, que lo tomaba como valor por defecto.

export const CURRICULUM = [
  // ── Semestre I ──
  { id: 'I5288', clave: 'I5288', name: 'Fundamentos de la programación', credits: 8, semester: 1 },
  { id: 'I5247', clave: 'I5247', name: 'Lógica matemática', credits: 8, semester: 1 },
  { id: 'IG738', clave: 'IG738', name: 'Precálculo', credits: 8, semester: 1 },
  { id: 'IL340', clave: 'IL340', name: 'Fundamentos de física', credits: 8, semester: 1 },
  { id: 'IL342', clave: 'IL342', name: 'Introducción a la ingeniería', credits: 8, semester: 1 },
  { id: 'IL341', clave: 'IL341', name: 'Ética y legislación', credits: 8, semester: 1 },

  // ── Semestre II ──
  { id: 'IL352', clave: 'IL352', name: 'Programación estructurada', credits: 10, semester: 2 },
  { id: 'IL345', clave: 'IL345', name: 'Matemáticas discretas', credits: 8, semester: 2 },
  { id: 'IL344', clave: 'IL344', name: 'Cálculo diferencial e integral', credits: 9, semester: 2 },
  { id: 'IL343', clave: 'IL343', name: 'Mecánica', credits: 8, semester: 2 },
  { id: 'IL353', clave: 'IL353', name: 'Administración de proyectos tecnológicos', credits: 8, semester: 2 },
  { id: 'LT251', clave: 'LT251', name: 'Expresión oral y escrita', credits: 6, semester: 2, status: 'pending' },

  // ── Semestre III ──
  { id: 'I5289', clave: 'I5289', name: 'Programación orientada a objetos', credits: 8, semester: 3 },
  { id: 'IB056', clave: 'IB056', name: 'Álgebra lineal', credits: 8, semester: 3 },
  { id: 'IL347', clave: 'IL347', name: 'Ecuaciones diferenciales', credits: 8, semester: 3 },
  { id: 'IL346', clave: 'IL346', name: 'Circuitos electrónicos y electromagnetismo', credits: 8, semester: 3 },
  { id: 'IL363', clave: 'IL363', name: 'Sistemas digitales', credits: 8, semester: 3 },
  { id: 'IL349', clave: 'IL349', name: 'Administración', credits: 8, semester: 3 },

  // ── Semestre IV ──
  { id: 'IL354', clave: 'IL354', name: 'Estructuras de datos', credits: 10, semester: 4 },
  { id: 'IB067', clave: 'IB067', name: 'Probabilidad y estadística', credits: 8, semester: 4 },
  { id: 'IL348', clave: 'IL348', name: 'Métodos numéricos', credits: 8, semester: 4 },
  { id: 'IL365', clave: 'IL365', name: 'Arquitectura de computadoras', credits: 8, semester: 4 },
  { id: 'IL362', clave: 'IL362', name: 'Programación para internet', credits: 7, semester: 4 },
  { id: 'IL350', clave: 'IL350', name: 'Liderazgo y emprendimiento', credits: 7, semester: 4 },

  // ── Semestre V ──
  { id: 'IL355', clave: 'IL355', name: 'Análisis de algoritmos', credits: 8, semester: 5 },
  { id: 'IL356', clave: 'IL356', name: 'Bases de datos', credits: 10, semester: 5 },
  { id: 'IL366', clave: 'IL366', name: 'Sistemas operativos', credits: 10, semester: 5 },
  { id: 'IL361', clave: 'IL361', name: 'Fundamentos de inteligencia artificial', credits: 8, semester: 5 },
  { id: 'IL364', clave: 'IL364', name: 'Redes de computadoras', credits: 8, semester: 5 },
  { id: 'IL369', clave: 'IL369', name: 'Seminario de integración: Protocolo', credits: 4, semester: 5 },

  // ── Semestre VI ──
  { id: 'IL351', clave: 'IL351', name: 'Innovación tecnológica', credits: 8, semester: 6 },
  { id: 'IL367', clave: 'IL367', name: 'Interacción humano computadora', credits: 8, semester: 6 },
  { id: 'CB224', clave: 'CB224', name: 'Ingeniería de software', credits: 8, semester: 6 },
  { id: 'IL358', clave: 'IL358', name: 'Programación de bajo nivel', credits: 8, semester: 6 },
  { id: 'OPT1', clave: 'IL390', name: 'UA 1 Optativa', credits: 8, semester: 6, kind: 'optativa' },
  { id: 'SEL1', clave: 'IL387', name: 'UA 1 Selectiva', credits: 8, semester: 6, kind: 'selectiva', status: 'pending' },

  // ── Semestre VII ──
  { id: 'IL357', clave: 'IL357', name: 'Teoría de la computación', credits: 8, semester: 7 },
  { id: 'IL370', clave: 'IL370', name: 'Seminario de integración: Desarrollo', credits: 6, semester: 7 },
  { id: 'IL372', clave: 'IL372', name: 'Laboratorio abierto: Diseño', credits: 7, semester: 7, kind: 'laboratorio' },
  { id: 'OPT2', clave: 'IL391', name: 'UA 2 Optativa', credits: 8, semester: 7, kind: 'optativa', status: 'pending' },
  { id: 'SEL2', clave: 'IL388', name: 'UA 2 Selectiva', credits: 8, semester: 7, kind: 'selectiva', status: 'pending' },

  // ── Semestre VIII ──
  { id: 'IL359', clave: 'IL359', name: 'Compiladores', credits: 8, semester: 8, status: 'pending' },
  { id: 'IL368', clave: 'IL368', name: 'Seguridad en la información', credits: 8, semester: 8 },
  { id: 'IL373', clave: 'IL373', name: 'Laboratorio abierto: Construcción', credits: 7, semester: 8, kind: 'laboratorio', status: 'coordinacion' },
  { id: 'OPT3', clave: 'IL392', name: 'UA 3 Optativa', credits: 8, semester: 8, kind: 'optativa', status: 'pending' },
  { id: 'SEL3', clave: 'IL389', name: 'UA 3 Selectiva', credits: 8, semester: 8, kind: 'selectiva', status: 'pending' },

  // ── Semestre IX ──
  { id: 'IL360', clave: 'IL360', name: 'Programación paralela y concurrente', credits: 8, semester: 9, status: 'pending' },
  { id: 'IL371', clave: 'IL371', name: 'Seminario de integración: Comunicación', credits: 4, semester: 9, status: 'pending' },
  { id: 'IL374', clave: 'IL374', name: 'Laboratorio abierto: Pruebas', credits: 7, semester: 9, kind: 'laboratorio', status: 'coordinacion' },
].map(s => ({ kind: 'obligatoria', status: 'done', ...s }));

// Avance con el que venía la versión anterior (base de sus cambios guardados en 'om.status')
export const LEGACY_STATUS = Object.fromEntries(CURRICULUM.map(s => [s.id, s.status]));

// Valor de partida para cualquier usuario nuevo
export const DEFAULT_STATUS = 'falta';
for (const s of CURRICULUM) s.status = DEFAULT_STATUS;

// Materias que cuentan como Optativa (módulos de especialización)
export const OPTATIVE_MODULES = [
  {
    name: 'Módulo 1 · Redes de computadoras',
    subjects: [
      { clave: 'IL378', name: 'Administración de redes' },
      { clave: 'IL379', name: 'Programación de aplicaciones de redes' },
      { clave: 'IL380', name: 'Interconexión de redes' },
    ],
  },
  {
    name: 'Módulo 2 · Software de sistemas',
    subjects: [
      { clave: 'IL375', name: 'Programación paralela y en tiempo real' },
      { clave: 'IL376', name: 'Programación de sistemas embebidos' },
      { clave: 'IL377', name: 'Programación de sistemas avanzados' },
    ],
  },
  {
    name: 'Módulo 3 · Sistemas inteligentes',
    subjects: [
      { clave: 'IL381', name: 'Aprendizaje máquina' },
      { clave: 'IL382', name: 'Algoritmos metaheurísticos' },
      { clave: 'IL383', name: 'Redes neuronales artificiales y aprendizaje profundo' },
    ],
  },
  {
    name: 'Módulo 4 · Videojuegos',
    subjects: [
      { clave: 'IL384', name: 'Diseño de videojuegos' },
      { clave: 'IL385', name: 'Programación de gráficos 3D' },
      { clave: 'IL386', name: 'Videojuegos en red' },
    ],
  },
];

export const OPTATIVE_CLAVES = new Set([
  'IL390', 'IL391', 'IL392', 'IL393', 'IL394',
  ...OPTATIVE_MODULES.flatMap(m => m.subjects.map(s => s.clave)),
]);
export const SELECTIVE_CLAVES = new Set(['IL387', 'IL388', 'IL389']);

// Requisitos de egreso fuera de la malla (credits: los que suman al total de la carrera)
export const EXTRA_REQUIREMENTS = [
  { id: 'servicio', name: 'Servicio social' },
  { id: 'practicas', name: 'Prácticas profesionales', credits: 6 },
  { id: 'egel', name: 'Capacitación / EGEL' },
  { id: 'formacion', name: 'Formación integral (IL395)' },
];

export const STATUS_LABELS = {
  done: 'Cursada',
  pending: 'Quiero llevarla',
  falta: 'Me falta (más adelante)',
  coordinacion: 'La agenda coordinación',
};

export const STATUS_CYCLE = ['done', 'pending', 'falta', 'coordinacion'];

export const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX'];

// Nombre oficial por clave (materias concretas, no los huecos de optativa/selectiva)
export const NAME_BY_CLAVE = new Map([
  ...CURRICULUM.filter(s => s.kind !== 'optativa' && s.kind !== 'selectiva').map(s => [s.clave, s.name]),
  ...OPTATIVE_MODULES.flatMap(m => m.subjects.map(s => [s.clave, s.name])),
]);
