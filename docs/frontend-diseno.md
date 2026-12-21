# AGoals: decisiones de diseño del frontend (rebanadas 8 y 9)

> Fijadas el 7/11/2026; actualizadas el 20/12/2026 (hecho hasta 5c, 8.3c y los Pulidos 2 y 3; eventos recurrentes completos; login completo (backend L1a `6a2ec6e`, L1b `56fb197`, L2 `57c33da`; frontend F1 `2147306`); fase 0 del despliegue cerrada: P0, D1 `a7cb6d5`, D2 `eeb1053`, D3 `dd81ce5` (en `agoals.vercel.app`) y D4 `617a541` (`docs/despliegue.md`); fase 1: M1a `43e1c9b` (navegación móvil y 44 px) y M2 `7c2ec58` (PWA); ver el orden de rebanadas). Complementa a `agoals-brief.md`; si se contradicen, avisar.

## Stack
- Vite + React + **TypeScript (strict)**.
- TanStack Query (datos del servidor; polling de `/recordatorios/vencidos` con `refetchInterval`, hecho en 8.5a).
- React Router.
- Tailwind + shadcn/ui (componentes copiados al repo, no librería opaca).
- date-fns (todo el manejo de fechas en `src/lib/fechas.ts`, con tests).
- react-hook-form (zod solo si hace falta). Se instala en 8.2a.
- `@radix-ui/react-dialog` (vía el Dialog de shadcn): aprobada para 8.2a, por el foco y la accesibilidad de los diálogos.
- `@radix-ui/react-dropdown-menu` (vía el DropdownMenu de shadcn): aprobada para 8.2b, por el teclado y los roles ARIA del menú de acciones de cada tarea.
- Vitest + Testing Library.
- Fuentes autoalojadas con paquetes `@fontsource` (Fraunces e Inter).
- **Lista cerrada de dependencias:** cualquier otra requiere aprobación de Felipe.
- Descartados: Next.js, Redux/Zustand, MUI/Ant, axios, generar tipos desde OpenAPI (exigiría springdoc en el backend).

## Conexión con el backend
- Proxy de desarrollo de Vite: `server.proxy['/api'] -> http://localhost:8080`. El frontend usa rutas relativas. No hay CORS ni cambios en Spring.
- En producción (D3 `dd81ce5`, en `https://agoals.vercel.app`): `frontend/vercel.json` reenvía `/api/(.*)` al backend de Cloud Run con `routes` (destino `${AGOALS_BACKEND_URL}`, cabecera `x-agoals-origen` con `set` desde `$AGOALS_SECRETO_ORIGEN`, sin caché: `respectOriginCacheControl: false` y `x-vercel-enable-rewrite-caching: 0`) y `rewrites` manda el resto a `/index.html` excluyendo `/api` con un lookahead. Mismo dominio, sin CORS; las dos variables, solo en Production (Preview no llega al backend). Detalle en `CLAUDE.md` («D3») y en `claude/plan-despliegue.md` del proyecto.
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
- **Cambiar la madre:** campo "Madre" solo en edición (`CampoMadre` + `SelectorMadre`, botón "Cambiar", "Sin madre" primero). Candidatas (`candidatasMadre`): abiertas más la madre actual, sin la propia ni sus descendientes. Sin tocar el campo el PUT reenvía el `padreId` original (`aRequest(valores, original, padreId)`: `undefined` = sin tocar, `null` = sin madre). Escape con la lista abierta cierra solo la lista, también con el foco fuera de ella (2b).

## Borrar con subtareas (5d `dc6c3c1`; 8.2e `be0913b`)
- **Backend:** `DELETE /api/tareas/{id}?subtareas=borrar|conservar` (204). Sin el parámetro y con subtareas: 409 con el título; valor inválido: 400. Todo en una transacción. `borrar` elimina la tarea y sus descendientes (recordatorios por cascada de la base); `conservar` reasigna y persiste (flush) las subtareas directas al padre de la tarea ANTES de borrar, porque `padre_id` tiene `ON DELETE CASCADE` (lo cubre un test contra Postgres real).
- **Frontend (`ConfirmarBorradoDialog`):** con subtareas dice "«X» tiene N subtareas" (todos los niveles, de `['tareas','todas']`, `descendientesDe` a prueba de ciclos) y ofrece "Conservar" (por defecto) o "Borrar también las subtareas" (destructiva). Mientras consulta confirmar está deshabilitado; si la lista falla cae al diálogo simple; un 409 refresca la lista. Invalida `['agenda']`, `['tareas']` y `['recordatorios']`.

## Posponer (8.2c; commit `2a78695`)
Sin cambios de backend (ya aceptaba `{fecha}`). `PosponerDialog` (montado una vez en `DialogosAcciones`; desde el menú o el diálogo de edición), solo para tareas abiertas con fecha (`puedePosponer`):
- **Mañana:** manda `hoy + 1`; solo si la fecha actual es anterior a mañana. **Elegir fecha:** `input type="date"` con mínimo = max(fecha + 1, hoy + 1). **Dejar sin fecha:** PUT con `fecha`, `horaInicio` y `horaFin` en null reenviando `estado` y `padreId` (`requestSinFecha`); no suma `veces_pospuesta`.
- Si falla, el diálogo queda abierto con el error; con una mutación en curso no se puede cerrar.

## Recomendación (8.3; commit `f2d0052`)
- Botón "Recomendación" en el encabezado de Hoy: diálogo con tareas abiertas sin fecha o atrasadas. Orden (Prioridad / Antigüedad) con botón de sentido en palabras; filtro Todos / Proyecto / Objetivo (búsqueda en el cliente, chip con "×"; uno a la vez).
- Filas: "Sin fecha" / "Atrasada desde <día>", chip de prioridad, proyecto u objetivo, subtareas anidadas de vista previa. Agendar: "Agendar «título» para hoy" y "Incluir N subtareas" (todos los niveles; marcado). Aviso "«X» agendada para hoy (con N subtareas)"; el diálogo sigue abierto. Región `role="status"` propia (Radix deja la página con `aria-hidden`).
- **Incluir próximos N días (5c backend `c3ff1dc` + 8.3c `7a3dd9e`):** interruptor (`role="switch"`) «Incluir tareas de los próximos días» con selector 7/14/30; apagado por defecto, no se guarda, empieza en 7. `useRecomendacion` guarda `horizonte` y manda `hasta = hoy + N` (en la clave; `undefined` si está apagado). El servidor añade AL FINAL las abiertas con fecha en (hoy, hasta], nunca anidadas como hijas (una madre futura es raíz y lleva sus hijas sin fecha/atrasadas). Filas: «Para el <día corto>» con `CalendarClock` (`esFutura`). Vacío: «No hay tareas para recomendar ni para los próximos N días.»

## Cofre (8.3b; commit `a33fcce`)
Inventario de **todas** las tareas, sin cambios de backend (`GET /api/tareas`; filtros, orden y anidado en el cliente; clave `['tareas','todas']`). Vista por defecto: abiertas sin fecha ("Volver a la vista por defecto" restablece todo).
- **Filtros (AND):** fecha (todas / con / sin / atrasadas / futuras / rango inclusivo; las sin fecha quedan fuera del rango), estado (abiertas por defecto), prioridad, vínculo directo (suelta / de un proyecto / de un objetivo; `<select>` nativos) y título (sin tildes ni mayúsculas).
- **Orden:** fecha (sin fecha al final), prioridad (alta primero) o antigüedad, con botón de sentido; al cambiar de orden el sentido vuelve al natural. Por defecto prioridad desc; desempate por id.
- **Accesos rápidos:** hasta 3, de una dimensión (Sin fecha, Con fecha, Atrasadas, Futuras, Prioridad alta/media, Sin prioridad, Pendientes, En progreso, Sueltas); pulsar uno reemplaza solo su dimensión y, si ya está activo, la devuelve a neutro. Por defecto: Sin fecha, Atrasadas, Prioridad alta. Se eligen en "Más filtros" y se guardan en `localStorage['agoals:cofre:anclados']` (los filtros no se persisten).
- **Subtareas anidadas:** una hija que cumple se anida bajo su madre si esta también cumple; si no, sube a raíz con "Subtarea de «madre»"; "+N subtareas ocultas por el filtro". A prueba de ciclos y padres inexistentes.
- **Acciones:** las de Hoy más "Agendar para hoy" en abiertas sin fecha, atrasadas o futuras (sin subtareas candidatas agenda directo; con candidatas abre un diálogo con "Incluir N subtareas"; `subtareasCandidatas` replica la regla del backend). "Nueva tarea" en el encabezado.
- **Chips de filtros activos (P1b; `4ff8cc8`):** `<ul aria-label="Filtros activos">` con un chip por dimensión fuera de su neutro sin acceso rápido encendido; "×" la devuelve a neutro (la búsqueda no genera chip). "Más filtros (N)" sin "(0)". Textos de vacío: "No hay tareas con estos filtros: …", "No hay tareas abiertas." y "No hay tareas sin fecha.". Al quitar un chip el foco pasa al que ocupa su lugar (2b).

## Aviso flotante y color-scheme (P1a; commit `1642c9a`)
- `components/Aviso.tsx` reemplaza el texto plano de Hoy y Cofre: burbuja abajo a la derecha (abajo y centrada en pantallas angostas) con entrada y salida cortas (`motion-safe:`), se cierra sola (6 s, salida de 200 ms por temporizador, no por `transitionend`), con "×", y se pausa con el mouse o el foco. Un aviso nuevo reemplaza al anterior.
- La región `role="status"` es única por página y siempre está en el DOM; los diálogos conservan la suya (Radix deja la página con `aria-hidden`). Queda sobre el overlay (`z-[60]`); el "×" frena `pointerdown` para no cerrar el diálogo modal.
- `color-scheme: light` en `:root` y `dark` en `.dark` (`index.css`): íconos de fecha y hora, scroll y desplegables nativos se ven bien en modo oscuro.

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
- **Entradas:** ítem «Proyecto y objetivo…» del `MenuAcciones` (Hoy y Cofre); botón en `TareaDialog` (abre ENCIMA; única vía para las tareas de la planificación por horas); y `TareasLigadas` en el detalle: «Quitar» por tarea y «Vincular una existente» (solo con el proyecto/objetivo abierto; si tiene otro, «se moverá»). Estado en `useAccionesTarea` (`pedirVinculo`, `vinculo`), montado una vez en `DialogosAcciones`.
- **Regla de capas:** `agenda/` importa de `jerarquia/` (`DialogosAcciones` → `VincularTareaDialog`) y `jerarquia/` ya importaba de `agenda/`. No hay ciclo mientras ningún archivo de `jerarquia/` importe `useAccionesTarea`, `DialogosAcciones`, `MenuAcciones` ni `TareaDialog`.

## Ideas (8.4c; commit `3548350`)
Página `/ideas`. Solo frontend, sin dependencias nuevas. Contrato (sin cambios): el PUT **reemplaza todo** (título, descripción, vínculo y conclusión) y no cambia el estado; `concluir` acepta `{conclusion}` opcional (vacío o ausente conserva la anterior; ya concluida = 409); `reabrir` es idempotente y conserva la conclusión; proyecto y objetivo a la vez = 400; borrar = 204 directo.
- **Datos:** `GET /api/ideas` completo, clave `['ideas']` (`useIdeas`); filtro y orden en el cliente, sin persistir (los filtros del backend no se usan). Los nombres del vínculo salen de `['proyectos']` y `['objetivos']` (con la lista sin cargar, «n.º N»).
- **Filtros (AND):** estado (Planteadas por defecto / Concluidas / Todas), vínculo (Todas / Sueltas / De un proyecto / De un objetivo, y un segundo `<select>` con «Cualquier…» o uno concreto; entran también los cerrados) y búsqueda sin tildes en título y descripción. El texto de vacío nombra los filtros activos. **Orden:** más recientes primero; una concluida se ordena por `fechaCierre` (si falta, por creación); en «Todas» se mezclan; desempate por id descendente.
- **Fila:** título, descripción, estado (texto e ícono), vínculo («Proyecto: X», «Objetivo: Y», «Suelta»), fechas y la conclusión entera. Menú: Editar, Concluir (solo planteadas), Reabrir (solo concluidas), Borrar.
- **`IdeaDialog`:** título obligatorio (recortado, ≤ 200), descripción y «Ligada a» (Ninguno / Proyecto / Objetivo con búsqueda). El vínculo vive como UN par `{tipo, id}` fuera del formulario: imposible mandar proyecto y objetivo a la vez. **La conclusión solo se edita si la idea ya tiene una o está concluida.** `aRequestIdea` manda SIEMPRE los cinco campos. Si la lista del tipo vigente carga o falla, el campo queda quieto y se reenvía el vínculo original: nunca un vínculo a ciegas. `ConcluirIdeaDialog` (sin texto no se manda cuerpo), reabrir directo con aviso y `BorrarIdeaDialog` simple.
- **`useAccionesIdeas`:** cuatro mutaciones con UN guard `useRef` liberado en `onSettled`. Toda mutación invalida `['ideas']`; 404/409 refrescan `['ideas']` y un 400 al guardar refresca además proyectos y objetivos. `invalidarTrasBorrado` también invalida `['ideas']` (con la clave literal, para que `jerarquia/` no importe de `ideas/`).
- **Capas:** `ideas/` importa de `jerarquia/`, `agenda/` y `cofre/estilos`; ninguno de ellos importa de `ideas/`.

## Ideas ligadas en el detalle (8.4d; commit `8c447ca`)
Tarjeta «Ideas ligadas» de **solo lectura** en el detalle de proyectos y objetivos. Solo frontend, sin dependencias ni cambios de `api/`, `types/` o `PaginaDetalle`.
- **Qué muestra:** ideas con vínculo DIRECTO (no las de los hijos), planteadas y concluidas, recientes primero; filas de solo lectura (título, estado, fecha, conclusión); límite 5 (`LIMITE_IDEAS_LIGADAS`) con «+N más» y «Ver todas en Ideas» (`/ideas?proyecto=N` o `?objetivo=N`; `IdeasPage` lo toma de `filtrosDesdeQuery` solo al montar). El error de la lista va dentro de la tarjeta.
- **Dónde vive:** `features/ideas/IdeasLigadas.tsx` + `ligadas.ts`; `ProyectoPage` y `ObjetivoPage` la montan en `secciones` (así `jerarquia/` no importa de `ideas/`); datos de `useIdeas`.

## Aviso de recordatorios vencidos (8.5a; commit `76719fd`)
Solo frontend, sin dependencias nuevas. Contrato (sin cambios): `GET /api/recordatorios/vencidos?ahora=` devuelve los no enviados con `fechaHora <= ahora` (por fecha e id, sin mirar el estado de la tarea) y `PATCH /api/recordatorios/{id}/marcar-enviado` (sin cuerpo, idempotente, 404 si no existe).
- **Dónde:** banner EN LÍNEA en el Layout (`<AvisoVencidos />` arriba del `<Outlet/>`), en todas las páginas; no usa el `Aviso` flotante de 6 s (se perdería si no estás mirando). Persistente hasta pulsar «Entendido» (sobrevive a recargar). Solo canal APP: avisa únicamente con la app abierta. Se marca como enviado SOLO al pulsar «Entendido» (decisión del 10/11; mostrarlo no lo marca).
- **Datos (`useRecordatoriosVencidos`):** clave `['recordatorios','vencidos']` SIN el instante; la `queryFn` llama a `ahora()` dentro. `refetchInterval` de 30 s (`INTERVALO_VENCIDOS_MS`), sin polling en segundo plano, `refetchOnWindowFocus` true solo aquí, `staleTime` 0; invalidar `['recordatorios']` la refresca. Un fallo del polling no se muestra.
- **Banner:** región `role="status"` `aria-live="polite"` siempre en el DOM (una región que aparece con su contenido no se anuncia). Una fila por recordatorio: texto (descripción o título de la tarea/evento con `useTituloRecordatorio`), «Para el <fecha y hora corta>» y «Entendido»; máximo 5 (`MAX_VENCIDOS_VISIBLES`) y «+N más pendientes». Un vencido de una tarea cerrada se muestra igual (ver `modelo-datos.md`).
- **«Entendido» (`useMarcarEnviado`):** una mutación a la vez (guard `useRef`); el éxito espera `invalidateQueries(['recordatorios'])`, así el guard sigue tomado hasta que la fila ya no está. Un error queda bajo esa fila; con 404 se refresca y la fila se va.

## Recordatorios: crear, editar y borrar (8.5b; commit `2780858`)
Solo frontend, sin dependencias nuevas. Contrato (sin cambios): `POST` y `PUT /api/recordatorios` (reemplazo completo: `tareaId`, `eventoId`, `fechaHora`, `canal`, `descripcion`), solo canal APP, máximo uno por tarea o evento (409), suelto con descripción obligatoria, 404 si ya no existe; si cambia el instante de `fechaHora`, `enviado` vuelve a false.
- **Un solo `RecordatorioDialog`** con la prop `destino`: `tarea`, `evento` (9d), `suelto` y `existente` (edición de una fila). Se monta solo mientras está abierto y no se cierra con una mutación en curso. Estado local, sin react-hook-form (son dos campos).
- **Modo tarea** (el de evento es igual, ver 9d): se consulta el recordatorio (`useRecordatorioDeTarea`, clave `['recordatorios',{tareaId}]`). Mientras carga o si falla («Reintentar») los campos y botones quedan deshabilitados: nunca se escribe a ciegas. Sin recordatorio: «Crear recordatorio»; con uno: «Guardar cambios» y «Quitar recordatorio» (inmediato). Cada acción es una llamada inmediata y el diálogo queda abierto (se cierra con «Listo»); el formulario se reinicia con `key` según el id (tras un 409 al crear pasa a editar; tras un 404 vuelve a crear).
- **Modo suelto y existente:** se cierra al guardar o borrar; borrar desde una fila pide confirmación dentro del mismo diálogo. La descripción es obligatoria (recortada) solo si no hay `tareaId` ni `eventoId`; el PUT conserva `tareaId`, `eventoId` y `canal` tal cual.
- **Valores por defecto (`recordatorioForm.ts`):** tarea con `horaInicio` → esa fecha y hora; solo fecha → ese día a las 09:00 (`HORA_POR_DEFECTO`); sin fecha, y todo suelto → mañana a las 09:00. Si el instante ya pasó: nota «Esa hora ya pasó: el aviso saldrá enseguida.», sin bloquear.
- **`useAccionesRecordatorio`:** una mutación (`crear|actualizar|borrar`) con guard `useRef` liberado en `onSettled`; el éxito espera `invalidateQueries(['recordatorios'])`; 404 y 409 refrescan y dejan el mensaje del servidor. En `lib/fechas.ts`: `aValorDatetimeLocal`, `deValorDatetimeLocal` (null si es inválido) y los `mensajeRecordatorio…`.
- **Dónde se abre (tareas):** ítem «Recordatorio…» del menú y botón en `TareaDialog`, solo en tareas **abiertas** (reusa `esTareaAbierta`). En la tarjeta «Próximos recordatorios» de Hoy: «Nuevo recordatorio» y «Editar» por fila (la tarjeta muestra solo los 3 siguientes sin enviar: un vencido o el cuarto no se edita desde ahí).

## Mover el recordatorio al posponer (8.5c; commit `e7aa911`)
- **`PosponerDialog`** consulta el recordatorio (`useRecordatorioDeTarea`); si existe, no fue enviado y la tarea tiene fecha, ofrece «Mover también el recordatorio (cae el …)», marcada por defecto, para «Mañana» y «Elegir fecha», con el instante nuevo de cada destino y «Seguirá vencido…» si queda en el pasado (se mueve igual). Desmarcada: «se queda donde está». «Dejar sin fecha» nunca lo mueve y lo avisa. Si la consulta falla, se pospone sin mover y una nota lo dice.
- **Cómputo:** `diasEntre` y `moverInstanteDias` (`addDays` local: conserva la hora de pared).
- **`useAccionesTarea.ejecutar(tipo, tarea, fecha?, recordatorio?)`:** PATCH y luego PUT de cinco campos (`requestMovido`); si el PUT falla, la tarea queda pospuesta y el aviso lleva el mensaje del servidor (sin reintento). Guard `enCurso` contra el doble clic.

## Calendario mensual (9a; commit `26c36bd`)
Solo frontend, sin dependencias nuevas ni backend. Grilla propia con date-fns, sin librería. Ruta `/calendario`, todo en `features/calendario/`.
- **Datos:** eventos con `useEventosEnRango` (`['eventos','rango',desde,hasta]`, rango de la cuadrícula, `keepPreviousData`; «Cargando…» sale de `isFetching`); tareas de `['tareas','todas']` filtradas por fecha en el cliente (CANCELADO oculto, HECHO atenuado). Cada fuente falla por separado.
- **Lógica pura (`calendario.ts`):** `elementosPorDia` (un tramo por día que toca un evento), orden (con hora por minuto de inicio, evento antes que tarea; sin hora por prioridad e id), `recortarParaCelda` (3 líneas; con más, 2 + «+N más»), `estadoDesdeUrl`, `diaDestino` (teclado). En `lib/fechas.ts`: `semanasDelMes` (lunes a domingo), `limitesDeSemana`, `sumarMeses`, `moverMesConservandoDia`, `parsearMes`.
- **URL:** `?mes=YYYY-MM&dia=YYYY-MM-DD`, derivados en el render (inválido = valor por defecto, sin reescribir la URL). Lo que cambia el mes hace push; cambiar solo el día dentro de la cuadrícula hace replace.
- **Clic en un día:** lo selecciona y el panel «Detalle del día» (solo lectura: hora, estado, prioridad, «Atrasada») muestra todo lo suyo; desde 2a baja hasta el panel si queda debajo. No navega a Hoy porque `HoyPage` no admite otra fecha (ver 9f).
- **Accesibilidad y aspecto:** `role="grid"` con roving tabindex; cada día es un botón con `aria-label` («martes 10 de noviembre, hoy, 2 eventos, 3 tareas»); flechas ±1 / ±7, Inicio/Fin, RePág/AvPág. Hoy en círculo `acc`, seleccionado con `--sel`; evento = rectángulo, tarea = píldora.
- **Responsive (container queries):** < 640 px marcas sin texto; 640–980 chips con título; ≥ 980 con hora. El panel va al lado solo con ≥ 1224 px de contenido; debajo, a todo el ancho.
- **Capas:** `calendario/` importa de `agenda/` (`horario`, `useAhora`, `useTodasLasTareas`, `EstadoIcono`); ningún archivo de `agenda/`, `jerarquia/`, `cofre/` ni `ideas/` importa de `calendario/`. Solo `useEventosEnRango` toca `@/api`.

## Calendario semanal (9b; commit `7f10dce`)
Solo frontend, sin dependencias nuevas ni backend. Mismo `/calendario`. `distribuirSolapes` (`agenda/horario.ts`) pasó a ser genérica (Hoy no cambia).
- **URL:** el mes sigue igual (`?mes=&dia=`); la semana es `?vista=semana&dia=YYYY-MM-DD` (`dia` inválido o ausente = hoy; `vista` desconocida = mes). El selector «Mes | Semana» hace push y lleva el día elegido en los dos sentidos; ‹ ›, «Hoy» y el teclado que sale de la semana hacen push, mover el día dentro hace replace. «Hoy» hace replace si la URL no cambia (`mismaBusqueda`).
- **Datos:** un solo `useEventosEnRango` con el rango de la vista y el `elementosPorDia` de 9a. `repartirDia`: a la franja «Sin hora» van las tareas sin hora y los eventos de 24 h o más; el resto, a la línea de tiempo, cortado en la medianoche. Un tramo 00:00–24:00 de un día se lee «Todo el día».
- **Grilla (≥ 560 px):** eje de 56 px; encabezado `sticky`; franja «Sin hora» de alto común; rango = unión de la semana (08–21 o más, `PX_POR_HORA_SEMANA` = 48); línea de ahora solo en hoy; bloques con container query. Evento = rectángulo (recto donde lo corta la medianoche), tarea = píldora.
- **Accesibilidad:** cada día es un `role="group"` (no `grid`) con `etiquetaDia`; solo los 7 encabezados son controles, con roving tabindex (← →, Inicio/Fin, RePág/AvPág). Desde 9c los bloques de evento son botones. Sin panel de detalle en la semana.
- **< 560 px:** `ListaSemana` (7 secciones con `FilaDetalle` de 9a). Las dos variantes están en el DOM y una se oculta por container query (los tests usan `within`).

## Eventos: crear, editar y borrar (9c; commit `ffa1562`)
Solo frontend, sin dependencias ni backend. Carpeta `features/eventos/` (`formularioEvento.ts`, `useAccionesEvento.ts`, `EventoDialog`, `BorrarEventoDialog`, `DialogosEvento`); `calendario/` importa de `eventos/`, nunca al revés. `agenda/useRecordatorioDeEvento.ts` (`['recordatorios',{eventoId}]`, `staleTime 0`) lo reusa 9d. `lib/fechas.ts` suma `partesLocales`, `deFechaYHoraLocal`, `minutosEntre`, `sumarMinutos`, `esDeDiasCompletos`, `formatearRangoEvento`, `esHoraValida` y los `mensajeEvento…`.
- **Formulario:** título (≤ 200, trim), fecha y hora separadas y «Todo el día» (00:00 del primer día a 00:00 del siguiente al último). Mover el inicio arrastra el fin (conserva la duración). Errores: fin > inicio, último día ≥ primero; título y fechas a la vez. El PUT manda siempre los 5 campos.
- **Entradas:** «Nuevo evento» (día elegido: hoy → próxima hora en punto, 1 h; otro día → 09:00–10:00) y «Agregar evento» en «Detalle del día». Filas, bloques y chips son botones de edición: `<button class="absolute inset-0">` hermano vacío con `aria-label` «Editar evento: …».
- **Atajos de mouse:** clic en un chip ancho del mes (≥ 640 px) selecciona el día y abre el evento; clic en un hueco de la semana redondea hacia abajo a 30 min (`horaDesdePosicion`), 1 h; en «Sin hora» abre «Todo el día». `esClicEnHueco` ignora `button, [data-bloque], [data-evento-id]`. Solo mouse; el equivalente accesible es «Nuevo evento».
- **Borrar:** confirmación sobre la edición que consulta el recordatorio (si falla igual deja borrar), foco inicial en Cancelar; 404 → «El evento «X» ya no existía».
- **Mutaciones:** `useRef` anti doble envío liberado en `onSettled`; el diálogo se cierra DESPUÉS de `await invalidateQueries`. Tras crear, el calendario va al día del evento (replace si ya es visible, push si no; desde p3c también cambia de mes); tras editar solo navega si el evento queda fuera de lo que se ve (p3c).
- **Foco al cerrar:** `dialog.tsx` lo devuelve; estos diálogos conservan su `preventDefault` y `alCerrarFoco` a mano (`DialogosEvento`).

## Recordatorios de evento (9d; commit `1da4b2e`)
- Reusa `RecordatorioDialog` (8.5b) con el destino `{ tipo: 'evento', evento }` (el evento GUARDADO). Única entrada: «Recordatorio…» en `EventoDialog`, solo en edición, abierto ENCIMA (lo escrito se conserva); la etiqueta muestra el aviso existente («Recordatorio: <fecha>»). 40 px (44 en móvil).
- `ContenidoTarea` y `ContenidoEvento` envuelven a `ContenidoConsultado` (`ConsultaRecordatorio` es el tipo común de los dos hooks). Estado en `useAccionesEvento`, montaje en `DialogosEvento`, foco de vuelta a `disparadorRecordatorio`.
- **Hora por defecto** (`valorInicialEvento`): `MINUTOS_AVISO_EVENTO` = 60 min antes; de días completos, su primer día a las 09:00.
- **Capas:** `eventos/` importa de `agenda/`; nunca al revés.

## Mover el recordatorio al mover el evento (9e; commit `d949a6b`)
- Al guardar un evento cuyo INICIO cambió (instantes, no textos) con un recordatorio no enviado: casilla «Mover también el recordatorio (cae el …)», marcada por defecto, con «Quedará el …» (y «Seguirá vencido…» si ya pasó). Si se desmarca, se respeta (D2).
- Conserva la DISTANCIA al inicio: `instanteMovido` (`eventos/moverRecordatorio.ts`); `inicioIso(valores)` es la única definición del inicio.
- `guardar(request, recordatorio?)`: PUT del evento y DESPUÉS PUT del recordatorio (`requestMovido`); fallo parcial sin reintento, con el mensaje en el aviso. Invalida `['eventos']` y, si intentó mover, `['recordatorios']`.
- `Guardar` espera la consulta solo si cambió el inicio; si falla, guarda sin mover y lo avisa antes (D1).

## Pulido 2a: aspecto y tema (commit `eed9465`)
Solo frontend, sin dependencias ni backend. 1358 tests (88 archivos).
- **Tema manual:** `app/tema.ts` (puro) y `app/useTema.ts`; `localStorage['agoals:tema']` = `claro` | `oscuro` (ausente o inválida = sistema). `BotonTema` en `Layout.tsx` cicla Sistema → Claro → Oscuro. Sin parpadeo: script inline en `index.html` con la misma lógica; `tema.test.ts` lo ejecuta en jsdom y lo compara con `esOscuro`.
- **Calendario:** token `--sel` (claro `#ece2ce`, oscuro `#141d30`) para el día elegido; tras un clic de mouse en un día del mes, `scrollIntoView({ block: 'nearest' })` lleva al panel «Detalle del día» (no con teclado). `DetalleDia` conserva `hover:bg-side`.
- **Táctil:** los `max-sm:h-11` de 2a los reemplazó M1a.

## Pulido 2b: foco, avisos y errores (commits `fea13c6` y `6666020`)
Solo frontend, sin dependencias; dos tandas. 1398 tests (90 archivos).
- **Tres reglas, sin store ni contexto:** (R1) un error se muestra solo donde nació; (R2) se limpia al reintentar, cerrar, cancelar, cambiar el dato que lo causó o con «×»; (R3) un fallo parcial es un aviso persistente (`useMensajeTemporal.mostrar(texto, { persistente: true })`: sin temporizador, borde `border-alta`; un temporal no lo reemplaza), no un error. `useAccionesTarea` separa `error` de `posponer.error`; `ErrorEnLinea` acepta `alDescartar`.
- **Foco y teclado (`6666020`):** `dialog.tsx` devuelve el foco al elemento activo al abrir (respeta el `preventDefault` del consumidor); `PanelFiltros` enfoca el chip vecino al quitar uno; `agenda/useEscapeParaCerrar.ts` cierra los selectores con Escape aunque el foco esté fuera.

## Pulido 2c: foco desde «⋯» y limpieza técnica (commits `c56d5ad` tanda A y `f9ec6bc` tanda B)
Solo frontend; A: 1415 tests (91 archivos), B: 1422 (94).
- **Foco desde «⋯» (A):** `ui/retornoFoco.ts` (`recordarDisparador` / `tomarDisparador`, un solo uso); `dialog.tsx` usa `tomarDisparador() ?? document.activeElement`. Límite: el diálogo debe montarse en el mismo ciclo que el `onSelect`. H3: `invalidarTrasBorrar(eventoId)` evita un `GET` sobrante al borrar un evento.
- **Limpieza (B):** `components/Campo.tsx`, `BuscadorTareas` compartido, `esAbierto` en `jerarquia/tipos` y `jerarquia/useListasVinculo.ts` (`useProyectos()`, `useObjetivos()`; `useCofre` y `useRecomendacion` conservan su consulta directa).

## Pulido 3: revisión de usabilidad y sus arreglos (p2d `69d5fcf`; p3a `646228b`; p3b `0bd4cf1`; p3c `df3310c`)
Solo frontend, sin dependencias, backend ni migraciones. p2d: limpieza de 3 líneas en `VincularTareaDialog`. Tests: p3a 1449 (95 archivos), p3b 1504 (96), p3c 1534 (97); lint, build y `scripts/smoke-test.ps1` OK; manuales con Playwright (`.playwright-mcp/informe-p3a|p3b|p3c.md`).
- **Revisión (15/11):** `docs/casos-de-uso.md` (20 casos, C01–C20; datos `ZZ-uso`) recorridos por claudito con Playwright: 42 hallazgos en `.playwright-mcp/hallazgos-uso.md` (H-01…H-42): 0 altos, 11 medios, 31 bajos (usabilidad 20, foco 10, texto 5, visual 3, móvil 4).
- **p3a:** H-02, H-05 a H-09 y H-13: avisos «para hoy / para mañana», aviso del recordatorio conservado, hora por defecto 09:00 pasada → próxima hora entera, «Marcar como cancelada». `ui/focoRespaldo.ts` (`enfocarRespaldo`) lleva el foco al `<h1 data-foco-respaldo tabIndex=-1>` cuando se pierde.
- **p3b (15 hallazgos):** `focoRespaldo.ts` suma `vecinoDe(atributo, valor)` y `enfocarDespues(selectores)` (reintenta ~0,5 s mientras el destino está deshabilitado; si no, cae al encabezado); el foco se mueve en el `onSuccess`, nunca ante un error. Cubre H-16, 20, 21, 25, 37, H-32 (foco al campo de fecha con error), H-33 (`preventScroll` en el respaldo de `DialogosEvento`) y H-07 (`h1` en cada página). Textos: H-15, 17, 23, 24, 28, 35. H-38: overlay `dark:bg-black/60`.
- **p3c (4 hallazgos):** H-30 la semana abre en la zona útil (`minutoInicialSemana`; una vez por semana mostrada, nunca al abrir/cerrar diálogos). H-36 banner de vencidos `sticky top-0 z-30` (hija directa de `<main>`), lista con scroll y `--alto-vencidos` en `<html>` para las cabeceras de la semana. H-34 el calendario cambia de mes al crear o editar un evento fuera del mes mostrado. H-31 `title` y `text-ellipsis` en el botón de edición.
- **Se mantienen por decisión:** subtarea sin fecha va al Cofre (H-10); «Subtarea de» solo si la madre queda fuera de la lista (H-11); búsqueda y accesos rápidos sin chips (H-12).
- **Hallazgos pendientes:** H-01, H-03, H-04 (Hoy y el bloque planificado), H-14 y H-26 (filtros de Cofre e Ideas en la URL), H-18, H-19, H-22, H-27, H-29 y H-42 (panel «Detalle del día» fuera de vista) y los móviles H-39, H-40 y H-41 (detalle en `.playwright-mcp/hallazgos-uso.md`). Además: «Entendido todos» (choca con «mostrar no es marcar»), animar el colapso del banner, teclado virtual real y banner en iOS (Safari no tiene *scroll anchoring*).

## Eventos recurrentes (backend `5417722`; frontend A `f5a79cb`, B `3e5749a`)
Entran en la v1. Una serie guarda la regla y MATERIALIZA eventos reales desde hoy en adelante (máx. 260; detalle en `modelo-datos.md`): semanal (varios días, cada 1 o 2 semanas) o mensual por día del mes (si falta, el último); final obligatorio (`hasta` o `repeticiones`); «Todo el día» no admite series (400). `POST /api/series-eventos`; `DELETE` y `PUT /api/eventos/{id}/serie` = esta ocurrencia y las siguientes (404; 409 si es suelta); el PUT/DELETE de siempre es «solo este». `EventoResponse.serieId` (null = suelto). En la UI «toda la serie» es **«Este y los siguientes»**: las anteriores no se tocan y pisa lo editado a mano. Se partió en A y B porque crear una serie sin poder borrarla de golpe sería una trampa.

**Frontend A (`f5a79cb`; plan `.playwright-mcp/plan-recurrencia-front.md`, informe `…/informe-recurrencia-front-a.md`).** Solo frontend, sin dependencias. 1641 tests (101 archivos). `types/serie.ts`, `api/series.ts` (`crearSerie`, `borrarSerieDesde`), `Evento.serieId: number | null`; `Alcance` y `ElegirAlcance` en `eventos/`.
- **«Repetir» (solo al crear, `RepetirCampos`):** No se repite / Cada semana (días + cada 1 o 2) / Cada mes (día del mes); final por fecha o por veces (1–260, `TOPE_OCURRENCIAS`); recordatorio de serie (`RecordatorioSerieCampo`: `{}` = 60 min, `minutosAntes` 0–10080 o ninguno). Se ocultan los campos de día: la serie cuenta desde hoy (`hoyDe(ahora)`) y el fin sale de las horas (fin < inicio = día siguiente). «Todo el día» y «Repetir» se excluyen con el motivo visible. Volver a «No se repite» restaura los días (`volverASuelto`). Valores por defecto la primera vez que se activa (final = +90 días).
- **Validación y creación:** `calcularSerie`/`fechasDeSerie` (`formularioSerie.ts`) COPIAN `GeneradorOcurrencias`: si cambia la regla del backend, cambian las dos. Vista previa «Se crearán N eventos, del … al ….»; `zonaHoraria()` manda el id IANA del navegador. `guardarSerie`: guard `enCurso`, invalida `['eventos']` y `['recordatorios']`, aviso `mensajeSerieCreada` (persistente con omitidos).
- **Borrar:** `BorrarEventoDialog` muestra `ElegirAlcance` solo con `serieId !== null`; «Este y los siguientes» = «Borrar todos», avisa que se borran sus recordatorios y no consulta recordatorio; foco inicial en «Cancelar». 404 → «ya no existía»; 409: invalida, `serieId: null`, `avisoYaNoEsDeSerieAlBorrar` y el diálogo queda abierto.
- **Indicador:** ícono `Repeat` + «Se repite» en `FilaDetalle`; «, se repite» en el nombre accesible del botón de edición; « (se repite)» en el `title` del chip del mes; sin ícono en chips ni bloques.
- **Capas:** `eventos/` importa de `agenda/`; `calendario/` de `eventos/`. Manuales A: casos 1–6, 10, 11 y 13 OK; H-41 pendiente (40 px en «Crear serie» y «Cancelar»).

**Frontend B (`3e5749a`; plan `.playwright-mcp/plan-recurrencia-front-b.md`, informe `…/informe-recurrencia-front-b.md`).** Solo frontend, sin dependencias. 1704 tests (102 archivos). `editarSerieDesde(eventoId, req)` en `api/series.ts` (`recordatorio` siempre viaja; `null` = quitar los pendientes).
- **Alcance al editar:** `ElegirAlcance` («¿Qué eventos se editan?») solo con `serieId !== null`; reemplaza la nota provisional y el alcance se deriva (`serieId` null ⇒ «este»). Con «Este y los siguientes»: sin campos de día (cada ocurrencia conserva el suyo), `HorasSerie`, `RecordatorioSerieCampo` en modo `editar`, sin casilla 9e ni «Recordatorio…», botón «Guardar todos». Se pisan título, descripción, prioridad y horas, también en las ocurrencias editadas a mano; el corte es por instante de inicio.
- **P6 (`motivoSinSiguientes`):** deshabilitado, con el motivo visible, si el evento guardado dura ≥ 24 h (hora de pared local con `minutosEntre`) o es de todo el día, o si «Todo el día» está marcado; un 22:00–01:00 sí se edita.
- **Recordatorio:** precarga con la distancia de ESTE evento (`precargaRecordatorioSerie`); fuera de 0..10080 → 60 con nota; uno ya enviado sirve de modelo; sin recordatorio → desmarcado, con el aviso de que se quitan los pendientes. Con la consulta cargando o fallida «Guardar todos» espera (hay «Reintentar»); `recSerie` es `null` hasta que el usuario toca algo.
- **`guardarSerieDesde`:** guard `enCurso`; éxito → invalida `['eventos']` y `['recordatorios']`, cierra, `mensajeSerieEditada` (persistente con omitidos: el backend NO borra ni mueve el pendiente cuyo nuevo instante ya pasó, «quedó como estaba») y `alGuardar(eventos[0])`; 404 → «ya no existía»; 409 (no alcanzable desde la UI, solo simulado) → `serieId: null`, `avisoYaNoEsDeSerieAlEditar` y el diálogo sigue abierto en «solo este».
- **Notas:** se asume que la zona de la serie es la del navegador; `EventoDialog.tsx` tiene 651 líneas (si crece, extraer `useAlcanceEdicion`).

## Login en el frontend (F1; commit `2147306`)
Sobre el backend L1a/L1b/L2 (contrato en el brief y `CLAUDE.md`). Sin dependencias ni backend. 1791 tests (109 archivos).
- **`api/client.ts`:** toda escritura lleva `X-XSRF-TOKEN` leído de `document.cookie` en cada petición; sin cookie, antes `pedirCsrf()` (GET `/api/auth/csrf`, una promesa compartida que se libera al resolverse o fallar). Un 403 en una escritura: `pedirCsrf` y reintento UNA vez (P2). Un 401 fuera de `/api/auth/*` avisa a los oyentes de `alPerderSesion` y lanza el `ApiError` (P3). `api/auth.ts` (login, logout, yo, csrf), `types/usuario.ts`.
- **`features/sesion/`:** `useSesion` (`['sesion']` → `/yo`; un 401 es `null`, no error; `staleTime` infinito); `RequiereSesion` envuelve al `Layout` y no monta páginas hasta que `/yo` responda (carga → `PantallaCargando`; `null` → `/login?volver=`; red/5xx → «Reintentar», P6); `VigiaSesion` (en `App`, fuera de las rutas) se suscribe a `alPerderSesion` y llama a `cerrarSesionLocal`; `limpiar.ts`: `limpiarDatos` (como `clear()` pero conserva `['sesion']`, P5) y la marca de «salida voluntaria» para que «Salir» no deje `?volver=`; `volver.ts` (`volverSeguro`: ruta interna, sin `//`, `/\` ni `/login`).
- **`LoginPage` (`/login`, fuera del Layout):** email (`autoFocus`, `autocomplete=username`), contraseña, «Recordarme» marcada por defecto (P1, «30 días»), «Entrar»/«Entrando…»; error del servidor con `ErrorEnLinea`. 401 → vacía la contraseña y la enfoca (P4); 429 conserva todo y el foco vuelve a «Entrar». Al entrar: `limpiarDatos`, `['sesion']` y `volver` validado.
- **«Salir»** en la barra lateral (en móvil, en el encabezado desde M1a): logout y, salga bien o mal, limpia y va a `/login`.
- **Tests:** `src/test/setup.ts` fija una cookie `XSRF-TOKEN` de prueba (`test/csrf.ts`) porque 7 tests de `api/` usan el cliente real; `test/sesion.ts` (`conSesion`) siembra la sesión en `App.test`. Manuales con Playwright OK (`.playwright-mcp/informe-f1.md`).
- **Pendiente conocido:** un 401 tardío de una petición anterior al login podría cerrar la sesión nueva (ventana de segundos).

## Móvil: navegación y objetivos táctiles (M1a; commit `43e1c9b`)
Solo frontend, sin dependencias. 1804 tests (111 archivos). Resuelve H-39 y, en lo central, H-40.
- **Navegación:** debajo de `md`, el mismo `<nav aria-label="Secciones">` pasa a ser una barra inferior fija (`grid-cols-6`, ícono + etiqueta, `z-40`, alto `--alto-nav-movil` + `env(safe-area-inset-bottom)`). El encabezado móvil es una fila (AGoals · Tema · Salir) y el nombre de usuario queda oculto (solo `title`). `main` y el `Aviso` reservan el alto de la barra; `index.html` lleva `viewport-fit=cover`.
- **44 px por tipo de puntero, no por ancho:** `components/ui/tactil.ts` (`TACTIL` = `pointer-coarse:min-h-11`, `TACTIL_CUADRADO` suma `min-w-11`) en `Button` (default, sm, icon), `DropdownMenuItem`, la X de `dialog.tsx` y los controles hechos a mano («⋯», casilla de hecho, Mes/Semana, «Más filtros», X de chips y del `Aviso`); `components/ui/chip.ts` (`claseChip`); regla `@media (pointer: coarse)` en `index.css` para `input` y `select`. Se quitaron los `max-sm:h-11` sueltos. Con mouse no cambia nada; una tablet táctil también recibe los 44 px.
- **Pendientes:** casillas con etiqueta (accesos rápidos del Cofre, `AgendarDialog`, `PosponerDialog`, recomendación, «Recordarme»), bloques cortos de Hoy y celdas del calendario (alto por duración), zona segura real (M2), H-41 y H-42/H-29. `chip.ts` repite la constante de foco (tercera copia).

## PWA instalable (M2; commit `7c2ec58`)
Solo frontend; `vite-plugin-pwa` 2.0.0 (desarrollo, aprobada el 20/12). Instalada en el Android de Felipe el 21/12.
- **Service worker** (`vite.config.ts`, `generateSW`): solo la interfaz (precache de js, css, html, png y woff2), `navigateFallback` a `index.html` con `/api` excluido, sin `runtimeCaching`, sin `skipWaiting`: `/api` nunca pasa por el SW. Apagado en `npm run dev`; se prueba con `build` + `preview`.
- **Manifest:** «AGoals», standalone, colores `--bg`/`--side`; íconos `pwa-192`, `pwa-512` y `pwa-maskable-512` con el monograma «AG» de Felipe (original en `.playwright-mcp/icono-maestro.jpg`); `favicon.png` reemplazó al SVG de Vite; dos `theme-color` por esquema.
- **`app/AvisoVersionNueva`** (en `App.tsx`): franja «Hay una versión nueva» + «Actualizar»; nunca recarga sola; busca versión cada 60 min. `PantallaCargando` dice «Despertando el servidor…» a los 4 s; `RequiereSesion` muestra «Sin conexión» con status 0.
- **Vercel:** `headers` con `max-age=0, must-revalidate` para `sw.js`, el manifest e `index.html`. Emergencia (SW roto): desplegar con `selfDestroying: true`; un Instant Rollback NO alcanza (ver `docs/despliegue.md`).

## Orden de rebanadas
- Hechas (con su commit): 8.0 `07c1c25`; 8.1 `e9ba44d`; 8.2a `58d3df1`; 8.2b `fadac2b`; 8.3 `f2d0052`; 8.2c `2a78695`; refactor previo al cofre `1e3256f`; 8.3b Cofre `a33fcce`; 8.2d `ceab9d9`; 5d (backend) `dc6c3c1`; 8.2e `be0913b`; 8.2f `f195a8b`; 8.2g `c6afad8`; Pulido 1 (P1a `1642c9a`, P1b `4ff8cc8`); 8.4a `a388d07`; 8.4a2 `0655bf0`; 5e (backend) `f17aa98` (semántica en el brief); 5f (backend) `43ecec5`; 8.4a3 `9fd2703`; 8.4b `0417230`; 8.4c `3548350`; 8.4d `8c447ca`; 8.5a `76719fd`; 8.5b `2780858`; 8.5c `e7aa911`; 9a `26c36bd`; 9b `7f10dce`; 9c `ffa1562`; 9d `1da4b2e`; 9e `d949a6b` (con ella queda completa la fase 9); 5c (backend) + 8.3c `c3ff1dc` y `7a3dd9e`.
- Pulido 2: 2a `eed9465`; 2b `fea13c6`, `6666020`; 2c `c56d5ad`, `f9ec6bc`.
- Pulido 3 Revisión de usabilidad: hecha (p2d `69d5fcf`, p3a `646228b`, p3b `0bd4cf1`, p3c `df3310c`). 1534 tests de frontend (97 archivos).
- Eventos recurrentes (completos): backend `5417722` (845 tests de backend); frontend A `f5a79cb` y B `3e5749a` (1704 tests de frontend, 102 archivos).
- Login y multiusuario (17/11; detalle en el brief y `CLAUDE.md`): completo: backend L1a `6a2ec6e`, L1b `56fb197`, L2 `57c33da`; frontend F1 `2147306` (1791 tests, 109 archivos). Despliegue (plan en `claude/plan-despliegue.md`): P0 hecha (20/12), D1 backend listo para producción `a7cb6d5`, D2 backend en Cloud Run `eeb1053` y D3 frontend en Vercel `dd81ce5` (solo `frontend/vercel.json`; `api/client.ts` sin cambios: las escrituras sin cuerpo pasan el proxy sin 411) y D4 cierre `617a541` (`docs/despliegue.md`: operación, rotación del secreto, respaldos y revisión mensual); fase 1 adelantada (el viaje de Felipe es la prueba en el teléfono): M1a navegación móvil `43e1c9b` y M2 PWA `7c2ec58`; sigue M1b pulido móvil ← (último despliegue el jueves 24/12), luego offline (M4 lectura, M5 escritura) y la beta con cercanos.
- Opcional: 9f Vista de día (ver «Pulido 2»).

Sesiones con Sonnet; `/clear` entre rebanadas. Escritorio primero, móvil después (layout responsive desde el inicio, PWA más adelante).

## Estilo visual (decidido: par A)
Boceto de referencia: canvas "AGoals — Pantalla Hoy (claro y oscuro)" en claude.ai.
- **Pantalla Hoy:** la agenda es el centro (lista del día sin hora + planificación por horas 08-21 con línea de "ahora"). Columna lateral con los 3 próximos recordatorios y los 3 próximos eventos (los que haya; estado vacío "Aún no tienes recordatorios/eventos").
- Barra lateral: Hoy, Cofre, Calendario, Proyectos, Objetivos, Ideas. Botones "Recomendación" (secundario) y "Nueva tarea" (primario).
- **Tipografía:** títulos y números grandes en **Fraunces** (serif suave); todo lo pequeño (chips, horas, fechas, etiquetas) en **Inter** con cifras tabulares. Texto pequeño mínimo 12 px.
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
- **2a Aspecto y tema: hecha** (`eed9465`; ver su sección).
- **2b Foco, avisos y errores: hecha** (`fea13c6`, `6666020`; ver su sección). Lectores de pantalla quedó fuera (A Futuro).
- **2c Foco desde «⋯» y limpieza técnica: hecha** (`c56d5ad`, `f9ec6bc`; ver su sección).
- **9f Vista de día** (aparte, opcional; plan con opusplan): vista de cualquier fecha, con tareas y horas como Hoy (idea de Felipe, P4 de 9c). `/api/tareas/agenda` ya recibe la fecha (`['agenda', fecha]`); falta decidir cómo acepta otra fecha `HoyPage`, que asume «hoy» (línea de ahora, «Agendar para hoy», próximos), y cómo se llega desde el calendario.
- **A Futuro:**
  - Lectores de pantalla (recortado de 2b, ~35 archivos; un contexto de avisos en `Layout` o una región viva por diálogo): avisos de los diálogos de vincular, ideas, recordatorio y eventos (la región `status` de la página queda `aria-hidden`), banner de vencidos bajo un diálogo y `EstadoIcono`.
  - Mover el quiebre de la barra lateral de `md` a `lg` en `Layout.tsx` (arregla el salto de la semana entre 768 y 894 px; cambia toda la app).
  - Plegar horas vacías en Hoy y en la semana (un evento nocturno estira el rango a 00–24).
  - Mostrar el proyecto/objetivo en las filas de Hoy (8.4b lo dejó fuera); filtro de vínculo del Cofre con búsqueda si la lista de proyectos crece.
  - `useCofre` y `useRecomendacion` siguen con la consulta directa de `['proyectos']`/`['objetivos']` (2c los dejó fuera a propósito); pasarlos a `useListasVinculo` si se toca alguno.
  - Foco a `body` cuando la acción elimina el control usado: el Pulido 3 lo cubrió en Hoy, Cofre, Ideas, vínculos y recordatorios; revisar el resto al tocarlo. El retorno desde «⋯» depende de que el diálogo se monte en el mismo ciclo que el `onSelect`.
  - Hallazgos de usabilidad pendientes, móvil y «Entendido todos»: ver Pulido 3. Lo móvil que sigue pendiente, en «Móvil (M1a)».
- **Descartado (12/11):** selector de hora propio (basta el input nativo); % de progreso en objetivos (exige un endpoint); hora del aviso parametrizable; crear un evento con su recordatorio en un paso (dos llamadas no atómicas); campana de recordatorio en el calendario; el literal «N» del interruptor de 8.3c (corregido luego en p3b); la tarjeta «Próximos» limitada a 3 (intencional).
