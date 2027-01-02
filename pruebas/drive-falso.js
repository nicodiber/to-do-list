// Un Google Drive de mentira, en memoria, para las pruebas (no es una prueba: `*.test.js` no lo levanta).
// Entiende solo los pedidos que hace STDL. `falla(pedido)` puede devolver una respuesta de error, o lanzar para simular
// que se cortó internet. `pedidos` guarda el orden de lo que se pidió.

const json = (cuerpo, status = 200) => ({ ok: status < 400, status, json: async () => structuredClone(cuerpo) });

export const DRIVE_LLENO = () => json({ error: { code: 403, errors: [{ domain: 'global', reason: 'storageQuotaExceeded' }] } }, 403);
export const SESION_VENCIDA = () => json({}, 401);
export const ERROR_DE_DRIVE = () => json({}, 500);
export const SIN_INTERNET = () => {
  throw new TypeError('Failed to fetch');
};

export function crearDriveFalso() {
  const archivos = new Map();
  let serie = 0;
  const drive = { archivos, pedidos: [], falla: null, antesDeResponder: null };
  // Cada operación cae un milisegundo después de la anterior, como en un servidor real.
  const ahora = () => new Date(Date.now() + (serie += 1)).toISOString();

  drive.agregar = (datos) => {
    const cuando = ahora();
    const archivo = { id: `id-${String(serie).padStart(4, '0')}`, name: '', parents: ['raiz'], trashed: false, appProperties: {}, createdTime: cuando, modifiedTime: cuando, contenido: null, ...datos };
    archivos.set(archivo.id, archivo);
    return archivo;
  };
  const enPapelera = (a) => a.trashed || a.parents.some((p) => archivos.get(p)?.trashed);
  drive.carpetas = () => [...archivos.values()].filter((a) => a.appProperties.stdl_carpeta && !enPapelera(a));
  drive.copias = () => [...archivos.values()].filter((a) => a.appProperties.stdl_copia && !enPapelera(a)).sort((a, b) => a.createdTime.localeCompare(b.createdTime));

  function buscar(q) {
    return [...archivos.values()].filter((a) =>
      q.split(' and ').reduce((partes, p) => (partes.length && partes.at(-1).includes('{') && !partes.at(-1).includes('}') ? [...partes.slice(0, -1), `${partes.at(-1)} and ${p}`] : [...partes, p]), []).every((parte) => {
        let m;
        if ((m = parte.match(/^name='(.*)'$/))) return a.name === m[1];
        if ((m = parte.match(/^mimeType='(.*)'$/))) return a.mimeType === m[1];
        if ((m = parte.match(/^'(.*)' in parents$/))) return a.parents.includes(m[1]);
        if ((m = parte.match(/^appProperties has \{ key='(.*)' and value='(.*)' \}$/))) return a.appProperties[m[1]] === m[2];
        if (parte === 'trashed=false') return !enPapelera(a);
        throw new Error(`Consulta que el Drive falso no entiende: ${parte}`);
      })
    );
  }

  drive.fetch = async (direccion, opciones = {}) => {
    const url = new URL(direccion);
    const metodo = opciones.method || 'GET';
    const [, subida, id, copiar] = url.pathname.match(/^(\/upload)?\/drive\/v3\/files(?:\/([^/]+))?(\/copy)?$/) || [];
    if (url.pathname === '/drive/v3/about') return json({}, 404);
    const tipo = copiar ? 'copiar' : metodo === 'GET' ? (id ? 'leer' : 'buscar') : metodo === 'POST' ? 'crear' : subida ? 'escribir' : 'cambiar';
    const cuerpo = opciones.body && !(subida && metodo === 'POST') ? JSON.parse(opciones.body) : null;
    const pedido = { tipo, id, cuerpo, q: url.searchParams.get('q') || '' };
    drive.pedidos.push(pedido);
    const error = drive.falla && drive.falla(pedido);
    if (error) return error;
    if (id && !archivos.has(id)) return json({}, 404);

    let respuesta;
    if (tipo === 'buscar') respuesta = { files: buscar(pedido.q).sort((a, b) => a.createdTime.localeCompare(b.createdTime)) };
    else if (tipo === 'leer') respuesta = url.searchParams.get('alt') === 'media' ? archivos.get(id).contenido : archivos.get(id);
    else if (tipo === 'copiar') respuesta = drive.agregar({ contenido: structuredClone(archivos.get(id).contenido), ...cuerpo });
    else if (tipo === 'escribir') respuesta = Object.assign(archivos.get(id), { contenido: cuerpo, modifiedTime: ahora() });
    else if (tipo === 'cambiar') respuesta = Object.assign(archivos.get(id), cuerpo);
    else if (subida) {
      const [metadatos, contenido] = opciones.body.split(/--super_todo_list_boundary(?:--)?/).slice(1, 3).map((p) => JSON.parse(p.slice(p.indexOf('\r\n\r\n'))));
      respuesta = drive.agregar({ ...metadatos, contenido });
    } else respuesta = drive.agregar(cuerpo);
    respuesta = structuredClone(respuesta);
    if (drive.antesDeResponder) await drive.antesDeResponder(pedido);
    return json(respuesta);
  };
  return drive;
}

/** Sesión de Google simulada, con permiso de Drive. */
export const googleFalso = () => ({
  accounts: {
    oauth2: {
      initTokenClient: (o) => ({ requestAccessToken: () => o.callback({ access_token: 'x', expires_in: 3600 }) }),
      hasGrantedAllScopes: (_, permiso) => permiso.endsWith('drive.file'),
    },
  },
});
