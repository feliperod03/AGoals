# AGoals

App personal de agenda multifuncional: agenda diaria, calendario, objetivos, proyectos, ideas, centralizado.
Proyecto de uso propio y de aprendizaje de desarrollo con agentes. Prioridad: que quede usable y entendible, no completo.

## Stack
- Java 21, Spring Boot 4.1.x (Maven, wrapper `mvnw`), Spring Web MVC, Spring Data JPA, Validation
- Seguridad (instalada en L1b): `spring-boot-starter-security` y `spring-boot-starter-security-test` (test). Cualquier otra dependencia de backend requiere consultarla antes con Felipe.
- PostgreSQL 16 en Docker Compose, migraciones con Flyway
- Frontend: Vite + React + TypeScript (strict) en `frontend/`, separado del backend. Decisiones de diseño en `docs/frontend-diseno.md`. Tailwind v4 + shadcn/ui, TanStack Query, React Router, date-fns. TypeScript fijado en 6.x (`typescript-eslint` aún no soporta 7).
- Spring Boot 4 cambió paquetes y starters respecto a Boot 3: ante la duda, consulta la documentación de esta versión y no asumas APIs de Boot 3.

## Comandos
- Base de datos: `docker compose up -d` (parar: `docker compose down`)
- Correr la app: `./mvnw spring-boot:run` (en PowerShell: `.\mvnw spring-boot:run`). Con login hace falta la contraseña inicial del usuario 1; la primera vez se fija desde una variable de entorno (ver "Autenticación y multiusuario"):
  `$env:AGOALS_CLAVE_INICIAL = 'tu-contraseña'; .\mvnw spring-boot:run` (opcional: `$env:AGOALS_EMAIL_INICIAL = 'tu@correo.com'`; sin ella el email del usuario 1 es `yo@agoals.local`).
- Imagen de producción: `docker build -t agoals-backend .` (ver «Producción»). Despliegue del backend: `.\scripts\desplegar-backend.ps1`; respaldo de la base: `.\scripts\respaldo-db.ps1` (ver «D2»).
- Tests: `./mvnw test` (los que cargan el contexto de Spring necesitan la base de datos levantada). Ojo: con `AGOALS_CLAVE_INICIAL` puesta en la consola, `mvnw test` también fija la contraseña del usuario 1 en la base (es idempotente y nunca pisa un hash real).
- Prueba de humo de la API: `.\scripts\smoke-test.ps1` con la app corriendo (contra producción, con `-Raiz`; ver «D3»). Entra con `-Email`/`-Clave` o, si no se pasan, con `AGOALS_EMAIL_INICIAL` (por defecto `yo@agoals.local`) y `AGOALS_CLAVE_INICIAL`; sin contraseña sale con error. Ojo: cada ejecución suma 7 fallos al freno de intentos de la IP (ver "Freno de intentos de login").

### Frontend (desde `frontend/`)
- Instalar: `npm install`
- Desarrollo: `npm run dev` (http://localhost:5173; el proxy de Vite manda `/api` a `http://localhost:8080`, así que hay que tener el backend y la base levantados)
- Tests: `npm test` (Vitest; `npm run test:watch` para modo continuo). La zona horaria de los tests se fija en `vitest.config.ts` (Buenos Aires)
- Build (incluye el chequeo de tipos con `tsc`): `npm run build`
- Lint: `npm run lint`

## Frontend: convenciones
- Capas: componentes → hooks de `features/` → `api/`. Solo `api/` llama a `fetch`.
- Todo el manejo de fechas va en `src/lib/fechas.ts` (con tests). Nunca `toISOString()`: da UTC y desplaza el día.
- Idioma: interfaz en español. Código en inglés para lo técnico/genérico (`Button`, `ApiError`, `useTema`, `formatDate`) y en español para el dominio y lo que viene de la API (`Tarea`, `useAgendaDelDia`, `fechaHoraInicio`).
- Eventos recurrentes: `features/eventos/` tiene `RepetirCampos`, `RecordatorioSerieCampo`, `ElegirAlcance` y `formularioSerie.ts` (copia del generador de ocurrencias del backend: si cambia la regla allí, cambiar las dos); la API vive en `api/series.ts` y los tipos en `types/serie.ts`.
- Colores solo con los tokens de `src/index.css` (`bg-card`, `text-mut`, ...), nunca hex sueltos.
- Cada funcionalidad nueva lleva tests (Vitest + Testing Library).
- **Lista cerrada de dependencias.** Cualquier otra requiere consultarla antes con Felipe.
  - Aplicación: `react`, `react-dom`, `react-router-dom`, `@tanstack/react-query`, `date-fns`, `tailwindcss`, `@tailwindcss/vite`, `@fontsource/fraunces`, `@fontsource/inter`, `class-variance-authority`, `clsx`, `tailwind-merge`, `lucide-react`, `@radix-ui/react-slot`, `@radix-ui/react-dialog`, `@radix-ui/react-dropdown-menu`, `react-hook-form`, `tw-animate-css`.
  - Desarrollo: `vite`, `@vitejs/plugin-react`, `typescript`, `@types/node`, `@types/react`, `@types/react-dom`, `vitest`, `jsdom`, `@testing-library/react`, `@testing-library/jest-dom`, `@testing-library/user-event`, `eslint`, `@eslint/js`, `typescript-eslint`, `eslint-plugin-react-hooks`, `eslint-plugin-react-refresh`, `globals`, `vite-plugin-pwa`.
  - Aprobadas pero aún sin instalar: `zod` (solo si hace falta).
  - Descartadas: Next.js, Redux/Zustand, MUI/Ant, axios, generar tipos desde OpenAPI.

## Arquitectura (backend)
Monolito modular, organizado por dominio y con capas dentro de cada módulo:

```
com.agoals
├── tarea        (entidad, repository, service, controller, dto)
├── proyecto
├── objetivo
├── idea
├── evento
├── recordatorio
├── serie        (series de eventos recurrentes; orquesta evento y recordatorio)
└── usuario      (cuenta, login y sesión: entidad, repository, UsuarioService, SesionService, AuthController, SeguridadConfig y UsuarioActualDeSesion)
```

Reglas:
1. Dependencias en un solo sentido: controller → service → repository. Nunca al revés.
2. Un módulo no usa el repository de otro; pasa por su service.
3. Los controllers reciben y devuelven DTOs, nunca entidades JPA.
4. La lógica de negocio vive en los services. Los controllers solo validan formato y delegan.
5. El esquema se cambia SOLO con migraciones Flyway nuevas (`V2__...sql`, `V3__...sql`). Nunca editar una migración ya aplicada.
6. Hibernate está en `ddl-auto=validate`: las entidades deben coincidir con el esquema.

Dependencias entre módulos (en un solo sentido, sin ciclos de beans):
- `proyecto → tarea`: `TareaService` no conoce a `ProyectoService`; los métodos de tarea para proyecto/objetivo no validan que existan, lo hace quien llama.
- `tarea → ProyectoConsultaService` y `tarea → ObjetivoConsultaService` (solo lectura): `TareaService.crear` valida con ellos el `proyectoId` y el `objetivoId` del POST. Nunca `ProyectoService` ni `ObjetivoService` (ciclo). El PUT de tareas ignora esos dos ids: no cambia el vínculo.
- `proyecto ↔ objetivo` sería circular (Proyecto valida que su `objetivoId` exista; Objetivo necesita saber si tiene proyectos para el 409 al borrar). Se resuelve con `ObjetivoConsultaService`: un service de solo lectura (`validarExiste`) que usa únicamente `ObjetivoRepository` y `UsuarioActual`. Así `ProyectoService → ObjetivoConsultaService` y `ObjetivoService → ProyectoService`, sin ciclo.
- `serie → evento` y `serie → recordatorio`: `SerieEventoService` orquesta a `EventoService` y `RecordatorioService`; evento y recordatorio NO conocen a serie (la migración V3 ya está aplicada: no editarla).
- Las comprobaciones de jerarquía (padre existente, sin ciclos) están en `common.Jerarquia`; cada módulo pasa cómo buscar y qué excepción lanzar.

## Autenticación y multiusuario (decidido el 17/11)
- Objetivo: varios usuarios (Felipe y algunos cercanos; el despliegue público quedó descartado), cada uno con sus datos aislados.
- Sesión de Spring Security con cookie HttpOnly (sin JWT) y CSRF activado (token en cookie, cabecera en cada escritura). En producción el frontend y `/api` van bajo el mismo dominio (rewrite), así que sigue sin hacer falta CORS.
- El usuario actual sale de un componente `UsuarioActual` (nunca de un id fijo). Desde L1b la implementación es `usuario.UsuarioActualDeSesion`, que lee el principal (`UsuarioAutenticado`, con el id) de la sesión; si no hay usuario lanza `UsuarioNoAutenticadoException` (el filtro responde 401 antes). Los demás módulos dependen solo de la interfaz de `common`. Toda consulta y escritura filtra por ese id; un recurso de otro usuario responde 404, igual que uno inexistente.
- Endpoints (L1b): `POST /api/auth/login` `{email, clave, recordarme?}` (`recordarme` es opcional, false por defecto; ver "Remember-me") → 200 `{id, nombreUsuario, email}` (el id de sesión cambia); `POST /api/auth/logout` → 204; `GET /api/auth/yo` → usuario o 401; `GET /api/auth/csrf` → 204 y deja la cookie `XSRF-TOKEN`. Todo el resto de `/api/**` exige sesión: sin ella, 401 en JSON; CSRF ausente o inválido, 403 en JSON. El login es solo por email (sin distinguir mayúsculas ni espacios en los bordes); mismo mensaje si falla la contraseña o el email no existe.
- CSRF para la SPA (lo usa F1): antes de loguearse, `GET /api/auth/csrf`; leer la cookie `XSRF-TOKEN` y mandarla en la cabecera `X-XSRF-TOKEN` en cada POST/PUT/PATCH/DELETE, incluido el login y el logout. El login y el logout renuevan la cookie: releerla después de cada uno.
- Contraseñas con el `PasswordEncoder` delegado de Spring (BCrypt, hash `{bcrypt}...`). Al arrancar, si `AGOALS_CLAVE_INICIAL` está definida y el usuario 1 aún tiene el hash `sin-login-v1` de V2, se guarda el hash de esa contraseña (y, si está `AGOALS_EMAIL_INICIAL`, ese email recortado y en minúsculas). Nunca pisa un hash real; sin la variable la app arranca igual y avisa en el log. Nunca se loguean contraseñas.
- Cookie de sesión `AGOALS_SESION`: HttpOnly y SameSite=Lax. Secure se configura con `agoals.seguridad.cookie-segura` (variable `AGOALS_COOKIE_SEGURA`; false en desarrollo, true en producción) y afecta también a `XSRF-TOKEN`.
- Tests: los `@WebMvcTest` usan `@AutoConfigureMockMvc(addFilters = false)` (los filtros se prueban en `SeguridadIntegracionTest`, contra Postgres, sin mocks de `UsuarioActual`). Los tests de services con rollback importan `UsuarioActualFijoDePrueba` (siempre el usuario 1, solo en `src/test`).
- **Remember-me (L2)**: tokens persistentes (`PersistentTokenBasedRememberMeServices` + `JdbcTokenRepositoryImpl`, tabla `persistent_logins` de la migración V4; `username` guarda el email y tiene FK a `usuario(email)` con cascada). Solo se activa si el login manda `recordarme: true` (`SesionService` llama a `loginSuccess` a mano; el login es JSON, no formLogin). Cookie `AGOALS_RECORDARME`: HttpOnly, SameSite=Lax y Secure con `agoals.seguridad.cookie-segura`; dura `agoals.seguridad.recordarme.duracion` (variable `AGOALS_RECORDARME_DURACION`, 30d por defecto). La sesión (30 min) se recrea sola con esa cookie.
  - Código en `com.agoals.usuario`: `RecordarmeServices` (subclase de Spring), `TokensRecordarmeRepository`, `GraciaDeRotacion`. El filtro `RememberMeAuthenticationFilter` se arma a mano en `SeguridadConfig` (sin `http.rememberMe()`): así el login automático solo cambia el id de sesión y **no rota el token CSRF** (el configurer le pasaría la estrategia compartida, que sí lo rota; una escritura con la cookie, sin sesión y con `X-XSRF-TOKEN` válido funciona).
  - Cada token se rota en cada login automático (serie fija, token nuevo). **Gracia** (`agoals.seguridad.recordarme.gracia`, 60s): si llega el token anterior de una serie recién rotada, entra sin rotar ni escribir en la base. Cubre las peticiones paralelas (TanStack Query refetchea varias queries a la vez al volver a una pestaña tras 30 min). Fuera de la ventana, o con cualquier otro token, vale la semántica de robo de Spring: se borran todos los tokens del usuario y la petición sigue anónima (401, no 500). La "puerta" de F1 (esperar a `GET /api/auth/yo` antes de lanzar el resto de las queries) queda como mejora opcional, no como requisito.
  - El logout borra solo el token de ese dispositivo (no los de todos) y cancela la cookie, también si la petición trae solo la cookie. Todo login olvida antes el dispositivo recordado de esa cookie y, al crear uno nuevo, limpia los tokens vencidos de ese usuario.
  - La clave interna del remember-me es aleatoria en cada arranque (con tokens persistentes no va en la cookie ni protege nada fuera del proceso): no hay variable ni valor en el repo. Si algún día se pasa a `TokenBasedRememberMeServices` (cookie firmada), haría falta una clave fija y secreta.
- **Freno de intentos de login (L2)**, en memoria (`FrenoDeLogin`, dentro de `SesionService`, antes de consultar la base): cuenta fallos por (IP, email normalizado) y, aparte, por IP; ventana y bloqueo de 15 min, 5 fallos por par y 20 por IP (`agoals.seguridad.login.*`; el de IP se cambia con la variable `AGOALS_LOGIN_MAX_FALLOS_IP`). Bloqueado: 429 en JSON con "Espera N minutos" y cabecera `Retry-After`. Un login correcto reinicia el par, no la IP. Mapas LRU acotados (`max-entradas`) con limpieza; el reloj es un bean `Clock` que los tests reemplazan.
  - **IP real en producción (resuelta en D1; ver «Producción»).** El freno sigue usando `request.getRemoteAddr()` y nunca lee `X-Forwarded-For` a mano. En el perfil `prod`, la IP real es la primera de `X-Forwarded-For` (la que pone Vercel), que reemplaza `getRemoteAddr()` con `server.forward-headers-strategy=framework`, y solo después de comprobar la cabecera secreta de origen. En desarrollo y en los tests, `X-Forwarded-For` se ignora.
  - El smoke suma 7 fallos a la IP por ejecución (2 de las pruebas de login y 5 del freno): una tercera ejecución en 15 min con el umbral de 20 daría 429 en el login real. Esperar, reiniciar el backend o arrancarlo con `AGOALS_LOGIN_MAX_FALLOS_IP` más alto.
- Rebanadas: L1a `UsuarioActual` y aislamiento (hecha) → L1b login backend (hecha) → L2 sesión persistente y freno de intentos (hecha) → F1 login en el frontend (hasta entonces la interfaz recibe 401; lleva la casilla «Recordarme», que manda `recordarme`) → más adelante, altas de usuarios por invitación.

## Producción (D1: backend listo; D2: backend desplegado en Cloud Run)
Despliegue: backend en Cloud Run (`us-east4`, 1 vCPU, 1 GiB, escala a cero) y base en Neon Free (conexión directa con SSL); el frontend irá en Vercel (reenvía `/api/*` al backend y agrega una cabecera secreta; D3). Solo producción, sin entorno de prueba.
- **Imagen**: `Dockerfile` multietapa (build con `mvnw -DskipTests`, runtime `eclipse-temurin:21-jre-noble`, usuario no root, capas de Boot con `-Djarmode=tools extract --layers`). `docker build -t agoals-backend .` desde la raíz. Fija `SPRING_PROFILES_ACTIVE=prod` (si el despliegue olvida la variable, falla cerrada) y los flags de JVM en `JAVA_TOOL_OPTIONS` (`MaxRAMPercentage=75`, `UseSerialGC`, `ExitOnOutOfMemoryError`, zona horaria).
- **Perfil `prod`** (`application-prod.properties`): todo lo sensible entra por variables SIN valor por defecto, y si falta alguna la app no arranca. Variables (solo nombres): `DB_URL`, `DB_USER`, `DB_PASSWORD`, `AGOALS_SECRETO_ORIGEN` (≥ 32 caracteres), `AGOALS_CLAVE_INICIAL` y, opcional, `AGOALS_EMAIL_INICIAL` y `AGOALS_LOGIN_MAX_FALLOS_IP`; `PORT` lo inyecta Cloud Run (8080 por defecto). Pool de Hikari chico (3 conexiones, `minimum-idle=0`, `idle-timeout` y `max-lifetime` **en milisegundos**: Hikari no acepta sufijos como `60s`). `agoals.seguridad.cookie-segura=true`.
- **Filtro de origen** (`common.FiltroDeOrigen`, registrado en `common.ProduccionWebConfig`): solo existe si `agoals.seguridad.origen.secreto` está definida (nunca en desarrollo ni en los tests existentes). Rechaza con 404 sin cuerpo toda petición sin la cabecera `x-agoals-origen` o con un valor distinto; compara en tiempo constante y nunca loguea el secreto ni lo recibido. Va antes de todo (`HIGHEST_PRECEDENCE`), así que el rechazo ocurre antes de la sesión, el CSRF y el freno. En `prod` un bean (`SecretoObligatorioEnProd`) exige el secreto y su largo: sin él, no arranca.
- **IP real**: `ProduccionWebConfig` registra su propio `ForwardedHeaderFilter(false)` (con `server.forward-headers-strategy=framework`) en lugar del de Boot, porque el de Boot prefiere la cabecera estándar `Forwarded`, que un cliente podría falsificar. El propio solo lee `X-Forwarded-*` y toma la primera IP de `X-Forwarded-For`. NATIVE (`RemoteIpValve`) daría la IP de Vercel (la que agrega Google a la derecha), no la del visitante.
- **Máximo 1 instancia** en Cloud Run: el freno de login y la gracia del remember-me viven en memoria.
- **Regla de despliegue: primero el backend, después el push** del frontend.
- **Volver atrás desde S3b:** con una revisión del backend anterior a S3b, las tareas nuevas se crearían sin su vínculo y sin aviso (ignora `proyectoId` y `objetivoId`). Si se vuelve a una de esas, hay que volver atrás también el frontend.

### D2: backend desplegado en Cloud Run
- **Servicio**: `agoals-backend`, proyecto `agoals`, región `us-east4`. Su URL (`.run.app`) se obtiene con `gcloud run services describe agoals-backend --region=us-east4 --format="value(status.url)"`; no está escrita en el repo. Cuenta de servicio propia `agoals-run@agoals.iam.gserviceaccount.com`, sin roles de proyecto: solo `secretAccessor` en cada uno de sus 4 secretos.
- **Configuración**: 1 vCPU, 1 GiB, Startup CPU boost, facturación por petición (`--cpu-throttling`), 0 a 1 instancias, concurrencia 80, timeout 60 s, sonda de arranque TCP por defecto de Cloud Run. `--allow-unauthenticated` porque Vercel llama sin credenciales de Google: la protección es el filtro de origen (404 sin la cabecera secreta). Sin `--clear-env-vars`: `--set-secrets` ya reemplaza todos los secretos y el servicio no lleva variables en texto plano.
- **Imagen**: Artifact Registry `us-east4-docker.pkg.dev/agoals/agoals/backend:<hash de 12 del commit>`. El repositorio `agoals` es de etiquetas inmutables y su política de limpieza (`scripts/politica-limpieza-ar.json`) conserva las 3 versiones más recientes. Se construye en local (`--platform linux/amd64`) y se sube con `docker push`: no se usa Cloud Build.
- **Secretos** (Secret Manager, versión fija 1; las variables entran como secretos por nombre): `DB_URL` ← `agoals-db-url`, `DB_USER` ← `agoals-db-user`, `DB_PASSWORD` ← `agoals-db-password`, `AGOALS_SECRETO_ORIGEN` ← `agoals-secreto-origen`. `AGOALS_CLAVE_INICIAL` NO está en Cloud Run ni en Secret Manager: la contraseña del usuario 1 se fijó una vez arrancando la imagen en local contra Neon (el usuario 1 de producción es `yo@agoals.local`). Para fijarla de nuevo haría falta repetir ese arranque con la variable.
- **`DB_URL`**: `jdbc:postgresql://<host directo de Neon, sin -pooler>/<base>?sslmode=verify-full&sslfactory=org.postgresql.ssl.DefaultJavaSSLFactory&channelBinding=require`, con usuario y contraseña en `DB_USER` y `DB_PASSWORD`. Sin `sslfactory`, pgJDBC con `verify-full` busca `~/.postgresql/root.crt` y falla; con `DefaultJavaSSLFactory` valida con el almacén del JDK, que trae ISRG Root X1 y X2 (la cadena pública de Neon).
- **Desplegar**: commitear lo que entra en la imagen y correr `.\scripts\desplegar-backend.ps1`. La etiqueta es el hash del commit; el script se niega si hay cambios sin commitear en `src`, `pom.xml`, `mvnw`, `.mvn`, `Dockerfile` o `.dockerignore`, reusa la imagen si esa etiqueta ya existe, pregunta antes del push y del deploy, y deja el tráfico en la revisión más nueva. No lleva ningún secreto ni borra imágenes.
- **Volver a una revisión anterior**: `.\scripts\desplegar-backend.ps1 -Revisiones` las lista con su tráfico y `-VolverA <revisión>` manda el 100 % a una de ellas (pide confirmación). El siguiente despliegue normal vuelve a la última. Con 3 imágenes conservadas se puede volver a las 2 anteriores.
- **Rotar un secreto**: agregar una versión con `gcloud secrets versions add <secreto> --data-file=-` (valor por la entrada estándar y sin salto de línea final), cambiar el número de versión en `$Secretos` de `desplegar-backend.ps1`, desplegar y destruir la versión vieja. Desde D3, rotar `agoals-secreto-origen` hay que coordinarlo con Vercel, que manda esa cabecera (procedimiento en `docs/despliegue.md`, D4).
- **Respaldo**: `.\scripts\respaldo-db.ps1 [-Destino <carpeta>]` hace `pg_dump -Fc` con la imagen `postgres:16` hacia una carpeta fuera del repo (por defecto `$HOME\Documents\AGoals-respaldos`), con la fecha en el nombre, y lo comprueba con `pg_restore --list`. Pide la cadena libpq de Neon sin eco y verifica el SSL con ISRG X1/X2 exportadas de la imagen `eclipse-temurin`; si no las encuentra, se detiene (nunca baja a `sslmode=require`). Los respaldos llevan hashes de contraseñas y datos personales.
- **IP del freno de login**: probado directo contra `run.app` (con `Forwarded` fijo y `X-Forwarded-For` variable): el freno cuenta por la primera IP de `X-Forwarded-For` e ignora `Forwarded`. Que esa primera IP sea la del visitante detrás de Vercel queda por confirmar en D3.
- **Pendiente de D3**: comprobar en producción la IP real detrás de Vercel y el smoke completo (checklist en `.playwright-mcp/informe-d3.md`; ver «D3»).

### D3: frontend en Vercel
- **`frontend/vercel.json`**: `routes` manda `/api/(.*)` a `${AGOALS_BACKEND_URL}/api/$1` y fija (`set`) la cabecera `x-agoals-origen` desde `$AGOALS_SECRETO_ORIGEN` (pisa la que mande el cliente). `rewrites` manda todo lo demás a `/index.html` (React Router; el filesystem va antes) y **excluye `/api`** con un lookahead, para que un 404 del backend nunca se convierta en `index.html`. La URL `run.app` y el secreto no están en el repo.
- **Variables de Vercel, solo en Production** (por nombre): `AGOALS_BACKEND_URL` (la URL `run.app`, sin barra final) y `AGOALS_SECRETO_ORIGEN` (Sensitive; el mismo valor que el secreto `agoals-secreto-origen`). Preview no lleva variables: `/api` no llega al backend (Vercel deja el `$VAR` como texto literal y el filtro de origen responde 404). Proyecto de Vercel: raíz `frontend/`, preset Vite.
- **Sin caché de Vercel en `/api`**: la ruta lleva `respectOriginCacheControl: false` y `x-vercel-enable-rewrite-caching: 0`; además Spring responde con `no-store`.
- `src` de `routes` distingue mayúsculas porque el mismo archivo tiene `rewrites`. El proxy de Vercel espera hasta 120 s (el arranque en frío del backend, ~13 s, cabe).
- **Smoke contra producción**: `.\scripts\smoke-test.ps1 -Raiz https://<nombre>.vercel.app -Email <tu email>` con `AGOALS_CLAVE_INICIAL` (o `-Clave`). Usa la cuenta real (no hay usuario de prueba) y suma 7 fallos al freno de la IP. Sin `-Raiz` todo apunta a `localhost:8080`.
- Regla: primero el backend, después el push del frontend.

## Modelo de datos
Ver `docs/modelo-datos.md` (entidades, relaciones, enums y reglas) y la migración `src/main/resources/db/migration/V1__esquema_inicial.sql`.
Resumen de la idea central: una sola entidad `Tarea` cubre actividad de agenda, paso de proyecto y subobjetivo.
- `fecha` NULL = tarea sin agendar (de ahí sale la "recomendación" de proyectos)
- `fecha` sin horas = lista del día; `fecha` + `hora_inicio/hora_fin` = planificación por horas

## Convenciones
- Nombres del dominio en español (Tarea, Proyecto, Objetivo, Idea, Evento, Recordatorio); código técnico en inglés (Controller, Service, Repository).
- Enums de Java persistidos como texto: `@Enumerated(EnumType.STRING)`.
- Fechas: `LocalDate`/`LocalTime` para tareas; `OffsetDateTime`/`Instant` para eventos y recordatorios.
- Entidades JPA con constructor vacío y `equals/hashCode` basados en el id; sin `@Data` en entidades.
- Cada funcionalidad nueva lleva tests (service y controller como mínimo).

## Forma de trabajar (importante)
- Siempre propón un plan corto antes de escribir código y espera confirmación.
- Trabaja por rebanadas pequeñas (ver `docs/roadmap.md`): una rebanada por vez, con tests, y avisa cuando esté lista para revisar.
- No agregues dependencias ni cambies la arquitectura sin preguntar.
- Explica brevemente las decisiones no obvias: el objetivo del proyecto incluye aprender.
- Escribe siempre en español: mensajes, planes, informes y resúmenes finales.
- Un commit por rebanada, mensaje claro en español.
- Guarda siempre el plan completo en `.playwright-mcp/plan-<rebanada>.md` y, al terminar, el informe en `.playwright-mcp/informe-<rebanada>.md` (qué cambió, pruebas y lo que no pudiste probar), aunque el pedido no lo diga. Si el modo plan no te deja escribir, es tu primer paso tras la aprobación. Confirma que el archivo existe.

## Fuera de alcance en la v1
Microservicios, tareas y recordatorios sueltos recurrentes (los eventos recurrentes ya están hechos), registro abierto al público y recuperación de contraseña por correo (el login y el multiusuario sí entran; ver "Autenticación y multiusuario"), vista anual del calendario, notificaciones por correo (empezar con notificación dentro de la app).
