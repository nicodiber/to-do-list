// Copias automáticas en Drive (v0.113.0, F02): cuándo se hacen, cuántas quedan y qué nunca se toca.
import { test, mock, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { crearDriveFalso, googleFalso, DRIVE_LLENO, SESION_VENCIDA, ERROR_DE_DRIVE, SIN_INTERNET } from './drive-falso.js';

const DIA = 86400000;
mock.timers.enable({ apis: ['Date'], now: new Date('2027-01-04T10:00:00Z') });
globalThis.google = googleFalso();
const { conectar } = await import('../assets/js/google-auth.js');
const { buscarArchivoRemoto } = await import('../assets/js/google-drive-sync.js');

let drive;
let principal;
let serie = 0;
/** Cada dispositivo es una carga nueva del módulo: no recuerda nada de los demás. */
const dispositivo = () => import(`../assets/js/copias-drive.js?dispositivo=${(serie += 1)}`);
const copiar = (d, version = 'v1') => d.copiarSiHaceFalta({ principal: { id: principal.id, modifiedTime: principal.modifiedTime }, version, ahoraMs: Date.now() });
const pasarDias = async (n) => {
  mock.timers.tick(n * DIA);
  await conectar();
};
const cambiarPrincipal = (tareas) => Object.assign(principal, { contenido: { tareas }, modifiedTime: new Date().toISOString() });

beforeEach(async () => {
  drive = crearDriveFalso();
  globalThis.fetch = drive.fetch;
  principal = drive.agregar({ name: 'super-todo-list-pruebas-datos.json', contenido: { tareas: ['original'] } });
  await conectar();
});

test('criterio 1: una versión nueva copia una sola vez, con fecha y versión en el nombre', async () => {
  const d = await dispositivo();
  assert.equal(await copiar(d), true);
  assert.equal(await copiar(d), false);
  assert.equal(await copiar(await dispositivo()), false, 'otro dispositivo, más tarde, ve la copia que ya está');
  const [copia] = drive.copias();
  assert.equal(drive.copias().length, 1);
  assert.match(copia.name, /^super-todo-list-pruebas-copia-2027-01-04-\d{4}-v1\.json$/);
  assert.deepEqual(copia.contenido, { tareas: ['original'] });
  assert.equal(drive.carpetas()[0].name, 'STDL copias (pruebas)');
  assert.deepEqual(copia.parents, [drive.carpetas()[0].id]);

  assert.equal(await copiar(d, 'v2'), true, 'la versión siguiente hace la suya');
  assert.equal(drive.copias().length, 2);
});

test('criterio 1: dos dispositivos a la vez dejan una sola copia y una sola carpeta', async () => {
  const [a, b] = [await dispositivo(), await dispositivo()];
  await Promise.all([copiar(a), copiar(b)]);
  assert.equal(drive.pedidos.filter((p) => p.tipo === 'copiar').length, 2, 'las dos llegaron a copiar');
  assert.equal(drive.copias().length, 1);
  assert.equal(drive.carpetas().length, 1);
});

test('criterio 2: a los 7 días copia otra solo si hubo cambios', async () => {
  const d = await dispositivo();
  await copiar(d);
  await pasarDias(6);
  cambiarPrincipal(['a los 6 días']);
  assert.equal(await copiar(d), false, 'todavía no pasaron 7 días');
  await pasarDias(1.01);
  assert.equal(await copiar(d), true);
  assert.deepEqual(drive.copias().at(-1).contenido, { tareas: ['a los 6 días'] });
  await pasarDias(30);
  assert.equal(await copiar(d), false, 'sin cambios desde la última');
  assert.equal(await copiar(await dispositivo()), false, 'tampoco al volver a abrir la app');
});

test('criterio 3: quedan 10, la más vieja va a la papelera y el principal no se toca', async () => {
  const d = await dispositivo();
  for (let i = 1; i <= 12; i += 1) {
    await copiar(d, `v${i}`);
    mock.timers.tick(1000);
  }
  assert.deepEqual(drive.copias().map((c) => c.appProperties.stdl_version), ['v3', 'v4', 'v5', 'v6', 'v7', 'v8', 'v9', 'v10', 'v11', 'v12']);
  assert.equal([...drive.archivos.values()].filter((a) => a.trashed).length, 2, 'van a la papelera, no se eliminan');
  assert.ok(!drive.pedidos.some((p) => p.id === principal.id && p.tipo !== 'copiar'), 'al principal solo se lo copió');
  assert.deepEqual([principal.trashed, principal.parents, principal.name], [false, ['raiz'], 'super-todo-list-pruebas-datos.json']);
});

test('una copia que el usuario movió a otra carpeta no se manda a la papelera', async () => {
  const d = await dispositivo();
  await copiar(d, 'v0');
  const guardada = drive.copias()[0];
  guardada.parents = ['otra'];
  for (let i = 1; i <= 11; i += 1) await copiar(d, `v${i}`);
  assert.equal(guardada.trashed, false);
});

test('carpeta borrada: se crea de nuevo con su copia', async () => {
  await copiar(await dispositivo());
  drive.carpetas()[0].trashed = true;
  assert.equal(await copiar(await dispositivo()), true);
  assert.equal(drive.carpetas().length, 1);
  assert.equal(drive.copias().length, 1);
});

test('Drive lleno: informa el motivo y espera media hora para reintentar', async () => {
  const d = await dispositivo();
  drive.falla = (p) => p.tipo === 'copiar' && DRIVE_LLENO();
  await assert.rejects(copiar(d), { codigo: 'drive-lleno' });
  const pedidos = drive.pedidos.length;
  assert.equal(await copiar(d), false);
  assert.equal(drive.pedidos.length, pedidos, 'no insiste en cada guardado');
  drive.falla = null;
  mock.timers.tick(31 * 60 * 1000);
  assert.equal(await copiar(d), true);
});

test('una copia semanal que falla avisa, no pasa como hecha', async () => {
  const d = await dispositivo();
  await copiar(d);
  await pasarDias(8);
  cambiarPrincipal(['nuevo']);
  drive.falla = (p) => p.tipo === 'copiar' && ERROR_DE_DRIVE();
  await assert.rejects(copiar(d), { codigo: 'otro' });
});

test('sin conexión o con la sesión vencida a mitad no espera: copia apenas vuelve', async () => {
  for (const falla of [SIN_INTERNET, SESION_VENCIDA]) {
    const d = await dispositivo();
    const version = `v-${falla.name}`;
    drive.falla = (p) => p.tipo === 'copiar' && falla();
    await assert.rejects(copiar(d, version), (error) => d.esFaltaDeConexion(error));
    drive.falla = null;
    await conectar();
    assert.equal(await copiar(d, version), true);
  }
  assert.equal(drive.copias().length, 2);
});

test('si se corta después de copiar, no copia dos veces', async () => {
  const d = await dispositivo();
  drive.falla = () => drive.copias().length > 0 && SIN_INTERNET();
  await assert.rejects(copiar(d), { codigo: 'sin-conexion' });
  drive.falla = null;
  await copiar(d);
  await copiar(await dispositivo());
  assert.equal(drive.copias().length, 1);
});

test('si falla solo la limpieza, la copia vale igual', async () => {
  const d = await dispositivo();
  for (let i = 1; i <= 10; i += 1) await copiar(d, `v${i}`);
  drive.falla = (p) => p.tipo === 'cambiar' && ERROR_DE_DRIVE();
  assert.equal(await copiar(d, 'v11'), true);
  drive.falla = null;
  await copiar(await dispositivo(), 'v11');
  assert.equal(drive.copias().length, 10, 'lo que sobró se ordena la próxima vez');
});

test('buscarArchivoRemoto no confunde una copia con el principal, ni con su mismo nombre', async () => {
  drive.archivos.clear();
  drive.agregar({ name: 'super-todo-list-pruebas-datos.json', appProperties: { stdl_copia: 'super-todo-list-pruebas' } });
  assert.equal(await buscarArchivoRemoto(), null);
  principal = drive.agregar({ name: 'super-todo-list-pruebas-datos.json' });
  const encontrado = await buscarArchivoRemoto();
  assert.deepEqual([encontrado.id, encontrado.duplicados], [principal.id, 0]);
});
