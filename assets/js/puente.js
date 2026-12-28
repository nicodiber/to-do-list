// Planilla puente con Claude: junta la lógica (`puente-logica.js`), la planilla (`puente-sheets.js`) y las propuestas con
// aprobación que ya tenía el asistente. Claude lee «Resumen» y escribe filas en «Propuestas»; STDL las muestra y **solo** las
// aplica cuando el usuario aprueba cada una. Claude nunca toca el archivo de datos: la app sigue siendo la única que lo escribe.

import { construirResumen, construirGuia, leerPropuestas, validarPropuesta, mapearEncabezado, letraColumna, huella, HOJAS_PUENTE } from './puente-logica.js';
import { ErrorPuente } from './puente-sheets.js';

const MINIMO_ENTRE_ACTUALIZACIONES_MS = 4 * 60 * 1000;

/**
 * `deps`: `{ cliente, nombre, almacen, obtenerDatos, puedeUsarse, construir, aplicar, ahora }`. Todo entra por acá para poder
 * probar el flujo completo en Node con datos de ejemplo. `construir(accion, tarea, cambios, motivo)` arma la tarjeta y
 * `aplicar(tarjeta)` hace el cambio con la lógica de la app: son las funciones del asistente.
 */
export function crearPuente({ cliente, nombre, almacen, obtenerDatos, puedeUsarse = () => true, construir, aplicar, ahora = () => new Date() }) {
  const p = { activo: almacen.leer('activo') === '1', id: null, ocupado: false, error: null, actualizadoEn: null, tarjetas: [], conError: 0 };
  let huellaEscrita = null;
  let ultimoIntento = 0;
  let enCurso = null;
  const listeners = [];
  const avisar = () => listeners.forEach((fn) => fn());

  // Decisiones ya tomadas cuya marca no llegó a la planilla (se cortó internet): se guardan para no ofrecerlas de nuevo.
  const leerPorMarcar = () => {
    try {
      return JSON.parse(almacen.leer('por-marcar') || '[]');
    } catch {
      return [];
    }
  };
  const guardarPorMarcar = (lista) => almacen.guardar('por-marcar', JSON.stringify(lista));

  function celdasDeMarca(encabezado, fila, { estado, resultado, cuando }) {
    const { columnas } = mapearEncabezado(encabezado);
    return [
      { celda: `${letraColumna(columnas.estado)}${fila}`, valor: estado },
      { celda: `${letraColumna(columnas.resultado)}${fila}`, valor: resultado },
      { celda: `${letraColumna(columnas.resuelta_el)}${fila}`, valor: cuando },
    ];
  }

  const cuando = () => {
    const f = ahora();
    const dos = (n) => String(n).padStart(2, '0');
    return `${f.getFullYear()}-${dos(f.getMonth() + 1)}-${dos(f.getDate())} ${dos(f.getHours())}:${dos(f.getMinutes())}`;
  };

  async function asegurarPlanilla({ crear }) {
    if (p.id) return;
    p.id = await cliente.buscar(nombre);
    if (!p.id && crear) p.id = await cliente.crear(nombre);
    if (!p.id) throw new ErrorPuente('no-encontrada', 'No se encontró la planilla.');
  }

  async function escribirResumen() {
    const datos = obtenerDatos();
    const { resumen, detalle } = construirResumen(datos);
    const guia = construirGuia(datos, ahora());
    const nueva = huella([resumen, detalle, guia.slice(1)]); // sin la línea con la hora: si no, siempre cambiaría
    if (nueva === huellaEscrita) return;
    const nombres = [HOJAS_PUENTE.guia, HOJAS_PUENTE.resumen, HOJAS_PUENTE.detalle];
    const ocupadas = await cliente.contarFilas(p.id, nombres);
    await cliente.escribir(p.id, [guia, resumen, detalle].map((filas, i) => ({ hoja: nombres[i], filas, minimo: ocupadas[i] })));
    huellaEscrita = nueva;
  }

  async function traerPropuestas() {
    const filas = await cliente.leerPropuestas(p.id);
    const { propuestas, faltan } = leerPropuestas(filas);
    if (faltan.length > 0) throw new ErrorPuente('estructura', `En la hoja Propuestas faltan columnas: ${faltan.join(', ')}.`);

    const marcas = [];
    const porMarcar = leerPorMarcar();
    const { tareas } = obtenerDatos();
    const tarjetas = [];
    const previas = new Map(p.tarjetas.filter((t) => t.estado === 'pendiente').map((t) => [`${t.origen.fila}|${t.origen.huella}`, t]));
    p.conError = 0;

    propuestas
      .filter((x) => x.estado === '')
      .forEach((x) => {
        const decidida = porMarcar.findIndex((m) => m.huella === x.huella);
        if (decidida >= 0) {
          marcas.push(...celdasDeMarca(filas[0], x.fila, porMarcar[decidida]));
          porMarcar.splice(decidida, 1);
          return;
        }
        const fallar = (mensaje) => {
          p.conError += 1;
          marcas.push(...celdasDeMarca(filas[0], x.fila, { estado: 'error', resultado: mensaje, cuando: cuando() }));
        };
        const { tarea, avisos, error } = validarPropuesta(x, tareas);
        if (error) {
          fallar(error);
          return;
        }
        const previa = previas.get(`${x.fila}|${x.huella}`); // conserva lo que el usuario ya ajustó a mano
        if (previa) {
          tarjetas.push(previa);
          return;
        }
        const tarjeta = construir(x.accion, tarea, x.cambios, x.motivo);
        if (tarjeta.error) {
          fallar(tarjeta.error);
          return;
        }
        tarjeta.avisos.push(...avisos);
        tarjeta.origen = { fila: x.fila, huella: x.huella };
        tarjetas.push(tarjeta);
      });
    // Las ya resueltas en esta sesión siguen a la vista hasta cerrar la app.
    p.tarjetas = [...p.tarjetas.filter((t) => t.estado !== 'pendiente'), ...tarjetas];
    if (marcas.length > 0) await cliente.marcar(p.id, marcas);
    guardarPorMarcar(porMarcar);
  }

  /** Corre de a una tarea por vez: actualizar y decidir nunca se mezclan. */
  function enFila(tarea) {
    const anterior = enCurso || Promise.resolve();
    const actual = anterior.then(async () => {
      p.ocupado = true;
      avisar();
      try {
        const resultado = await tarea();
        p.error = null;
        return resultado;
      } catch (error) {
        if (error.codigo === 'no-encontrada') {
          p.id = null;
          huellaEscrita = null;
        }
        p.error = error instanceof ErrorPuente ? { codigo: error.codigo, mensaje: error.message } : { codigo: 'otro', mensaje: `Algo falló: ${error.message}` };
        return null;
      } finally {
        p.ocupado = false;
        avisar();
      }
    });
    enCurso = actual;
    return actual;
  }

  const actualizar = ({ crear = false } = {}) =>
    enFila(async () => {
      if (!puedeUsarse()) throw new ErrorPuente('sin-sesion', 'Hace falta la sesión de Google conectada y los datos cargados.');
      ultimoIntento = ahora().getTime();
      await asegurarPlanilla({ crear });
      await escribirResumen();
      await traerPropuestas();
      p.actualizadoEn = ahora();
      return true;
    });

  return {
    obtener: () => ({ ...p, tarjetas: [...p.tarjetas], enlace: p.id ? `https://docs.google.com/spreadsheets/d/${p.id}/edit` : '' }),
    suscribir: (fn) => listeners.push(fn),
    actualizar,

    /** Crea la planilla (o encuentra la que ya había creado otro dispositivo) y la deja activa en este navegador. */
    async activar() {
      const bien = await actualizar({ crear: true });
      if (bien) {
        p.activo = true;
        almacen.guardar('activo', '1');
        avisar();
      }
      return !!bien;
    },

    /** Deja de usarla en este navegador. No borra la planilla ni lo que ya se aplicó. */
    desactivar() {
      p.activo = false;
      p.tarjetas = [];
      p.error = null;
      almacen.guardar('activo', '');
      avisar();
    },

    /** La llama la app cada vez que termina de sincronizar: actualiza sola, como mucho cada 4 minutos. */
    actualizarSiCorresponde() {
      if (!p.activo || p.ocupado || !puedeUsarse()) return Promise.resolve(false);
      if (ahora().getTime() - ultimoIntento < MINIMO_ENTRE_ACTUALIZACIONES_MS) return Promise.resolve(false);
      return actualizar();
    },

    /**
     * El usuario aprobó o rechazó una tarjeta. Antes de aplicar relee esa fila: si otro dispositivo ya la resolvió o Claude la
     * cambió, no aplica nada. Si el cambio se hizo pero la marca no llegó a la planilla, queda anotada para la próxima.
     */
    decidir(idTarjeta, decision) {
      return enFila(async () => {
        const tarjeta = p.tarjetas.find((t) => t.id === idTarjeta && t.estado === 'pendiente');
        if (!tarjeta) return null;
        const filas = await cliente.leerPropuestas(p.id);
        const vigente = leerPropuestas(filas).propuestas.find((x) => x.fila === tarjeta.origen.fila);
        if (!vigente || vigente.huella !== tarjeta.origen.huella || vigente.estado !== '') {
          tarjeta.estado = 'fallida';
          tarjeta.resuelta = 'La fila cambió en la planilla (o ya se resolvió en otro dispositivo): no se aplicó nada.';
          return null;
        }
        if (decision === 'aplicar') {
          let resultado;
          try {
            resultado = await aplicar(tarjeta);
          } catch (error) {
            resultado = { ok: false, mensaje: `Falló al aplicarla: ${error.message}. Revisá la tarea antes de volver a proponerla.` };
          }
          const { ok, mensaje } = resultado;
          tarjeta.estado = ok ? 'aplicada' : 'fallida';
          tarjeta.resuelta = mensaje;
        } else {
          tarjeta.estado = 'rechazada';
          tarjeta.resuelta = null;
        }
        const marca = {
          huella: tarjeta.origen.huella,
          estado: { aplicada: 'aplicada', fallida: 'error', rechazada: 'rechazada' }[tarjeta.estado],
          resultado: tarjeta.resuelta || 'Rechazada en STDL.',
          cuando: cuando(),
        };
        guardarPorMarcar([...leerPorMarcar(), marca]); // primero anotada; si la escritura sale bien, se saca
        await cliente.marcar(p.id, celdasDeMarca(filas[0], tarjeta.origen.fila, marca));
        const lista = leerPorMarcar();
        lista.splice(lista.findIndex((m) => m.huella === marca.huella), 1);
        guardarPorMarcar(lista);
        return tarjeta.estado;
      });
    },
  };
}
