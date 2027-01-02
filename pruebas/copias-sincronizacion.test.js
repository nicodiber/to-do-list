// Las copias automáticas dentro de la app (v0.113.0, F02): antes de escribir, al importar, avisos y recordatorio.
import { test, mock, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { crearDriveFalso, googleFalso, DRIVE_LLENO, SESION_VENCIDA, SIN_INTERNET } from './drive-falso.js';

mock.timers.enable({ apis: ['Date', 'setTimeout', 'setInterval'], now: new Date('2027-01-04T10:00:00Z') });
const guardado = new Map();
globalThis.localStorage = { getItem: (k) => guardado.get(k) ?? null, setItem: (k, v) => guardado.set(k, String(v)), removeItem: (k) => guardado.delete(k) };
globalThis.window = { addEventListener() {}, dispatchEvent() {} };
globalThis.google = googleFalso();

// Lo mínimo del navegador para que `confirmar` funcione: contesta según `respuestas` y guarda lo que preguntó.
let respuestas = [];
let preguntas = [];
const elemento = () => ({
  hijos: [], dataset: {}, clics: [],
  append(...h) { this.hijos.push(...h); },
  appendChild(h) { this.hijos.push(h); },
  setAttribute() {}, remove() {}, close() {}, focus() {},
  get lastElementChild() { return this.hijos.at(-1); },
  addEventListener(tipo, fn) { if (tipo === 'click') this.clics.push(fn); },
  showModal() {
    const [titulo, texto, acciones] = this.hijos;
    preguntas.push(`${titulo.textContent} ${texto.textContent}`);
    const respuesta = String(respuestas.shift());
    queueMicrotask(() => acciones.hijos.find((b) => b.dataset.valor === respuesta).clics[0]());
  },
});
globalThis.document = { createElement: elemento, body: elemento(), addEventListener() {}, contains: () => false, visibilityState: 'visible', activeElement: null };

const { conectar } = await import('../assets/js/google-auth.js');
const { crearTarea } = await import('../assets/js/modelos.js');

let drive;
let principal;
let serie = 0;
const tarea = (nombre) => crearTarea({ tarea_nombre: nombre });
const nombres = (archivo) => archivo.contenido.tareas.map((t) => t.tarea_nombre.toLowerCase());

/** Abre la app como en una pestaña nueva, con una versión que todavía no se abrió. */
async function abrirApp(antes = () => {}) {
  const app = await import(`../assets/js/almacenamiento.js?pestaña=${(serie += 1)}`);
  antes(app);
  await app.inicializarAlmacenamiento(`v${serie}`);
  return app;
}
async function agregarTarea(app, nombre) {
  app.estado.tareas.push(tarea(nombre));
  await app.persistirYNotificar({ deshacer: false });
  await app.sincronizarAhora();
}

beforeEach(async () => {
  mock.timers.setTime(Date.now() + 3600000); // que no cuente la espera tras una falla de otra prueba
  drive = crearDriveFalso();
  globalThis.fetch = drive.fetch;
  principal = drive.agregar({ id: 'principal', name: 'super-todo-list-pruebas-datos.json', contenido: { formato: 3, tareas: [tarea('vieja')] } });
  guardado.set('super-todo-list-pruebas:google-conectado', '1');
  respuestas = [];
  preguntas = [];
  await conectar();
});

test('criterio 1: al abrir una versión nueva la copia va antes que la primera escritura', async () => {
  const app = await abrirApp();
  await agregarTarea(app, 'nueva');
  const orden = drive.pedidos.map((p) => p.tipo).filter((t) => t === 'copiar' || t === 'escribir');
  assert.equal(orden[0], 'copiar');
  assert.ok(orden.includes('escribir'));
  assert.deepEqual(drive.copias().map(nombres), [['vieja']]);
  assert.deepEqual(nombres(principal), ['vieja', 'nueva']);
  assert.equal(app.obtenerEstadoSync().avisos.length, 0);
});

test('si otro dispositivo guarda mientras se copia, no se pisa su cambio', async () => {
  drive.antesDeResponder = (p) => {
    if (p.tipo !== 'copiar') return;
    principal.contenido.tareas.push(tarea('de otro dispositivo'));
    principal.modifiedTime = new Date(Date.now() + 60000).toISOString();
  };
  const app = await abrirApp();
  await agregarTarea(app, 'nueva');
  assert.deepEqual(nombres(principal).sort(), ['de otro dispositivo', 'nueva', 'vieja']);
});

test('criterio 5: si la copia falla, deja un solo aviso, la app guarda igual y el aviso se va al lograrla', async () => {
  drive.falla = (p) => p.tipo === 'copiar' && DRIVE_LLENO();
  const app = await abrirApp();
  await agregarTarea(app, 'nueva');
  assert.deepEqual(nombres(principal), ['vieja', 'nueva']);
  const sync = app.obtenerEstadoSync();
  assert.equal(sync.estado, 'sincronizado');
  assert.equal(sync.avisos.length, 1);
  assert.match(sync.avisos[0].mensaje, /copia automática.*no tiene espacio libre/);

  drive.falla = null;
  mock.timers.setTime(Date.now() + 31 * 60 * 1000);
  await agregarTarea(app, 'otra');
  assert.equal(drive.copias().length, 1);
  assert.equal(app.obtenerEstadoSync().avisos.length, 0);
});

test('criterio 5: sin conexión o con la sesión vencida a mitad no escribe, no avisa y queda pendiente', async () => {
  for (const [falla, estadoEsperado] of [[SIN_INTERNET, 'sin-conexion'], [SESION_VENCIDA, 'sesion-vencida']]) {
    const copiasAntes = drive.copias().length;
    const escriturasAntes = drive.pedidos.filter((p) => p.tipo === 'escribir').length;
    drive.falla = (p) => p.tipo === 'copiar' && falla();
    const app = await abrirApp();
    assert.equal(app.obtenerEstadoSync().estado, estadoEsperado);
    assert.equal(app.obtenerEstadoSync().avisos.length, 0);
    assert.equal(drive.pedidos.filter((p) => p.tipo === 'escribir').length, escriturasAntes);
    drive.falla = null;
    await conectar();
    await app.sincronizarAhora();
    assert.equal(drive.copias().length, copiasAntes + 1);
  }
});

test('modo solo lectura: no copia', async () => {
  principal.contenido.formato = 99;
  const app = await abrirApp();
  assert.equal(app.obtenerEstadoSync().soloLectura, true);
  await app.sincronizarAhora();
  assert.equal(drive.copias().length, 0);
  assert.equal(drive.carpetas().length, 0);
});

test('criterio 4: al importar copia antes lo actual, con lo que todavía no se subió', async () => {
  const app = await abrirApp();
  app.estado.tareas.push(tarea('sin subir'));
  await app.persistirYNotificar({ deshacer: false });
  respuestas = [true];
  await app.importarJSON({ text: async () => JSON.stringify({ tareas: [tarea('importada')] }) });
  const copia = drive.copias().at(-1);
  assert.match(copia.name, /-antes-de-importar\.json$/);
  assert.deepEqual(nombres(copia), ['vieja', 'sin subir']);
  assert.deepEqual(app.estado.tareas.map((t) => t.tarea_nombre.toLowerCase()), ['importada']);
});

test('criterio 4: si la copia falla, pregunta; cancelar no importa nada y aceptar sigue', async () => {
  const app = await abrirApp();
  drive.falla = (p) => p.tipo === 'crear' && DRIVE_LLENO();
  const archivo = { text: async () => JSON.stringify({ tareas: [tarea('importada')] }) };
  respuestas = [true, false];
  await app.importarJSON(archivo);
  assert.match(preguntas[1], /Importar sin copia.*no tiene espacio libre/);
  assert.deepEqual(app.estado.tareas.map((t) => t.tarea_nombre.toLowerCase()), ['vieja']);
  respuestas = [true, true];
  await app.importarJSON(archivo);
  assert.deepEqual(app.estado.tareas.map((t) => t.tarea_nombre.toLowerCase()), ['importada']);
});

test('criterio 6: el recordatorio pasa a 90 días solo si nunca se eligió un plazo', async () => {
  const app = await abrirApp();
  const clave = 'super-todo-list-pruebas:recordatorio-copia-dias';
  guardado.set('super-todo-list-pruebas:ultima-exportacion', new Date(Date.now() - 45 * 86400000).toISOString());
  guardado.delete(clave);
  assert.equal(app.leerDiasRecordatorioCopia(), 90);
  assert.equal(app.copiaVencida(), null, 'a los 45 días ya no molesta');
  for (const dias of [0, 7, 14, 30]) {
    guardado.set(clave, String(dias));
    assert.equal(app.leerDiasRecordatorioCopia(), dias);
  }
  assert.deepEqual(app.copiaVencida(), { dias: 45, nunca: false }, 'quien eligió 30 sigue en 30');
});
