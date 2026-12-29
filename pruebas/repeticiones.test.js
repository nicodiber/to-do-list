// Pruebas de repeticiones: próxima fecha, copias duplicadas y mezcla entre dispositivos.
// Correr con: node --test pruebas/*.test.js
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
globalThis.window ??= globalThis;
const { cumplirTarea, reabrirTarea, completarTarea, reprogramarTareaConCascada, idProximaRepeticion } = await import('../assets/js/tareas-logica.js');
const { crearTarea } = await import('../assets/js/modelos.js');
const { mezclar, sellarCambios, fotoColecciones, datosParaArchivo, copiarProfundo } = await import('../assets/js/sincronizacion.js');

const semanal = { cantidad: 1, unidad: 'semanas' };
const mensual = { cantidad: 1, unidad: 'meses' };
const reloj = (local) => {
  mock.timers.reset();
  mock.timers.enable({ apis: ['Date'], now: new Date(local) });
};
const tarea = (campos = {}) => crearTarea({ tarea_nombre: 'PRUEBA', tarea_mantenimiento: true, tarea_mantenimiento_intervalo: semanal, ...campos });
const estadoCon = (...tareas) => ({ categorias: [], ubicaciones: [], metas: [], personas: [], etiquetas: [], plantillas: [], mejoras: [], cumplimientos: [], preferencias: [], tareas });
const abiertas = (tareas) => tareas.filter((t) => t.tarea_estado !== 'completada');
const archivo = (estado, eliminados = []) => copiarProfundo(datosParaArchivo(fotoColecciones(estado), eliminados, new Date().toISOString()));

test('semanal: tocaba el lunes, se hace el jueves, la próxima es el jueves siguiente', () => {
  reloj('2027-01-07T18:00:00');
  const t = tarea({ tarea_fecha_sugerida: '2027-01-04' });
  assert.equal(cumplirTarea(t, estadoCon(t)).tarea_mantenimiento_objetivo, '2027-01-14');
});

test('mensual: a fin de mes no se saltea el mes corto', () => {
  for (const [hecha, proxima] of [['2027-01-15', '2027-02-15'], ['2027-01-29', '2027-02-28'], ['2027-01-31', '2027-02-28'], ['2027-03-31', '2027-04-30'], ['2027-12-31', '2028-01-31']]) {
    reloj(`${hecha}T18:00:00`);
    const t = tarea({ tarea_mantenimiento_intervalo: mensual });
    assert.equal(completarTarea(t, [t]).tarea_mantenimiento_objetivo, proxima);
  }
});

test('día fijo: hecha antes de su día no vuelve a aparecer para ese mismo día', () => {
  reloj('2027-01-30T18:00:00');
  const t = tarea({ tarea_mantenimiento_intervalo: null, tarea_mantenimiento_dia_fijo: { tipo: 'mes', dia: 1 }, tarea_mantenimiento_objetivo: '2027-02-01' });
  assert.equal(completarTarea(t, [t]).tarea_mantenimiento_objetivo, '2027-03-01');
});

test('día fijo: hecha tarde sigue cayendo en el próximo día fijo', () => {
  reloj('2027-01-07T18:00:00');
  const t = tarea({ tarea_mantenimiento_intervalo: null, tarea_mantenimiento_dia_fijo: { tipo: 'semana', dias: [1] }, tarea_mantenimiento_objetivo: '2027-01-04' });
  assert.equal(completarTarea(t, [t]).tarea_mantenimiento_objetivo, '2027-01-11');
});

test('cumplir dos veces crea una sola copia y un solo cumplimiento', () => {
  reloj('2027-01-07T18:00:00');
  const t = tarea();
  const estado = estadoCon(t);
  cumplirTarea(t, estado);
  cumplirTarea(t, estado);
  assert.equal(abiertas(estado.tareas).length, 1);
  assert.equal(estado.cumplimientos.length, 1);
});

test('cumplir con un objeto viejo (llegó una sincronización con la ventana abierta) cumple la versión vigente', () => {
  reloj('2027-01-07T18:00:00');
  const vieja = tarea();
  const estado = estadoCon(copiarProfundo(vieja));
  cumplirTarea(vieja, estado);
  assert.equal(estado.tareas[0].tarea_estado, 'completada');
  assert.equal(abiertas(estado.tareas).length, 1);
});

test('reabrir borra la copia aunque el agendado le haya corrido la hora, y la conserva si el usuario la editó', () => {
  for (const [cambio, quedan] of [[{}, 1], [{ tarea_duracion_min: 60 }, 2], [{ tarea_descripcion: 'otra' }, 2], [{ tarea_fecha_fija: true }, 2]]) {
    reloj('2027-01-07T18:00:00');
    const t = tarea();
    const estado = estadoCon(t);
    const copia = cumplirTarea(t, estado, { notaMejora: 'algo' });
    reloj('2027-01-07T18:10:00');
    Object.assign(copia, { tarea_fecha_sugerida: '2027-01-14T13:00:00.000Z', tarea_modificado_en: new Date().toISOString() }, cambio);
    reabrirTarea(t, estado);
    assert.equal(abiertas(estado.tareas).length, quedan, JSON.stringify(cambio));
    assert.equal(estado.cumplimientos.length, 0);
  }
});

test('reabrir conservando la copia editada y volver a cumplir no suma otra copia', () => {
  reloj('2027-01-07T18:00:00');
  const t = tarea();
  const estado = estadoCon(t);
  cumplirTarea(t, estado).tarea_duracion_min = 60;
  reabrirTarea(t, estado);
  reloj('2027-01-09T18:00:00');
  cumplirTarea(t, estado);
  assert.equal(abiertas(estado.tareas).length, 1);
  assert.equal(abiertas(estado.tareas)[0].tarea_mantenimiento_objetivo, '2027-01-16');
  assert.equal(abiertas(estado.tareas)[0].tarea_duracion_min, 60);
});

test('el id de la próxima repetición es correlativo', () => {
  assert.equal(idProximaRepeticion('abc'), 'abc-r1');
  assert.equal(idProximaRepeticion('abc-r9'), 'abc-r10');
});

function enDispositivo(base, local, accion) {
  reloj(local);
  const estado = { ...estadoCon(), ...copiarProfundo(base) };
  const foto = fotoColecciones(estado);
  accion(estado);
  const eliminados = sellarCambios(estado, foto, base, [], new Date().toISOString());
  return archivo(estado, eliminados);
}

test('cumplida en dos dispositivos sin sincronizar: una sola copia y un solo cumplimiento', () => {
  reloj('2027-01-07T10:00:00');
  const base = archivo(estadoCon(tarea()));
  const pc = enDispositivo(base, '2027-01-07T18:00:00', (e) => cumplirTarea(e.tareas[0], e));
  const celular = enDispositivo(base, '2027-01-07T20:00:00', (e) => cumplirTarea(e.tareas[0], e));
  const { datos } = mezclar(celular, pc, base, new Date().toISOString());
  assert.equal(abiertas(datos.tareas).length, 1);
  assert.equal(datos.cumplimientos.length, 1);
});

test('una tarea cumplida no reaparece porque otro dispositivo con datos viejos le corrió la hora', () => {
  for (const repite of [true, false]) {
    reloj('2027-01-07T10:00:00');
    const base = archivo(estadoCon(tarea({ tarea_mantenimiento: repite, tarea_mantenimiento_intervalo: repite ? semanal : null, tarea_fecha_sugerida: '2027-01-07T13:00:00.000Z' })));
    const pc = enDispositivo(base, '2027-01-07T18:00:00', (e) => cumplirTarea(e.tareas[0], e));
    const celular = enDispositivo(base, '2027-01-08T09:00:00', (e) => {
      e.tareas[0].tarea_fecha_sugerida = '2027-01-08T12:00:00.000Z';
    });
    for (const [local, remoto] of [[celular, pc], [pc, celular]]) {
      const { datos, avisos } = mezclar(local, remoto, base, new Date().toISOString());
      assert.equal(abiertas(datos.tareas).length, repite ? 1 : 0);
      assert.equal(avisos.length, 0);
    }
  }
});

test('un cambio del usuario en el otro dispositivo sigue ganando por ser el más nuevo', () => {
  reloj('2027-01-07T10:00:00');
  const base = archivo(estadoCon(tarea()));
  const pc = enDispositivo(base, '2027-01-07T18:00:00', (e) => { e.tareas[0].tarea_descripcion = 'pc'; });
  const celular = enDispositivo(base, '2027-01-08T09:00:00', (e) => { e.tareas[0].tarea_descripcion = 'celular'; });
  const { datos, avisos } = mezclar(pc, celular, base, new Date().toISOString());
  assert.equal(datos.tareas[0].tarea_descripcion, 'celular');
  assert.equal(avisos.length, 1);
});

test('adelantar la previa no adelanta una repetición antes del día que le toca', () => {
  reloj('2027-01-07T10:00:00');
  const previa = tarea({ tarea_mantenimiento: false, tarea_fecha_sugerida: '2027-01-12T15:00:00.000Z' });
  const repeticion = tarea({ tarea_dependiente: previa.tarea_id, tarea_mantenimiento_objetivo: '2027-01-14', tarea_fecha_sugerida: '2027-01-14T15:00:00.000Z' });
  reprogramarTareaConCascada(previa, '2027-01-08T15:00:00.000Z', [previa, repeticion]);
  assert.equal(repeticion.tarea_fecha_sugerida, '2027-01-14T15:00:00.000Z');
});

test('la copia hereda el horario preferido y las personas', () => {
  reloj('2027-01-07T18:00:00');
  const t = tarea({ tarea_horario_preferido: 'noche', persona_id: 'p', tarea_delegada_a: 'q' });
  const copia = completarTarea(t, [t]);
  assert.deepEqual([copia.tarea_horario_preferido, copia.persona_id, copia.tarea_delegada_a], ['noche', 'p', 'q']);
});
