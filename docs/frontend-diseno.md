# AGoals: decisiones de diseño del frontend (rebanadas 8 y 9)

> Fijadas el 7/11/2026; actualizadas el 24/12/2026 (hecho hasta 5c, 8.3c y los Pulidos 2 y 3; eventos recurrentes completos; login completo (backend L1a `6a2ec6e`, L1b `56fb197`, L2 `57c33da`; frontend F1 `2147306`); fase 0 del despliegue cerrada: P0, D1 `a7cb6d5`, D2 `eeb1053`, D3 `dd81ce5` (en `agoals.vercel.app`) y D4 `617a541` (`docs/despliegue.md`); fase 1: M1a `43e1c9b` (navegación móvil y 44 px), M2 `7c2ec58` (PWA) y M1b `ad67653` (pulido móvil); lista de Felipe: T1 `dd01c52` (tareas puntuales), I1 (idea como hoja: `d832e38`, `7d88725`), C1 `b8d7a8c` (deslizar en el calendario), V1 `7d5c07f` (pulido de lectura), S1a `4de927a` (tareas sin conexión), S1b `2092329` (ideas nuevas sin conexión), S2 `0aafa5e` (ver la última copia), S3a `e222745` (proyectos y objetivos sin conexión), S3b `c863085` (tarea nueva ya ligada), I2a `1140c1d` («Nueva tarea» en el detalle) y A1 `fb8f3f7` (respuesta táctil y animaciones); arreglo del selector de objetivo `0a5761d`; ver el orden de rebanadas). Complementa a `agoals-brief.md`; si se contradicen, avisar.

## Stack
- Vite + React + **TypeScript (strict)**.
- TanStack Query (datos del servidor; polling de `/recordatorios/vencidos` con `refetchInterval`, hecho en 8.5a).
- React Router.
- Tailwind + shadcn/ui (componentes copiados al repo, no librería opaca).
- date-fns (todo el manejo de fechas en `src/lib/fechas.ts`, con tests).
- react-hook-form.
- `@radix-ui/react-dialog` y `@radix-ui/react-dropdown-menu` (vía shadcn): por el foco, el teclado y los roles ARIA de diálogos y menús.
- Vitest + Testing Library.
- Fuentes autoalojadas con paquetes `@fontsource` (Fraunces e Inter).
- **Lista cerrada de dependencias:** cualquier otra requiere aprobación de Felipe.
- Descartados: Next.js, Redux/Zustand, MUI/Ant, axios, generar tipos desde OpenAPI (exigiría springdoc en el backend).

## Conexión con el backend
- Proxy de desarrollo de Vite: `server.proxy['/api'] -> http://localhost:8080`. El frontend usa rutas relativas. No hay CORS ni cambios en Spring.
- En producción (D3 `dd81ce5`, en `https://agoals.vercel.app`): `frontend/vercel.json` reenvía `/api/(.*)` al backend con `routes` (cabecera secreta de origen, sin caché) y `rewrites` manda el resto a `/index.html` excluyendo `/api`. Mismo dominio, sin CORS; las dos variables, solo en Production. Detalle en `CLAUDE.md` («D3»).
- Query params siempre con `URLSearchParams` (el `+` del desfase horario).
- Fechas con desfase: helper propio (`2026-11-10T15:00:00-03:00`), nunca `toISOString()` (da UTC). `hoy()`, `ahora()` y `rangoDelDia()` (00:00 a 00:00 del día siguiente) en `lib/fechas.ts`.

## Estructura de `frontend/`
```
frontend/
├── vite.config.ts
└── src/
    ├── app/          router, layout, providers
    ├── api/          client.ts + un archivo por dominio
    ├── components/   componentes compartidos (PrioridadChip, Tarjeta…) y ui/ (shadcn)
    ├── features/     agenda (incluye los recordatorios), cofre, recomendacion, jerarquia (compartido por proyectos y objetivos), proyectos, objetivos, ideas, calendario, eventos (diálogos de evento)
    ├── lib/          fechas.ts, texto.ts, utils
    └── types/        DTOs en TypeScript
```
Capas: componentes -> hooks de `features/` -> `api/`. Solo `api/` llama a `fetch`.

## Idioma
- Interfaz en español.
- Código: inglés para lo técnico/genérico (`Button`, `ApiClient`, `useDebounce`, `formatDate`); español para el dominio y lo que viene de la API (`Tarea`, `useTareasDelDia`, `marcarHecha`, `fechaHoraInicio`). Sin `ñ` en identificadores.

## Subtareas (8.2d `ceab9d9`; vincular 8.2g `c6afad8`; madre 8.2f `f195a8b`)
- **Agregar:** ítem "Agregar subtarea" en el menú de cada tarea abierta (Hoy y Cofre) y botón en el diálogo de edición. Abre «Agregar subtarea a «X»» con "Crear una nueva" (foco inicial; `padreId` fijado; aviso `mensajeSubtareaAgregada`; sin fecha va al Cofre y el aviso lo dice) y "Vincular una existente". Desde el diálogo de edición el de elección se abre encima; la edición solo se reemplaza al elegir "Crear una nueva" (se pierden los cambios sin guardar).
- **Vincular:** `BuscadorTareas` (sin tildes ni mayúsculas, máx. 50 filas), una por vez. Candidatas (`candidatasSubtarea`): abiertas salvo la madre, sus ancestros y sus subtareas directas («Ahora es subtarea de «Z»; se moverá»). PUT completo con el `padreId` nuevo (`requestConPadre`); con la lista cargando o fallida, «Vincular» se deshabilita.
- **Cambiar la madre:** campo "Madre" solo en edición (`CampoMadre` + `SelectorMadre`). Candidatas (`candidatasMadre`): abiertas más la actual, sin la propia ni sus descendientes. Sin tocar el campo se reenvía el `padreId` original (`undefined` = sin tocar, `null` = sin madre).

## Borrar con subtareas (5d `dc6c3c1`; 8.2e `be0913b`)
- **Backend:** `DELETE /api/tareas/{id}?subtareas=borrar|conservar` (204). Sin el parámetro y con subtareas: 409 con el título; valor inválido: 400. Todo en una transacción. `borrar` elimina la tarea y sus descendientes (recordatorios por cascada de la base); `conservar` reasigna y persiste (flush) las subtareas directas al padre de la tarea ANTES de borrar, porque `padre_id` tiene `ON DELETE CASCADE` (lo cubre un test contra Postgres real).
- **Frontend (`ConfirmarBorradoDialog`):** con subtareas dice "«X» tiene N subtareas" (todos los niveles, de `['tareas','todas']`, `descendientesDe` a prueba de ciclos) y ofrece "Conservar" (por defecto) o "Borrar también las subtareas" (destructiva). Mientras consulta confirmar está deshabilitado; si la lista falla cae al diálogo simple; un 409 refresca la lista. Invalida `['agenda']`, `['tareas']` y `['recordatorios']`.

## Posponer (8.2c; commit `2a78695`)
Sin cambios de backend (ya aceptaba `{fecha}`). `PosponerDialog` (montado una vez en `DialogosAcciones`; desde el menú o el diálogo de edición), solo para tareas abiertas con fecha (`puedePosponer`):
- **Mañana:** manda `hoy + 1`; solo si la fecha actual es anterior a mañana. **Elegir fecha:** `input type="date"` con mínimo = max(fecha + 1, hoy + 1). **Dejar sin fecha:** PUT con `fecha`, `horaInicio` y `horaFin` en null reenviando `estado` y `padreId` (`requestSinFecha`); no suma `veces_pospuesta`.

## Recomendación (8.3; commit `f2d0052`)
- Botón "Recomendación" en el encabezado de Hoy: diálogo con tareas abiertas sin fecha o atrasadas. Orden (Prioridad / Antigüedad) con botón de sentido en palabras; filtro Todos / Proyecto / Objetivo (búsqueda en el cliente, chip con "×"; uno a la vez).
- Filas: "Sin fecha" / "Atrasada desde <día>", chip de prioridad, proyecto u objetivo, subtareas anidadas de vista previa. Agendar: "Agendar «título» para hoy" y "Incluir N subtareas" (todos los niveles; marcado). Aviso "«X» agendada para hoy (con N subtareas)"; el diálogo sigue abierto. Región `role="status"` propia (Radix deja la página con `aria-hidden`).
- **Incluir próximos N días (5c backend `c3ff1dc` + 8.3c `7a3dd9e`):** interruptor (`role="switch"`) «Incluir tareas de los próximos días» con selector 7/14/30; apagado por defecto, no se guarda, empieza en 7. `useRecomendacion` guarda `horizonte` y manda `hasta = hoy + N` (en la clave; `undefined` si está apagado). El servidor añade AL FINAL las abiertas con fecha en (hoy, hasta], nunca anidadas como hijas (una madre futura es raíz y lleva sus hijas sin fecha/atrasadas). Filas: «Para el <día corto>» con `CalendarClock` (`esFutura`). Vacío: «No hay tareas para recomendar ni para los próximos N días.»

## Cofre (8.3b; commit `a33fcce`)
Inventario de **todas** las tareas, sin cambios de backend (`GET /api/tareas`; filtros, orden y anidado en el cliente; clave `['tareas','todas']`). Vista por defecto: abiertas sin fecha ("Volver a la vista por defecto" restablece todo).
- **Filtros (AND):** fecha (todas / con / sin / atrasadas / futuras / rango inclusivo; las sin fecha quedan fuera del rango), estado (abiertas por defecto), prioridad, vínculo directo (suelta / de un proyecto / de un objetivo; `<select>` nativos) y título (sin tildes ni mayúsculas).
- **Orden:** fecha (sin fecha al final), prioridad (alta primero) o antigüedad, con botón de sentido; al cambiar de orden el sentido vuelve al natural. Por defecto prioridad desc; desempate por id.
- **Accesos rápidos:** hasta 3, de una dimensión; pulsar uno reemplaza solo su dimensión y, si ya está activo, la devuelve a neutro. Por defecto: Sin fecha, Atrasadas, Prioridad alta. Se eligen en "Más filtros" y se guardan en `localStorage['agoals:cofre:anclados']` (los filtros no se persisten).
- **Subtareas anidadas:** una hija que cumple se anida bajo su madre si esta también cumple; si no, sube a raíz con "Subtarea de «madre»"; "+N subtareas ocultas por el filtro". A prueba de ciclos y padres inexistentes.
- **Acciones:** las de Hoy más "Agendar para hoy" en abiertas sin fecha, atrasadas o futuras (sin subtareas candidatas agenda directo; con candidatas abre un diálogo con "Incluir N subtareas"; `subtareasCandidatas` replica la regla del backend). "Nueva tarea" en el encabezado.
- **Chips de filtros activos (P1b; `4ff8cc8`):** `<ul aria-label="Filtros activos">` con un chip por dimensión fuera de su neutro sin acceso rápido encendido; "×" la devuelve a neutro (la búsqueda no genera chip). "Más filtros (N)" sin "(0)". Textos de vacío: "No hay tareas con estos filtros: …", "No hay tareas abiertas." y "No hay tareas sin fecha.". Al quitar un chip el foco pasa al que ocupa su lugar (2b).

## Aviso flotante y color-scheme (P1a; commit `1642c9a`)
- `components/Aviso.tsx`: burbuja abajo a la derecha (centrada en pantallas angostas) que se cierra sola (6 s), con «×», y se pausa con el mouse o el foco. Un aviso nuevo reemplaza al anterior.
- La región `role="status"` es única por página y siempre está en el DOM; los diálogos conservan la suya. Queda sobre el overlay (`z-[60]`); el «×» frena `pointerdown` para no cerrar el diálogo modal.
- `color-scheme` claro/oscuro en `index.css` para los controles nativos.

## Proyectos y objetivos (8.4a `a388d07`; 8.4a2 `0655bf0`; 8.4a3 `9fd2703`)
Páginas `/proyectos`, `/proyectos/:id`, `/objetivos` y `/objetivos/:id`. Comparten `features/jerarquia/` (config por tipo `CONFIG_PROYECTO`/`CONFIG_OBJETIVO`, tipo estructural `ItemJerarquico`); `proyectos/` y `objetivos/` solo tienen los envoltorios y lo propio de cada uno. Sin cambios de backend ni dependencias.
- **Datos:** listado y detalle salen de la lista completa (`['proyectos']`, `['objetivos']`, las mismas claves del Cofre); el detalle no tiene consulta propia («no encontrado» = lista cargada sin ese id, o id no numérico). Toda mutación invalida las dos listas (`invalidarJerarquia`). El PUT reemplaza todo: siempre se reenvían los seis campos (`requestProyectoDe`/`requestObjetivoDe`), también en el cambio rápido de estado; sin `estado` el backend lo deja en PENDIENTE.
- **Listado:** árbol por `padreId` (a prueba de ciclos y padres inexistentes), filtro de estado (por defecto, abiertos), búsqueda sin tildes, orden fijo (prioridad y nombre). Un hijo que no cumple el filtro cuenta como «+N subproyectos ocultos por el filtro»; si no cumple el padre, el hijo sube a raíz con «Subproyecto de «X»». El cambio rápido de estado no se propaga; si el nuevo queda fuera del filtro, el aviso lo dice.
- **Crear/editar:** `ItemDialog` (react-hook-form) con «Padre» con búsqueda (no ofrece el propio ni sus descendientes; abiertos más el actual) y, en proyectos, `<select>` de objetivo (abiertos más el actual, que siempre figura aunque la lista falle). `EstadoItemDialog.iniciales` permite abrir la creación con valores prefijados.
- **Borrar (8.4a3):** `BorrarItemDialog` pide la vista previa de 5f (`useImpactoBorrado`, clave `['impacto-borrado', tipo, id, elecciones]`, `staleTime` 0, sin reintentos, `keepPreviousData`) y muestra una fila por categoría con `total > 0`: radios «Mover / Borrar» (por defecto «Mover»), resumen en vivo y aviso de proyectos rescatados. Confirmar solo se habilita con la respuesta de la elección actual y manda un parámetro por fila visible (`parametrosDe`). Si la vista previa falla: «No se pudo calcular qué se borra» + «Reintentar», nunca un DELETE a ciegas. Tras borrar (`invalidarTrasBorrado`) se refrescan proyectos, objetivos, `['tareas']`, `['agenda']`, `['recordatorios']` e `['ideas']`. Lógica y textos en `jerarquia/borrado.ts`.
- **Detalle:** datos, padre, hijos directos y secciones propias. En el proyecto, las tareas ligadas (anidadas, de `useTodasLasTareas`). En el objetivo, sus proyectos y «Tareas ligadas directamente» (solo el vínculo directo; las de sus proyectos se ven en cada proyecto).
- **Vincular proyectos (8.4a2):** en el detalle del objetivo, «Agregar proyecto» (crear uno con el objetivo prefijado o vincular uno existente; si el candidato tiene otro objetivo, «Ahora es del objetivo «Y»; se moverá») y «Quitar» por proyecto (queda sin objetivo; no se borra); solo con el objetivo abierto. En el detalle del proyecto el objetivo se cambia o quita con un `<select>` en «Datos». Todo es un PUT del proyecto con los seis campos (`useCambiarObjetivo`).

## Vincular tareas a proyectos y objetivos (8.4b; commit `0417230`)
Solo frontend, sin dependencias nuevas. Contrato (sin cambios): `PUT /api/proyectos/{id}/tareas/{tareaId}` y `PUT /api/objetivos/{id}/tareas/{tareaId}` (sin cuerpo, 200 con la `Tarea`) **reemplazan sin avisar** el vínculo anterior de ese tipo y no validan estados; los `DELETE` dan 204 (404 si falta el proyecto/objetivo o la tarea; 400 si la tarea no pertenece). Proyecto y objetivo son vínculos independientes. El PUT de edición de la tarea nunca manda `proyectoId`/`objetivoId` (un test lo fija).
- **`useVincularTarea`** (`jerarquia/`): una mutación por instancia con guard `useRef`; éxito invalida `['agenda']` y `['tareas']`; 400/404 refrescan (y en 404 la lista de su tipo) y el buscador sigue abierto con el mensaje.
- **`VincularTareaDialog`** («Proyecto y objetivo de «X»»): dos campos independientes (Cambiar / Quitar), cada cambio inmediato, un solo buscador abierto. Si la lista de su tipo carga o falla, el campo queda deshabilitado: nunca PUT/DELETE a ciegas. Listas de `useProyectos()`/`useObjetivos()` (`useListasVinculo.ts`); candidatos: abiertos más el vigente.
- **Entradas:** ítem «Proyecto y objetivo…» del `MenuAcciones`; botón en `TareaDialog` (abre ENCIMA); y `TareasLigadas` en el detalle: «Quitar» y «Vincular una existente» (solo con el proyecto/objetivo abierto).
- **Regla de capas:** `agenda/` importa de `jerarquia/` (`DialogosAcciones` → `VincularTareaDialog`) y `jerarquia/` ya importaba de `agenda/`. No hay ciclo mientras ningún archivo de `jerarquia/` importe `useAccionesTarea`, `DialogosAcciones`, `MenuAcciones` ni `TareaDialog`.

## Ideas (8.4c; commit `3548350`)
Página `/ideas`. Solo frontend, sin dependencias nuevas. Contrato (sin cambios): el PUT **reemplaza todo** (título, descripción, vínculo y conclusión) y no cambia el estado; `concluir` acepta `{conclusion}` opcional (vacío o ausente conserva la anterior; ya concluida = 409); `reabrir` es idempotente y conserva la conclusión; proyecto y objetivo a la vez = 400; borrar = 204 directo.
- **Datos:** `GET /api/ideas` completo, clave `['ideas']` (`useIdeas`); filtro y orden en el cliente, sin persistir (los filtros del backend no se usan). Los nombres del vínculo salen de `['proyectos']` y `['objetivos']` (con la lista sin cargar, «n.º N»).
- **Filtros (AND; en la URL desde I1a):** estado (Planteadas por defecto / Concluidas / Todas), vínculo (Todas / Sueltas / De un proyecto / De un objetivo, cualquiera o uno concreto; entran los cerrados) y búsqueda sin tildes en título y descripción. **Orden:** más recientes primero; una concluida, por `fechaCierre`; desempate por id descendente.
- **Diálogos:** `IdeaDialog` se retiró en I1b (crear y editar es la hoja). «Ligada a» (`CampoVinculoIdea`) guarda el vínculo como UN par `{tipo, id}`: imposible mandar proyecto y objetivo a la vez; con la lista cargando o fallida, nunca a ciegas. La conclusión solo se edita si la idea ya tiene una o está concluida. `ConcluirIdeaDialog` (sin texto no se manda cuerpo) y `BorrarIdeaDialog`.
- **`useAccionesIdeas`** (concluir, reabrir y borrar desde la lista): un guard `useRef` liberado en `onSettled`; toda mutación invalida `['ideas']` y 404/409 la refrescan. `invalidarTrasBorrado` también la invalida (clave literal, para que `jerarquia/` no importe de `ideas/`).
- **Capas:** `ideas/` importa de `jerarquia/`, `agenda/` y `cofre/estilos`; ninguno de ellos importa de `ideas/`.

## Ideas ligadas en el detalle (8.4d; commit `8c447ca`)
Tarjeta en el detalle de proyectos y objetivos (`ideas/IdeasLigadas.tsx` + `ligadas.ts`, montada por `ProyectoPage`/`ObjetivoPage` en `secciones`, así `jerarquia/` no importa de `ideas/`): ideas con vínculo DIRECTO, planteadas y concluidas, recientes primero, cada título enlaza a su hoja (I1a); máximo 5 (`LIMITE_IDEAS_LIGADAS`) con «+N más» y «Ver todas en Ideas» (`/ideas?proyecto=N` o `?objetivo=N`, leído por `filtrosDesdeQuery` al montar).

## Aviso de recordatorios vencidos (8.5a; commit `76719fd`)
Solo frontend, sin dependencias nuevas. Contrato (sin cambios): `GET /api/recordatorios/vencidos?ahora=` devuelve los no enviados con `fechaHora <= ahora` (por fecha e id, sin mirar el estado de la tarea) y `PATCH /api/recordatorios/{id}/marcar-enviado` (sin cuerpo, idempotente, 404 si no existe).
- **Dónde:** banner EN LÍNEA en el Layout (`<AvisoVencidos />` arriba del `<Outlet/>`), en todas las páginas, persistente hasta «Entendido». Se marca como enviado SOLO al pulsarlo (decisión del 10/11; mostrarlo no lo marca). Solo canal APP: avisa únicamente con la app abierta.
- **Datos (`useRecordatoriosVencidos`):** clave `['recordatorios','vencidos']` SIN el instante; la `queryFn` llama a `ahora()` dentro. `refetchInterval` de 30 s (`INTERVALO_VENCIDOS_MS`), sin polling en segundo plano, `refetchOnWindowFocus` true solo aquí, `staleTime` 0; invalidar `['recordatorios']` la refresca. Un fallo del polling no se muestra.
- **Banner:** región `role="status"` siempre en el DOM (una que aparece con su contenido no se anuncia). Una fila por recordatorio con «Entendido»; máximo 5 (`MAX_VENCIDOS_VISIBLES`) y «+N más pendientes». Un vencido de una tarea cerrada se muestra igual (ver `modelo-datos.md`).
- **«Entendido» (`useMarcarEnviado`):** una mutación a la vez (guard `useRef`, tomado hasta refrescar `['recordatorios']`). Un error queda bajo esa fila; con 404 se refresca y la fila se va.

## Recordatorios: crear, editar y borrar (8.5b; commit `2780858`)
Solo frontend, sin dependencias nuevas. Contrato (sin cambios): `POST` y `PUT /api/recordatorios` (reemplazo completo: `tareaId`, `eventoId`, `fechaHora`, `canal`, `descripcion`), solo canal APP, máximo uno por tarea o evento (409), suelto con descripción obligatoria, 404 si ya no existe; si cambia el instante de `fechaHora`, `enviado` vuelve a false.
- **Un solo `RecordatorioDialog`** con la prop `destino`: `tarea`, `evento` (9d), `suelto` y `existente` (edición de una fila). Se monta solo mientras está abierto y no se cierra con una mutación en curso. Estado local, sin react-hook-form (son dos campos).
- **Modo tarea** (el de evento es igual, ver 9d): se consulta antes (`['recordatorios',{tareaId}]`); mientras carga o si falla, todo deshabilitado: nunca se escribe a ciegas. Cada acción es una llamada inmediata y el diálogo queda abierto («Listo»); el formulario se reinicia con `key` según el id.
- **Modo suelto y existente:** se cierra al guardar o borrar; borrar desde una fila pide confirmación dentro del mismo diálogo. La descripción es obligatoria (recortada) solo si no hay `tareaId` ni `eventoId`; el PUT conserva `tareaId`, `eventoId` y `canal` tal cual.
- **Valores por defecto (`recordatorioForm.ts`):** tarea con `horaInicio` → esa fecha y hora; solo fecha → ese día a las 09:00 (`HORA_POR_DEFECTO`); sin fecha, y todo suelto → mañana a las 09:00. Si el instante ya pasó: nota «Esa hora ya pasó: el aviso saldrá enseguida.», sin bloquear.
- **`useAccionesRecordatorio`:** una mutación con guard `useRef`; el éxito espera `invalidateQueries(['recordatorios'])`; 404 y 409 refrescan y dejan el mensaje del servidor.
- **Dónde se abre (tareas):** ítem «Recordatorio…» del menú y botón en `TareaDialog`, solo en tareas **abiertas**. En «Próximos recordatorios» de Hoy: «Nuevo recordatorio» y «Editar» por fila (solo los 3 siguientes sin enviar).

## Mover el recordatorio al posponer (8.5c; commit `e7aa911`)
- **`PosponerDialog`** consulta el recordatorio; si existe, no fue enviado y la tarea tiene fecha, ofrece «Mover también el recordatorio (cae el …)», marcada por defecto, para «Mañana» y «Elegir fecha» (se mueve aunque quede vencido). «Dejar sin fecha» nunca lo mueve y lo avisa. Si la consulta falla, se pospone sin mover y una nota lo dice.
- **Cómputo:** `diasEntre` y `moverInstanteDias` (`addDays` local: conserva la hora de pared).
- **`useAccionesTarea.ejecutar(tipo, tarea, fecha?, recordatorio?)`:** PATCH y luego PUT de cinco campos (`requestMovido`); si el PUT falla, la tarea queda pospuesta y el aviso lleva el mensaje del servidor (sin reintento). Guard `enCurso` contra el doble clic.

## Calendario mensual (9a; commit `26c36bd`)
Solo frontend, sin dependencias nuevas ni backend. Grilla propia con date-fns, sin librería. Ruta `/calendario`, todo en `features/calendario/`.
- **Datos:** eventos con `useEventosEnRango` (`['eventos','rango',desde,hasta]`, rango de la cuadrícula, `keepPreviousData`; «Cargando…» sale de `isFetching`); tareas de `['tareas','todas']` filtradas por fecha en el cliente (CANCELADO oculto, HECHO atenuado). Cada fuente falla por separado.
- **Lógica pura (`calendario.ts`):** `elementosPorDia` (un tramo por día que toca un evento), orden (con hora por minuto de inicio, evento antes que tarea; sin hora por prioridad e id), `recortarParaCelda` (3 líneas; con más, 2 + «+N más»), `estadoDesdeUrl`, `diaDestino` (teclado). En `lib/fechas.ts`: `semanasDelMes` (lunes a domingo), `limitesDeSemana`, `sumarMeses`, `moverMesConservandoDia`, `parsearMes`.
- **URL:** `?mes=YYYY-MM&dia=YYYY-MM-DD`, derivados en el render (inválido = valor por defecto, sin reescribir la URL). Lo que cambia el mes hace push; cambiar solo el día dentro de la cuadrícula hace replace.
- **Clic en un día:** lo selecciona y el panel «Detalle del día» muestra todo lo suyo; desde 2a baja hasta el panel si queda debajo. No navega a Hoy porque `HoyPage` no admite otra fecha (ver 9f).
- **Accesibilidad:** `role="grid"` con roving tabindex; cada día es un botón con `aria-label` completo; flechas ±1 / ±7, Inicio/Fin, RePág/AvPág. Evento = rectángulo, tarea = píldora.
- **Responsive (container queries):** < 640 px marcas sin texto; 640–980 chips con título; ≥ 980 con hora. El panel va al lado solo con ≥ 1224 px de contenido; debajo, a todo el ancho.
- **Capas:** `calendario/` importa de `agenda/` (`horario`, `useAhora`, `useTodasLasTareas`, `EstadoIcono`); ningún archivo de `agenda/`, `jerarquia/`, `cofre/` ni `ideas/` importa de `calendario/`. Solo `useEventosEnRango` toca `@/api`.

## Calendario semanal (9b; commit `7f10dce`)
Solo frontend, sin dependencias nuevas ni backend. Mismo `/calendario`. `distribuirSolapes` (`agenda/horario.ts`) pasó a ser genérica (Hoy no cambia).
- **URL:** el mes sigue igual (`?mes=&dia=`); la semana es `?vista=semana&dia=YYYY-MM-DD` (`dia` inválido o ausente = hoy; `vista` desconocida = mes). El selector «Mes | Semana» hace push y lleva el día elegido en los dos sentidos; ‹ ›, «Hoy» y el teclado que sale de la semana hacen push, mover el día dentro hace replace. «Hoy» hace replace si la URL no cambia (`mismaBusqueda`).
- **Datos:** un solo `useEventosEnRango` con el rango de la vista y el `elementosPorDia` de 9a. `repartirDia`: a la franja «Sin hora» van las tareas sin hora y los eventos de 24 h o más; el resto, a la línea de tiempo, cortado en la medianoche. Un tramo 00:00–24:00 de un día se lee «Todo el día».
- **Grilla (≥ 560 px):** eje de 56 px; encabezado `sticky`; franja «Sin hora» de alto común; rango = unión de la semana (08–21 o más, `PX_POR_HORA_SEMANA` = 48); línea de ahora solo en hoy; bloques con container query. Evento = rectángulo (recto donde lo corta la medianoche), tarea = píldora.
- **Accesibilidad:** cada día es un `role="group"` con `etiquetaDia`; los 7 encabezados son controles con roving tabindex. Desde 9c los bloques de evento son botones. Sin panel de detalle en la semana.
- **< 560 px:** `ListaSemana` (7 secciones con `FilaDetalle` de 9a). Las dos variantes están en el DOM y una se oculta por container query (los tests usan `within`).

## Eventos: crear, editar y borrar (9c; commit `ffa1562`)
Solo frontend, sin dependencias ni backend. Carpeta `features/eventos/` (`formularioEvento.ts`, `useAccionesEvento.ts`, `EventoDialog`, `BorrarEventoDialog`, `DialogosEvento`); `calendario/` importa de `eventos/`, nunca al revés. `agenda/useRecordatorioDeEvento.ts` (`['recordatorios',{eventoId}]`, `staleTime 0`) lo reusa 9d.
- **Formulario:** título (≤ 200, trim), fecha y hora separadas y «Todo el día» (00:00 del primer día a 00:00 del siguiente al último). Mover el inicio arrastra el fin (conserva la duración). Errores: fin > inicio, último día ≥ primero; título y fechas a la vez. El PUT manda siempre los 5 campos.
- **Entradas:** «Nuevo evento» (día elegido: hoy → próxima hora en punto, 1 h; otro día → 09:00–10:00) y «Agregar evento» en «Detalle del día». Filas, bloques y chips son botones de edición: `<button class="absolute inset-0">` hermano vacío con `aria-label` «Editar evento: …».
- **Atajos de mouse:** clic en un chip ancho del mes (≥ 640 px) selecciona el día y abre el evento; clic en un hueco de la semana crea ahí (30 min hacia abajo, 1 h; en «Sin hora», «Todo el día»). El equivalente accesible es «Nuevo evento».
- **Borrar:** confirmación sobre la edición que consulta el recordatorio (si falla igual deja borrar), foco inicial en Cancelar; 404 → «El evento «X» ya no existía».
- **Mutaciones:** `useRef` anti doble envío liberado en `onSettled`; el diálogo se cierra DESPUÉS de `await invalidateQueries`. Tras crear, el calendario va al día del evento (replace si ya es visible, push si no; desde p3c también cambia de mes); tras editar solo navega si el evento queda fuera de lo que se ve (p3c).

## Recordatorios de evento (9d; commit `1da4b2e`)
- Reusa `RecordatorioDialog` (8.5b) con el destino `{ tipo: 'evento', evento }` (el evento GUARDADO). Única entrada: «Recordatorio…» en `EventoDialog`, solo en edición, abierto ENCIMA (lo escrito se conserva); la etiqueta muestra el aviso existente («Recordatorio: <fecha>»). 40 px (44 en móvil).
- `ContenidoTarea` y `ContenidoEvento` envuelven a `ContenidoConsultado`; estado en `useAccionesEvento`, foco de vuelta a `disparadorRecordatorio`.
- **Hora por defecto** (`valorInicialEvento`): `MINUTOS_AVISO_EVENTO` = 60 min antes; de días completos, su primer día a las 09:00.
- **Capas:** `eventos/` importa de `agenda/`; nunca al revés.

## Mover el recordatorio al mover el evento (9e; commit `d949a6b`)
- Al guardar un evento cuyo INICIO cambió (instantes, no textos) con un recordatorio no enviado: casilla «Mover también el recordatorio (cae el …)», marcada por defecto, con «Quedará el …» (y «Seguirá vencido…» si ya pasó). Si se desmarca, se respeta (D2).
- Conserva la DISTANCIA al inicio: `instanteMovido` (`eventos/moverRecordatorio.ts`); `inicioIso(valores)` es la única definición del inicio.
- `guardar(request, recordatorio?)`: PUT del evento y DESPUÉS PUT del recordatorio (`requestMovido`); fallo parcial sin reintento, con el mensaje en el aviso. Invalida `['eventos']` y, si intentó mover, `['recordatorios']`.
- `Guardar` espera la consulta solo si cambió el inicio; si falla, guarda sin mover y lo avisa antes (D1).

## Pulidos 2a, 2b y 2c (`eed9465`; `fea13c6`, `6666020`; `c56d5ad`, `f9ec6bc`)
Solo frontend, sin dependencias.
- **2a, tema:** `app/tema.ts` y `useTema` (`localStorage['agoals:tema']`, ausente = sistema); `BotonTema` cicla Sistema → Claro → Oscuro; script inline en `index.html` sin parpadeo (un test lo compara con `tema.ts`). Token `--sel` para el día elegido; clic de mouse en un día lleva al «Detalle del día» con `scrollIntoView({block:'nearest'})`.
- **2b, errores y foco:** (R1) un error se muestra donde nació; (R2) se limpia al reintentar, cerrar, cambiar el dato o con «×»; (R3) un fallo parcial es un aviso persistente (`mostrar(texto, { persistente: true })`). `dialog.tsx` devuelve el foco al abrir; `useEscapeParaCerrar` en los selectores.
- **2c:** `ui/retornoFoco.ts` devuelve el foco al «⋯» (el diálogo debe montarse en el mismo ciclo que el `onSelect`); `Campo.tsx`, `BuscadorTareas` compartido y `jerarquia/useListasVinculo.ts`.

## Pulido 3: revisión de usabilidad y sus arreglos (p2d `69d5fcf`; p3a `646228b`; p3b `0bd4cf1`; p3c `df3310c`)
Solo frontend, sin dependencias.
- **Revisión (15/11):** `docs/casos-de-uso.md` (C01–C20) dio 42 hallazgos (H-01…H-42) en `.playwright-mcp/hallazgos-uso.md`.
- **p3a:** H-02, H-05 a H-09 y H-13 (avisos y hora por defecto). `ui/focoRespaldo.ts` (`enfocarRespaldo`) lleva el foco al `<h1 data-foco-respaldo tabIndex=-1>` cuando se pierde.
- **p3b (15 hallazgos de foco y texto):** `focoRespaldo.ts` suma `vecinoDe` y `enfocarDespues` (reintenta ~0,5 s; si no, cae al `h1`); el foco se mueve en el `onSuccess`, nunca ante un error.
- **p3c (4 hallazgos):** H-30 la semana abre en la zona útil (`minutoInicialSemana`); H-36 banner de vencidos `sticky top-0 z-30` con scroll y `--alto-vencidos` en `<html>`; H-34 cambio de mes al guardar un evento fuera del mes; H-31 `title` y `text-ellipsis`.
- **Se mantienen por decisión:** subtarea sin fecha va al Cofre (H-10); «Subtarea de» solo si la madre queda fuera de la lista (H-11); búsqueda y accesos rápidos sin chips (H-12).
- **Hallazgos pendientes:** H-01, H-03, H-04 (Hoy y el bloque planificado), H-14 (filtros del Cofre en la URL), H-18, H-19, H-22 y H-27 (detalle en `.playwright-mcp/hallazgos-uso.md`); «Entendido todos» (choca con «mostrar no es marcar») y el banner en iOS.

## Eventos recurrentes (backend `5417722`; frontend A `f5a79cb`, B `3e5749a`)
Entran en la v1. Una serie guarda la regla y MATERIALIZA eventos reales desde hoy en adelante (máx. 260; detalle en `modelo-datos.md`): semanal (varios días, cada 1 o 2 semanas) o mensual por día del mes (si falta, el último); final obligatorio (`hasta` o `repeticiones`); «Todo el día» no admite series (400). `POST /api/series-eventos`; `DELETE` y `PUT /api/eventos/{id}/serie` = esta ocurrencia y las siguientes (404; 409 si es suelta); el PUT/DELETE de siempre es «solo este». `EventoResponse.serieId` (null = suelto). En la UI «toda la serie» es **«Este y los siguientes»**: las anteriores no se tocan y pisa lo editado a mano. Se partió en A y B porque crear una serie sin poder borrarla de golpe sería una trampa.

**Frontend A (`f5a79cb`).** `types/serie.ts`, `api/series.ts` (`crearSerie`, `borrarSerieDesde`), `Evento.serieId: number | null`; `Alcance` y `ElegirAlcance` en `eventos/`.
- **«Repetir» (solo al crear, `RepetirCampos`):** No se repite / Cada semana (días + cada 1 o 2) / Cada mes (día del mes); final por fecha o por veces (1–260, `TOPE_OCURRENCIAS`); recordatorio de serie (`{}` = 60 min, `minutosAntes` 0–10080 o ninguno). Sin campos de día: la serie cuenta desde hoy y el fin sale de las horas (fin < inicio = día siguiente). «Todo el día» y «Repetir» se excluyen con el motivo visible. Volver a «No se repite» restaura los días (`volverASuelto`).
- **Validación y creación:** `calcularSerie`/`fechasDeSerie` (`formularioSerie.ts`) COPIAN `GeneradorOcurrencias`: si cambia la regla del backend, cambian las dos. Vista previa «Se crearán N eventos, del … al ….»; `zonaHoraria()` manda el id IANA del navegador. `guardarSerie`: guard `enCurso`, invalida `['eventos']` y `['recordatorios']`, aviso `mensajeSerieCreada` (persistente con omitidos).
- **Borrar:** `BorrarEventoDialog` muestra `ElegirAlcance` solo con `serieId !== null`; «Este y los siguientes» = «Borrar todos» (se borran sus recordatorios); 404 → «ya no existía»; 409 → `serieId: null` y el diálogo queda abierto.
- **Indicador:** ícono `Repeat` + «Se repite» en `FilaDetalle`; en el resto, solo en el nombre accesible o el `title`.
- **Capas:** `eventos/` importa de `agenda/`; `calendario/` de `eventos/`.

**Frontend B (`3e5749a`).** `editarSerieDesde(eventoId, req)` en `api/series.ts` (`recordatorio` siempre viaja; `null` = quitar los pendientes).
- **Alcance al editar:** `ElegirAlcance` solo con `serieId !== null` (`serieId` null ⇒ «este»). Con «Este y los siguientes»: sin campos de día (cada ocurrencia conserva el suyo), `HorasSerie`, `RecordatorioSerieCampo` en modo `editar`, sin casilla 9e ni «Recordatorio…», botón «Guardar todos». Pisa título, descripción, prioridad y horas, también en las editadas a mano; el corte es por instante de inicio.
- **P6 (`motivoSinSiguientes`):** deshabilitado, con el motivo visible, si el evento guardado dura ≥ 24 h (hora de pared local con `minutosEntre`) o es de todo el día, o si «Todo el día» está marcado; un 22:00–01:00 sí se edita.
- **Recordatorio:** precarga con la distancia de ESTE evento (fuera de 0..10080 → 60 con nota); sin recordatorio, desmarcado y se quitan los pendientes; con la consulta cargando o fallida, «Guardar todos» espera.
- **`guardarSerieDesde`:** éxito → invalida `['eventos']` y `['recordatorios']`, cierra y avisa (persistente con omitidos: el pendiente cuyo nuevo instante ya pasó «quedó como estaba»); 404 → «ya no existía»; 409 (no alcanzable desde la UI) → `serieId: null` y el diálogo sigue abierto en «solo este».
- **Notas:** se asume que la zona de la serie es la del navegador; `EventoDialog.tsx` tiene 651 líneas (si crece, extraer `useAlcanceEdicion`).

## Login en el frontend (F1; commit `2147306`)
Sobre el backend L1a/L1b/L2 (contrato en el brief y `CLAUDE.md`). Sin dependencias ni backend. 1791 tests (109 archivos).
- **`api/client.ts`:** toda escritura lleva `X-XSRF-TOKEN` leído de `document.cookie` en cada petición; sin cookie, antes `pedirCsrf()` (una promesa compartida). Un 403 en una escritura: `pedirCsrf` y reintento UNA vez (P2). Un 401 fuera de `/api/auth/*` avisa a los oyentes de `alPerderSesion` y lanza el `ApiError` (P3).
- **`features/sesion/`:** `useSesion` (`['sesion']` → `/yo`; un 401 es `null`, no error; `staleTime` infinito); `RequiereSesion` envuelve al `Layout` y no monta páginas hasta que `/yo` responda (carga → `PantallaCargando`; `null` → `/login?volver=`; red/5xx → «Reintentar», P6); `VigiaSesion` (en `App`, fuera de las rutas) se suscribe a `alPerderSesion` y llama a `cerrarSesionLocal`; `limpiar.ts`: `limpiarDatos` (como `clear()` pero conserva `['sesion']`, P5) y la marca de «salida voluntaria» para que «Salir» no deje `?volver=`; `volver.ts` (`volverSeguro`: ruta interna, sin `//`, `/\` ni `/login`).
- **`LoginPage` (`/login`, fuera del Layout):** «Recordarme» marcada por defecto (P1, «30 días»). 401 → vacía la contraseña y la enfoca (P4); 429 conserva todo. Al entrar: `limpiarDatos`, `['sesion']` y `volver` validado.
- **«Salir»:** logout y, salga bien o mal, limpia y va a `/login`.

## Móvil: navegación y objetivos táctiles (M1a; commit `43e1c9b`)
Solo frontend, sin dependencias. 1804 tests (111 archivos). Resuelve H-39 y, en lo central, H-40.
- **Navegación:** debajo de `md`, el mismo `<nav aria-label="Secciones">` pasa a ser una barra inferior fija (`grid-cols-6`, ícono + etiqueta, `z-40`, alto `--alto-nav-movil` + `env(safe-area-inset-bottom)`). El encabezado móvil es una fila (AGoals · Tema · Salir) y el nombre de usuario queda oculto (solo `title`). `main` y el `Aviso` reservan el alto de la barra; `index.html` lleva `viewport-fit=cover`.
- **44 px por tipo de puntero, no por ancho:** `components/ui/tactil.ts` (`TACTIL` = `pointer-coarse:min-h-11`; `TACTIL_CUADRADO` suma `min-w-11`) en `Button`, `DropdownMenuItem`, la X de `dialog.tsx` y los controles hechos a mano; `chip.ts` (`claseChip`); regla `@media (pointer: coarse)` en `index.css` para `input` y `select`. Con mouse no cambia nada.
- **Pendientes:** bloques cortos de Hoy, celdas del calendario y zona segura real; `chip.ts` repite la constante de foco.

## PWA instalable (M2; commit `7c2ec58`)
Solo frontend; `vite-plugin-pwa` 2.0.0 (desarrollo, aprobada el 20/12). Instalada en el Android de Felipe el 21/12.
- **Service worker** (`vite.config.ts`, `generateSW`): solo la interfaz (precache de js, css, html, png y woff2), `navigateFallback` a `index.html` con `/api` excluido, sin `runtimeCaching`, sin `skipWaiting`: `/api` nunca pasa por el SW. Apagado en `npm run dev`; se prueba con `build` + `preview`.
- **Manifest:** «AGoals», standalone, colores `--bg`/`--side`; íconos `pwa-192`, `pwa-512` y `pwa-maskable-512` con el monograma «AG» de Felipe (original en `.playwright-mcp/icono-maestro.jpg`); `favicon.png` reemplazó al SVG de Vite; dos `theme-color` por esquema.
- **`app/AvisoVersionNueva`** (en `App.tsx`): franja «Hay una versión nueva» + «Actualizar»; nunca recarga sola; busca versión cada 60 min. `PantallaCargando` dice «Despertando el servidor…» a los 4 s; `RequiereSesion` muestra «Sin conexión» con status 0.
- **Vercel:** `headers` con `max-age=0, must-revalidate` para `sw.js`, el manifest e `index.html`. Emergencia (SW roto): desplegar con `selfDestroying: true`; un Instant Rollback NO alcanza (ver `docs/despliegue.md`).

## Pulido móvil (M1b; commit `ad67653`)
Solo frontend, sin dependencias. 1841 tests (115 archivos). Probado en el Android de Felipe el 21/12.
- **`DialogFooter`** (`dialog.tsx`, `data-slot="dialog-footer"`): pie `sticky` con `bg-card` y `bottom`/márgenes negativos iguales al relleno (sticky mide desde el contenido) en 14 diálogos; `pieComun.test.tsx` lo exige; `DialogContent` con `scroll-pb-24` (H-41).
- **Teclado:** `interactive-widget=resizes-content` en el meta viewport (revertir = quitar esa parte) y la barra inferior (`data-nav-movil`) oculta por CSS con un campo de texto enfocado (< md y táctil). **H-42/H-29:** la barra tapaba el panel; «Detalle del día» lleva `scroll-margin-bottom`.
- Casillas a 44 px en táctil (faltan las de eventos).

## Tareas puntuales (T1; commit `dd01c52`)
Solo frontend, sin dependencias. 1881 tests (115 archivos). Una tarea con `horaInicio` y sin `horaFin` ES puntual: sin campo nuevo (el backend ya lo aceptaba).
- **Lógica (`agenda/horario.ts`):** se quitó `DURACION_POR_DEFECTO_MIN` (los 30 min inventados); `finDeTarea` sin fin = inicio; `esPuntual`, `etiquetaPuntual` («Tarea, a las 17:00, …») y `Bloque.puntual`. En `distribuirSolapes` y `calcularRango` (acotado a 0–24) una puntual ocupa `inicio ± MARGEN_PUNTUAL_MIN` (15).
- **Dibujo (`agenda/MarcaPuntual.tsx`):** línea discontinua detrás de los bloques, punto hueco y píldora (hora, estado, prioridad, título). En Hoy es un botón (44 px en táctil) que abre la edición; en la semana no es control. `TareaDialog` avisa «Sin hora de fin: queda como un momento puntual.» (`Campo` suma `ayuda`); textos compartidos en `textosTarea.ts`.
- **Límites:** la línea es tenue en oscuro; «ahora» pasa por delante de una puntual que coincide; en columnas angostas de la semana solo se ve la hora.

## Idea como hoja (I1a `d832e38`; I1b `7d88725`)
Solo frontend, sin dependencias. 2039 tests (125 archivos). Ruta `/ideas/:id`: título editable, estado, vínculo y fecha, «⋯» (Ligada a, Concluir/Reabrir, Borrar), descripción como bloc de notas sin recortar y conclusión debajo. En el celular ocupa toda la pantalla (CSS con `[data-hoja-idea]`; el banner de vencidos sigue arriba).
- **`ideas/autoguardado.ts` (sin React):** un controlador por usuario e idea en un registro que sobrevive al desmontaje. PUT ~1 s tras la última tecla, siempre con los cinco campos, uno en vuelo; ninguna respuesta pisa lo escrito. Título vacío: se conserva el último válido. 404: «Guardarla como idea nueva» (un solo POST aunque se pulse dos veces: `creandoCopia`, `2b06bed`).
- **Ningún PUT sin GET fresco** al abrir, tras un fallo de red o 5xx, al volver a primer plano o la conexión, y al escribir en una hoja limpia con más de 30 s sin respuesta del servidor (`requiereGet`, `REVALIDAR_TRAS_MS`). `fusion.ts` compara por campo ancestro, local y servidor: si el MISMO campo cambió en los dos lados, `ConflictoBorrador` muestra ambas versiones y elige la persona. El último cuerpo sin confirmar se recuerda para no ver un conflicto falso.
- **`borrador.ts`:** copia en `localStorage['agoals:idea-borrador:<usuario>:<id>']` hasta que el servidor confirma ese texto; la fila de la lista dice «Sin guardar».
- **Salidas:** `lib/antesDeSalir.ts` (lo esperan «Salir» y «Actualizar», máx. 5 s), `visibilitychange`, `pagehide`, `online` y `beforeunload` solo con cambios. Con `BrowserRouter` no hay `useBlocker` ni `ScrollRestoration`.
- **Caché:** `setQueryData(['ideas'])` con cada respuesta; solo si la hoja ya se cerró se cancela e invalida una vez. Las acciones de la lista pasan por el controlador vivo, si lo hay.
- **Lista:** fila compacta enlazada (dos renglones de adelanto, sin conclusión), filtros y búsqueda en la URL con `replace` (`filtrosUrl.ts`; H-26), y scroll y foco al volver con Atrás.
- **Idea nueva (I1b):** `/ideas/nueva` es la misma hoja con un controlador sin id: UN solo POST en cuanto hay título; al salir con texto y sin título, el título es la primera línea (`tituloDerivado`); vacía, nada. Al crearse, `navigate(replace)` a `/ideas/<id>` sin desmontar (la `key` viaja en `state.hojaDe`: foco y teclado quedan); si ya se salió, termina en segundo plano. El borrador es `nueva-<token>`; desde S1b se envía solo. Atajo «Nueva idea» en `manifest.shortcuts`.
- **Límites:** sin fecha de modificación en el backend no se sabe qué versión es más nueva; con ~180 KB de texto cada tecla tarda ~0,6 s.

## Deslizar en el calendario (C1; commit `b8d7a8c`)
Solo frontend, sin dependencias. 36 tests nuevos. En táctil, dedo a la izquierda = mes o semana siguiente; a la derecha, anterior.
- **`calendario/useDeslizar.ts`:** Pointer Events, solo un dedo táctil, se decide en `pointerup` (`sentidoDelDeslizamiento`, pura): ≥ 60 px, 1,5 veces más horizontal que vertical, ≤ 700 ms y sin nacer a menos de 32 px de un borde de la ventana (gesto Atrás de Android). `touch-pan-y touch-pinch-zoom`: el navegador se queda con el scroll y el zoom y manda `pointercancel`.
- **Zona:** la cuadrícula del mes (no el panel de detalle) y toda la semana; los diálogos quedan fuera. El envoltorio no lleva `overflow` (rompería los sticky).
- **Navegación:** la misma de ‹ › (`irAnterior`/`irSiguiente`, push). Solo el gesto lleva antes el título a la vista (`tituloRef`, `scroll-mt` con `--alto-vencidos`); en la grilla semanal manda H-30.
- **Clic tras el gesto:** una guarda en captura lo corta hasta el siguiente `pointerdown` (el teclado, `detail 0`, no).

## Pulido de lectura (V1; commit `7d5c07f`)
Solo frontend, sin dependencias. 2112 tests (127 archivos). Probado en el Android de Felipe el 22/12.
- **Semana en lista (`ListaSemana`):** cada día es su propia tarjeta (`gap-3`); el gesto de C1 también vale en el hueco.
- **Renglones de la descripción de una idea:** `@utility renglones` (`index.css`): gradiente de 1 px `--line` cada `--renglon` (28 px), en `content-box`, mínimo 8 renglones. El interlineado va con `leading-(--renglon)`: un `line-height` en la utilidad perdería contra `text-base`. jsdom no ve el CSS: se comprueba en el navegador.
- **Hoy por horas:** `plegarHorasPasadas` (`agenda/horario.ts`, pura; `calcularRango` no cambia): corte = hora actual − 1; se pliega solo si es posterior al inicio del rango; el fin llega al menos a la hora actual + 2 (tope 24). «Ver horas anteriores (N)»: N = tareas y eventos escondidos enteros, en cualquier estado; sin «(0)» y sin número al cargar o con error. Lo que sigue en curso se ve recortado (`inicioRealMin`, horas reales) y no cuenta. Plegado al entrar; si el paso de la hora pliega lo enfocado, el foco va al botón.
- **Límites aceptados:** al ocultar, si la página queda más corta, el botón baja; un evento recortado puede cambiar de columna; N no distingue lo pendiente de lo hecho.

## Anotar sin conexión, S1a: tareas (commit `4de927a`)
Solo frontend, sin dependencias; el service worker no cambia. 2212 tests (135 archivos). Probado en el Android de Felipe el 23/12. Solo ALTAS (tarea y subtarea). Regla: nunca se pierde lo escrito; ante la duda, mejor un duplicado que una pérdida.
- **Cola (`features/pendientes/`, sin React):** `localStorage['agoals:pendiente:<usuario>:<id>']`. Orden: escribir → anotar `intento` → POST (45 s) → atribuir el id → borrar, solo con un 2xx legible con `id`. Con un intento previo no se repite a ciegas: `conciliar.ts` busca en la lista fresca una igual a `intento.cuerpo`, creada desde el intento − 5 min y no atribuida a otro elemento. 0 y 401 cortan la ronda; 5xx, 403, 408, 429 o ilegible se conservan; los demás 4xx son `rechazo`.
- **Rondas (`PendientesDelLayout`):** al confirmarse la sesión, al volver la conexión, en primer plano, cada 30 s con pendientes y con «Enviar ahora»; una a la vez, también entre pestañas (Web Locks). Franja «Sin conexión · N por enviar» y diálogo «Por enviar».
- **Sesión sin confirmar:** si `/yo` falla con status 0 y hay `agoals:ultimo-usuario`, la app se abre con él (`sinConfirmar`) y nada se envía hasta que `/yo` responda; a los 4 s, «Anotar mientras tanto». Solo «Salir» borra el último usuario; no pregunta, y lo pendiente queda en el dispositivo.
- **Conexión (`sesion/conexion.ts`):** la dicen las peticiones, no solo `navigator.onLine`. `networkMode: 'always'` (`app/queryClient.ts`): por defecto TanStack deja PAUSADO un guardado sin red, sin error. `/yo`, el CSRF y la cola tienen tiempo máximo: una petición compartida colgada trababa todo.
- **`TareaDialog` al crear:** sin red, con 5xx o tras 5 s se cierra con «Quedó en este dispositivo…»; cerrar durante «Guardando…» no cancela el envío; un 4xx sale en el diálogo.
- **Límites:** lo pendiente no se ve en Hoy ni en el Cofre; con el reloj del teléfono adelantado más de 5 min puede duplicarse.

## Ideas nuevas sin conexión, S1b (commit `2092329`)
Solo frontend, sin dependencias. 2288 tests (139 archivos). Probado en el Android de Felipe el 23/12. **Cambia I1b:** el borrador de una idea NUEVA se envía solo.
- **Un solo dueño:** la hoja abierta o la cola, con el mismo id (el token). Al quedar sin pantalla y sin crearse, `autoguardado.ts` la traspasa: primero escribe la cola y DESPUÉS borra el borrador. Un 401 pasa sin `rechazo`. La hoja anota el `intento` antes del POST y concilia antes de repetir.
- **Texto escrito después del intento:** si aquel POST llegó, sale por PUT; si la idea cambió en otro dispositivo, NO se pisa y sale como nueva (`liberarAtribucion`).
- **Token reutilizado:** `encolar` con un id ocupado por otro contenido o ya enviado usa uno nuevo; `state.token` vale solo si existe su borrador (queda en el historial).
- **Huérfanas** (la app murió con la hoja abierta): `AdoptarHuerfanas` las pasa a la cola al montar y al volver a primer plano, solo con Web Locks (`lib/candados.ts`; la hoja viva sostiene un candado con su token). Sin Web Locks se ofrecen como en I1b.
- **A la vista:** «Guardada en este dispositivo · se enviará sola» (fase `enDispositivo`, reintenta cada 30 s) y «Seguir escribiendo» en «Por enviar».
- **Límite:** una idea que YA se creó y se sigue escribiendo sin red queda en su borrador («Sin guardar») y sale al volver a abrirla; lo resuelve S4.

## Ver la última copia sin conexión, S2 (commit `0aafa5e`)
Solo frontend, sin dependencias; el service worker no cambia. 2375 tests (148 archivos) antes de los últimos arreglos. Probado en el Android de Felipe el 23/12. SOLO LECTURA. Todo en `features/copia/`.
- **Qué se guarda:** seis listas completas (tareas, eventos, recordatorios, proyectos, objetivos, ideas) en `localStorage['agoals:copia:<usuario>:<lista>']`; claves en `lib/clavesListas.ts`. `VERSION_COPIA` SE SUBE si cambia uno de esos DTO. La cola y los borradores mandan: si no caben, se borran las copias (`lib/almacenamiento.ts`).
- **Al día:** `volcado.ts` escribe cada cambio (solo con sesión confirmada); `MantenerCopia` trae de a una lo que falte, esté invalidado o tenga más de 5 min. `gcTime: Infinity` en las seis.
- **Al entrar:** `ConCopia` (entre `RequiereSesion` y `Layout`) pone la copia en la caché antes de montar las páginas y la vacía al cambiar de cuenta. Agenda, eventos por rango y elementos por id se derivan (`derivar.ts`, `iniciales.ts` como `initialData`): sirve cualquier día. `agendaDesde` COPIA el orden de `TareaService.agendaDelDia`: si cambia uno, cambia el otro.
- **`enCopia` (nunca se escribe desde la copia):** true con la sesión sin confirmar, sin conexión o con datos a la vista anteriores al último momento en que se confirmó la sesión o volvió la conexión. El `onMutate` de la `MutationCache` frena entonces TODA `useMutation` (exentas con `meta: { libreEnCopia: true }`: login y salir). La cola y el autoguardado no pasan por ahí.
- **Diálogos:** los que arman un PUT con lo capturado al abrirse usan `useCongeladoEnCopia` y `NotaCopia`: abiertos sobre la copia no guardan hasta cerrarlos. Un diálogo de edición nuevo debe usarlo.
- **A la vista:** franja «Sin conexión · datos de las 10:32» o «Actualizando · …» (más de 1 s); errores de carga por `errorVisible`; «Ver la última copia» a los 4 s. «Salir» borra la copia; un 401, no.
- **Límites:** sin red no hay Recomendación, vista previa de borrado ni vencidos. Un diálogo abierto con señal y guardado horas después puede pisar cambios de otro dispositivo (S4).

## Proyectos y objetivos sin conexión, S3a (commit `e222745`)
Solo frontend, sin dependencias. 2450 tests (152 archivos). Probado en el Android de Felipe el 24/12. Solo ALTAS, por la misma cola de S1a: «Nuevo proyecto», «Nuevo objetivo» y «Agregar proyecto → Crear uno nuevo» (los tres usan `ItemDialog`). Editar sigue con el PUT de siempre.
- **Vínculos:** padre y objetivo se eligen solo entre los que ya existen en el servidor y viajan en el mismo POST. Algo nuevo no se puede elegir hasta que se envía.
- **Un tipo nuevo en la cola:** `TIPOS` (`almacen.ts`, con `satisfies`) valida elementos y atribuciones: sin él, `leerAtribuidos` descartaría sus ids en silencio y se duplicaría lo enviado. TypeScript obliga además a cubrir `CAMPOS`, `dependencias.ts` y «Por enviar». En `dependencias.ts` las funciones de `api/` se llaman dentro del `switch`, nunca se leen al importar (los mocks parciales de los tests fallarían).
- **`useAltaPorLaCola`** (`pendientes/`): el alta de un diálogo (un solo envío, espera de 5 s, cerrar no cancela), compartida por `TareaDialog` e `ItemDialog`. `config.aPendiente` arma la pareja tipo-cuerpo sin casts.
- **`queryFn` siempre envuelta** (`() => getProyectos()`): con `opciones` en la firma, TanStack le pasaría su contexto.
- **Límites:** lo pendiente se ve solo en «Por enviar»; si el padre o el objetivo se borró mientras tanto, queda rechazado con el motivo y el texto a la vista, y hay que crearlo de nuevo.

## Tarea nueva ya ligada, S3b (commit `c863085`)
Backend y frontend, sin dependencias ni migraciones. 2484 tests de frontend (154 archivos) y 962 de backend. Desplegada y probada en el Android de Felipe el 24/12.
- **Un solo POST:** `POST /api/tareas` acepta `proyectoId` y `objetivoId`, opcionales y compatibles entre sí (inexistente o ajeno: 400, sin crear nada). El PUT los ignora: el vínculo se cambia con «Proyecto y objetivo…» (8.4b).
- **`agenda/CamposVinculo.tsx`:** dos `<select>` en `TareaDialog`, solo al crear (tarea o subtarea; no se hereda de la madre). Ofrecen los abiertos y siempre el elegido. Se deshabilitan solo si no hay `data`, NO por `isError`: sin red la lista de la copia está, aunque su refresco falle.
- **Cola:** `CAMPOS.tarea` suma los dos ids; lo guardado por versiones anteriores no los trae y se sigue leyendo (ausente = `null`). «Por enviar» dice «Ligada a un proyecto» y «Ligada a un objetivo».
- **Arreglos de paso:** «Por enviar» queda cerrado al vaciarse la cola (antes reaparecía solo) y más margen en un test inestable de S2.
- **Límites:** un vínculo cambiado en otro dispositivo tras perderse la respuesta puede dejar un duplicado.

## «Nueva tarea» en el detalle, I2a (commit `1140c1d`)
Solo frontend, sin dependencias. 12 tests nuevos. Probada en el Android de Felipe el 24/12.
- Botón «Nueva tarea» en la tarjeta de tareas ligadas, solo con el proyecto u objetivo abierto y sin esperar a la lista de tareas (sirve sin red). Abre `TareaDialog` con el vínculo ya elegido; se puede cambiar o quitar. Al guardar se queda en el detalle.
- **Capas:** `TareasLigadas` solo avisa (`alNuevaTarea`); el diálogo lo montan `ProyectoPage` y `ObjetivoPage`. `EstadoTareaDialog` = `CrearTarea | EditarTarea`; `acciones` es opcional solo para crear (editar sin ella no compila). `ContextoDetalle` suma `cerrarAviso`, porque el aviso flota sobre el diálogo.
- **Pendiente:** I2b («Nueva idea» en el detalle) e I2c (vincular una idea existente).

## Respuesta táctil y animaciones, A1 (commit `fb8f3f7`)
Solo frontend, sin dependencias. Probada en el Android de Felipe el 24/12.
- **Base:** duraciones y curva en `index.css` (`--dur-pulsar` 100 ms, `--dur-entrar` 200, `--dur-max` 250, `--curva-entrar`); utilidades `entra-fundido` y `entra-flotante`, con keyframes propios porque los de `tw-animate-css` animan también `filter`. `lib/animar.ts` (`element.animate`) cancela la anterior del mismo elemento y no deja nada puesto al terminar.
- **Pulsar (`components/ui/pulsar.ts`):** `PULSAR` (botones: escala 0,97), `PULSAR_FONDO` (filas y celdas), `PULSAR_VELO` (botones invisibles de evento) y `PULSAR_BLOQUE`. Reemplazan a `transition-colors`, no se suman. Un control nuevo hecho a mano debe usar una.
- **Pestañas:** píldora que se desliza en la barra inferior (solo CSS, celda de la rejilla) y en «Mes | Semana».
- **Pantallas (`app/useEntradaPagina.ts`):** fundido de 0,3 a 1 sobre un envoltorio del `Outlet` SIN `key`: remontar la hoja de una idea nueva perdería el foco y el autoguardado, y `/ideas/nueva` → `/ideas/<id>` no se anima. El envoltorio nunca lleva `transform` (haría saltar al `Aviso`, que es `fixed`); lo que sube 8 px son las tarjetas (`data-tarjeta`), y no en el calendario, porque desviaría el scroll inicial de la semana (H-30).
- **Calendario (`useEntradaCalendario`):** 12 px en horizontal desde el lado que corresponde; no sigue al dedo. **Hecha:** el círculo rebota solo si se tocó y el servidor confirmó.
- **Sin animación de salida** en diálogos ni menús: el contenido se desmonta al cerrar y se vería vacío. Con «reducir movimiento» no se mueve nada.
- **Límites:** con el filtro por defecto del Cofre el rebote no se ve (la tarea sale de la lista); los huecos de la semana no responden al toque.
- **Arreglo `0a5761d`:** un objetivo de nombre largo hacía que el select «Objetivo» del detalle y los filtros de vínculo de Ideas y del Cofre se salieran de la pantalla, y con eso la barra inferior quedaba fuera. En una rejilla con un `<select>`, la columna va con `minmax(0,1fr)`, no `1fr`; una etiqueta flex que lo contiene, con `max-w-full`.

## Orden de rebanadas
- Fases 8 y 9, Pulidos y eventos recurrentes: completos; el commit de cada rebanada está en el título de su sección. Las que no tienen sección: 8.0 `07c1c25`; 8.1 `e9ba44d`; 8.2a `58d3df1`; 8.2b `fadac2b`; refactor previo al cofre `1e3256f`; 5e (backend) `f17aa98` y 5f (backend) `43ecec5` (semántica en el brief).
- Login, despliegue (fase 0) y móvil (M1a, M2, M1b): completos; hashes en la cabecera y detalle en el brief. Lista de Felipe: T1 `dd01c52`, I1 `d832e38` y `7d88725`, C1 `b8d7a8c`, V1 `7d5c07f`, S1a `4de927a`, S1b `2092329`, S2 `0aafa5e`, S3a `e222745`, S3b `c863085`, I2a `1140c1d`, A1 `fb8f3f7`; pausa por el viaje desde el 25/12; a la vuelta ← lo que falle en el viaje, I2b e I2c; después, T2 página de la tarea, S4 (editar sin conexión) y 9f, en un orden a confirmar (decisiones en el brief).

## Estilo visual (decidido: par A)
Boceto de referencia: canvas "AGoals — Pantalla Hoy (claro y oscuro)" en claude.ai.
- **Pantalla Hoy:** la agenda es el centro (lista del día sin hora + planificación por horas 08-21 con línea de "ahora"). Columna lateral con los 3 próximos recordatorios y los 3 próximos eventos (los que haya; estado vacío "Aún no tienes recordatorios/eventos").
- Barra lateral: Hoy, Cofre, Calendario, Proyectos, Objetivos, Ideas. Botones "Recomendación" (secundario) y "Nueva tarea" (primario).
- **Tipografía:** títulos y números grandes en **Fraunces**; todo lo pequeño en **Inter** con cifras tabulares, mínimo 12 px.
- Tarjetas de bordes redondeados (~18 px), sombra suave. Dorado solo como acento.
- Chips de prioridad distintos en luminosidad, no solo en color: ALTA (sólido oscuro/rojizo), MEDIA (beige dorado), BAJA (contorno).
- Tareas planificadas en beige y eventos en azul marino (invertido en oscuro), con la etiqueta TAREA/EVENTO.

### Tokens (variables CSS; los valores son los del boceto y pasan 4,5:1 en todo texto)
| Token | Claro | Oscuro |
|---|---|---|
| bg | #F3ECDD | #101826 |
| side | #ECE2CE | #0C121D |
| card | #FBF7EE | #172236 |
| line | #DDD0B5 | #26334B |
| sel (día seleccionado en el calendario; 2a) | #ECE2CE | #141D30 |
| tx | #2B2418 | #EDE3D0 |
| mut | #655942 | #A9A08C |
| acc / acc-tx | #8A6A3A / #FFFFFF | #D8C3A0 / #17202F |
| gold (iconos) | #A9803F | #D8C3A0 |
| alta bg / tx | #8C3B24 / #FFFFFF | #EBB8A1 / #34150A |
| media bg / tx | #E6CF9C / #4A3A12 | #CDB98A / #2A2310 |
| baja borde / tx | #8F8366 / #5A4F39 | #6F7A92 / #C9C1AF |
| tarea bg / tx | #E9DABB / #33290F | #24334F / #EDE3D0 |
| evento bg / tx | #243350 / #F3ECDD | #D8C3A0 / #17202F |
| ahora / tx | #B5452B / #FFFFFF | #F08A6A / #2A1007 |

## Pulido 2 (plan del 12/11; las tres fases hechas)
- **9f Vista de día** (aparte, opcional; plan con opusplan): vista de cualquier fecha, con tareas y horas como Hoy (idea de Felipe, P4 de 9c). `/api/tareas/agenda` ya recibe la fecha (`['agenda', fecha]`); falta decidir cómo acepta otra fecha `HoyPage`, que asume «hoy» (línea de ahora, «Agendar para hoy», próximos), y cómo se llega desde el calendario.
- **A Futuro:**
  - Lectores de pantalla (recortado de 2b, ~35 archivos): avisos de los diálogos de vincular, ideas, recordatorio y eventos (la región `status` de la página queda `aria-hidden`), banner de vencidos bajo un diálogo y `EstadoIcono`.
  - Mover el quiebre de la barra lateral de `md` a `lg` en `Layout.tsx` (arregla el salto de la semana entre 768 y 894 px; cambia toda la app).
  - Plegar horas vacías en Hoy y en la semana (un evento nocturno estira el rango a 00–24).
  - Mostrar el proyecto/objetivo en las filas de Hoy (8.4b lo dejó fuera); filtro de vínculo del Cofre con búsqueda si la lista de proyectos crece.
  - `useCofre` y `useRecomendacion` siguen con la consulta directa de `['proyectos']`/`['objetivos']` (2c los dejó fuera a propósito); pasarlos a `useListasVinculo` si se toca alguno.
  - Suite lenta con timeouts intermitentes bajo carga (con `--maxWorkers=2` y timeouts de 60 s pasa entera; el fallo de `HojaIdea` era una carrera del test, corregida en `2b06bed`): probar reusar jsdom (`pool: 'vmThreads'` o `isolate: false`).
- **Descartado (12/11):** selector de hora propio, % de progreso en objetivos, hora del aviso parametrizable, evento y recordatorio en un paso, campana de recordatorio en el calendario y ampliar la tarjeta «Próximos» (3, intencional). **21/12:** widgets de Android (exigen app nativa).
