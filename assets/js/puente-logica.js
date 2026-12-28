// Planilla puente con Claude: lógica pura (sin DOM, sin red y sin estado de la app), para poder probarla en Node y
// reusarla tal cual el día que haya un MCP local en la PC. Las operaciones son cuatro:
// - `resumen`: qué tareas abiertas hay, en el orden de prioridad de STDL (hoja «Resumen»).
// - `detalle`: descripción, checklist y repetición de una tarea (hoja «Detalle», misma fila que en «Resumen»).
// - `proponer`: pedir un cambio (una fila en «Propuestas»). Nunca cambia nada por sí sola.
// - `estado`: en qué quedó cada propuesta (columnas `estado` y `resultado` de esa misma fila).

import { arbolCategorias, caminoCategoria, fechaLocalISO, formatearHora, tieneHora } from './utilidades.js';
import { compararPorPrioridad } from './tareas-logica.js';

export const HOJAS_PUENTE = { guia: 'Guía', resumen: 'Resumen', detalle: 'Detalle', propuestas: 'Propuestas' };

export const COLUMNAS_RESUMEN = ['id', 'tarea', 'categoria', 'min', 'sugerida', 'limite', 'urgente', 'meta', 'espera_a'];
export const COLUMNAS_DETALLE = ['id', 'descripcion', 'checklist', 'repeticion', 'horario_fijo'];
export const COLUMNAS_PROPUESTAS = [
  'accion', 'id', 'nombre', 'descripcion', 'categoria', 'duracion_min', 'fecha_sugerida', 'fecha_limite', 'urgente', 'meta', 'motivo',
  'estado', 'resultado', 'resuelta_el',
];
export const ACCIONES_PUENTE = ['crear', 'editar', 'posponer', 'completar', 'eliminar'];

/** Lo que Claude escribe en una celda para vaciar ese campo (una celda vacía significa «no lo cambies»). */
export const VACIAR = '-';

const LARGO_MINIMO_ID = 6;
const LARGO_MAXIMO_CELDA = 2000; // Sheets corta en 50.000; con esto alcanza y la lectura sigue siendo barata

const CAMPOS_DE_CAMBIO = ['nombre', 'descripcion', 'categoria', 'duracion_min', 'fecha_sugerida', 'fecha_limite', 'urgente', 'meta'];
const CAMPOS_QUE_SE_VACIAN = ['descripcion', 'categoria', 'fecha_sugerida', 'fecha_limite', 'meta'];

const normalizar = (texto) => String(texto ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const texto = (valor) => String(valor ?? '').trim();
const recortar = (valor) => (valor.length > LARGO_MAXIMO_CELDA ? `${valor.slice(0, LARGO_MAXIMO_CELDA - 1)}…` : valor);

// ---------- Ids cortos

/** Devuelve `tarea_id → id corto`: el menor largo (desde 6) con el que ningún par de tareas coincide. */
export function idsCortos(tareas) {
  const ids = tareas.map((t) => t.tarea_id);
  const maximo = Math.max(LARGO_MINIMO_ID, ...ids.map((id) => id.length));
  let largo = LARGO_MINIMO_ID;
  while (largo < maximo && new Set(ids.map((id) => id.slice(0, largo))).size < new Set(ids).size) largo += 1;
  return new Map(ids.map((id) => [id, id.slice(0, largo)]));
}

/** Busca la tarea de un id corto (o completo). Devuelve `{ tarea }` o `{ error }`; ante la duda, no elige. */
export function resolverIdCorto(id, tareas) {
  const buscado = texto(id);
  if (buscado.length < LARGO_MINIMO_ID) return { error: 'Falta el id de la tarea (el de la hoja Resumen).' };
  const exacta = tareas.find((t) => t.tarea_id === buscado);
  if (exacta) return { tarea: exacta };
  const candidatas = tareas.filter((t) => t.tarea_id.startsWith(buscado));
  if (candidatas.length === 1) return { tarea: candidatas[0] };
  return { error: candidatas.length === 0 ? `No hay ninguna tarea con id «${buscado}».` : `El id «${buscado}» coincide con ${candidatas.length} tareas.` };
}

// ---------- Resumen y detalle

const fechaLegible = (valor) => (!valor ? '' : tieneHora(valor) ? `${fechaLocalISO(new Date(valor))} ${formatearHora(valor)}` : valor);

/** Tareas abiertas en el orden de prioridad de STDL (el mismo comparador de la Tabla: categorías, límite, urgente y orden manual). */
export function tareasDelPuente(datos) {
  const categorias = datos.categorias || [];
  return (datos.tareas || []).filter((t) => t.tarea_estado !== 'completada').sort((a, b) => compararPorPrioridad(a, b, categorias));
}

/** Filas de «Resumen» y «Detalle» (con encabezado). La fila N de una hoja es la misma tarea que la fila N de la otra. */
export function construirResumen(datos) {
  const categorias = datos.categorias || [];
  const metas = datos.metas || [];
  const abiertas = tareasDelPuente(datos);
  const abiertasPorId = new Set(abiertas.map((t) => t.tarea_id));
  const cortos = idsCortos(datos.tareas || []);
  const resumen = [COLUMNAS_RESUMEN];
  const detalle = [COLUMNAS_DETALLE];
  abiertas.forEach((t) => {
    const categoria = categorias.find((c) => c.categoria_id === t.categoria_id);
    const meta = metas.find((m) => m.meta_id === t.meta_id);
    const corto = cortos.get(t.tarea_id);
    resumen.push([
      corto,
      recortar(t.tarea_nombre || ''),
      categoria ? caminoCategoria(categoria, categorias) : '',
      t.tarea_duracion_min || 0,
      fechaLegible(t.tarea_fecha_sugerida),
      fechaLegible(t.tarea_fecha_limite),
      t.tarea_urgente ? 'si' : '',
      meta ? meta.meta_nombre : '',
      t.tarea_dependiente && abiertasPorId.has(t.tarea_dependiente) ? cortos.get(t.tarea_dependiente) : '',
    ]);
    detalle.push([
      corto,
      recortar(t.tarea_descripcion || ''),
      recortar((t.tarea_checklist || []).map((i) => `${i.hecho ? '[x]' : '[ ]'} ${i.texto}`).join('\n')),
      textoRepeticion(t),
      t.tarea_fecha_fija ? 'si' : '',
    ]);
  });
  return { resumen, detalle };
}

function textoRepeticion(t) {
  if (!t.tarea_mantenimiento) return '';
  if (t.tarea_mantenimiento_dia_fijo) return 'día fijo';
  const cada = t.tarea_mantenimiento_intervalo;
  return cada ? `cada ${cada.cantidad} ${cada.unidad}` : 'se repite';
}

/** Filas de «Guía»: cómo usar la planilla y qué categorías y metas existen, en su orden. */
export function construirGuia(datos, ahora = new Date()) {
  const categorias = datos.categorias || [];
  const abiertas = tareasDelPuente(datos).length;
  return [
    ['Planilla puente de STDL', `Actualizada ${fechaLocalISO(ahora)} ${formatearHora(ahora.toISOString())}. ${abiertas} tareas abiertas.`],
    ['Resumen', 'Una fila por tarea abierta, en el orden de prioridad de STDL. espera_a: id de la tarea que hay que terminar antes. La escribe STDL: no editarla.'],
    ['Detalle', 'Descripción, checklist y repetición. La fila N es la misma tarea que la fila N de Resumen: leer solo las filas necesarias y confirmar el id.'],
    ['Propuestas', 'Agregar una fila por cambio. No se aplica nada hasta que se aprueba en STDL. No tocar estado, resultado ni resuelta_el.'],
    ['Acciones', 'crear (nombre), editar (id y lo que cambia), posponer (id y fecha_sugerida), completar (id), eliminar (id).'],
    ['Celdas', `Vacía: no cambiar ese campo. "${VACIAR}": vaciarlo. Fechas AAAA-MM-DD o AAAA-MM-DD HH:MM. urgente: si o no. Siempre completar motivo.`],
    ['Fecha con hora', 'Queda fija y STDL no la mueve. Sin hora, STDL elige la hora y puede volver a adelantarla.'],
    ['Categorías', 'En orden de prioridad. Usar solo estas, con el camino completo:'],
    ...arbolCategorias(categorias).map(({ categoria }) => ['', caminoCategoria(categoria, categorias)]),
    ['Metas', 'Usar solo estas, con el nombre exacto:'],
    ...(datos.metas || []).map((m) => ['', m.meta_nombre]),
  ];
}

/** Agrega filas vacías hasta `cantidad`, para pisar lo que quedó de una escritura anterior más larga sin borrar antes. */
export function completarFilas(filas, cantidad) {
  const ancho = Math.max(...filas.map((f) => f.length));
  const parejas = filas.map((f) => [...f, ...Array(ancho - f.length).fill('')]);
  while (parejas.length < cantidad) parejas.push(Array(ancho).fill(''));
  return parejas;
}

/** Huella corta de un texto (FNV-1a de 32 bits más el largo): alcanza para saber si algo cambió. */
export function huella(contenido) {
  const cadena = typeof contenido === 'string' ? contenido : JSON.stringify(contenido);
  let h = 0x811c9dc5;
  for (let i = 0; i < cadena.length; i += 1) h = Math.imul(h ^ cadena.charCodeAt(i), 0x01000193);
  return `${(h >>> 0).toString(16)}-${cadena.length}`;
}

// ---------- Propuestas

/** Sheets puede devolver una fecha con el formato del país (31/12/2026): se pasa a AAAA-MM-DD. El resto queda como está. */
export function normalizarFechaCelda(valor) {
  const t = texto(valor);
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[ T]+(\d{1,2}):(\d{2})(?::\d{2})?)?$/.exec(t);
  if (!m) return t.replace(/^(\d{4}-\d{2}-\d{2})[ T]+(\d):/, '$1T0$2:');
  const dos = (n) => String(n).padStart(2, '0');
  return `${m[3]}-${dos(m[2])}-${dos(m[1])}${m[4] !== undefined ? `T${dos(m[4])}:${m[5]}` : ''}`;
}

function leerBooleano(valor) {
  const t = normalizar(valor);
  if (['si', 's', 'true', 'verdadero', '1', 'x'].includes(t)) return true;
  if (['no', 'n', 'false', 'falso', '0'].includes(t)) return false;
  return undefined;
}

/** Posición de cada columna según el encabezado (por nombre, por si alguien las cambió de lugar). `faltan` lista las que no están. */
export function mapearEncabezado(encabezado = []) {
  const nombres = encabezado.map(normalizar);
  const columnas = Object.fromEntries(COLUMNAS_PROPUESTAS.map((c) => [c, nombres.indexOf(c)]));
  return { columnas, faltan: COLUMNAS_PROPUESTAS.filter((c) => columnas[c] < 0) };
}

/**
 * Lee la hoja «Propuestas» completa (con encabezado). Devuelve `{ propuestas, faltan }`; cada propuesta es
 * `{ fila, huella, accion, id, cambios, motivo, estado, errores }`, con `fila` = número de fila en la planilla. No valida
 * contra las tareas: eso lo hace `validarPropuesta`.
 */
export function leerPropuestas(filas = []) {
  const { columnas, faltan } = mapearEncabezado(filas[0]);
  if (faltan.length > 0) return { propuestas: [], faltan };
  const propuestas = [];
  filas.slice(1).forEach((fila, i) => {
    const celda = (nombre) => texto(fila[columnas[nombre]]);
    const contenido = COLUMNAS_PROPUESTAS.slice(0, COLUMNAS_PROPUESTAS.indexOf('estado')).map(celda);
    if (contenido.every((c) => c === '')) return;
    const errores = [];
    const cambios = {};
    CAMPOS_DE_CAMBIO.forEach((campo) => {
      const valor = celda(campo);
      if (valor === '') return;
      if (valor === VACIAR) {
        if (CAMPOS_QUE_SE_VACIAN.includes(campo)) cambios[campo] = '';
        else errores.push(`«${campo}» no se puede vaciar.`);
      } else if (campo === 'urgente') {
        const b = leerBooleano(valor);
        if (b === undefined) errores.push(`urgente: «${valor}» no es si ni no.`);
        else cambios.urgente = b;
      } else cambios[campo] = campo.startsWith('fecha_') ? normalizarFechaCelda(valor) : valor;
    });
    propuestas.push({
      fila: i + 2,
      huella: huella(contenido),
      accion: normalizar(celda('accion')),
      id: celda('id'),
      cambios,
      motivo: celda('motivo'),
      estado: normalizar(celda('estado')) === 'pendiente' ? '' : normalizar(celda('estado')),
      errores,
    });
  });
  return { propuestas, faltan: [] };
}

/** Controla una propuesta contra las tareas. Devuelve `{ tarea, avisos }` o `{ error }` (no se le muestra al usuario para aprobar). */
export function validarPropuesta(p, tareas) {
  if (!ACCIONES_PUENTE.includes(p.accion)) return { error: `La acción «${p.accion}» no existe. Usar: ${ACCIONES_PUENTE.join(', ')}.` };
  const avisos = [...p.errores];
  if (p.accion === 'crear') return p.cambios.nombre ? { tarea: null, avisos } : { error: 'Para crear hace falta el nombre.' };
  const { tarea, error } = resolverIdCorto(p.id, tareas);
  if (error) return { error };
  if (tarea.tarea_estado === 'completada') return { error: 'Esa tarea ya está completada.' };
  if (p.accion === 'posponer') {
    if (!p.cambios.fecha_sugerida) return { error: 'Para posponer hace falta fecha_sugerida.' };
    if (p.cambios.fecha_sugerida.length <= 10) avisos.push('Sin hora, STDL elige el horario y puede volver a adelantarla. Con hora queda fija.');
  }
  return { tarea, avisos };
}

/** Letra de una columna (0 → A). La planilla nunca pasa de 26. */
export const letraColumna = (indice) => String.fromCharCode(65 + indice);
