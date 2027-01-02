import { obtenerTokenAcceso, invalidarToken } from './google-auth.js';
import { PREFIJO_APP } from './entorno.js';

const NOMBRE_ARCHIVO = `${PREFIJO_APP}-datos.json`; // v0.107.3: en pruebas, otro archivo (ver entorno.js)

let idArchivoCacheado = null;

/**
 * Error de comunicación con Drive con un `codigo` que el resto de la app usa
 * para decidir qué mostrar: `sin-sesion` (no hay token), `sesion-vencida`
 * (Google respondió 401), `sin-conexion` (no hubo red), `no-encontrado`
 * (404), `drive-lleno` (no queda espacio) u `otro`.
 */
export class ErrorDrive extends Error {
  constructor(codigo, mensaje) {
    super(mensaje);
    this.codigo = codigo;
  }
}

/** Un pedido a la API de Drive con la sesión actual. Si falla lanza `ErrorDrive`. */
export async function pedirDrive(url, opciones = {}) {
  const accessToken = obtenerTokenAcceso();
  if (!accessToken) throw new ErrorDrive('sin-sesion', 'No hay una sesión de Google activa.');

  let respuesta;
  try {
    respuesta = await fetch(url, {
      ...opciones,
      headers: { ...opciones.headers, Authorization: `Bearer ${accessToken}` },
    });
  } catch {
    throw new ErrorDrive('sin-conexion', 'No hay conexión con Google Drive.');
  }

  if (!respuesta.ok) {
    if (respuesta.status === 401) {
      invalidarToken('Drive respondió 401');
      throw new ErrorDrive('sesion-vencida', 'La sesión de Google venció.');
    }
    if (respuesta.status === 404) throw new ErrorDrive('no-encontrado', 'No se encontró el archivo en Drive.');
    if (respuesta.status === 403 && (await motivoDelRechazo(respuesta)) === 'storageQuotaExceeded') {
      throw new ErrorDrive('drive-lleno', 'Tu Google Drive no tiene espacio libre.');
    }
    throw new ErrorDrive('otro', 'No se pudo comunicar con Google Drive.');
  }
  return respuesta;
}

async function motivoDelRechazo(respuesta) {
  try {
    return (await respuesta.json()).error.errors[0].reason;
  } catch {
    return '';
  }
}

/** Crea un archivo JSON en Drive con esos metadatos y devuelve los `campos` pedidos. */
export async function crearArchivoJSON(metadatos, datos, campos) {
  const limite = 'super_todo_list_boundary';
  const cuerpo =
    `--${limite}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ ...metadatos, mimeType: 'application/json' })}\r\n` +
    `--${limite}\r\nContent-Type: application/json\r\n\r\n${JSON.stringify(datos, null, 2)}\r\n--${limite}--`;
  const respuesta = await pedirDrive(`https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=${campos}`, {
    method: 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${limite}` },
    body: cuerpo,
  });
  return respuesta.json();
}

/**
 * Busca (o reusa de la sesión) el archivo de datos que la app ya haya creado
 * en Drive (scope drive.file: la app solo ve lo que ella misma creó, desde
 * cualquier dispositivo). Devuelve `{ id, modifiedTime, createdTime,
 * duplicados }` o `null` si todavía no existe. Si hay más de uno con el mismo
 * nombre (dos dispositivos lo crearon a la vez la primera vez), usa el más
 * antiguo y lo informa en `duplicados` para poder avisar. Las copias automáticas
 * (`copias-drive.js`) nunca cuentan, aunque alguien les ponga este nombre.
 */
export async function buscarArchivoRemoto() {
  const campos = 'id,modifiedTime,createdTime';

  if (idArchivoCacheado) {
    try {
      const respuesta = await pedirDrive(`https://www.googleapis.com/drive/v3/files/${idArchivoCacheado}?fields=${campos}`);
      return { ...(await respuesta.json()), duplicados: 0 };
    } catch (error) {
      if (error.codigo !== 'no-encontrado') throw error;
      idArchivoCacheado = null;
    }
  }

  const params = new URLSearchParams({
    q: `name='${NOMBRE_ARCHIVO}' and trashed=false`,
    fields: `files(${campos},appProperties)`,
    orderBy: 'createdTime',
    spaces: 'drive',
  });
  const respuesta = await pedirDrive(`https://www.googleapis.com/drive/v3/files?${params}`);
  const datos = await respuesta.json();
  const archivos = (datos.files || []).filter((a) => !(a.appProperties && a.appProperties.stdl_copia));
  if (archivos.length === 0) return null;
  idArchivoCacheado = archivos[0].id;
  return { ...archivos[0], duplicados: archivos.length - 1 };
}

export async function leerArchivoRemoto(id) {
  const respuesta = await pedirDrive(`https://www.googleapis.com/drive/v3/files/${id}?alt=media`);
  return respuesta.json();
}

/**
 * Crea (primera vez) o actualiza el archivo de datos en Drive. Devuelve
 * `{ id, modifiedTime, desfaseRelojMs }`: el `modifiedTime` que Drive asignó a
 * esta escritura (para saber luego si el archivo remoto sigue siendo "el que
 * yo escribí") y cuánto se adelanta (+) o atrasa (−) el reloj de este
 * dispositivo respecto del de Drive, medido contra esa hora del servidor.
 */
export async function guardarArchivoRemoto(datos) {
  let resultado;

  if (idArchivoCacheado) {
    const respuesta = await pedirDrive(
      `https://www.googleapis.com/upload/drive/v3/files/${idArchivoCacheado}?uploadType=media&fields=id,modifiedTime`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(datos, null, 2),
      }
    );
    resultado = await respuesta.json();
  } else {
    resultado = await crearArchivoJSON({ name: NOMBRE_ARCHIVO }, datos, 'id,modifiedTime');
    idArchivoCacheado = resultado.id;
  }

  return { ...resultado, desfaseRelojMs: Date.now() - new Date(resultado.modifiedTime).getTime() };
}
