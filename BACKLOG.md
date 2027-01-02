# Backlog

Tablero kanban en un solo archivo: cada sección `##` es una columna y las historias avanzan en este orden: 📥 Backlog → ✅ Listo para hacer → 🔨 En curso → 🧪 Para probar → ✔️ Hecho. Las historias nuevas usan el formato «Como [tipo de usuario] quiero [hacer algo] para [beneficio]» con código Hxx.

Acá va solo lo pendiente. Al terminar una historia, pasarla con `[x]` a [historico/BACKLOG-hecho.md](historico/BACKLOG-hecho.md) y anotarla en [CHANGELOG.md](CHANGELOG.md).

## 📥 Backlog

### Previos a v1.0.0
- [ ] **Reconexión con Google sin necesidad de un clic (investigar en una versión futura, después de la v1.0)**: hoy, al abrir la app sin sesión de Google, el navegador bloquea el popup silencioso de Google Identity Services (no hay ningún gesto del usuario todavía) y el primer clic o tecla en cualquier parte reconecta y sincroniza solo; es un solo clic por apertura (y otro cada ~1 hora si la pestaña sigue abierta y vence el token). El usuario decidió dejarlo así por ahora. Alternativas a investigar: (1) **flujo OAuth por redirección de página completa con `prompt=none`**: sin popup ni clic, porque las redirecciones no las bloquea el navegador; costo: una navegación extra a Google en cada apertura, registrar un URI de redireccionamiento en Google Cloud Console, manejar el token que vuelve en la URL con un parámetro `state` contra CSRF y volver a la misma vista, y verificar que Google siga permitiendo ese flujo para este tipo de credencial (no se puede probar en el entorno de desarrollo, solo en el navegador real); (2) **servidor intermedio liviano** (por ejemplo el Google Apps Script de la idea de analítica) que guarde un permiso de larga duración (refresh token) y entregue tokens de acceso: más robusto pero contradice el principio de app 100% cliente y sumaría otra dependencia de Google, así que solo tendría sentido si ese servidor ya se construye por otra razón *En observación (v0.105.0): con la renovación silenciosa y el botón «Reconectar» el usuario no volvió a ver el modal de sesión; se retoma solo si aparecen molestias.*
  - *v0.107.4: retomado como parte de H14 (en Brave la renovación silenciosa falla siempre con popup_closed).*
  - *v0.111.0: H14 resuelta (sin pedidos de reconexión); vuelve al Backlog como mejora futura.*

- [ ] Se le puede conectar a un LLM para tener una asistente con la cual poder conversar por texto y/o voz: con rol y contexto ya sea tanto para solicitarle cargar un registro nuevo en STDL, conversar para editar algo ya registrado en STDL (ejemplo replanificar) o poder conversar para ayudar a descrubrir las metas de una persona y así poder con STDL lograr crear una hoja de ruta y crear las tareas necesarias para que con STDL el usurio pueda lograr sus memtas? 
- [ ] **Conectar una tarea a un evento de Google Calendar** (idea del usuario): poder elegir un evento existente de Calendar como "tarea próxima" de una tarea de STDL — usando la fecha y hora de inicio del evento como la fecha límite de la tarea. Se apoya en la lectura de eventos ya existente (`assets/js/google-calendar.js`) y en un selector de eventos parecido al que tenía el asistente de examen retirado en la v0.63.0 ("Elegir de Calendar"). A definir: qué pasa si el evento se mueve o se borra en Calendar después (STDL no se entera hasta la próxima lectura), y si el vínculo es solo informativo o también actualiza la fecha límite automáticamente cuando cambia.
- [ ] **Casos sueltos de "hay un hueco libre que podría aprovecharse y no se aprovecha"** (reportado junto con el ítem de la cascada, ya resuelto en la v0.84.0): puede haber sido la misma causa de fondo (datos ya inconsistentes de antes del fix) o simplemente que no pasó por un refresco reciente de Calendar. Sin un caso puntual (nombre de la tarea, fecha/hora, qué había libre) no se puede confirmar si sigue pasando después de la v0.84.0 — retomar si se vuelve a detectar.
- [ ] **H17** Como usuario quiero el arrastre táctil refinado del Gantt en el celular para poder mover las barras con toques de forma cómoda. *Sale de «Gantt: fondos de fin de semana / días no hábiles, zoom», dividido en la v0.107.4: lo hecho quedó en ✔️ Hecho.*
- [ ] Asistente de planificación de fin de día (idea lejana): al terminar un día, tomar todas las tareas a cumplir el día siguiente + los horarios libres del calendario conectado + la duración estimada de cada una, y sugerir un horario y orden concreto para hacerlas. `tarea_fecha_sugerida` (se mantiene tal cual, sin cambios de fondo, solo el rename) sería el lugar natural donde guardar esa sugerencia una vez calculada
- [ ] **Refinar la semántica de "incumplido" del mapa de hábitos** (definida como v1): hoy los días no hábiles se marcan "no aplica" en lugar de quitar la columna del hábito, un hábito no diario solo marca el día del vencimiento, y el mapa por categoría no distingue tipos de tarea. Ajustar con uso real.
- [ ] **H18** Como usuario quiero administrar la época de exámenes (vista de carga por día, minutos libres leídos de Calendar y reparto del tiempo entre exámenes) para que varios exámenes en el mismo período no compitan sin control por mi tiempo diario. *Sale de «Hábitos temporales y época de exámenes (idea del usuario)», dividido en la v0.107.4: lo hecho quedó en ✔️ Hecho.*
- [ ] Evolución de una Meta en el tiempo: hoy el progreso se calcula al vuelo (tareas completadas/asociadas) sin ningún historial. Idea a futuro, sin definir todavía: medir por tiempo transcurrido (desde que se inició la meta — un momento distinto de `creada_en` — hasta `fecha_objetivo`) o por evolución de tareas completadas vs. faltantes a lo largo del tiempo. Falta decidir el enfoque.
- [ ] Ayudar al usuario a hacer medibles sus metas.
- [ ] **H19** Como usuario quiero que STDL use los eventos pasados de Google Calendar para estimar tiempos y recursos de tareas similares futuras, para planificar con más precisión. *Sale de «Lectura de eventos pasados de Google Calendar para estimar», dividido en la v0.107.4: lo hecho quedó en ✔️ Hecho.*
- [ ] **Investigar por qué a un usuario de prueba le pide reconectar con Drive mucho más seguido que al usuario principal** (idea del usuario, antes de la v1.0.0): revisar diferencias de entorno (navegador, si cierra la pestaña seguido, extensiones que bloqueen cookies/almacenamiento, modo incógnito) que puedan acortar la sesión de Google de ese usuario en particular. *Avance en la v0.100.0: Configuraciones → «Sesión de Google» guarda un registro de fallos para diagnosticarlo; falta revisarlo con ese usuario.* *En observación (v0.105.0): el registro de Configuraciones → «Sesión de Google» permite diagnosticarlo si vuelve a pasar.*

#### NOTIFICACIONES

- [ ] Notificaciones locales: se eliminó la función completa (botón, `assets/js/notificaciones.js`, el campo de control en Tarea) en la ronda de rediseño del modelo de datos, por decisión del usuario. Retomar más adelante, con una versión funcional del proyecto, para reevaluar si hace falta y cómo conviene implementarla (sin repetir el problema de spam de avisos que tenía el campo eliminado)
- [ ] **¿Se pueden emitir notificaciones?** (pregunta del usuario): las notificaciones locales del navegador se sacaron en la ronda de rediseño del modelo de datos (ver el ítem "Notificaciones locales" más arriba en este archivo) y quedaron pendientes de retomar con una versión funcional del proyecto. Con datos reales ya cargados, puede ser un buen momento para reevaluarlas — evaluar junto con el ítem de sonidos al completar (más abajo) y con qué eventos ameritan avisar (tarea por vencer, tarea urgente sin programar, etc.).

#### INTELIGENCIA ARTIFICIAL

- [ ] **Mejorar la experiencia de usar la capa de IA conectable** (idea del usuario): el flujo actual de copiar el prompt, pegarlo en un asistente externo y volver a pegar la respuesta "no es cómodo". Repasar los puntos de fricción concretos con el usuario antes de rediseñar (se relaciona con el ítem ya existente sobre que Metas/IA no era intuitiva, resuelto parcialmente en v0.68.0).

#### MOBILE

- [ ] **Rediseño para mobile antes de la v1.0.0** (idea del usuario): una vez cerrada la etapa de agregar funciones nuevas y con todo andando bien, revisar el diseño responsive de toda la app pensando en el uso desde el celular.

#### USUARIOS

- [ ] **Seguimiento de uso (analítica) con Google Apps Script** (idea del usuario): saber quiénes usan la web, cuándo (timestamp), desde qué dispositivo (PC o móvil) y qué hacen dentro de la app (en qué botones hacen clic), usando un Google Apps Script (GAS) publicado como aplicación web que reciba los eventos y los guarde, por ejemplo, en una Google Sheet del desarrollador. Para saber **quién** es (el usuario no carga un nombre), se podría asociar el email de la cuenta de Google con la que sincroniza (dato que ya se obtiene al conectar con Google). Cosas a definir antes de hacerlo: (a) **privacidad y consentimiento**: se estaría registrando el email y la actividad de otras personas, así que hace falta avisarlo y pedir aceptación (por ejemplo en la política de privacidad y en un aviso al primer uso, con la opción de no participar) y no registrar nunca el contenido de las tareas, solo eventos de uso; (b) el endpoint de GAS queda en el código público del repositorio, por lo que debe aceptar solo datos con formato válido y no exponer lo guardado; (c) es un pequeño backend y una dependencia más de Google, lo que se cruza con el ítem de plan B ante caídas de Google y con el principio de app 100% cliente (decidir si se acepta como excepción opcional); (d) qué eventos registrar (clics en botones y vistas visitadas, sin datos personales del contenido); (e) tener en cuenta que quien bloquee rastreadores no aparecerá. Relacionado con los ítems de política de privacidad y de pedir acceso/feedback por email
- [ ] **H20** Como usuario quiero cambiar las URL de privacidad y condiciones en la pantalla de consentimiento de Google Cloud por las páginas reales (`privacidad.html`, `terminos.html`), para que la app muestre los textos correctos (tarea manual del usuario). *Sale de «Política de privacidad y condiciones del servicio», dividido en la v0.107.4: lo hecho quedó en ✔️ Hecho.*
- [ ] **Acceso de usuarios nuevos y feedback por email** (idea del usuario): mientras la app OAuth de Google siga en modo "Testing", cada usuario nuevo tiene que ser autorizado a mano por el desarrollador en Google Cloud Console (lista de usuarios de prueba / white-list). Propuesta: (a) que un usuario sin acceso vea, en la pantalla inicial o al fallar la autorización, un botón "Pedir acceso" que abra un `mailto:` al desarrollador con el asunto y el cuerpo prearmados para que indique su email de Google, y así el desarrollador lo agrega a la white-list; (b) un apartado "Enviar feedback al desarrollador" (también con `mailto:`, sin backend), por ejemplo dentro de la futura vista Configuraciones (Ronda 5 de `REDISENO.md`). Evaluar también, según cuántos usuarios se esperen, publicar la app OAuth "En producción" para no depender de la white-list (queda el aviso "app no verificada"). Al definir la dirección de destino, tener en cuenta que quedaría visible en el código público del repositorio

#### DOCUMENTACION

- [ ] **`SRS.md` (Software Requirements Specification)** (idea del usuario): un documento formal que defina el proyecto y unifique en un solo lugar toda la información (alcance, requisitos funcionales y no funcionales, modelo de datos, casos de uso, restricciones y decisiones), para poder compartirlo. No es urgente: se hace casi al final, cuando lo definido esté estable, tomando como fuentes `SPEC.md`, `REDISENO.md`, `CASOS_DE_USO.md`, `DICCIONARIO_DE_DATOS.md`, `PROCESOS_AUTOMATICOS.md` y `REGLAS_DE_PRIORIDAD.md`.
- [ ] **Limpieza de datos personales antes de dejar el repositorio público (hacer al final)**: cuando el proyecto se considere casi terminado, repasar **todos los archivos** (código, `.md`, ejemplos en `datos/`, textos de la UI, comentarios, `CHANGELOG.md`, historial de ejemplos y notas como `NOTAS_ORIGINALES.md` y `CASOS_DE_USO.md`) y reemplazar los datos personales o sensibles del usuario (nombres propios, lugares, materias, contactos, emails, IDs, situaciones personales que sirvieron de ejemplo, etc.) por datos genéricos, para que al quedar el repositorio público en GitHub nadie pueda leer información sensible. Incluir la revisión del historial de Git (los datos ya commiteados siguen visibles en commits viejos: evaluar si alcanza con limpiar los archivos actuales o si conviene reescribir el historial / publicar un repositorio nuevo sin él). Revisar también si el `CLIENT_ID` de Google, el email de contacto y las URLs deben quedar o parametrizarse. **No hacerlo ahora a propósito**: los ejemplos y el contexto reales le sirven a Claude para entender el uso real del sistema y proponer mejor

#### INVESTIGAR ALTERNATIVAS Y COMPETENCIA PARA INCORPORAR FUNCIONALIDADES

- [ ] **Carga con lenguaje natural** (idea de Motion): escribir «Llamar al médico mañana 10hs 30 min» y que complete fecha, hora y duración, mostrando lo entendido para confirmar.
- [ ] **Tiempo de traslado y descansos entre tareas** (idea de Reclaim.ai): margen configurable entre tareas/eventos y, con ubicación, tiempo de viaje.
- [ ] **Bloques de foco** (idea de Reclaim.ai): marcar algunos bloques horarios como «foco» para tareas largas o difíciles.
- [ ] **Nivel de energía** por tarea y por franja del día (idea de Morgen).

#### PLAN B

- [ ] **Plan B ante la caída de GitHub o de Google** (idea del usuario, una de las instancias finales del proyecto): hoy la app depende de GitHub Pages (para servirla) y de Google (Drive para los datos, Identity Services para el login). El usuario quiere seguir usándola como de costumbre, pero tener alternativas para no perder su información ni dejar de operar si alguno de los dos servicios se cae o cambia sus condiciones. Puntos a evaluar: (1) **datos**: copias de respaldo automáticas y periódicas fuera de Drive (por ejemplo recordatorio o descarga programada del JSON de "Exportar", o una copia en otro destino a elección del usuario) y confirmar que la copia local de solo lectura (`cache` de IndexedDB) permite exportar incluso sin conexión ni sesión de Google; (2) **hosting**: poder servir la app desde otro lado (otro proveedor estático como Cloudflare Pages o Netlify, o abrirla desde un archivo/servidor local) sin cambios de código, y dejar documentado cómo hacerlo, incluyendo que el `CLIENT_ID` de Google está atado al origen `https://nicodiber.github.io` en Google Cloud Console; (3) **destino alternativo de datos** si Drive no está disponible (por ejemplo un archivo local elegido por el usuario o WebDAV), sabiendo que en v0.51.0 se eliminó el modo carpeta local a propósito, así que habría que decidir si vuelve como respaldo y no como destino principal; (4) **instalación como PWA** ya permite abrir la app sin conexión con la última copia local. Definir el mínimo aceptable (por ejemplo: "nunca perder datos y poder exportarlos") antes de construir algo. *Parcial en la v0.105.0: recordatorio de copia de seguridad y `PLAN_B.md` (hosting alternativo y CLIENT_ID); falta un destino de datos alternativo a Drive.*

### A partir de v1.0.0

- 

## ✅ Listo para hacer

- [ ] **H23** Como usuario quiero ver un aviso corto de «qué cambió» al abrir una versión nueva, para saber qué probar. *Propuesta M6, aceptada (P40-D).*
- [ ] **H24** Como usuario quiero una revisión de mis tareas que se repiten con su próximo día, para detectar repeticiones mal configuradas. *Propuesta M7, aceptada (P40-D).*
- [ ] **H21** Como usuario quiero que al conectarme con otra cuenta de Google se carguen solo los datos de esa cuenta, para no mezclar cuentas. *Decisión P32-C (v0.108.1): hoy los datos de este navegador se copiarían al Drive de la cuenta nueva.*
- [ ] **H07** Como usuario quiero que en Semana los colores de temperatura se adapten al rango del período mostrado, para distinguir el momento más caluroso aunque la semana tenga temperaturas parecidas.
- [ ] **H08** Como usuario quiero ver arriba en Resumen la fecha, la hora y el tiempo actual, para ubicarme al abrir la app.
- [ ] **H09** Como usuario quiero ver en Resumen cuándo es la próxima lluvia, para planificar.
- [ ] **H10** Como usuario quiero ver en Resumen el porcentaje transcurrido de la semana (se reinicia cada lunes 00:00) y del año, para dimensionar el tiempo.
- [ ] **H12** Como usuario quiero vincular mis tareas a mis metas, para medir su avance (hoy hay 4 metas y ninguna tarea vinculada).
- [ ] **H13** Como usuario quiero un plan de acción por meta (y por tarea cuando sirva) con pasos, fechas, recursos y métricas, armado con ayuda de la IA, para saber qué hacer y medir el avance.


## 🔨 En curso



## 🧪 Para probar


### Previos a v1.0.0

- [ ] **H22** Como usuario quiero que la app guarde sola una copia de mis datos en Drive cada vez que cambia de versión, para tener un respaldo antes de cada actualización. *Propuesta M5, aceptada (P40-D).* *Programada en la v0.113.0 (F02): falta que el usuario la pruebe.*
- [ ] **Confirmar el asistente de IA (etapa 1, v0.106.0)**: implementado (chat por texto/voz con la clave del propio usuario, propuestas confirmadas una por una con cambios resaltados y ajuste manual). Hasta que el usuario lo pruebe con su clave real y confirme que funciona bien, **no se limpian** «Carga con lenguaje natural», «Mejorar la experiencia de IA» ni «Hacer medibles las metas» (esta última podría ser la etapa 2: ayudar a definir metas medibles y armar la hoja de ruta con tareas).

## ✔️ Hecho

En [historico/BACKLOG-hecho.md](historico/BACKLOG-hecho.md). No leerlo salvo que se pida.
