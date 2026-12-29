// El agendado respeta el «día obligatorio» aunque ese día ya esté lleno de tareas de menos prioridad.
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
globalThis.window ??= globalThis;
mock.timers.enable({ apis: ['Date'], now: new Date('2027-01-04T08:00:00') });
// Sesión de Google simulada, con permiso de Drive y sin Calendar.
globalThis.google = { accounts: { oauth2: { initTokenClient: (o) => ({ requestAccessToken: () => o.callback({ access_token: 'x', expires_in: 3600 }) }), hasGrantedAllScopes: () => false } } };
globalThis.fetch = async () => ({ ok: false });
const { conectar } = await import('../assets/js/google-auth.js');
const { estado } = await import('../assets/js/almacenamiento.js');
const { programarTareasSinFecha } = await import('../assets/js/programador.js');
const { crearTarea, crearPreferencias } = await import('../assets/js/modelos.js');
const { diaLocal } = await import('../assets/js/utilidades.js');

test('una tarea nueva con día obligatorio queda en su día aunque estuviera lleno', async () => {
  await conectar();
  estado.preferencias = [crearPreferencias({ pref_bloques_dias: Array.from({ length: 7 }, () => [{ inicio: '09:00', fin: '11:00' }]) })];
  estado.tareas = Array.from({ length: 40 }, (_, i) => crearTarea({ tarea_nombre: `otra ${i}` }));
  await programarTareasSinFecha(estado);
  const martes = crearTarea({ tarea_nombre: 'PRUEBA', tarea_mantenimiento: true, tarea_mantenimiento_dia_fijo: { tipo: 'semana', dias: [2] }, tarea_dia_obligatorio: true });
  estado.tareas.push(martes);
  await programarTareasSinFecha(estado);
  assert.equal(diaLocal(martes.tarea_fecha_sugerida), '2027-01-05');
  assert.equal(new Set(estado.tareas.map((t) => t.tarea_fecha_sugerida)).size, 41);
});
