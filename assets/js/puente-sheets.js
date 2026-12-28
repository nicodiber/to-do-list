// Planilla puente con Claude: cliente mínimo de Google Sheets. Usa el permiso que STDL ya tiene (drive.file), así que solo
// ve la planilla que ella misma creó. Recibe el token y el `fetch` desde afuera para poder probarlo con un servidor falso.

import { COLUMNAS_PROPUESTAS, COLUMNAS_RESUMEN, COLUMNAS_DETALLE, HOJAS_PUENTE, completarFilas } from './puente-logica.js';

const SHEETS = 'https://sheets.googleapis.com/v4/spreadsheets';
const DRIVE = 'https://www.googleapis.com/drive/v3/files';
const FILAS_INICIALES = 2000;

/** `codigo`: sin-sesion | sesion-vencida | sin-conexion | api-deshabilitada | sin-permiso | no-encontrada | estructura | otro. */
export class ErrorPuente extends Error {
  constructor(codigo, mensaje) {
    super(mensaje);
    this.codigo = codigo;
  }
}

const rango = (hoja, celdas) => encodeURIComponent(celdas ? `'${hoja}'!${celdas}` : `'${hoja}'`); // sin celdas: la hoja entera

export function crearClienteSheets({ obtenerToken, alVencer = () => {}, pedir = (...args) => fetch(...args) }) {
  async function llamar(url, { metodo = 'GET', cuerpo } = {}) {
    const token = obtenerToken();
    if (!token) throw new ErrorPuente('sin-sesion', 'No hay una sesión de Google activa.');
    let respuesta;
    try {
      respuesta = await pedir(url, {
        method: metodo,
        headers: { Authorization: `Bearer ${token}`, ...(cuerpo ? { 'Content-Type': 'application/json' } : {}) },
        ...(cuerpo ? { body: JSON.stringify(cuerpo) } : {}),
      });
    } catch {
      throw new ErrorPuente('sin-conexion', 'No hay conexión con Google.');
    }
    if (respuesta.ok) return respuesta.json();
    let detalle = '';
    try {
      detalle = JSON.stringify(await respuesta.json());
    } catch {
      // Sin cuerpo legible: alcanza con el código.
    }
    if (respuesta.status === 401) {
      alVencer();
      throw new ErrorPuente('sesion-vencida', 'La sesión de Google venció.');
    }
    if (respuesta.status === 403 && /SERVICE_DISABLED|accessNotConfigured/.test(detalle)) {
      throw new ErrorPuente('api-deshabilitada', 'Falta habilitar la API de Google Sheets en el proyecto de Google Cloud de STDL.');
    }
    if (respuesta.status === 403) throw new ErrorPuente('sin-permiso', 'Google no dejó usar la planilla con el permiso actual.');
    if (respuesta.status === 404) throw new ErrorPuente('no-encontrada', 'No se encontró la planilla.');
    if (respuesta.status === 400) throw new ErrorPuente('estructura', 'La planilla no tiene las hojas esperadas (¿se renombró o borró alguna?).');
    throw new ErrorPuente('otro', `Google respondió con un error (${respuesta.status}).`);
  }

  return {
    /** La planilla más antigua con ese nombre que haya creado STDL, o `null`. */
    async buscar(nombre) {
      const params = new URLSearchParams({
        q: `name='${nombre}' and mimeType='application/vnd.google-apps.spreadsheet' and trashed=false`,
        fields: 'files(id)',
        orderBy: 'createdTime',
        spaces: 'drive',
      });
      const { files = [] } = await llamar(`${DRIVE}?${params}`);
      return files.length > 0 ? files[0].id : null;
    },

    /** Crea la planilla con sus cuatro hojas. «Propuestas» va como texto para que Sheets no convierta las fechas. */
    async crear(nombre) {
      const hoja = (sheetId, title, columnas) => ({
        properties: { sheetId, title, gridProperties: { rowCount: FILAS_INICIALES, columnCount: columnas, frozenRowCount: title === HOJAS_PUENTE.guia ? 0 : 1 } },
      });
      const { spreadsheetId } = await llamar(SHEETS, {
        metodo: 'POST',
        cuerpo: {
          properties: { title: nombre },
          sheets: [
            hoja(1, HOJAS_PUENTE.guia, 2),
            hoja(2, HOJAS_PUENTE.resumen, COLUMNAS_RESUMEN.length),
            hoja(3, HOJAS_PUENTE.detalle, COLUMNAS_DETALLE.length),
            hoja(4, HOJAS_PUENTE.propuestas, COLUMNAS_PROPUESTAS.length),
          ],
        },
      });
      await llamar(`${SHEETS}/${spreadsheetId}:batchUpdate`, {
        metodo: 'POST',
        cuerpo: {
          requests: [{ repeatCell: { range: { sheetId: 4 }, cell: { userEnteredFormat: { numberFormat: { type: 'TEXT' } } }, fields: 'userEnteredFormat.numberFormat' } }],
        },
      });
      await llamar(`${SHEETS}/${spreadsheetId}/values/${rango(HOJAS_PUENTE.propuestas, 'A1')}?valueInputOption=RAW`, {
        metodo: 'PUT',
        cuerpo: { values: [COLUMNAS_PROPUESTAS] },
      });
      return spreadsheetId;
    },

    /**
     * Escribe varias hojas en un solo pedido. `hojas` = `[{ hoja, filas, minimo }]`; `minimo` son las filas que ocupaba la
     * escritura anterior: las que sobran se pisan con vacíos, así Claude nunca lee la hoja a medio borrar. Va como RAW: un
     * nombre de tarea que empiece con «=» queda como texto y no como fórmula.
     */
    async escribir(id, hojas) {
      await llamar(`${SHEETS}/${id}/values:batchUpdate`, {
        metodo: 'POST',
        cuerpo: { valueInputOption: 'RAW', data: hojas.map(({ hoja, filas, minimo = 0 }) => ({ range: `'${hoja}'!A1`, values: completarFilas(filas, minimo) })) },
      });
    },

    /** Cuántas filas con datos tiene hoy la primera columna de cada hoja (otro dispositivo pudo haber escrito más). */
    async contarFilas(id, hojas) {
      const consulta = hojas.map((h) => `ranges=${rango(h, 'A:B')}`).join('&');
      const { valueRanges = [] } = await llamar(`${SHEETS}/${id}/values:batchGet?${consulta}`);
      return valueRanges.map((v) => (v.values || []).length);
    },

    async leerPropuestas(id) {
      const { values = [] } = await llamar(`${SHEETS}/${id}/values/${rango(HOJAS_PUENTE.propuestas)}`);
      return values;
    },

    /** Escribe celdas sueltas de «Propuestas»: `celdas` = `[{ celda: 'L5', valor }]`. */
    async marcar(id, celdas) {
      await llamar(`${SHEETS}/${id}/values:batchUpdate`, {
        metodo: 'POST',
        cuerpo: { valueInputOption: 'RAW', data: celdas.map(({ celda, valor }) => ({ range: `'${HOJAS_PUENTE.propuestas}'!${celda}`, values: [[valor]] })) },
      });
    },
  };
}
