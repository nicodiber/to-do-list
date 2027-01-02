# Plan de STDL

Quedan 5 olas y 28 funcionalidades. Orden confirmado por el usuario el 30/12/2026 (ST02-A); ese día sumó F28, que va antes de abrir STDL a otras personas. Se ajusta al cerrar cada ola. El detalle de cada historia `Hxx` está en [BACKLOG.md](BACKLOG.md).

## Olas

| Ola | Qué vas a poder hacer | Funcionalidades | Fecha estimada | Consumo estimado |
|---|---|---|---|---|
| 1 | Trabajar STDL con Claude sin riesgo de perder datos | F01 a F05 | 10/1 | 45 |
| 2 | Ver la app nueva y a qué sueño apunta cada tarea | F06 a F11 | fines de enero | 110 |
| 3 | Planificar el día y saber qué hacer ahora | F12 a F18 | mediados de marzo | 100 |
| 4 | Compartir STDL con otras personas | F28 y F19 a F24 | principios de mayo | 90 |
| 5 | Usar la propia IA dentro de STDL | F25 a F27 | fines de mayo | 50 |

El consumo está en puntos del límite de 5 h: 100 es una ventana completa. Sale de lo que gastó Infradoc por tamaño: S ≈ 5, M ≈ 15, L ≈ 30. Las fechas son aproximadas, y solo la de la ola 1 es firme.

## Funcionalidades en orden

| Código | Qué permite | Ola | Prioridad | Talle |
|---|---|---|---|---|
| F01 | Que Claude lea las tareas y proponga cambios en una planilla; programada en `puente-claude`, falta probarla | 1 | Debe | S |
| F02 | Que la app guarde sola una copia en Drive en cada versión nueva (H22); programada en `develop` (v0.113.0), falta probarla | 1 | Debe | M |
| F03 | Separar los documentos del proyecto en un repositorio privado (ES14) | 1 | Debe | M |
| F04 | Detectar repeticiones mal configuradas (H24) | 1 | Debería | S |
| F05 | Tener duraciones reales en las tareas, corregidas con la planilla | 1 | Debería | S |
| F06 | Usar un diseño nuevo, elegido entre tres | 2 | Debe | L |
| F07 | Cargar la cadena: propósito, sueño, objetivo, meta e hito | 2 | Debe | L |
| F08 | Ver en cada tarea a qué sueño apunta, y vincular las que ya existen (H12) | 2 | Debe | M |
| F09 | Ver en Resumen la fecha, la hora, la próxima lluvia y cuánto pasó de la semana y del año (H08, H09, H10) | 2 | Podría | M |
| F10 | Ver qué cambió al abrir una versión nueva (H23) | 2 | Debería | S |
| F11 | Cargar tareas más rápido, con la categoría ya elegida | 2 | Debería | M |
| F12 | Ver una sola tarea: la que toca ahora | 3 | Debe | M |
| F13 | Ver solo las 3 tareas del día, y el resto con un toque | 3 | Debe | S |
| F14 | Hacer «Prepare for tomorrow» en STDL: objetivos, agenda y una cosa para mañana | 3 | Debe | L |
| F15 | Comparar lo planificado con lo que pasó, con el motivo | 3 | Debería | M |
| F16 | Guardar tareas en «Para después», con fecha de revisión | 3 | Debería | M |
| F17 | Anotar datos de mantenimiento y calcular la próxima revisión | 3 | Podría | M |
| F18 | Tener un primer paso de 2 minutos en cada tarea | 3 | Podría | S |
| F28 | Medir cómo responde la app y qué usa cada persona, antes de compartirla | 4 | Debe | M |
| F19 | Usar STDL cómodo en el celular | 4 | Debe | L |
| F20 | Descubrir propósito y sueños con preguntas guiadas | 4 | Debe | M |
| F21 | Entrar con otra cuenta sin mezclar datos (H21) | 4 | Debe | M |
| F22 | Pedir acceso y mandar comentarios desde la app | 4 | Debería | S |
| F23 | Entender cada nivel con un glosario | 4 | Debería | S |
| F24 | Ver los textos de privacidad correctos al conectar Google (H20) | 4 | Debe | S |
| F25 | Conectar Claude directo a STDL en la PC | 5 | Debería | L |
| F26 | Armar un plan de acción por meta, con pasos y medidas (H13) | 5 | Debería | M |
| F27 | Cargar una tarea escribiendo una frase; puede que el asistente actual ya lo cubra | 5 | Podría | S |

## Sin ola todavía

- **Agenda:** época de exámenes (H18), estimar con eventos pasados (H19), vincular una tarea a un evento, traslados y descansos, bloques de foco y nivel de energía.
- **Avisos:** notificaciones, y avisos según dónde estés.
- **Vistas:** mover el Gantt con el dedo (H17), colores de temperatura (H07), evolución de una meta, mapa de hábitos y siguiente tarea por área.
- **Calendario:** pasadas de satélites, como opción de la agenda.
- **Fondo:** plan ante una caída de Google o GitHub, documento formal de requisitos, y sacar o cambiar el cronómetro.
