// Copias automáticas de los datos en el Drive del usuario (v0.113.0, F02/H22). Van en la carpeta «STDL copias», con
// la fecha y la versión en el nombre, y quedan las últimas 10. Drive duplica el archivo principal (`files/{id}/copy`):
// acá ese archivo solo se lee, nunca se mueve, se renombra ni se borra.
//
// Todo el registro vive en Drive, en las `appProperties` de cada copia (qué versión la hizo, por qué y qué estado del
// archivo principal guarda). Por eso dos dispositivos ven lo mismo y no hay nada que recordar en este navegador.
import { pedirDrive, crearArchivoJSON } from './google-drive-sync.js';
import { PREFIJO_APP, ES_PRUEBAS } from './entorno.js';
import { fechaLocalISO } from './utilidades.js';

export const NOMBRE_CARPETA_COPIAS = ES_PRUEBAS ? 'STDL copias (pruebas)' : 'STDL copias';
export const MAX_COPIAS = 10;
export const DIAS_ENTRE_COPIAS = 7;
const ESPERA_TRAS_FALLO_MS = 30 * 60 * 1000;
const URL_ARCHIVOS = 'https://www.googleapis.com/drive/v3/files';
const TIPO_CARPETA = 'application/vnd.google-apps.folder';
const CAMPOS_COPIA = 'id,createdTime,appProperties';

let versionRevisada = ''; // versión que ya tiene su copia, comprobado en esta sesión
let ultimaCopia = null; // la copia más nueva que se vio en Drive
let noReintentarHasta = 0;

// ---------------------------------------------------------------------------
// Decisiones (sin red)
// ---------------------------------------------------------------------------

const porFecha = (a, b) => a.createdTime.localeCompare(b.createdTime) || a.id.localeCompare(b.id);
const propiedad = (copia, nombre) => (copia.appProperties || {})[nombre] || '';

function tocaPorTiempo(ultima, principal, ahoraMs) {
  if (ahoraMs - new Date(ultima.createdTime).getTime() < DIAS_ENTRE_COPIAS * 86400000) return false;
  return propiedad(ultima, 'stdl_origen') !== principal.modifiedTime; // sin cambios desde esa copia, otra sería igual
}

/** Por qué hace falta una copia ahora: `'version'`, `'semanal'` o `null`. `copias` va de la más vieja a la más nueva. */
export function motivoDeCopia(copias, principal, version, ahoraMs) {
  if (!copias.some((c) => propiedad(c, 'stdl_version') === version)) return 'version';
  return tocaPorTiempo(copias[copias.length - 1], principal, ahoraMs) ? 'semanal' : null;
}

/**
 * Qué copias van a la papelera: las repetidas de una misma versión (dos dispositivos la abrieron a la vez; queda la
 * más vieja, que es la anterior a cualquier escritura) y las más viejas que excedan `MAX_COPIAS`.
 */
export function copiasSobrantes(copias) {
  const versiones = new Set();
  const repetidas = copias.filter((c) => {
    if (propiedad(c, 'stdl_motivo') !== 'version') return false;
    const version = propiedad(c, 'stdl_version');
    if (versiones.has(version)) return true;
    versiones.add(version);
    return false;
  });
  const unicas = copias.filter((c) => !repetidas.includes(c));
  return [...repetidas, ...unicas.slice(0, Math.max(0, unicas.length - MAX_COPIAS))];
}

// ---------------------------------------------------------------------------
// Drive
// ---------------------------------------------------------------------------

async function pedirJSON(url, metodo, cuerpo) {
  const opciones = metodo ? { method: metodo, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) } : {};
  return (await pedirDrive(url, opciones)).json();
}

async function buscar(q, campos) {
  const params = new URLSearchParams({ q, fields: `files(${campos})`, orderBy: 'createdTime', spaces: 'drive', pageSize: '100' });
  return ((await pedirJSON(`${URL_ARCHIVOS}?${params}`)).files || []).sort(porFecha);
}

const enviarAPapelera = (id) => pedirJSON(`${URL_ARCHIVOS}/${id}?fields=id`, 'PATCH', { trashed: true });

/** Id de la carpeta de copias; si no existe (o el usuario la borró), la crea. */
async function obtenerCarpeta() {
  const consulta = `appProperties has { key='stdl_carpeta' and value='${PREFIJO_APP}' } and mimeType='${TIPO_CARPETA}' and trashed=false`;
  const [existente] = await buscar(consulta, 'id,createdTime');
  if (existente) return existente.id;
  const nueva = await pedirJSON(`${URL_ARCHIVOS}?fields=id,createdTime`, 'POST', {
    name: NOMBRE_CARPETA_COPIAS,
    mimeType: TIPO_CARPETA,
    appProperties: { stdl_carpeta: PREFIJO_APP },
  });
  // Otro dispositivo pudo crearla en el mismo momento: los dos usan la más vieja, y la nuestra, vacía, se descarta.
  const [primera] = await buscar(consulta, 'id,createdTime');
  if (!primera || primera.id === nueva.id) return nueva.id;
  await enviarAPapelera(nueva.id);
  return primera.id;
}

const listarCopias = (carpeta) =>
  buscar(`'${carpeta}' in parents and appProperties has { key='stdl_copia' and value='${PREFIJO_APP}' } and trashed=false`, CAMPOS_COPIA);

function metadatosDeCopia({ carpeta, version, motivo, origen, ahoraMs }) {
  const fecha = new Date(ahoraMs);
  const hora = `${String(fecha.getHours()).padStart(2, '0')}${String(fecha.getMinutes()).padStart(2, '0')}`;
  return {
    name: `${PREFIJO_APP}-copia-${fechaLocalISO(fecha)}-${hora}-${version}${motivo === 'importar' ? '-antes-de-importar' : ''}.json`,
    parents: [carpeta],
    appProperties: { stdl_copia: PREFIJO_APP, stdl_version: version, stdl_motivo: motivo, stdl_origen: origen },
  };
}

/** Relee la carpeta después de copiar, descarta lo que sobra y devuelve la copia más nueva. */
async function ordenarCarpeta(carpeta, nueva) {
  const copias = await listarCopias(carpeta);
  // La búsqueda de Drive puede tardar en mostrar lo recién creado.
  if (nueva && !copias.some((c) => c.id === nueva.id)) copias.push(nueva);
  copias.sort(porFecha);
  for (const copia of copiasSobrantes(copias)) await enviarAPapelera(copia.id);
  return copias[copias.length - 1];
}

/**
 * Copia el archivo principal si hace falta: la primera vez que se abre una versión, o a los 7 días de la última copia
 * si hubo cambios. Hay que llamarla antes de escribir en Drive. Devuelve si hizo una copia. Si falla lanza el error
 * (`ErrorDrive`), y espera media hora antes de volver a intentar, salvo que el problema sea la conexión o la sesión.
 */
export async function copiarSiHaceFalta({ principal, version, ahoraMs }) {
  if (ahoraMs < noReintentarHasta) return false;
  if (versionRevisada === version && !tocaPorTiempo(ultimaCopia, principal, ahoraMs)) return false;
  let nueva = null;
  let aSalvo = false; // ya hay copia (o no hacía falta): lo que sigue es solo ordenar
  try {
    const carpeta = await obtenerCarpeta();
    const copias = await listarCopias(carpeta);
    const motivo = motivoDeCopia(copias, principal, version, ahoraMs);
    if (motivo) {
      nueva = await pedirJSON(
        `${URL_ARCHIVOS}/${principal.id}/copy?fields=${CAMPOS_COPIA}`,
        'POST',
        metadatosDeCopia({ carpeta, version, motivo, origen: principal.modifiedTime, ahoraMs })
      );
    }
    ultimaCopia = nueva || copias[copias.length - 1];
    versionRevisada = version;
    aSalvo = true;
    ultimaCopia = await ordenarCarpeta(carpeta, nueva);
  } catch (error) {
    if (esFaltaDeConexion(error)) throw error;
    if (!aSalvo) {
      noReintentarHasta = ahoraMs + ESPERA_TRAS_FALLO_MS;
      throw error;
    }
    console.warn('No se pudo ordenar la carpeta de copias (se ordena en la próxima):', error);
  }
  return !!nueva;
}

/** Guarda como copia lo que la app tiene en memoria, con los cambios sin subir. Se usa antes de importar. */
export async function copiarAntesDeImportar({ datos, version, ahoraMs }) {
  const carpeta = await obtenerCarpeta();
  const nueva = await crearArchivoJSON(metadatosDeCopia({ carpeta, version, motivo: 'importar', origen: '', ahoraMs }), datos, CAMPOS_COPIA);
  ultimaCopia = nueva;
  await ordenarCarpeta(carpeta, nueva).catch((error) => console.warn('No se pudo ordenar la carpeta de copias:', error));
}

/** ¿Falló por falta de internet o de sesión? No es un problema de la copia: queda pendiente hasta reconectar. */
export function esFaltaDeConexion(error) {
  return ['sin-conexion', 'sin-sesion', 'sesion-vencida'].includes(error && error.codigo);
}
