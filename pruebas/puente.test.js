// Pruebas de la planilla puente con Claude: lógica pura y flujo completo contra una planilla falsa, con datos de ejemplo.
// Correr con: node --test pruebas/   (Node 22 o más nuevo; sin npm ni dependencias). No usa red ni datos reales.
globalThis.window ??= globalThis;
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  idsCortos, resolverIdCorto, construirResumen, construirGuia, leerPropuestas, validarPropuesta, normalizarFechaCelda, completarFilas,
  COLUMNAS_PROPUESTAS, COLUMNAS_RESUMEN,
} from '../assets/js/puente-logica.js';
import { crearClienteSheets } from '../assets/js/puente-sheets.js';
import { crearPuente } from '../assets/js/puente.js';
import { crearTarea, crearMeta } from '../assets/js/modelos.js';

// ---------- Datos de ejemplo

const categoria = (id, nombre, prioridad, padre = null) => ({ categoria_id: id, categoria_nombre: nombre, categoria_prioridad: prioridad, categoria_padre_id: padre });
const conId = (id, tarea) => ({ ...tarea, tarea_id: id });

function datosDeEjemplo() {
  const meta = { ...crearMeta({ meta_nombre: 'Aprender guitarra' }), meta_id: 'meta-1' };
  return {
    categorias: [categoria('c1', 'Estudio', 1), categoria('c2', 'Casa', 2), categoria('c3', 'Cocina', 1, 'c2')],
    metas: [meta],
    tareas: [
      conId('aaaaaa11-0000', crearTarea({ tarea_nombre: 'Lavar platos', categoria_id: 'c3' })),
      conId('bbbbbb22-0000', crearTarea({ tarea_nombre: 'Leer capítulo 1', categoria_id: 'c1', tarea_descripcion: 'Páginas 1 a 20', meta_id: 'meta-1' })),
      conId('cccccc33-0000', crearTarea({ tarea_nombre: 'Leer capítulo 2', categoria_id: 'c1', tarea_dependiente: 'bbbbbb22-0000', tarea_estado: 'bloqueada' })),
      conId('dddddd44-0000', crearTarea({ tarea_nombre: '=SUMA(1;2)', categoria_id: 'c2' })),
      conId('eeeeee55-0000', crearTarea({ tarea_nombre: 'Ya hecha', categoria_id: 'c2', tarea_estado: 'completada' })),
    ],
  };
}

/** Fila de «Propuestas» a partir de un objeto, en el orden de las columnas. */
const filaPropuesta = (o) => COLUMNAS_PROPUESTAS.map((c) => o[c] ?? '');

// ---------- Lógica pura

test('los ids cortos no se repiten y crecen si hace falta', () => {
  const cortos = idsCortos([{ tarea_id: 'abcdef-1' }, { tarea_id: 'abcdef-2' }, { tarea_id: 'zzzzzz-9' }]);
  assert.deepEqual([...cortos.values()], ['abcdef-1', 'abcdef-2', 'zzzzzz-9']);
  assert.deepEqual([...idsCortos([{ tarea_id: '111111-a' }, { tarea_id: '222222-b' }]).values()], ['111111', '222222']);
  assert.equal(idsCortos([]).size, 0);
});

test('un id dudoso, corto o inexistente no elige ninguna tarea', () => {
  const tareas = [{ tarea_id: 'abcdef-1' }, { tarea_id: 'abcdef-2' }];
  assert.match(resolverIdCorto('abcdef', tareas).error, /coincide con 2/);
  assert.match(resolverIdCorto('abc', tareas).error, /Falta el id/);
  assert.match(resolverIdCorto('zzzzzz', tareas).error, /No hay ninguna/);
  assert.equal(resolverIdCorto('abcdef-2', tareas).tarea.tarea_id, 'abcdef-2');
});

test('el resumen trae solo las abiertas, en el orden de categorías de STDL, y la fila coincide con la de detalle', () => {
  const { resumen, detalle } = construirResumen(datosDeEjemplo());
  assert.deepEqual(resumen[0], COLUMNAS_RESUMEN);
  assert.deepEqual(resumen.slice(1).map((f) => f[0]), ['bbbbbb', 'aaaaaa', 'dddddd', 'cccccc']); // la bloqueada, al final
  assert.deepEqual(detalle.map((f) => f[0]), resumen.map((f) => f[0]));
  const leer = resumen[1];
  assert.equal(leer[2], 'Estudio');
  assert.equal(leer[7], 'Aprender guitarra');
  assert.equal(detalle[1][1], 'Páginas 1 a 20');
  assert.equal(resumen[4][8], 'bbbbbb'); // capítulo 2 espera al capítulo 1
  assert.equal(resumen[2][2], 'Casa / Cocina');
});

test('una urgente pasa adelante de las demás en el resumen, como en STDL', () => {
  const datos = datosDeEjemplo();
  datos.tareas[0].tarea_urgente = true;
  assert.equal(construirResumen(datos).resumen[1][0], 'aaaaaa');
});

test('la guía lista categorías con su camino, en orden, y las metas', () => {
  const guia = construirGuia(datosDeEjemplo()).map((f) => f[1]);
  assert.ok(guia.indexOf('Estudio') < guia.indexOf('Casa') && guia.indexOf('Casa') < guia.indexOf('Casa / Cocina'));
  assert.ok(guia.includes('Aprender guitarra'));
});

test('sin tareas, el resumen queda con el encabezado', () => {
  assert.equal(construirResumen({}).resumen.length, 1);
});

test('completarFilas pisa con vacíos lo que sobraba', () => {
  assert.deepEqual(completarFilas([['a', 'b'], ['c']], 3), [['a', 'b'], ['c', ''], ['', '']]);
});

test('las fechas con formato argentino se entienden', () => {
  assert.equal(normalizarFechaCelda('5/1/2027'), '2027-01-05');
  assert.equal(normalizarFechaCelda('5/1/2027 9:30:00'), '2027-01-05T09:30');
  assert.equal(normalizarFechaCelda('2027-01-05 9:30'), '2027-01-05T09:30');
  assert.equal(normalizarFechaCelda('2027-01-05'), '2027-01-05');
});

test('leerPropuestas: vacías se saltean, celda vacía no cambia, «-» vacía y el nombre no se puede vaciar', () => {
  const { propuestas } = leerPropuestas([
    COLUMNAS_PROPUESTAS,
    [],
    filaPropuesta({ accion: 'Editar', id: 'aaaaaa', nombre: '-', categoria: '-', urgente: 'Sí', motivo: 'orden' }),
    filaPropuesta({ accion: 'editar', id: 'aaaaaa', urgente: 'quizás', estado: 'Aplicada' }),
  ]);
  assert.equal(propuestas.length, 2);
  assert.equal(propuestas[0].fila, 3);
  assert.deepEqual(propuestas[0].cambios, { categoria: '', urgente: true });
  assert.equal(propuestas[0].errores.length, 1);
  assert.equal(propuestas[1].estado, 'aplicada');
  assert.match(propuestas[1].errores[0], /quizás/);
});

test('leerPropuestas encuentra las columnas aunque cambien de lugar y avisa si falta alguna', () => {
  const dadas = [...COLUMNAS_PROPUESTAS].reverse();
  const fila = dadas.map((c) => ({ accion: 'crear', nombre: 'Comprar cuerdas' })[c] ?? '');
  assert.equal(leerPropuestas([dadas, fila]).propuestas[0].cambios.nombre, 'Comprar cuerdas');
  assert.deepEqual(leerPropuestas([COLUMNAS_PROPUESTAS.filter((c) => c !== 'motivo')]).faltan, ['motivo']);
});

test('validarPropuesta frena acciones inventadas, tareas cumplidas y posponer sin fecha', () => {
  const { tareas } = datosDeEjemplo();
  const p = (accion, id, cambios = {}) => validarPropuesta({ accion, id, cambios, errores: [] }, tareas);
  assert.match(p('borrar todo', '').error, /no existe/);
  assert.match(p('completar', 'eeeeee').error, /completada/);
  assert.match(p('posponer', 'aaaaaa').error, /fecha_sugerida/);
  assert.match(p('crear', '').error, /nombre/);
  assert.match(p('posponer', 'aaaaaa', { fecha_sugerida: '2027-01-05' }).avisos[0], /adelantarla/);
  assert.equal(p('posponer', 'aaaaaa', { fecha_sugerida: '2027-01-05T10:00' }).avisos.length, 0);
});

// ---------- Planilla falsa: responde como la API de Sheets y de Drive, en memoria

function planillaFalsa() {
  const s = { hojas: null, creadas: 0, cortada: false, apagada: false, pedidos: [] };
  const responder = (status, cuerpo) => ({ ok: status < 400, status, json: async () => cuerpo });
  const partir = (rango) => {
    const m = /^'(.+)'(?:!([A-Z])(\d+)?(?::.*)?)?$/.exec(rango);
    return { hoja: m[1], columna: m[2] ? m[2].charCodeAt(0) - 65 : 0, fila: Number(m[3] || 1) - 1 };
  };
  const escribir = (rango, values) => {
    const { hoja, columna, fila } = partir(rango);
    values.forEach((v, i) => {
      s.hojas[hoja][fila + i] ??= [];
      v.forEach((celda, j) => { s.hojas[hoja][fila + i][columna + j] = celda; });
    });
  };
  // Como Sheets: recorta las celdas y filas vacías del final.
  const leer = (hoja) => {
    const filas = Array.from(s.hojas[hoja], (f) => {
      const llena = Array.from(f || [], (c) => String(c ?? ''));
      while (llena.length > 0 && llena.at(-1) === '') llena.pop();
      return llena;
    });
    while (filas.length > 0 && filas.at(-1).length === 0) filas.pop();
    return filas;
  };
  s.leer = leer;
  s.agregar = (o) => { s.hojas.Propuestas[leer('Propuestas').length] = filaPropuesta(o); };
  s.pedir = async (url, { method, body } = {}) => {
    s.pedidos.push(`${method} ${url}`);
    if (s.cortada) throw new TypeError('Failed to fetch');
    if (s.apagada) return responder(403, { error: { details: [{ reason: 'SERVICE_DISABLED' }] } });
    const cuerpo = body ? JSON.parse(body) : null;
    const u = new URL(url);
    const camino = decodeURIComponent(u.pathname);
    if (u.host === 'www.googleapis.com') return responder(200, { files: s.hojas ? [{ id: 'plan1' }] : [] });
    if (method === 'POST' && camino === '/v4/spreadsheets') {
      s.creadas += 1;
      s.hojas = Object.fromEntries(cuerpo.sheets.map((h) => [h.properties.title, []]));
      return responder(200, { spreadsheetId: 'plan1' });
    }
    if (camino.endsWith('plan1:batchUpdate')) return responder(200, {});
    if (camino.endsWith('/values:batchUpdate')) {
      cuerpo.data.forEach((d) => escribir(d.range, d.values));
      return responder(200, {});
    }
    if (camino.endsWith('/values:batchGet')) return responder(200, { valueRanges: u.searchParams.getAll('ranges').map((r) => ({ values: leer(partir(r).hoja) })) });
    const rango = camino.split('/values/')[1];
    if (method === 'PUT') {
      escribir(rango, cuerpo.values);
      return responder(200, {});
    }
    return responder(200, { values: leer(partir(rango).hoja) });
  };
  return s;
}

// ---------- Flujo completo, con las propuestas y la lógica reales de la app

const { estado } = await import('../assets/js/almacenamiento.js');
const { construirTarjeta } = await import('../assets/js/puente-app.js');
const { aplicarPropuesta } = await import('../assets/js/asistente.js');

let planilla;
let reloj;
beforeEach(() => {
  Object.assign(estado, datosDeEjemplo());
  planilla = planillaFalsa();
  reloj = new Date(2027, 0, 4, 10, 0);
});

function nuevoPuente(guardado = {}, extra = {}) {
  const almacen = { leer: (c) => guardado[c] || '', guardar: (c, v) => { guardado[c] = v; } };
  return crearPuente({
    cliente: crearClienteSheets({ obtenerToken: () => 'token-de-ejemplo', pedir: planilla.pedir }),
    nombre: 'super-todo-list-pruebas-puente-claude', almacen, obtenerDatos: () => estado, construir: construirTarjeta, aplicar: aplicarPropuesta, ahora: () => reloj, ...extra,
  });
}

const tarea = (id) => estado.tareas.find((t) => t.tarea_id.startsWith(id));
const filaDe = (n) => Object.fromEntries(COLUMNAS_PROPUESTAS.map((c, i) => [c, planilla.leer('Propuestas')[n - 1]?.[i] ?? '']));
const pendientes = (p) => p.obtener().tarjetas.filter((t) => t.estado === 'pendiente');

test('activar crea la planilla una sola vez y otro dispositivo encuentra la misma', async () => {
  assert.equal(await nuevoPuente().activar(), true);
  assert.equal(await nuevoPuente().activar(), true);
  assert.equal(planilla.creadas, 1);
  assert.deepEqual(planilla.leer('Propuestas')[0], COLUMNAS_PROPUESTAS);
  assert.equal(planilla.leer('Resumen').length, 5);
  assert.equal(planilla.leer('Resumen')[3][1], '=SUMA(1;2)'); // texto, no fórmula
});

test('editar: nada cambia hasta aprobar; al aprobar cambia la tarea y queda marcada', async () => {
  const p = nuevoPuente();
  await p.activar();
  planilla.agregar({ accion: 'editar', id: 'aaaaaa', duracion_min: '30', categoria: 'Casa', meta: 'aprender GUITARRA', motivo: 'Es más larga' });
  await p.actualizar();
  assert.equal(tarea('aaaaaa').tarea_duracion_min, 15);
  assert.equal(pendientes(p).length, 1);
  assert.equal(await p.decidir(pendientes(p)[0].id, 'aplicar'), 'aplicada');
  assert.equal(tarea('aaaaaa').tarea_duracion_min, 30);
  assert.equal(tarea('aaaaaa').categoria_id, 'c2');
  assert.equal(tarea('aaaaaa').meta_id, 'meta-1');
  assert.equal(filaDe(2).estado, 'aplicada');
  assert.equal(filaDe(2).resuelta_el, '2027-01-04 10:00');
  await p.actualizar();
  assert.equal(pendientes(p).length, 0);
});

test('rechazar no cambia la tarea y queda marcada', async () => {
  const p = nuevoPuente();
  await p.activar();
  planilla.agregar({ accion: 'eliminar', id: 'aaaaaa', motivo: 'repetida' });
  await p.actualizar();
  await p.decidir(pendientes(p)[0].id, 'rechazar');
  assert.ok(tarea('aaaaaa'));
  assert.equal(filaDe(2).estado, 'rechazada');
});

test('crear, posponer y eliminar funcionan de a una', async () => {
  const p = nuevoPuente();
  await p.activar();
  planilla.agregar({ accion: 'crear', nombre: 'afinar la guitarra', categoria: 'Estudio', duracion_min: '10', meta: 'Aprender guitarra' });
  planilla.agregar({ accion: 'posponer', id: 'aaaaaa', nombre: 'no debe cambiar', fecha_sugerida: '7/1/2027 9:30' });
  planilla.agregar({ accion: 'eliminar', id: 'dddddd' });
  await p.actualizar();
  assert.equal(pendientes(p).length, 3);
  for (const t of pendientes(p)) await p.decidir(t.id, 'aplicar');
  const nueva = estado.tareas.find((t) => t.tarea_nombre === 'Afinar la guitarra');
  assert.equal(nueva.meta_id, 'meta-1');
  assert.equal(nueva.tarea_duracion_min, 10);
  assert.equal(tarea('aaaaaa').tarea_fecha_sugerida, new Date(2027, 0, 7, 9, 30).toISOString());
  assert.equal(tarea('aaaaaa').tarea_fecha_fija, true);
  assert.equal(tarea('aaaaaa').tarea_nombre, 'Lavar platos');
  assert.equal(tarea('dddddd'), undefined);
});

test('una propuesta inválida se marca con error y no se muestra', async () => {
  const p = nuevoPuente();
  await p.activar();
  planilla.agregar({ accion: 'editar', id: 'ffffff', nombre: 'x' });
  planilla.agregar({ accion: 'editar', id: 'aaaaaa', categoria: 'No existe' });
  await p.actualizar();
  assert.equal(pendientes(p).length, 0);
  assert.equal(p.obtener().conError, 2);
  assert.equal(filaDe(2).estado, 'error');
  assert.match(filaDe(3).resultado, /No encontré la categoría/);
});

test('si otro dispositivo ya la resolvió, no se aplica dos veces', async () => {
  const uno = nuevoPuente();
  const dos = nuevoPuente();
  await uno.activar();
  await dos.activar();
  planilla.agregar({ accion: 'crear', nombre: 'Única' });
  await uno.actualizar();
  await dos.actualizar();
  await uno.decidir(pendientes(uno)[0].id, 'aplicar');
  await dos.decidir(pendientes(dos)[0].id, 'aplicar');
  assert.equal(estado.tareas.filter((t) => t.tarea_nombre === 'Única').length, 1);
  assert.equal(filaDe(2).estado, 'aplicada');
});

test('si Claude cambió la fila mientras se revisaba, no se aplica la versión vieja', async () => {
  const p = nuevoPuente();
  await p.activar();
  planilla.agregar({ accion: 'editar', id: 'aaaaaa', duracion_min: '30' });
  await p.actualizar();
  planilla.hojas.Propuestas[1] = filaPropuesta({ accion: 'editar', id: 'aaaaaa', duracion_min: '90' });
  await p.decidir(pendientes(p)[0].id, 'aplicar');
  assert.equal(tarea('aaaaaa').tarea_duracion_min, 15);
  await p.actualizar();
  assert.equal(pendientes(p)[0].campos.find((c) => c.def.clave === 'duracion_min').despues, 90);
});

test('si se corta internet justo después de aplicar, no se vuelve a ofrecer ni a crear', async () => {
  const guardado = {};
  const p = nuevoPuente(guardado, {
    aplicar: async (t) => {
      const r = await aplicarPropuesta(t);
      planilla.cortada = true;
      return r;
    },
  });
  await p.activar();
  planilla.agregar({ accion: 'crear', nombre: 'Sin repetir' });
  await p.actualizar();
  await p.decidir(pendientes(p)[0].id, 'aplicar');
  assert.equal(p.obtener().error.codigo, 'sin-conexion');
  assert.equal(filaDe(2).estado, '');
  planilla.cortada = false;
  const reabierta = nuevoPuente(guardado); // se cerró y se volvió a abrir la app
  await reabierta.actualizar();
  assert.equal(pendientes(reabierta).length, 0);
  assert.equal(filaDe(2).estado, 'aplicada');
  assert.equal(guardado['por-marcar'], '[]');
  assert.equal(estado.tareas.filter((t) => t.tarea_nombre === 'Sin repetir').length, 1);
});

test('conserva lo que el usuario ajustó en una tarjeta al volver a leer', async () => {
  const p = nuevoPuente();
  await p.activar();
  planilla.agregar({ accion: 'editar', id: 'aaaaaa', duracion_min: '30' });
  await p.actualizar();
  pendientes(p)[0].campos.find((c) => c.def.clave === 'duracion_min').despues = 45;
  await p.actualizar();
  await p.decidir(pendientes(p)[0].id, 'aplicar');
  assert.equal(tarea('aaaaaa').tarea_duracion_min, 45);
});

test('al achicarse el resumen no quedan filas viejas, y sin cambios no reescribe', async () => {
  const p = nuevoPuente();
  await p.activar();
  estado.tareas = estado.tareas.slice(0, 2);
  await p.actualizar();
  assert.equal(planilla.leer('Resumen').length, 3);
  const antes = planilla.pedidos.filter((x) => x.includes('values:batchUpdate')).length;
  await p.actualizar();
  assert.equal(planilla.pedidos.filter((x) => x.includes('values:batchUpdate')).length, antes);
});

test('la actualización automática espera 4 minutos y no corre si no está activa', async () => {
  const p = nuevoPuente();
  assert.equal(await p.actualizarSiCorresponde(), false);
  await p.activar();
  assert.equal(await p.actualizarSiCorresponde(), false);
  reloj = new Date(reloj.getTime() + 5 * 60 * 1000);
  assert.equal(await p.actualizarSiCorresponde(), true);
});

test('avisa con claridad si falta habilitar la API de Sheets o si no hay sesión', async () => {
  planilla.apagada = true;
  const p = nuevoPuente();
  assert.equal(await p.activar(), false);
  assert.equal(p.obtener().activo, false);
  assert.equal(p.obtener().error.codigo, 'api-deshabilitada');
  const sinSesion = nuevoPuente({}, { puedeUsarse: () => false });
  await sinSesion.activar();
  assert.equal(sinSesion.obtener().error.codigo, 'sin-sesion');
});
