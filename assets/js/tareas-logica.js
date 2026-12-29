import { crearTarea, crearMejora, crearCumplimiento, fechaObjetivoMantenimiento, ETIQUETAS_UNIDAD_MANTENIMIENTO } from './modelos.js';
import { ahoraISO, hoyISO, fechaLocalISO, diaLocal, noPuedeEmpezarTodavia, desplazarFecha, tieneHora, categoriaRaiz } from './utilidades.js';
import { recalcularBloqueo, puedeAgregarDependencia, proximasActivas, reconectarAlEliminar } from './dependencias.js';
import { sonar } from './sonidos.js';

// Las dependencias viven en `dependencias.js`; se reexportan para no cambiar los imports de las vistas.
export { recalcularBloqueo, puedeAgregarDependencia };

/**
 * Calcula la próxima fecha límite (YYYY-MM-DD) de una tarea de mantenimiento,
 * a partir de la fecha real en que se completó (no de una fecha teórica).
 */
export function calcularProximaFechaMantenimiento(desdeISODatetime, intervalo) {
  const fecha = new Date(desdeISODatetime);
  const cantidad = intervalo.cantidad || 1;
  if (intervalo.unidad === 'meses') {
    // Si el mes de destino es más corto, el último día (31/1 + 1 mes = 28/2; `setMonth` solo daba 3/3).
    const dia = fecha.getDate();
    fecha.setDate(1);
    fecha.setMonth(fecha.getMonth() + cantidad);
    fecha.setDate(Math.min(dia, diasDelMes(fecha.getFullYear(), fecha.getMonth())));
  } else if (intervalo.unidad === 'semanas') {
    fecha.setDate(fecha.getDate() + cantidad * 7);
  } else {
    fecha.setDate(fecha.getDate() + cantidad);
  }
  return fechaLocalISO(fecha);
}

const NOMBRES_DIAS_SEMANA = ['domingos', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábados'];

/** Cantidad de días de un mes (`mes` de 0 a 11). */
function diasDelMes(anio, mes) {
  return new Date(anio, mes + 1, 0).getDate();
}

/**
 * Próximo día (`YYYY-MM-DD`) de una repetición en **día fijo**, estrictamente después del día de `desdeISO`
 * (v0.101.0): `{ tipo: 'mes', dia }` = ese día de cada mes (en un mes más corto, el último día) y
 * `{ tipo: 'semana', dias: [0-6] }` = esos días de la semana.
 */
export function proximoDiaFijo(desdeISO, diaFijo) {
  const base = new Date(desdeISO);
  const inicio = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  if (diaFijo.tipo === 'semana') {
    const dias = diaFijo.dias && diaFijo.dias.length > 0 ? diaFijo.dias : [inicio.getDay()];
    for (let paso = 1; paso <= 7; paso += 1) {
      const candidato = new Date(inicio.getFullYear(), inicio.getMonth(), inicio.getDate() + paso);
      if (dias.includes(candidato.getDay())) return fechaLocalISO(candidato);
    }
  }
  const dia = Math.min(Math.max(1, Number(diaFijo.dia) || 1), 31);
  let anio = inicio.getFullYear();
  let mes = inicio.getMonth();
  let candidato = new Date(anio, mes, Math.min(dia, diasDelMes(anio, mes)));
  if (candidato <= inicio) {
    mes += 1;
    anio += Math.floor(mes / 12);
    mes %= 12;
    candidato = new Date(anio, mes, Math.min(dia, diasDelMes(anio, mes)));
  }
  return fechaLocalISO(candidato);
}

/** Avanza `fechaISO` hasta el primer día de la semana permitido por `diasHabiles` (vacío = cualquiera). */
export function proximoDiaHabil(fechaISO, diasHabiles) {
  if (!diasHabiles || diasHabiles.length === 0) return fechaISO;
  const [a, m, d] = fechaISO.split('-').map(Number);
  for (let paso = 0; paso < 7; paso += 1) {
    const candidato = new Date(a, m - 1, d + paso);
    if (diasHabiles.includes(candidato.getDay())) return fechaLocalISO(candidato);
  }
  return fechaISO;
}

/**
 * Día (`YYYY-MM-DD`) de la próxima repetición de una tarea con repetición, a partir de la fecha real en que se cumplió
 * (v0.101.0): o "cada N días/semanas/meses desde que se cumple" (`tarea_mantenimiento_intervalo`) o en un día fijo
 * (`tarea_mantenimiento_dia_fijo`). Los **días hábiles mandan**: si el día calculado no es hábil, pasa al próximo que sí
 * lo es (así «cada 1 día» con martes y jueves significa «cada día hábil»).
 */
export function calcularProximaRepeticion(desdeISODatetime, tarea) {
  // En día fijo, cumplirla antes de su día cuenta como esa vez: la próxima va después del día que le tocaba, no ese mismo.
  const objetivo = tarea.tarea_mantenimiento_objetivo;
  const desdeDiaFijo = objetivo && objetivo > fechaLocalISO(new Date(desdeISODatetime)) ? `${objetivo}T12:00:00` : desdeISODatetime;
  const crudo = tarea.tarea_mantenimiento_dia_fijo
    ? proximoDiaFijo(desdeDiaFijo, tarea.tarea_mantenimiento_dia_fijo)
    : calcularProximaFechaMantenimiento(desdeISODatetime, tarea.tarea_mantenimiento_intervalo || { cantidad: 1, unidad: 'dias' });
  return proximoDiaHabil(crudo, tarea.tarea_dias_habiles);
}

/**
 * Primer día (`YYYY-MM-DD`) en que le toca a una repetición en **día fijo** que todavía no tiene día asignado,
 * contando **desde `desdeISO` inclusive** (si hoy es el día fijo, es hoy) y aplicando los días hábiles. `''` si la
 * tarea no repite en día fijo. v0.107.2.
 */
export function primerDiaRepeticionDiaFijo(tarea, desdeISO) {
  if (!tarea.tarea_mantenimiento || !tarea.tarea_mantenimiento_dia_fijo) return '';
  const fijo = tarea.tarea_mantenimiento_dia_fijo;
  if (fijo.tipo === 'semana' && (!fijo.dias || fijo.dias.length === 0)) return '';
  const [a, m, d] = desdeISO.split('-').map(Number);
  const ayer = fechaLocalISO(new Date(a, m - 1, d - 1));
  return proximoDiaHabil(proximoDiaFijo(`${ayer}T12:00:00`, fijo), tarea.tarea_dias_habiles);
}

/**
 * Ancla la **primera** aparición de las tareas que repiten en día fijo (v0.107.2, corrige E1). Hasta ahora solo las
 * copias que nacen al cumplir una tarea guardaban `tarea_mantenimiento_objetivo`; la tarea original no, así que el
 * agendado la ubicaba en cualquier hueco libre (ej.: «el día 1 de cada mes» terminaba el día 7). Para cada tarea
 * activa con día fijo, sin fecha límite y sin objetivo: le calcula el objetivo (desde hoy o desde su habilitación, lo
 * que sea más tarde); si tiene «día obligatorio», ese día pasa también a ser su límite (igual que en las copias); y si
 * su fecha sugerida cae **otro día** (y no la fijó el usuario con 📌), la deja en ese día sin hora para que el
 * agendado le busque un hueco real ese día (o el siguiente posible, si ese día no hay lugar). Solo completa datos que faltaban: no borra ni pisa nada que
 * el usuario haya cargado. Muta las tareas y devuelve las que cambió.
 */
export function anclarRepeticionesDiaFijo(tareas, hoy = hoyISO()) {
  const cambiadas = [];
  (tareas || []).forEach((tarea) => {
    if (tarea.tarea_estado === 'completada' || tarea.tarea_fecha_limite || tarea.tarea_mantenimiento_objetivo) return;
    const habilitada = diaLocal(tarea.tarea_fecha_inicio_habilitada || '');
    const desde = habilitada && habilitada > hoy ? habilitada : hoy;
    const objetivo = primerDiaRepeticionDiaFijo(tarea, desde);
    if (!objetivo) return;
    tarea.tarea_mantenimiento_objetivo = objetivo;
    if (tarea.tarea_dia_obligatorio) tarea.tarea_fecha_limite = objetivo;
    if (!fechaFijaVigente(tarea) && diaLocal(tarea.tarea_fecha_sugerida || '') !== objetivo) {
      tarea.tarea_fecha_sugerida = objetivo;
    }
    cambiadas.push(tarea);
  });
  return cambiadas;
}

/** ¿Cambió la regla de repetición en día fijo (o sus días hábiles) entre dos versiones de una tarea? */
export function cambioReglaDiaFijo(antes, despues) {
  if (!despues.tarea_mantenimiento_dia_fijo) return false;
  return (
    JSON.stringify(antes.tarea_mantenimiento_dia_fijo || null) !== JSON.stringify(despues.tarea_mantenimiento_dia_fijo) ||
    JSON.stringify([...(antes.tarea_dias_habiles || [])].sort()) !== JSON.stringify([...(despues.tarea_dias_habiles || [])].sort())
  );
}

/** Texto corto de cómo se repite una tarea (para etiquetas y tarjetas): «cada 2 semanas», «el día 1 de cada mes»… */
export function textoRepeticion(tarea) {
  const fijo = tarea.tarea_mantenimiento_dia_fijo;
  if (fijo && fijo.tipo === 'mes') return `el día ${fijo.dia} de cada mes`;
  if (fijo && fijo.tipo === 'semana') return `todos los ${(fijo.dias || []).slice().sort((x, y) => ((x + 6) % 7) - ((y + 6) % 7)).map((d) => NOMBRES_DIAS_SEMANA[d]).join(', ')}`;
  const intervalo = tarea.tarea_mantenimiento_intervalo;
  return intervalo ? `cada ${intervalo.cantidad} ${ETIQUETAS_UNIDAD_MANTENIMIENTO[intervalo.unidad] || intervalo.unidad}` : '';
}

/**
 * Hasta qué día se repite una tarea de mantenimiento (hábito temporal), o `''` si se repite sin fin. Es lo más
 * temprano entre `tarea_repetir_hasta` (una fecha) y lo que marque `tarea_repetir_hasta_tarea`: el día en que se
 * cumplió esa otra tarea o, si sigue pendiente, su fecha límite (o sugerida). Si esa tarea ya no existe se ignora.
 */
export function fechaFinDeRepeticion(tarea, listaTareas) {
  const dias = [];
  if (tarea.tarea_repetir_hasta) dias.push(diaLocal(tarea.tarea_repetir_hasta));
  const otra = tarea.tarea_repetir_hasta_tarea ? listaTareas.find((t) => t.tarea_id === tarea.tarea_repetir_hasta_tarea) : null;
  if (otra) {
    const dia = otra.tarea_estado === 'completada' ? otra.tarea_fecha_fin : otra.tarea_fecha_limite || otra.tarea_fecha_sugerida;
    if (dia) dias.push(diaLocal(dia));
  }
  return dias.sort()[0] || '';
}

/**
 * Id de la próxima repetición, derivado del de la tarea que se cumple (`x` → `x-r1` → `x-r2`…). Al ser siempre el mismo,
 * si la misma tarea se cumple en dos dispositivos antes de sincronizar, la mezcla ve una sola copia y no dos.
 */
export function idProximaRepeticion(tareaId) {
  const partes = /^(.*)-r(\d+)$/.exec(tareaId);
  return partes ? `${partes[1]}-r${Number(partes[2]) + 1}` : `${tareaId}-r1`;
}

/**
 * Marca una tarea como completada (`tarea_fecha_fin` = ahora). Si es una
 * tarea de mantenimiento, además clona una nueva instancia pendiente con la
 * fecha límite recalculada desde la fecha real de finalización, dejando la
 * instancia actual como historial. Devuelve la nueva tarea clonada, o null
 * si no aplica mantenimiento. No desbloquea dependientes — eso lo hace
 * `desbloquearDependientes`, que hay que llamar aparte con la lista completa.
 */
export function completarTarea(tarea, listaTareas, { notaMejora = '' } = {}) {
  const ahora = ahoraISO();
  tarea.tarea_estado = 'completada';
  tarea.tarea_fecha_fin = ahora;

  if (!tarea.tarea_mantenimiento) return null;

  // Hábito temporal: si el próximo vencimiento cae después del día en que termina, no hay otra repetición.
  const proximoDia = calcularProximaRepeticion(ahora, tarea);
  const finRepeticion = fechaFinDeRepeticion(tarea, listaTareas);
  if (finRepeticion && proximoDia > finRepeticion) return null;

  // Quedó una copia de una vez anterior (se reabrió la tarea y la copia se conservó): se usa esa, con el día nuevo.
  const idCopia = idProximaRepeticion(tarea.tarea_id);
  const existente = listaTareas.find((t) => t.tarea_id === idCopia);
  if (existente && existente.tarea_estado !== 'completada') {
    existente.tarea_mantenimiento_objetivo = proximoDia;
    if (existente.tarea_dia_obligatorio) existente.tarea_fecha_limite = proximoDia;
    if (!fechaFijaVigente(existente)) existente.tarea_fecha_sugerida = proximoDia;
    return existente;
  }

  const descripcion = notaMejora
    ? `${tarea.tarea_descripcion ? tarea.tarea_descripcion + '\n\n' : ''}Mejora sugerida la vez anterior: ${notaMejora}`
    : tarea.tarea_descripcion;

  const nueva = crearTarea({
    tarea_nombre: tarea.tarea_nombre,
    categoria_id: tarea.categoria_id,
    tarea_estado: 'pendiente',
    // v0.101.0: la copia nace con fecha sugerida (el día que le toca) y sin límite duro; solo con «día obligatorio»
    // el día es también su límite. `tarea_mantenimiento_objetivo` guarda ese día aunque el agendado le cambie la hora.
    tarea_fecha_sugerida: proximoDia,
    tarea_fecha_limite: tarea.tarea_dia_obligatorio ? proximoDia : '',
    tarea_mantenimiento_objetivo: proximoDia,
    tarea_dia_obligatorio: !!tarea.tarea_dia_obligatorio,
    tarea_mantenimiento_dia_fijo: tarea.tarea_mantenimiento_dia_fijo ? structuredClone(tarea.tarea_mantenimiento_dia_fijo) : null,
    tarea_duracion_min: tarea.tarea_duracion_min,
    tarea_descripcion: descripcion,
    tarea_mantenimiento: tarea.tarea_mantenimiento,
    tarea_mantenimiento_intervalo: tarea.tarea_mantenimiento_intervalo,
    tarea_costo_estimado: tarea.tarea_costo_estimado,
    tarea_disfrute: tarea.tarea_disfrute,
    tarea_urgente: tarea.tarea_urgente,
    ubicacion_id: tarea.ubicacion_id,
    tarea_dias_habiles: [...(tarea.tarea_dias_habiles || [])],
    tarea_requiere_clima_bueno: tarea.tarea_requiere_clima_bueno,
    meta_id: tarea.meta_id,
    persona_id: tarea.persona_id || null,
    tarea_delegada_a: tarea.tarea_delegada_a || null,
    tarea_horario_preferido: tarea.tarea_horario_preferido || '',
    tarea_checklist: (tarea.tarea_checklist || []).map((item) => ({ texto: item.texto, hecho: false })),
    tarea_desencadenante: tarea.tarea_desencadenante || null,
    tarea_repetir_hasta: tarea.tarea_repetir_hasta || '',
    tarea_repetir_hasta_tarea: tarea.tarea_repetir_hasta_tarea || null,
    tarea_origen: tarea.tarea_origen || null,
  });
  if (!existente) nueva.tarea_id = idCopia;
  listaTareas.push(nueva);
  return nueva;
}

/**
 * Al completar una tarea, desbloquea en cadena a las que dependían de ella:
 * cada dependiente pasa su `tarea_fecha_inicio_habilitada` a tomar el
 * `tarea_fecha_fin` de la recién completada, y se recalcula su bloqueo
 * (queda `pendiente`, ya que su única dependencia se acaba de completar).
 */
export function desbloquearDependientes(tareaCompletada, listaTareas) {
  listaTareas
    .filter((t) => t.tarea_dependiente === tareaCompletada.tarea_id)
    .forEach((dependiente) => {
      dependiente.tarea_fecha_inicio_habilitada = tareaCompletada.tarea_fecha_fin;
      recalcularBloqueo(dependiente, listaTareas);
    });
}

/**
 * La instancia "vigente" de una tarea: ella misma si todavía no se completó o,
 * si ya se completó, la copia de mantenimiento pendiente con el mismo
 * `tarea_nombre` (la identidad de una tarea que se repite es su nombre; si hay
 * más de una, la más antigua). `excluirIds` deja afuera instancias puntuales.
 */
export function instanciaPendiente(tarea, listaTareas, excluirIds = []) {
  if (tarea.tarea_estado !== 'completada') return tarea;
  return (
    listaTareas
      .filter(
        (t) =>
          t.tarea_id !== tarea.tarea_id &&
          !excluirIds.includes(t.tarea_id) &&
          t.tarea_mantenimiento &&
          t.tarea_estado !== 'completada' &&
          t.tarea_nombre === tarea.tarea_nombre
      )
      .sort((a, b) => (a.tarea_creada_en || '').localeCompare(b.tarea_creada_en || ''))[0] || null
  );
}

/**
 * Enlaza la copia de una tarea de mantenimiento recién completada: si la
 * original tenía tarea previa P, la copia depende de la instancia vigente de P
 * (así una cadena A→B→C se repite entera); si no tenía previa pero sí un
 * `tarea_desencadenante` D, la copia queda bloqueada por la instancia vigente
 * de D (así un anillo A→B→C→D→A se sostiene). Nunca crea un enlace que rompa
 * la regla 1 a 1 ni que forme un ciclo.
 */
function enlazarCopia(original, copia, listaTareas) {
  const referenciaId = original.tarea_dependiente || original.tarea_desencadenante;
  const referencia = referenciaId ? listaTareas.find((t) => t.tarea_id === referenciaId) : null;
  const objetivo = referencia ? instanciaPendiente(referencia, listaTareas, [original.tarea_id, copia.tarea_id]) : null;
  if (!objetivo) return;
  if (proximasActivas(objetivo.tarea_id, listaTareas).some((t) => t.tarea_id !== copia.tarea_id)) return;
  if (!puedeAgregarDependencia(copia.tarea_id, objetivo.tarea_id, listaTareas)) return;
  copia.tarea_dependiente = objetivo.tarea_id;
  recalcularBloqueo(copia, listaTareas);
}

/**
 * Cumple una tarea: la completa (y, si es de mantenimiento, crea su copia), la
 * enlaza (ver `enlazarCopia`), desbloquea a las que dependían de ella, registra
 * el cumplimiento (base del mapa de hábitos) y, si hay nota, crea la Mejora.
 * Reemplaza el par `completarTarea` + `desbloquearDependientes` que repetían
 * las vistas. `estado` es el objeto con las colecciones de la app. Devuelve la
 * copia creada, o `null`. Si la tarea ya estaba cumplida (doble clic, o se cumplió en
 * otro dispositivo mientras la ventana de confirmación estaba abierta) no hace nada.
 */
export function cumplirTarea(tareaPedida, estado, { notaMejora = '' } = {}) {
  // Una sincronización reemplaza los objetos de `estado.tareas`: se cumple la versión vigente, no la que tenía la vista.
  const tarea = estado.tareas.find((t) => t.tarea_id === tareaPedida.tarea_id) || tareaPedida;
  if (tarea.tarea_estado === 'completada') return null;
  sonar('completar'); // el sonido de satisfacción (v0.104.0)
  const copia = completarTarea(tarea, estado.tareas, { notaMejora });
  if (!estado.cumplimientos) estado.cumplimientos = [];
  // Id fijo por tarea: cumplida en dos dispositivos, queda un solo registro en el historial.
  estado.cumplimientos.push({ ...crearCumplimiento({ tarea, fecha: tarea.tarea_fecha_fin }), cumplimiento_id: `${tarea.tarea_id}-c` });
  if (notaMejora) {
    if (!estado.mejoras) estado.mejoras = [];
    estado.mejoras.push(crearMejora({ mejora_tarea_nombre: tarea.tarea_nombre, mejora_texto: notaMejora }));
  }
  if (copia) enlazarCopia(tarea, copia, estado.tareas);
  desbloquearDependientes(tarea, estado.tareas);
  return copia;
}

/**
 * Pasa al nombre nuevo el historial de una tarea de mantenimiento (sus cumplimientos y sus notas de
 * mejora), porque la identidad de un hábito es el nombre de la tarea: sin esto, renombrarla lo
 * partiría en dos. Devuelve cuántos registros cambió.
 */
export function renombrarHistorial(estado, nombreViejo, nombreNuevo) {
  if (!nombreViejo || nombreViejo === nombreNuevo) return 0;
  let cambiados = 0;
  (estado.cumplimientos || []).forEach((c) => {
    if (c.cumplimiento_tarea_nombre === nombreViejo) {
      c.cumplimiento_tarea_nombre = nombreNuevo;
      cambiados += 1;
    }
  });
  (estado.mejoras || []).forEach((m) => {
    if (m.mejora_tarea_nombre === nombreViejo) {
      m.mejora_tarea_nombre = nombreNuevo;
      cambiados += 1;
    }
  });
  return cambiados;
}

/** Lo que la copia hereda tal cual de la tarea cumplida: si algo de esto difiere, el usuario la editó. */
const CAMPOS_HEREDADOS = [
  'categoria_id', 'tarea_duracion_min', 'tarea_mantenimiento_intervalo', 'tarea_mantenimiento_dia_fijo', 'tarea_dia_obligatorio',
  'tarea_costo_estimado', 'tarea_disfrute', 'tarea_urgente', 'ubicacion_id', 'tarea_dias_habiles', 'tarea_requiere_clima_bueno',
  'meta_id', 'persona_id', 'tarea_delegada_a', 'tarea_horario_preferido', 'tarea_desencadenante', 'tarea_repetir_hasta', 'tarea_repetir_hasta_tarea',
];

/**
 * ¿El usuario no tocó la copia? Se mira **qué** cambió y no cuándo: el agendado le asigna y le corre la hora solo, y antes
 * eso contaba como una edición (a los 10 segundos), así que al reabrir la tarea quedaban las dos.
 */
function copiaSinTocar(copia, original, estado) {
  if (copia.tarea_fecha_fija || copia.tarea_cronometro_inicio || copia.tarea_tiempo_acumulado_min || copia.tarea_seguimiento_fecha) return false;
  if ((copia.tarea_fecha_limite || '') !== (copia.tarea_dia_obligatorio ? copia.tarea_mantenimiento_objetivo : '')) return false;
  const vacio = (valor) => JSON.stringify(valor === undefined || valor === '' ? null : valor);
  if (CAMPOS_HEREDADOS.some((campo) => vacio(copia[campo]) !== vacio(original[campo]))) return false;
  const textos = (tarea) => JSON.stringify((tarea.tarea_checklist || []).map((item) => item.texto));
  if (textos(copia) !== textos(original) || (copia.tarea_checklist || []).some((item) => item.hecho)) return false;
  const descripcion = original.tarea_descripcion || '';
  const agregado = (copia.tarea_descripcion || '').slice(descripcion.length);
  if (!(copia.tarea_descripcion || '').startsWith(descripcion) || (agregado && !agregado.trim().startsWith('Mejora sugerida la vez anterior:'))) return false;
  return !estado.tareas.some((t) => t.tarea_dependiente === copia.tarea_id);
}

/**
 * Reabre una tarea completada: vuelve a estar pendiente (o bloqueada, si su
 * previa no está completa), se deshace su cumplimiento y su marca de exportada
 * a Calendar, y las tareas que dependían de ella se recalculan. Si era de
 * mantenimiento y ya había generado su copia, la borra solo si sigue sin tocar
 * (sin completar, sin nadie que dependa de ella y sin ediciones del usuario); si se tocó
 * la conserva. La Mejora, si hubo, se conserva. Devuelve
 * `{ copiaEliminada, copiaConservada }` para que la vista pueda avisar.
 */
export function reabrirTarea(tarea, estado) {
  const finAnterior = tarea.tarea_fecha_fin;
  tarea.tarea_estado = 'pendiente';
  tarea.tarea_fecha_fin = null;
  tarea.tarea_exportada_calendar = false;
  recalcularBloqueo(tarea, estado.tareas);
  estado.cumplimientos = (estado.cumplimientos || []).filter((c) => c.cumplimiento_tarea_id !== tarea.tarea_id);
  estado.tareas.filter((t) => t.tarea_dependiente === tarea.tarea_id).forEach((dependiente) => recalcularBloqueo(dependiente, estado.tareas));

  const resultado = { copiaEliminada: null, copiaConservada: null };
  if (!tarea.tarea_mantenimiento || !finAnterior) return resultado;

  const copia = estado.tareas
    .filter(
      (t) =>
        t.tarea_id !== tarea.tarea_id &&
        t.tarea_mantenimiento &&
        t.tarea_estado !== 'completada' &&
        t.tarea_nombre === tarea.tarea_nombre &&
        (t.tarea_creada_en || '') >= finAnterior
    )
    .sort((a, b) => (a.tarea_creada_en || '').localeCompare(b.tarea_creada_en || ''))[0];
  if (!copia) return resultado;

  if (copiaSinTocar(copia, tarea, estado)) {
    eliminarTarea(copia, estado);
    resultado.copiaEliminada = copia;
  } else {
    resultado.copiaConservada = copia;
  }
  return resultado;
}

/**
 * Elimina una tarea. Si estaba en el medio de una cadena, la reconecta
 * (P→A→N queda P→N) y el desencadenante que la apuntaba pasa a su previa.
 * No toca cumplimientos ni mejoras: son historial.
 */
/**
 * Tareas completadas hace más de `dias` días que se pueden limpiar (v0.104.0). Se conservan las que todavía hacen falta:
 * las que alguna tarea activa usa como referencia para dejar de repetirse (`tarea_repetir_hasta_tarea`) o como
 * desencadenante. El historial de hábitos (los cumplimientos) no depende de que estas tareas sigan en la lista.
 */
export function tareasCompletadasLimpiables(listaTareas, dias) {
  const limite = new Date();
  limite.setDate(limite.getDate() - dias);
  const referenciadas = new Set();
  listaTareas
    .filter((t) => t.tarea_estado !== 'completada')
    .forEach((t) => {
      if (t.tarea_repetir_hasta_tarea) referenciadas.add(t.tarea_repetir_hasta_tarea);
      if (t.tarea_desencadenante) referenciadas.add(t.tarea_desencadenante);
      if (t.tarea_dependiente) referenciadas.add(t.tarea_dependiente);
    });
  return listaTareas.filter(
    (t) => t.tarea_estado === 'completada' && t.tarea_fecha_fin && new Date(t.tarea_fecha_fin) < limite && !referenciadas.has(t.tarea_id)
  );
}

export function eliminarTarea(tarea, estado) {
  sonar('eliminar');
  estado.tareas = estado.tareas.filter((t) => t.tarea_id !== tarea.tarea_id);
  reconectarAlEliminar(tarea, estado.tareas);
}

/**
 * Reprograma `tarea_fecha_sugerida` y desplaza en cascada la de las tareas que dependen de ella
 * (`tarea_dependiente === tarea.tarea_id`), por el mismo delta de tiempo. Si la tarea no tenía una fecha
 * sugerida previa, no hay delta que propagar. **No toca `tarea_fecha_limite` de nadie** (v0.76.0 — antes
 * la desplazaba también, para que la cadena no quedara con un límite imposible; se sacó porque solo el
 * usuario puede cambiar la fecha límite). Devuelve las tareas dependientes que, tras desplazar su sugerida,
 * quedaron con `tarea_fecha_sugerida` después de su propia `tarea_fecha_limite` (sin tocar) — para avisar
 * en vez de corregirlas solo; usar con `avisoInconsistentes`.
 */
export function reprogramarTareaConCascada(tarea, nuevaFechaSugeridaISO, listaTareas, { fijar = false } = {}) {
  const anteriorISO = tarea.tarea_fecha_sugerida;
  tarea.tarea_fecha_sugerida = nuevaFechaSugeridaISO;
  // Una fecha que puso el usuario (Posponer, arrastrar en Gantt…) queda fija si tiene hora (v0.106.0): STDL no la mueve.
  if (fijar) tarea.tarea_fecha_fija = tieneHora(nuevaFechaSugeridaISO);

  if (!anteriorISO) return [];

  const deltaMs = new Date(nuevaFechaSugeridaISO).getTime() - new Date(anteriorISO).getTime();
  if (!deltaMs) return [];

  const inconsistentes = [];
  desplazarDependientes(tarea.tarea_id, deltaMs, listaTareas, new Set([tarea.tarea_id]), inconsistentes);
  return inconsistentes;
}

function desplazarDependientes(idTarea, deltaMs, listaTareas, visitados, inconsistentes) {
  listaTareas
    .filter((t) => t.tarea_dependiente === idTarea && !visitados.has(t.tarea_id))
    .forEach((dependiente) => {
      visitados.add(dependiente.tarea_id);
      // Un dependiente con horario fijado por el usuario no se corre (ni lo que viene detrás de él, que sigue su posición).
      if (fechaFijaVigente(dependiente)) return;

      if (dependiente.tarea_fecha_sugerida) {
        const desplazada = desplazarFecha(dependiente.tarea_fecha_sugerida, deltaMs);
        // Una repetición no se adelanta antes del día que le toca, tampoco cuando la arrastra su previa.
        const objetivo = dependiente.tarea_mantenimiento ? dependiente.tarea_mantenimiento_objetivo : '';
        if (deltaMs > 0 || !objetivo || diaLocal(desplazada) >= objetivo) dependiente.tarea_fecha_sugerida = desplazada;
        if (limitarFechaSugeridaALimite(dependiente.tarea_fecha_sugerida, dependiente.tarea_fecha_limite) === '') {
          inconsistentes.push(dependiente);
        }
      }

      desplazarDependientes(dependiente.tarea_id, deltaMs, listaTareas, visitados, inconsistentes);
    });
}

/**
 * ¿La fecha sugerida de `tarea` la fijó el usuario y todavía rige? (v0.106.0) Rige desde que la fijó hasta que pasan su
 * hora de inicio más su duración estimada; después vuelve a ser una sugerencia más y STDL puede reprogramarla.
 */
export function fechaFijaVigente(tarea, ahoraMs = Date.now()) {
  if (!tarea.tarea_fecha_fija || tarea.tarea_estado === 'completada' || !tieneHora(tarea.tarea_fecha_sugerida)) return false;
  return ahoraMs < new Date(tarea.tarea_fecha_sugerida).getTime() + (tarea.tarea_duracion_min || 30) * 60000;
}

/** Texto del aviso para `inconsistentes` (ver `reprogramarTareaConCascada`), o `''` si no hay ninguna. */
export function avisoInconsistentes(inconsistentes) {
  if (!inconsistentes || inconsistentes.length === 0) return '';
  const nombres = inconsistentes.map((t) => `«${t.tarea_nombre}»`).join(', ');
  return `${nombres}: la fecha sugerida quedó después de la fecha límite (no se tocó). Revisala a mano.`;
}

/**
 * `tarea_fecha_sugerida` nunca puede superar `tarea_fecha_limite` (la fecha límite la decide el usuario;
 * la sugerida la puede reprogramar la app sin preguntar). Si las dos están cargadas y la sugerida queda
 * después del día límite, se descarta en silencio (queda vacía) en vez de bloquear el guardado — la
 * tarea vuelve a ser candidata de `programarTareasSinFecha`, que le va a asignar una nueva ya respetando
 * el límite. No muta: devuelve el valor que debería tener `tarea_fecha_sugerida`.
 */
export function limitarFechaSugeridaALimite(fechaSugeridaISO, fechaLimiteISO) {
  if (!fechaSugeridaISO || !fechaLimiteISO) return fechaSugeridaISO;
  return diaLocal(fechaSugeridaISO) > diaLocal(fechaLimiteISO) ? '' : fechaSugeridaISO;
}

/**
 * Cuando `tarea_fecha_inicio_habilitada` ya quedó en el pasado (el día ya terminó), la actualiza a hoy — para
 * que el dato en sí sea coherente (el formulario de edición y el Gantt ya no muestran una fecha vieja) en vez
 * de solo ajustar la visualización. Se llama una sola vez al iniciar sesión (v0.90.0), en silencio. Devuelve
 * las tareas afectadas.
 */
export function actualizarFechasInicioVencidas(listaTareas) {
  const hoy = hoyISO();
  const afectadas = [];
  listaTareas
    .filter((t) => t.tarea_estado !== 'completada' && t.tarea_fecha_inicio_habilitada && diaLocal(t.tarea_fecha_inicio_habilitada) < hoy)
    .forEach((tarea) => {
      tarea.tarea_fecha_inicio_habilitada = hoy;
      afectadas.push(tarea);
    });
  return afectadas;
}

/**
 * Cuando ya pasó el día de `persona_proximo_contacto` (el día terminó, no solo llegó), lo pasa a
 * `persona_ultimo_contacto` y vacía `persona_proximo_contacto` — se asume que el contacto ya sucedió o ya no
 * aplica. Se llama una sola vez al iniciar sesión (v0.88.0), en silencio (sin `alert()`, es un ajuste de
 * bookkeeping sin nada que el usuario deba revisar). Devuelve las personas afectadas.
 */
export function pasarProximoContactoVencido(personas) {
  const hoy = hoyISO();
  const afectadas = [];
  personas.forEach((persona) => {
    if (persona.persona_proximo_contacto && persona.persona_proximo_contacto < hoy) {
      persona.persona_ultimo_contacto = persona.persona_proximo_contacto;
      persona.persona_proximo_contacto = '';
      afectadas.push(persona);
    }
  });
  return afectadas;
}

const MS_POR_DIA = 24 * 60 * 60 * 1000;
const MS_POR_HORA = 60 * 60 * 1000;

/** Margen en ms entre ahora (o `tarea_fecha_inicio_habilitada`, si es más tarde) y `tarea_fecha_limite`.
 * `null` sin fecha límite. Una fecha sin hora se interpreta como el límite del día (fin de día para
 * `tarea_fecha_limite`, inicio de día para `tarea_fecha_inicio_habilitada`), para que una tarea que vence
 * "hoy" no aparezca vencida a la mañana. Privada: `calcularHolguraDias`/`calcularHolguraHoras` la usan. */
function margenMsHastaLimite(tarea) {
  if (!tarea.tarea_fecha_limite) return null;

  const limite = new Date(tieneHora(tarea.tarea_fecha_limite) ? tarea.tarea_fecha_limite : tarea.tarea_fecha_limite + 'T23:59:59');

  const ahora = new Date();
  let desde = ahora;
  if (tarea.tarea_fecha_inicio_habilitada) {
    const inicio = new Date(
      tieneHora(tarea.tarea_fecha_inicio_habilitada) ? tarea.tarea_fecha_inicio_habilitada : tarea.tarea_fecha_inicio_habilitada + 'T00:00:00'
    );
    if (inicio > desde) desde = inicio;
  }

  return limite.getTime() - desde.getTime();
}

/**
 * Calcula cuántos días de margen le quedan a una tarea antes de que sea
 * imposible cumplir su `tarea_fecha_limite`, contados desde hoy (no desde
 * que se creó): `tarea_fecha_limite − max(ahora, tarea_fecha_inicio_habilitada)`.
 * Sin fecha límite, devuelve `Infinity` (sin apuro). Negativo = vencida.
 */
export function calcularHolguraDias(tarea) {
  const ms = margenMsHastaLimite(tarea);
  return ms === null ? Infinity : Math.floor(ms / MS_POR_DIA);
}

/** Igual que `calcularHolguraDias`, pero en horas totales (sin truncar a días) — v0.88.0, para mostrar
 * "N días Mh" en vez de solo días (Tabla, columna Holgura). Mismo margen, más precisión al mostrar. */
export function calcularHolguraHoras(tarea) {
  const ms = margenMsHastaLimite(tarea);
  return ms === null ? Infinity : Math.floor(ms / MS_POR_HORA);
}

/** Instante comparable de una fecha (con hora: exacto; sin hora: fin de ese día, 23:59:59) — mismo
 * criterio que ya usa `margenMsHastaLimite` para no considerar "vencida" una fecha límite de hoy sin hora. */
function instanteFinDeDia(fechaISO) {
  return tieneHora(fechaISO) ? new Date(fechaISO).getTime() : new Date(`${fechaISO}T23:59:59`).getTime();
}

/**
 * "Fecha efectiva de orden" de una tarea (v0.90.0, reemplaza la banda de holgura como criterio de orden):
 * `tarea_fecha_limite` si existe (tipo 0, REAL); si no hay límite pero la tarea es `tarea_urgente`, el día de
 * `tarea_fecha_sugerida` — que el proceso automático diario mantiene siempre en "hoy" (`reasignarUrgentesAHoy`,
 * `programador.js`) — tratado como fin de ese día (tipo 1, PRESTADA: así dos urgentes con horas de hueco
 * distintas siguen empatando entre sí, y el desempate real es la categoría); sin límite y sin ser urgente,
 * `Infinity` (tipo 2, sin apuro). El `tipo` desempata cuando dos fechas efectivas caen en el mismo instante:
 * una fecha límite real siempre le gana a una prestada por estar marcada urgente.
 */
function fechaEfectiva(tarea) {
  if (tarea.tarea_fecha_limite) return { instante: instanteFinDeDia(tarea.tarea_fecha_limite), tipo: 0 };
  if (tarea.tarea_urgente) return { instante: instanteFinDeDia(diaLocal(tarea.tarea_fecha_sugerida || hoyISO())), tipo: 1 };
  return { instante: Infinity, tipo: 2 };
}

/**
 * Compara dos tareas por los niveles estructurales de prioridad (ver REGLAS_DE_PRIORIDAD.md para el detalle y
 * los ejemplos, v0.90.0): 1) si una es accionable (`esTareaAccionable`) y la otra no, gana la accionable —
 * una tarea que todavía no se puede empezar nunca le gana a una que sí, sea cual sea su fecha; 2) "fecha
 * efectiva de orden" (`fechaEfectiva`) ascendente — unifica `tarea_fecha_limite` y `tarea_urgente` en la misma
 * línea de tiempo; 3) `categoria_prioridad` de la categoría raíz de cada tarea (`categoriaRaiz`); 4)
 * `categoria_prioridad` de la categoría directa, como desempate entre categorías con la misma raíz. Sin
 * categoría, o categoría inexistente, queda siempre al final en los niveles 3 y 4. Devuelve 0 si empatan en
 * todo — usado tanto por `compararPorPrioridad` como por `tareasEmpatadas`.
 */
function compararEstructural(a, b, categorias) {
  const accionableA = esTareaAccionable(a);
  const accionableB = esTareaAccionable(b);
  if (accionableA !== accionableB) return accionableA ? -1 : 1;

  const efectivaA = fechaEfectiva(a);
  const efectivaB = fechaEfectiva(b);
  if (efectivaA.instante !== efectivaB.instante) return efectivaA.instante - efectivaB.instante;
  if (efectivaA.tipo !== efectivaB.tipo) return efectivaA.tipo - efectivaB.tipo;

  const categoriaA = categorias.find((c) => c.categoria_id === a.categoria_id) ?? null;
  const categoriaB = categorias.find((c) => c.categoria_id === b.categoria_id) ?? null;

  const prioridadRaizA = categoriaA ? (categoriaRaiz(categoriaA, categorias)?.categoria_prioridad ?? Infinity) : Infinity;
  const prioridadRaizB = categoriaB ? (categoriaRaiz(categoriaB, categorias)?.categoria_prioridad ?? Infinity) : Infinity;
  if (prioridadRaizA !== prioridadRaizB) return prioridadRaizA - prioridadRaizB;

  const prioridadDirectaA = categoriaA?.categoria_prioridad ?? Infinity;
  const prioridadDirectaB = categoriaB?.categoria_prioridad ?? Infinity;
  return prioridadDirectaA - prioridadDirectaB;
}

/**
 * Asigna `tarea_prioridad_manual` a un par de tareas: `preferida` queda con el valor más bajo (gana el desempate
 * de `compararPorPrioridad`), `otra` con el siguiente. Valores frescos y siempre crecientes (nunca se reusan), así
 * que no importa qué tuvieran antes. La usan tanto "Versus" (`views/tabla.view.js`) como reordenar a mano (▲▼).
 */
export function asignarOrdenManual(preferida, otra, listaTareas) {
  const siguienteValor = 1 + Math.max(-1, ...listaTareas.map((t) => t.tarea_prioridad_manual).filter((v) => v != null));
  preferida.tarea_prioridad_manual = siguienteValor;
  otra.tarea_prioridad_manual = siguienteValor + 1;
}

/**
 * Intercambia el orden entre dos tareas ADYACENTES en la lista mostrada (▲▼): a diferencia de
 * `asignarOrdenManual` (pensada para "Versus", donde la ganadora debe saltar al frente de todo el grupo
 * empatado), acá solo debe cambiar el orden relativo del par tocado — el resto del grupo todavía empatado
 * (sin `tarea_prioridad_manual`, que por eso ordena como si fuera "infinito") no tiene que moverse. Un
 * valor fresco a solo el par, con el enfoque de `asignarOrdenManual`, los haría saltar por delante de esas
 * otras tareas empatadas igual, no solo de la vecina tocada — el bug real que reportó el usuario ("suben y
 * bajan de manera no lógica") en tareas empatadas sin decidir todavía.
 *
 * En cambio, le da un valor fresco y creciente a **todo el tramo contiguo** de `listaOrdenada` (la lista tal
 * como se está mostrando) que sigue empatado en `compararEstructural` (mismos 4 niveles que ordenan la
 * lista) y sin relación de cadena con el par, respetando el orden actual de todas salvo el par que se
 * intercambia. A
 * partir de acá todo ese grupo queda con un valor real (ya no "infinito"), así que un próximo ▲▼ dentro del
 * mismo grupo vuelve a ser un intercambio simple y seguro. `listaTareas` (normalmente `estado.tareas`) es
 * solo para calcular un valor que no choque con ningún otro ya asignado en cualquier parte de la app.
 */
function empatadasSinCadena(a, b, categorias) {
  if (a.tarea_dependiente === b.tarea_id || b.tarea_dependiente === a.tarea_id) return false;
  return compararEstructural(a, b, categorias) === 0;
}

export function intercambiarAdyacentes(arriba, abajo, listaOrdenada, listaTareas, categorias) {
  const indiceArriba = listaOrdenada.indexOf(arriba);
  const indiceAbajo = listaOrdenada.indexOf(abajo);

  let inicio = indiceArriba;
  while (inicio > 0 && empatadasSinCadena(listaOrdenada[inicio - 1], listaOrdenada[inicio], categorias)) inicio -= 1;
  let fin = indiceAbajo;
  while (fin < listaOrdenada.length - 1 && empatadasSinCadena(listaOrdenada[fin], listaOrdenada[fin + 1], categorias)) fin += 1;

  const tramo = listaOrdenada.slice(inicio, fin + 1);
  const iArriba = tramo.indexOf(arriba);
  const iAbajo = tramo.indexOf(abajo);
  [tramo[iArriba], tramo[iAbajo]] = [tramo[iAbajo], tramo[iArriba]];

  let siguienteValor = 1 + Math.max(-1, ...listaTareas.map((t) => t.tarea_prioridad_manual).filter((v) => v != null));
  tramo.forEach((tarea) => {
    tarea.tarea_prioridad_manual = siguienteValor;
    siguienteValor += 1;
  });
}

/**
 * Intercambia dos tareas ADYACENTES en la cadena de dependencia (▲▼ entre encadenadas, v0.75.0): a
 * diferencia de antes (que bloqueaba el botón), la app reordena la cadena sola. El llamador garantiza que
 * `nuevoSegundo` es hoy la previa de `nuevoPrimero` (`nuevoSegundo.tarea_id === nuevoPrimero.tarea_dependiente`)
 * — es decir, `nuevoSegundo` bloquea a `nuevoPrimero`. Tras la llamada queda al revés: `nuevoPrimero` bloquea
 * a `nuevoSegundo`, conservando lo que hubiera antes y después del par (P→segundo→primero→N pasa a
 * P→primero→segundo→N). Solo toca `tarea_dependiente` (no fechas) y no usa `evaluarEnlace`/`aplicarEnlace`:
 * es una permutación local de un tramo ya válido, no puede crear ciclos ni romper la regla 1 a 1. No toca
 * `tarea_desencadenante` (los anillos de mantenimiento quedan fuera de este alcance).
 */
export function intercambiarCadena(nuevoPrimero, nuevoSegundo, listaTareas) {
  const previaDeAntes = nuevoSegundo.tarea_dependiente || null;
  const proximaDeDespues = listaTareas.find((t) => t.tarea_dependiente === nuevoPrimero.tarea_id && t.tarea_estado !== 'completada') || null;

  nuevoPrimero.tarea_dependiente = previaDeAntes;
  nuevoSegundo.tarea_dependiente = nuevoPrimero.tarea_id;
  if (proximaDeDespues) proximaDeDespues.tarea_dependiente = nuevoSegundo.tarea_id;

  recalcularBloqueo(nuevoPrimero, listaTareas);
  recalcularBloqueo(nuevoSegundo, listaTareas);
  if (proximaDeDespues) recalcularBloqueo(proximaDeDespues, listaTareas);
}

/**
 * Por qué `actual` no puede cambiar de orden con `vecina` (▲▼ a mano): `''` si sí puede (están empatadas en los
 * niveles estructurales de `compararEstructural` y no son cadena previa/próxima — mover `tarea_prioridad_manual`
 * entre ellas sí va a cambiar el orden mostrado); si no, un texto que nombra a `vecina` y qué la hace ganar, para
 * que el usuario sepa qué campo tocar si de verdad quiere reordenarlas. Mismo orden de niveles que
 * `compararEstructural` (que queda sin tocar).
 */
export function motivoBloqueoOrdenManual(actual, vecina, categorias) {
  // Encadenadas (previa/próxima directa): siempre se puede — ver `intercambiarCadena`, que reordena la
  // cadena sola. No se comparan los demás niveles: la relación de cadena manda, igual que ya hace
  // `ordenarConCadenas` al mostrarlas juntas.
  if (actual.tarea_dependiente === vecina.tarea_id || vecina.tarea_dependiente === actual.tarea_id) {
    return '';
  }

  const accionableActual = esTareaAccionable(actual);
  const accionableVecina = esTareaAccionable(vecina);
  if (accionableActual !== accionableVecina) {
    return `«${vecina.tarea_nombre}» ${accionableVecina ? 'ya se puede empezar' : 'todavía no se puede empezar'}.`;
  }

  const efectivaActual = fechaEfectiva(actual);
  const efectivaVecina = fechaEfectiva(vecina);
  if (efectivaActual.instante !== efectivaVecina.instante) {
    return `«${vecina.tarea_nombre}» ${efectivaVecina.instante < efectivaActual.instante ? 'vence (o se hace) antes' : 'vence (o se hace) después'}.`;
  }
  if (efectivaActual.tipo !== efectivaVecina.tipo) {
    const cual = (t) => (t.tipo === 0 ? 'tiene fecha límite' : 'está marcada urgente, sin fecha límite');
    return `«${vecina.tarea_nombre}» ${cual(efectivaVecina)}, a diferencia de «${actual.tarea_nombre}».`;
  }

  const categoriaActual = categorias.find((c) => c.categoria_id === actual.categoria_id) ?? null;
  const categoriaVecina = categorias.find((c) => c.categoria_id === vecina.categoria_id) ?? null;

  const raizActual = categoriaActual ? (categoriaRaiz(categoriaActual, categorias)?.categoria_prioridad ?? Infinity) : Infinity;
  const raizVecina = categoriaVecina ? (categoriaRaiz(categoriaVecina, categorias)?.categoria_prioridad ?? Infinity) : Infinity;
  if (raizActual !== raizVecina) {
    const nombreRaiz = categoriaRaiz(categoriaVecina, categorias)?.categoria_nombre || 'sin categoría';
    return `«${vecina.tarea_nombre}» está en la categoría «${nombreRaiz}», con ${raizVecina < raizActual ? 'mayor' : 'menor'} prioridad.`;
  }

  const directaActual = categoriaActual?.categoria_prioridad ?? Infinity;
  const directaVecina = categoriaVecina?.categoria_prioridad ?? Infinity;
  if (directaActual !== directaVecina) {
    return `«${vecina.tarea_nombre}» está en la subcategoría «${categoriaVecina?.categoria_nombre || 'sin categoría'}», con ${directaVecina < directaActual ? 'mayor' : 'menor'} prioridad.`;
  }

  return '';
}

/**
 * Compara dos tareas por prioridad (ver REGLAS_DE_PRIORIDAD.md): los niveles de `compararEstructural`,
 * después `tarea_prioridad_manual` (`?? Infinity`, menor = más prioritaria — resultado de la herramienta
 * "Versus" o de reordenar a mano con ▲▼) como desempate final, general para cualquier empate que llegue hasta
 * acá (v0.90.0 — antes solo se ofrecía para tareas sin fecha límite; ahora también cubre, por ejemplo, dos
 * fechas límite reales idénticas). Sin FIFO (v0.90.0, `tarea_creada_en` ya no desempata): un empate genuino
 * más allá de esto se resuelve a mano, o si no, queda con el orden estable que ya traía el array.
 */
export function compararPorPrioridad(a, b, categorias) {
  const estructural = compararEstructural(a, b, categorias);
  if (estructural !== 0) return estructural;

  const manualA = a.tarea_prioridad_manual ?? Infinity;
  const manualB = b.tarea_prioridad_manual ?? Infinity;
  return manualA - manualB;
}

/** Holgura en horas para ordenar el agendado: la que muestra la Tabla; una urgente sin límite cuenta como "hoy" (0). */
/**
 * Disfrute que cuenta para una tarea (v0.100.0): el suyo si lo cargó; si no, el de su categoría. Se calcula al leer
 * (no se guarda en la tarea), así que si cambia el de la categoría las tareas sin disfrute propio lo siguen.
 * Devuelve `{ nivel, heredado }` (`nivel` es `null` si la tarea no tiene ni categoría).
 */
export function disfruteEfectivo(tarea, categorias) {
  if (tarea.tarea_disfrute != null) return { nivel: tarea.tarea_disfrute, heredado: false };
  const categoria = tarea.categoria_id ? categorias.find((c) => c.categoria_id === tarea.categoria_id) : null;
  return categoria && categoria.categoria_disfrute ? { nivel: categoria.categoria_disfrute, heredado: true } : { nivel: null, heredado: false };
}

function holguraParaAgendar(tarea) {
  // v0.101.0: una tarea con repetición sin fecha límite ordena por el día que le toca (su "límite blando"), no al final.
  if (tarea.tarea_mantenimiento && !tarea.tarea_fecha_limite) {
    const objetivo = fechaObjetivoMantenimiento(tarea);
    if (objetivo) return calcularHolguraHoras({ ...tarea, tarea_fecha_limite: objetivo });
  }
  const horas = calcularHolguraHoras(tarea);
  if (horas !== Infinity) return horas;
  return tarea.tarea_urgente ? 0 : Infinity;
}

/**
 * Orden con el que el agendado automático reparte huecos (v0.99.0): el mismo de la vista Tabla (Holgura, de menor
 * a mayor, las sin fecha límite al final — las urgentes sin límite cuentan como "hoy"). A diferencia de
 * `compararPorPrioridad`, **no** pone primero a toda tarea accionable: una bloqueada con fecha límite se agenda
 * antes que las tareas sin fecha límite (justo después de la que la bloquea — la restricción real la modelan
 * `pisoDe` y la recursión sobre la previa en `programador.js`). Ante empate de holgura, desempata con
 * `compararPorPrioridad` completo.
 */
export function compararParaAgendar(a, b, categorias) {
  const holguraA = holguraParaAgendar(a);
  const holguraB = holguraParaAgendar(b);
  if (holguraA !== holguraB) {
    if (holguraA === Infinity) return 1;
    if (holguraB === Infinity) return -1;
    return holguraA - holguraB;
  }
  return compararPorPrioridad(a, b, categorias);
}

/**
 * `true` si dos tareas están empatadas en los niveles estructurales de
 * prioridad (`compararEstructural`: accionable, fecha efectiva, categoría raíz y directa) y **ninguna** tiene
 * todavía `tarea_prioridad_manual` asignado — es decir, siguen siendo una ambigüedad real que la herramienta
 * "Versus" puede ofrecer para resolver. Desde v0.90.0 esto también puede darse entre dos tareas con la misma
 * `tarea_fecha_limite` exacta (antes las bandas anchas de holgura solo agrupaban tareas sin fecha límite en la
 * práctica). Si alguna ya fue resuelta en una ronda anterior, no se vuelve a ofrecer.
 */
export function tareasEmpatadas(a, b, categorias) {
  if (a.tarea_prioridad_manual != null || b.tarea_prioridad_manual != null) return false;
  return compararEstructural(a, b, categorias) === 0;
}

/**
 * Para cada categoría raíz (sin `categoria_padre_id`), devuelve su tarea
 * accionable de mayor prioridad (misma lógica que `compararPorPrioridad`) —
 * "la tarea que bloquea al resto de esa categoría". Categorías raíz sin
 * ninguna tarea accionable se omiten. Pensada para elegir qué hacer en un
 * rato libre sin que la categoría de mayor prioridad general (ej. Facultad)
 * tape siempre a las demás.
 */
export function mejorTareaPorCategoria(tareas, categorias) {
  // En el orden de la jerarquía de categorías (`categoria_prioridad`, el mismo de Categorías y los selectores) desde la v0.107.0.
  const raices = categorias.filter((c) => !c.categoria_padre_id).sort((a, b) => a.categoria_prioridad - b.categoria_prioridad);
  return raices
    .map((raiz) => {
      const candidatas = tareas.filter((t) => {
        if (!esTareaAccionable(t)) return false;
        const categoria = categorias.find((c) => c.categoria_id === t.categoria_id);
        return categoria && categoriaRaiz(categoria, categorias)?.categoria_id === raiz.categoria_id;
      });
      if (candidatas.length === 0) return null;
      candidatas.sort((a, b) => compararPorPrioridad(a, b, categorias));
      return { categoria: raiz, tarea: candidatas[0] };
    })
    .filter(Boolean);
}

/**
 * «🧭 Próximos por categoría» como árbol (v0.109.0, H05, decisiones P30 A+C y P38-A): por cada categoría raíz (en el
 * orden de la jerarquía) la mejor tarea accionable de **toda su rama**, y en `hijos` cada subcategoría (de cualquier
 * nivel, en orden de jerarquía, recorrido en profundidad) cuya propia rama tenga alguna tarea accionable, con la mejor
 * de esa rama y su `nivel` (1 = hija directa). **Sin repetir** (P48, v0.110.0): cada subcategoría muestra la mejor de su
 * rama que todavía no apareció más arriba en ese padre; si no le queda ninguna, su fila (y la de sus hijas) no va.
 * "Mejor" = la primera según `compararPorPrioridad`. Devuelve `[{ categoria, tarea, hijos: [{ categoria, tarea, nivel }] }]`.
 */
export function arbolProximosPorCategoria(tareas, categorias) {
  const accionables = tareas.filter((t) => esTareaAccionable(t));
  const hijosDe = (id) => categorias.filter((c) => c.categoria_padre_id === id).sort((a, b) => a.categoria_prioridad - b.categoria_prioridad);
  const ramaDe = (categoria) => {
    const ids = new Set();
    const pila = [categoria];
    while (pila.length) {
      const actual = pila.pop();
      if (ids.has(actual.categoria_id)) continue; // por si hubiera un ciclo en los datos
      ids.add(actual.categoria_id);
      pila.push(...hijosDe(actual.categoria_id));
    }
    return ids;
  };
  const mejorDe = (categoria, usadas = new Set()) => {
    const ids = ramaDe(categoria);
    const candidatas = accionables.filter((t) => ids.has(t.categoria_id) && !usadas.has(t.tarea_id));
    if (candidatas.length === 0) return null;
    return [...candidatas].sort((a, b) => compararPorPrioridad(a, b, categorias))[0];
  };
  const raices = categorias.filter((c) => !c.categoria_padre_id).sort((a, b) => a.categoria_prioridad - b.categoria_prioridad);
  return raices
    .map((raiz) => {
      const tarea = mejorDe(raiz);
      if (!tarea) return null;
      const hijos = [];
      const usadas = new Set([tarea.tarea_id]);
      const visitar = (categoria, nivel, vistos) => {
        hijosDe(categoria.categoria_id).forEach((hija) => {
          if (vistos.has(hija.categoria_id)) return;
          vistos.add(hija.categoria_id);
          const mejor = mejorDe(hija, usadas);
          if (!mejor) return;
          usadas.add(mejor.tarea_id);
          hijos.push({ categoria: hija, tarea: mejor, nivel });
          visitar(hija, nivel + 1, vistos);
        });
      };
      visitar(raiz, 1, new Set([raiz.categoria_id]));
      return { categoria: raiz, tarea, hijos };
    })
    .filter(Boolean);
}

/**
 * ¿La tarea quedó "solo con nombre"? Sin completar, sin ningún dato cargado más
 * allá del nombre (todo en su valor por defecto) y sin enlaces con otras
 * tareas. Sirve para "Completar carga de tareas": encontrar lo que se cargó
 * rápido y quedó incompleto. Una tarea marcada con `tarea_carga_completa`
 * (botón "Dejar así") queda afuera.
 */
export function esTareaSoloConNombre(tarea, listaTareas = []) {
  if (tarea.tarea_estado === 'completada' || tarea.tarea_carga_completa) return false;
  if (tarea.categoria_id || tarea.tarea_urgente || tarea.tarea_disfrute != null || tarea.meta_id) return false;
  if (tarea.tarea_fecha_sugerida || tarea.tarea_fecha_limite) return false;
  if (tarea.tarea_fecha_inicio_habilitada && tarea.tarea_fecha_inicio_habilitada !== tarea.tarea_creada_en) return false;
  // Cuentan como "sin datos" tanto la duración por defecto de ahora (30) como la de antes (15).
  if (![15, 30].includes(tarea.tarea_duracion_min || 30)) return false;
  if (tarea.tarea_descripcion || tarea.ubicacion_id || tarea.tarea_requiere_clima_bueno || tarea.tarea_costo_estimado) return false;
  if (tarea.tarea_mantenimiento || (tarea.tarea_dias_habiles || []).length > 0) return false;
  if ((tarea.tarea_checklist || []).length > 0 || tarea.tarea_desencadenante) return false;
  if (tarea.tarea_tipo || tarea.tarea_origen) return false;
  if (tarea.tarea_dependiente || proximasActivas(tarea.tarea_id, listaTareas).length > 0) return false;
  return true;
}

/** Las tareas que quedaron "solo con nombre" (ver `esTareaSoloConNombre`), en orden de creación. */
export function tareasSoloConNombre(listaTareas) {
  return listaTareas
    .filter((t) => esTareaSoloConNombre(t, listaTareas))
    .sort((a, b) => (a.tarea_creada_en || '').localeCompare(b.tarea_creada_en || ''));
}

/**
 * Indica si una tarea está en condiciones de actuarse ahora: `pendiente`
 * (ni `bloqueada` ni `completada`) y con `tarea_fecha_inicio_habilitada` ya
 * alcanzada.
 */
export function esTareaAccionable(tarea) {
  return tarea.tarea_estado === 'pendiente' && !noPuedeEmpezarTodavia(tarea.tarea_fecha_inicio_habilitada);
}

/**
 * Reordena una lista ya priorizada (`compararPorPrioridad`) para que cada tarea bloqueada quede justo detrás de su
 * tarea previa: una cadena queda junta, en el orden en que se va a poder hacer, en lugar de separada entre
 * "pendientes" y "bloqueadas" o dispersa por prioridad individual. Una bloqueada cuya previa no está en la lista
 * (por ejemplo, un filtro la dejó afuera) cae al final, en su orden original. Pura: no muta la lista de entrada.
 */
export function ordenarConCadenas(tareasOrdenadas) {
  const siguientePorPrevia = new Map();
  tareasOrdenadas.forEach((t) => {
    if (t.tarea_estado === 'bloqueada' && t.tarea_dependiente) siguientePorPrevia.set(t.tarea_dependiente, t);
  });
  const colocadas = new Set();
  const resultado = [];
  const colocar = (tarea) => {
    if (colocadas.has(tarea.tarea_id)) return;
    resultado.push(tarea);
    colocadas.add(tarea.tarea_id);
    const siguiente = siguientePorPrevia.get(tarea.tarea_id);
    if (siguiente) colocar(siguiente);
  };
  tareasOrdenadas.forEach((t) => {
    if (t.tarea_estado !== 'bloqueada') colocar(t);
  });
  tareasOrdenadas.forEach((t) => {
    if (t.tarea_estado === 'bloqueada' && !colocadas.has(t.tarea_id)) colocar(t);
  });
  return resultado;
}
