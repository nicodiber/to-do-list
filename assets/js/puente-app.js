// Planilla puente con Claude: une `puente.js` con la app (sesión de Google, datos en memoria y propuestas del asistente).

import { estado, obtenerEstadoSync } from './almacenamiento.js';
import { hayToken, obtenerTokenAcceso, invalidarToken, tieneScope } from './google-auth.js';
import { PREFIJO_APP } from './entorno.js';
import { construirPropuestaCrear, construirPropuestaEditar, construirPropuestaSimple, aplicarPropuesta } from './asistente.js';
import { crearClienteSheets } from './puente-sheets.js';
import { crearPuente } from './puente.js';

/** Arma la tarjeta de aprobación con las mismas funciones que usa el asistente. */
export function construirTarjeta(accion, tarea, cambios, motivo) {
  if (accion === 'crear') return construirPropuestaCrear({ ...cambios, motivo });
  if (accion === 'editar') return construirPropuestaEditar({ tarea_id: tarea.tarea_id, cambios, motivo });
  if (accion === 'posponer') return construirPropuestaEditar({ tarea_id: tarea.tarea_id, cambios: { fecha_sugerida: cambios.fecha_sugerida }, motivo });
  return construirPropuestaSimple(accion, { tarea_id: tarea.tarea_id, motivo });
}

const almacen = {
  leer(clave) {
    try {
      return localStorage.getItem(`${PREFIJO_APP}:puente-${clave}`) || '';
    } catch {
      return '';
    }
  },
  guardar(clave, valor) {
    try {
      localStorage.setItem(`${PREFIJO_APP}:puente-${clave}`, valor);
    } catch {
      // Sin localStorage hay que volver a activarla en cada visita.
    }
  },
};

export const puente = crearPuente({
  cliente: crearClienteSheets({ obtenerToken: obtenerTokenAcceso, alVencer: () => invalidarToken('Sheets respondió 401') }),
  nombre: `${PREFIJO_APP}-puente-claude`, // la copia de pruebas usa otra planilla, igual que con el archivo de datos
  almacen,
  obtenerDatos: () => estado,
  puedeUsarse: () => hayToken() && tieneScope('drive') && obtenerEstadoSync().datosListos && !obtenerEstadoSync().soloLectura,
  construir: construirTarjeta,
  aplicar: aplicarPropuesta,
});
