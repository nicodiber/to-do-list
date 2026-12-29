# Changelog

Formato de versión: `vMayor.Menor.Parche` (semver).

## [v0.111.1] - 2026-12-29

### Corregido

- **Copias duplicadas:** reabrir una tarea borra su copia aunque el agendado le haya corrido la hora (antes, pasados 10 segundos, quedaban las dos); cumplirla dos veces o en dos dispositivos sin sincronizar deja una sola copia y un solo cumplimiento.
- **Una tarea cumplida volvía a aparecer pendiente** si otro dispositivo con datos viejos solo le había corrido la hora: un cambio automático ya no le gana a uno del usuario (`sincronizacion.js`).
- **«Cada N meses» hecha a fin de mes** (del 29 al 31) se pasaba al mes siguiente; ahora cae el último día del mes corto.
- **Día fijo hecho antes de su día** volvía a aparecer para ese mismo día; ahora pasa al siguiente.
- Una repetición ya no se adelanta antes del día que le toca por ser urgente o porque se adelantó su tarea previa.
- **«Día obligatorio» con su día lleno** quedaba en otra fecha; ahora las de menos prioridad le hacen lugar.
- La copia conserva el horario preferido, la persona y a quién está delegada.
- **Tareas que no entran en la agenda:** el aviso decía «antes de la fecha límite» aunque no tuvieran límite; ahora explica el motivo (duración, horas disponibles, días hábiles o Calendar lleno) y qué cambiar.

## [v0.111.0] - 2026-11-15

### Agregado

- **Menú lateral compacto que se abre con el mouse** (H01, opción A): arranca mostrando solo íconos; al pasar el mouse (o al llegar con Tab) se despliega **por encima** del contenido, que no se mueve. El botón 📌 lo deja fijo abierto (quien ya lo tenía expandido queda fijado). En el celular (P52-A) el menú se abre con ☰ como panel lateral y se cierra al elegir, tocando el fondo, con ✕ o con Esc.
- **Tema «🌅 Según el sol»** (H11, P54-A): claro entre la salida y la puesta del sol de la ubicación del clima y oscuro el resto; cambia solo a la hora justa. Sin datos, claro de 7 a 20 h.

### Cambiado

- **El mismo modal para confirmar «cumplida» en todos lados** (P53-A): Tabla (al pasar el estado a completada; con Esc vuelve al estado anterior), el detalle de la tarea (Agenda) y la edición. Nuevo `confirmarCumplida(tarea)` en `tras-cumplir.js`; se sacaron los paneles de mejora en línea.

## [v0.110.0] - 2026-11-15

### Agregado

- **Confirmar «cumplida» en un modal** (H25): en Resumen, «✅ Cumplida» abre «✔️ ¿Se cumplió «…»?» (con el campo de mejora si es una tarea que se repite); **Enter confirma y Esc cancela**. Nuevo `confirmarConCampo` en `avisos.js`.
- **La agenda se reorganiza sola después de cumplir una tarea** (H26), para aprovechar el hueco (con 1 s de espera por si cumplís varias seguidas). Nuevo `assets/js/tras-cumplir.js` y `reorganizarAgenda()` en `app.js` (la misma que usa el refresco de Calendar).
- **Tema «💻 Igual que el sistema»** (H27), además de claro y oscuro, en Configuraciones; sigue en vivo el tema del dispositivo. Sin elección guardada sigue siendo oscuro. Nuevo `assets/js/tema.js`, y un script en `index.html` que aplica el tema antes de cargar para que no parpadee.

### Cambiado

- **Por ahora, al cumplir una tarea ya no se pregunta el tiempo real ni se ofrece guardarla en Google Calendar** (H25). Se puede volver a activar en Configuraciones → «✔️ Al cumplir una tarea» (preferencias nuevas `pref_tiempo_real_al_cumplir` y `pref_ofrecer_calendar_al_cumplir`, apagadas; `pref_preguntar_tiempo_real` queda en los datos sin uso). Lo medido con el cronómetro se sigue anotando solo.
- **«🧭 Próximos por categoría» sin repetidas** (P48): cada subcategoría muestra la mejor tarea de su rama que no apareció más arriba; si no le queda ninguna, no se muestra.
- **Buscador**: a igualdad, primero las tareas con fecha sugerida más cercana a hoy, pasada o futura (P45-B).

## [v0.109.0] - 2026-11-12

### Agregado

- **Buscador** (H02, opción B «paleta rápida»): botón «🔎 Buscar» en el menú o **Ctrl+K** (Cmd+K en Mac) desde cualquier lado. Busca tareas por nombre (sin importar mayúsculas ni acentos) y módulos; ↑↓ para moverse, Enter abre la tarea o el módulo, Esc cierra. Al final ofrece «➕ Crear tarea» con lo escrito. Nuevos `assets/js/buscador.js`, `assets/js/paleta-busqueda.js` y `assets/css/buscador.css`.

### Cambiado

- **«🧭 Próximos por categoría» en árbol plegable** (H05, opciones A + C): cada categoría padre muestra la mejor tarea de toda su rama y, al desplegarla, cada subcategoría (de cualquier nivel) con la suya. Los padres arrancan plegados y se recuerda cuáles abriste (en este navegador).
- **Próximos también muestra tareas que ya están en Urgentes, Hoy o Mañana** (H06), marcadas «también en …», y «📋 Resto de tus pendientes» ya no las saca (P39-B).

## [v0.108.1] - 2026-11-11

### Corregido

- **Al importar una copia de seguridad no se reagendaba nada** hasta recargar la página: el agendado inicial ya había corrido al conectar (con los datos anteriores) y el refresco de cada 5 minutos se saltea mientras hay una ventana abierta. Por eso «Update AEP depto» seguía en el 14/11 en la URL de pruebas en vez del 5/12 (H04). Ahora importar completa el día de las repeticiones en día fijo y vuelve a correr el agendado inicial.

## [v0.108.0] - 2026-11-08

### Agregado

- **Indicador de sincronización en dos renglones** (H15, opción B): «☁️ Drive: guardado» por un lado y «📅 Agenda: al día» / «🔄 Agenda: reorganizando 3/6» (con barra de progreso) por otro. Antes «Sincronizado» aparecía y al rato los procesos automáticos (agendado inicial, refresco de Calendar cada 5 minutos, agendado en segundo plano) movían las tareas sin aviso. La agenda figura «reorganizando» hasta que termina, guardado incluido; si la reorganización dura menos de 0,4 s no se muestra, para no parpadear. Nuevo `assets/js/estado-agenda.js`.
- **Descripción de varias líneas con links clicables** (H03, opción A): el campo «Descripción, notas o links» es un cuadro que crece solo con el texto (hasta unas 12 líneas, después scrollea); Enter hace salto de línea y Ctrl+Enter guarda. Debajo aparecen los links del texto como chips que abren en otra pestaña (solo al abrir la tarea, decisión P26-A). Las descripciones existentes no cambian. Nuevos `assets/js/links.js` y `assets/css/descripcion.css`.
- **Cerrar sesión de Google** (H14) en Configuraciones → «Sesión de Google», que también muestra con qué cuenta se renueva la sesión. Sirve para conectarse con otra cuenta; no borra datos y no se puede cerrar con cambios sin subir a Drive.

## [v0.107.3] - 2026-11-08

### Agregado

- **Entorno de pruebas con datos separados** (H16): fuera de la app real (`nicodiber.github.io/to-do-list/`) —la URL de pruebas de `develop` o una copia local— STDL usa otra base local (`super-todo-list-pruebas`), otro archivo de Drive (`super-todo-list-pruebas-datos.json`), otras preferencias y otra caché, y se marca con «🧪 PRUEBAS» (versión, título de la pestaña y una franja arriba). Así nunca lee ni escribe los datos reales: para probar con tus datos se importa una copia de seguridad exportada. En la app real todos los nombres quedan exactamente iguales. Nuevo `assets/js/entorno.js`.
- **Pista de cuenta para renovar la sesión de Google en silencio** (H14, primer paso): al conectarse se recuerda en el navegador el email de la cuenta (vía Drive `about`, sin permisos nuevos) y se le pasa a Google en cada renovación. Con varias cuentas de Google abiertas en el navegador, la renovación silenciosa no sabía cuál usar y terminaba pidiendo «Reconectar». El registro de Configuraciones → «Sesión de Google» lo anota como «👤 Cuenta recordada».

### Cambiado

- **Backlog en formato kanban** (📥 Backlog → ✅ Listo para hacer → 🔨 En curso → 🧪 Para probar → ✔️ Hecho), con las historias de usuario H01-H16. No se perdió ningún ítem (verificado línea por línea).
- La caché del service worker borra solo sus propias versiones viejas, nunca la del otro entorno.

## [v0.107.2] - 2026-11-08

### Corregido

- **La primera vez que una tarea repite en día fijo no respetaba ese día** (H04): solo las copias que nacen al cumplir una tarea guardaban el día que les toca (`tarea_mantenimiento_objetivo`); la tarea original no, y el agendado la ubicaba en cualquier hueco libre. Caso real: «Update AEP depto», el día 1 de cada mes con sábado y domingo como días permitidos, quedaba el sábado 7/11 en vez del domingo 1/11. Ahora `anclarRepeticionesDiaFijo` le calcula ese día (desde hoy o desde su habilitación, inclusive, aplicando los días hábiles) antes de cada agendado y la deja ese día sin hora para que el agendado le busque el hueco. Si se cambia la regla del día fijo (o sus días hábiles) al editar, se recalcula. No pisa una fecha fijada con 📌 ni una fecha límite cargada a mano.

### Agregado

- **Pruebas automáticas sin dependencias** en `pruebas/` (`node --test pruebas/*.test.js`, Node 22+), empezando por las repeticiones en día fijo.

## [v0.107.1] - 2026-10-05

### Corregido

- **Eventos de Semana con el color genérico (gris)** en vez del de su calendario: si la lista de calendarios fallaba un momento (red, token), el fallo se guardaba en la caché y, mientras duraba, STDL leía solo el calendario principal con un gris de relleno —y esos eventos se guardaban así—. Ahora un fallo no se cachea, se usa la última lista de calendarios conocida (con sus colores, recordada en este navegador) y las lecturas hechas con una lista degradada no se guardan, así el próximo dibujo reintenta y recupera los colores reales.

## [v0.107.0] - 2026-10-05

Ajustes visuales, personas por etiqueta y horario preferido por tarea.

### Agregado

- **🕓 Horario preferido por tarea** (`tarea_horario_preferido`: mañana 6–12, tarde 12–18, noche 18–24; campo en el formulario de la tarea): el agendado (`buscarHuecoLibre`, opción `preferido`) busca primero dentro de esa franja y de tus horarios disponibles de cada día; si ese día no hay lugar en la franja, usa el resto del día (no retrasa la tarea a otro día por la preferencia). Cierra el ítem «Horario preferido por tarea o hábito» del backlog.
- **Personas agrupadas por etiqueta**: un grupo por etiqueta (por nombre) y «Sin etiqueta» al final; dentro de cada grupo se mantiene el orden de último contacto (más tiempo sin contacto primero, fallecidas al final).

### Cambiado

- **Resumen → Vencidas** se muestra abierta por defecto cuando tiene al menos una tarea.
- **Resumen → Próximos por categoría** ahora sigue el orden de la jerarquía de categorías (`categoria_prioridad`, el mismo de Categorías); antes salía en el orden en que estaban guardadas las categorías raíz.
- **Título y controles en la misma línea** en Agenda (3/8/15 días), Gantt, Estadísticas, Mejoras y Memento mori, como en Semana.
- **Menú lateral**: la versión va debajo de «STDL» y también se ve con el menú compactado.
- **Gantt y Tabla** muestran todas las tareas y se desplazan hacia abajo con la página, no dentro del recuadro (solo conservan scroll propio hacia el costado). Consecuencia: los encabezados de columnas ya no quedan fijos al desplazarse hacia abajo.

## Versiones anteriores

En [historico/CHANGELOG-anterior.md](historico/CHANGELOG-anterior.md). Al sumar una versión, pasar la más vieja a ese archivo, para que acá queden 10.
