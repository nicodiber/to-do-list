// Aviso cuando, al agendar, una tarea no encontró hueco antes de su fecha límite (v0.101.0): queda agendada después del
// límite (ver Resumen → «Sin hueco antes del límite») y se le dice al usuario en el momento, con los nombres, para que la
// revise y ajuste en vez de enterarse más tarde.

import { estado } from './almacenamiento.js';
import { avisar } from './avisos.js';
import { nombrarConCategoria, tieneHora, diaLocal, hoyISO, esVencida, minutosDeHHMM } from './utilidades.js';
import { superaLimite } from './programador.js';
import { obtenerPreferencias } from './preferencias.js';
import { bloquesDeSemana } from './bloques-horarios.js';

/**
 * De las tareas que algún proceso de agendado informó «sin hueco», deja solo las que **siguen** sin lugar a tiempo según
 * el estado final (v0.102.0). Los procesos corren en secuencia y uno posterior suele acomodar lo que uno anterior no
 * pudo (por ejemplo el reordenado), así que avisar con la lista cruda daba falsas alarmas: la tarea ya estaba bien
 * ubicada antes de su límite al ir a mirarla. Sigue sin lugar si no tiene hora, si su hora supera el límite o si su
 * hora ya pasó (no se pudo reprogramar).
 */
export function filtrarSinHuecoVigente(lista) {
  const vistos = new Set();
  const hoy = hoyISO();
  return lista
    .map((t) => estado.tareas.find((x) => x.tarea_id === t.tarea_id))
    .filter((t) => {
      if (!t || t.tarea_estado === 'completada' || vistos.has(t.tarea_id)) return false;
      vistos.add(t.tarea_id);
      // Con el límite ya vencido (v0.106.1) no hay «antes del límite»: está en Resumen → Vencidas, no en «Sin hueco».
      if (esVencida(t.tarea_fecha_limite)) return false;
      if (!tieneHora(t.tarea_fecha_sugerida)) return true;
      return superaLimite(t.tarea_fecha_sugerida, t.tarea_fecha_limite) || diaLocal(t.tarea_fecha_sugerida) < hoy;
    });
}

function textoMinutos(minutos) {
  const horas = Math.floor(minutos / 60);
  const resto = minutos % 60;
  return [horas ? `${horas} h` : '', resto || !horas ? `${resto} min` : ''].filter(Boolean).join(' ');
}

/** Por qué una tarea no entra en ningún hueco del horizonte y qué se puede cambiar. Función pura. */
export function motivoSinLugar(tarea, preferencias) {
  const diasHabiles = tarea.tarea_dias_habiles || [];
  const bloques = bloquesDeSemana(preferencias).filter((_, dia) => diasHabiles.length === 0 || diasHabiles.includes(dia)).flat();
  const duracion = tarea.tarea_duracion_min || 30;
  if (bloques.length === 0) {
    return diasHabiles.length > 0
      ? 'los días hábiles que tiene marcados no tienen horas en «Tiempo disponible». Sumale otro día o cargá horas en esos.'
      : 'no hay horas cargadas en «Tiempo disponible» (Configuraciones).';
  }
  const mayor = Math.max(...bloques.map((b) => minutosDeHHMM(b.fin) - minutosDeHHMM(b.inicio)));
  if (duracion > mayor) return `dura ${textoMinutos(duracion)} y tu bloque disponible más largo es de ${textoMinutos(mayor)}. Dividila en partes o ampliá el bloque.`;
  return `en los próximos ${preferencias.pref_horizonte_dias || 90} días no quedan ${textoMinutos(duracion)} seguidos entre tu Calendar y tus otras tareas. Dividila en partes, corregí la duración o liberá tiempo.`;
}

/**
 * Texto para las tareas de `filtrarSinHuecoVigente`, separando dos casos que antes se avisaban igual: las que quedaron
 * agendadas después de su límite y las que no entran en ningún lado (sin hora: no aparecen en Semana).
 */
export function textoSinHueco(lista, preferencias, categorias) {
  const nombre = (t) => nombrarConCategoria(t, categorias);
  const sinLugar = lista.filter((t) => !tieneHora(t.tarea_fecha_sugerida));
  const tarde = lista.filter((t) => tieneHora(t.tarea_fecha_sugerida));
  const partes = [];
  if (tarde.length > 0) {
    partes.push(
      `No hay hueco libre antes de la fecha límite para: ${tarde.map(nombre).join(', ')}.\n\nLas ves en Resumen → «Sin hueco antes del límite». Podés cambiarles el límite, liberar tiempo en tu Calendar o eliminarlas.`
    );
  }
  if (sinLugar.length > 0) {
    partes.push(`Sin lugar en la agenda (no van a aparecer en Semana):\n${sinLugar.map((t) => `• ${nombre(t)}: ${motivoSinLugar(t, preferencias)}`).join('\n')}`);
  }
  return partes.join('\n\n');
}

/** `resultado` es lo que devuelve `programarTareasSinFecha` (usa su lista `sinHueco`). No hace nada si está vacía. */
export async function avisarSiSinHueco(resultado) {
  const lista = filtrarSinHuecoVigente((resultado && resultado.sinHueco) || []);
  if (lista.length === 0) return;
  // Si el usuario está en medio de otro formulario (por ejemplo «Agregar y cargar otra»), se espera a que lo cierre.
  while (document.querySelector('dialog[open]')) await new Promise((resolver) => setTimeout(resolver, 1000));
  await avisar(textoSinHueco(lista, obtenerPreferencias(), estado.categorias), { titulo: 'Tareas sin hueco' });
}
