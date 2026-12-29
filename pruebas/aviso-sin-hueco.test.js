// Pruebas del aviso de tareas que no entran en la agenda.
import { test } from 'node:test';
import assert from 'node:assert/strict';
globalThis.window ??= globalThis;
const { motivoSinLugar, textoSinHueco } = await import('../assets/js/aviso-sin-hueco.js');
const { crearTarea, crearPreferencias } = await import('../assets/js/modelos.js');

const bloques = (inicio, fin) => crearPreferencias({ pref_bloques_dias: Array.from({ length: 7 }, () => (inicio ? [{ inicio, fin }] : [])) });
const tarea = (campos) => crearTarea({ tarea_nombre: 'PRUEBA', ...campos });

test('explica cada motivo', () => {
  assert.match(motivoSinLugar(tarea({ tarea_duracion_min: 300 }), bloques('18:00', '20:00')), /dura 5 h y tu bloque disponible más largo es de 2 h/);
  assert.match(motivoSinLugar(tarea({}), bloques()), /no hay horas cargadas/);
  assert.match(motivoSinLugar(tarea({ tarea_dias_habiles: [3] }), crearPreferencias({ pref_bloques_dias: [[], [{ inicio: '18:00', fin: '20:00' }], [], [], [], [], []] })), /días hábiles/);
  assert.match(motivoSinLugar(tarea({ tarea_duracion_min: 90 }), bloques('18:00', '20:00')), /90 días no quedan 1 h 30 min seguidos/);
});

test('una tarea sin límite que no entra no se avisa como «después del límite»', () => {
  const texto = textoSinHueco([tarea({ tarea_duracion_min: 300 })], bloques('18:00', '20:00'), []);
  assert.doesNotMatch(texto, /límite/);
  assert.match(texto, /Sin lugar en la agenda/);
});

test('la que quedó después de su límite conserva su aviso', () => {
  assert.match(textoSinHueco([tarea({ tarea_fecha_limite: '2027-01-10', tarea_fecha_sugerida: '2027-01-12T15:00:00.000Z' })], bloques('18:00', '20:00'), []), /antes de la fecha límite/);
});
