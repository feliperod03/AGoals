# Despliegue y operación de AGoals

Guía de operación de producción (fase 0, cerrada en D4). Complementa a `CLAUDE.md` («Producción», «D2» y «D3»), que tiene el
detalle técnico de cada pieza; aquí está el **cómo se opera**. Ningún valor secreto ni la URL `run.app` van en este archivo.

## Mapa rápido

| Pieza | Dónde | Nombre |
|---|---|---|
| Frontend | Vercel Hobby, raíz `frontend/`, preset Vite | proyecto `agoals` → `https://agoals.vercel.app` |
| Backend | Cloud Run `us-east4`, 0–1 instancias, 1 vCPU, 1 GiB | servicio `agoals-backend`, proyecto GCP `agoals` |
| Imágenes | Artifact Registry (etiquetas inmutables, conserva 3) | `us-east4-docker.pkg.dev/agoals/agoals/backend:<hash 12>` |
| Secretos del backend | Secret Manager, versión fija en `$Secretos` de `scripts/desplegar-backend.ps1` | `agoals-db-url`, `agoals-db-user`, `agoals-db-password`, `agoals-secreto-origen` |
| Variables de Vercel | Solo Production | `AGOALS_BACKEND_URL`, `AGOALS_SECRETO_ORIGEN` (Sensitive) |
| Base | Neon Free, `aws-us-east-1`, Postgres 16, conexión directa | proyecto `agoals` |
| Respaldos | Fuera del repo | por defecto `$HOME\Documents\AGoals-respaldos` |

Todo se corre desde PowerShell en la raíz del repo, con `gcloud` apuntando al proyecto `agoals` y Docker Desktop abierto.

Dos cosas que conviene tener presentes en cualquier operación:
- **Cada despliegue del backend arranca una instancia nueva:** se pierden las sesiones (viven en memoria) y el freno de login
  vuelve a cero. Con «Recordarme» la sesión se recrea sola; sin él, hay que volver a entrar.
- **Arranque en frío:** tras unos minutos sin uso, la primera petición tarda ~13–20 s (Cloud Run escala a cero y Neon se
  suspende). No es un error.

## 1. Desplegar

**Regla: primero el backend, después el push del frontend.** El frontend nuevo puede necesitar la API nueva; el backend
nuevo tiene que seguir sirviendo al frontend viejo durante el rato entre los dos pasos.

### Backend (cambios en `src`, `pom.xml`, `mvnw`, `.mvn`, `Dockerfile` o `.dockerignore`)
1. `.\mvnw clean test` en verde y smoke local OK.
2. Si la rebanada trae una migración nueva: **ensayarla antes** (sección 3.3) y hacer un respaldo (sección 3.1).
3. Commit (la etiqueta de la imagen es el hash del commit; el script se niega si hay cambios sin commitear en lo que entra
   en la imagen).
4. `.\scripts\desplegar-backend.ps1`: construye (o reusa) la imagen, pregunta antes del push y antes del deploy, y deja
   el 100 % del tráfico en la revisión nueva.
5. Comprobar: abrir `https://agoals.vercel.app`, entrar y hacer una escritura. Si algo falla, mirar los registros en la
   consola de Cloud Run (`agoals-backend` → Registros).
   - Si la revisión nueva no arranca (falta un secreto, migración rota, secreto con espacios o de menos de 32
     caracteres), `gcloud run deploy` falla y **el tráfico se queda en la revisión anterior**: no hay corte.
   - Flyway corre cada migración en una transacción de Postgres: si falla, no queda a medias.
6. Opcional: smoke contra producción, `.\scripts\smoke-test.ps1 -Raiz https://agoals.vercel.app -Email <tu email>`
   (usa la cuenta real y suma 7 fallos al freno de tu IP).

### Frontend (cambios en `frontend/`, incluido `vercel.json`)
1. `npm test`, `npm run lint` y `npm run build` en `frontend/`.
2. `git push` a `main`: Vercel construye y publica en Production solo.
3. Las vistas previas (otras ramas) no tienen variables: `/api` no llega al backend. Es lo esperado.
4. **Cambiar una variable de Vercel no afecta al despliegue en curso:** hace falta un despliegue nuevo (Deployments →
   el último de Production → ⋯ → Redeploy).
5. **PWA (desde M2):** la app instalada no se actualiza sola. Tras el push aparece «Hay una versión nueva» y se toca
   «Actualizar». Para verificar un despliegue que tocó el service worker:
   ```powershell
   curl.exe -sI https://agoals.vercel.app/sw.js                 # 200, JavaScript, cache-control: public, max-age=0, must-revalidate
   curl.exe -sI https://agoals.vercel.app/manifest.webmanifest  # 200, mismo cache-control
   curl.exe -s  https://agoals.vercel.app/api/auth/yo           # 401 en JSON (nunca index.html)
   ```

### Volver atrás
| Qué | Cómo | Ojo |
|---|---|---|
| Backend, a una revisión anterior | `.\scripts\desplegar-backend.ps1 -Revisiones` y luego `-VolverA <revisión>` | Cada revisión lleva fijadas las versiones de secretos con las que se creó: tras rotar un secreto (sección 2), las revisiones de antes no sirven. Tras una migración, solo sirve si la migración fue aditiva (Hibernate valida el esquema). El próximo despliegue normal vuelve a la más nueva. **Antes de S3b (`c863085`):** ese backend ignora el proyecto y el objetivo de las tareas nuevas y las crea sueltas, sin aviso; revertir primero el frontend |
| Backend, a una imagen anterior con los secretos actuales | `gcloud run deploy agoals-backend --region=us-east4 --image=us-east4-docker.pkg.dev/agoals/agoals/backend:<hash viejo>` | Solo cambia la imagen: el resto de la configuración (secretos incluidos) se toma de la revisión actual. Etiquetas disponibles: `gcloud artifacts docker images list us-east4-docker.pkg.dev/agoals/agoals --include-tags` (quedan 3) |
| Frontend | En Vercel, proyecto `agoals` → Instant Rollback | En Hobby solo al despliegue de Production **inmediatamente anterior**. Después del rollback Vercel deja de publicar los push nuevos en Production hasta que se deshaga el rollback (promover un despliegue) |
| Datos | Sección 3.2 | — |
| Service worker roto (PWA) | Sección 1b | **Instant Rollback NO alcanza** con el SW: el despliegue anterior a M2 no tiene `/sw.js` y el navegador se queda con el roto |

### 1b. Service worker roto (emergencia de la PWA)
1. **Camino principal:** en `frontend/vite.config.ts`, dentro de `VitePWA({...})`, agregar `selfDestroying: true` sin
   cambiar nada más (mismo `sw.js`), commit y push. El SW nuevo se instala, se desregistra y borra las cachés; en el
   celular basta abrir la app con conexión una o dos veces.
2. **En el celular, sin build:** Chrome → ⋮ → Configuración → Configuración de sitios → Todos los sitios →
   `agoals.vercel.app` → «Borrar y restablecer» (o desinstalar la app). Hay que volver a iniciar sesión.
3. Para volver a la PWA: quitar `selfDestroying` y desplegar.

**Instalar la app:** en Android, Chrome → ⋮ → «Instalar app» (elegir «Instalar», no «Crear acceso directo»); en la PC,
el ícono de instalar de la barra de direcciones de Chrome o Edge. Instalada, se abre sin la barra del navegador.

## 2. Rotar el secreto de origen

**Cuándo:** si se sospecha que se filtró (pegado en un chat, un log, una captura o el repo). Quien tenga el secreto y la URL
`run.app` puede saltarse Vercel y falsificar `X-Forwarded-For`, es decir, esquivar el freno de login por IP. Sin una
contraseña no entra a ninguna cuenta, pero hay que rotarlo pronto.

**Limitación actual:** `FiltroDeOrigen` acepta **un solo** valor. No se puede «aceptar el viejo y el nuevo a la vez»: entre
que el backend pasa al secreto nuevo y Vercel publica un despliegue con él, `/api` responde 404 (en la práctica, uno o dos
minutos con la app sin datos). Para uso personal se acepta. Si algún día molesta, la solución es una rebanada chica: una
variable opcional `AGOALS_SECRETO_ORIGEN_ANTERIOR` que el filtro también acepte durante la rotación.

### Procedimiento (rotación con corte breve)
0. **Preparar.** Consola en la raíz del repo. Conviene que `HEAD` sea el commit desplegado (así el script reusa la imagen y
   solo cambia el secreto): compara `git rev-parse --short=12 HEAD` con la imagen que muestra
   `.\scripts\desplegar-backend.ps1 -Revisiones`.
1. **Generar el secreto nuevo y cargarlo como versión nueva** (todavía no afecta a nada: el servicio apunta a una versión
   fija). Se manda por la entrada estándar sin salto de línea final (el pipe de PowerShell 5.1 lo agregaría):
   ```powershell
   $b = New-Object byte[] 32
   $rng = [Security.Cryptography.RandomNumberGenerator]::Create(); $rng.GetBytes($b); $rng.Dispose()
   $nuevo = -join ($b | ForEach-Object { $_.ToString('x2') })   # 64 caracteres hexadecimales

   $bytes = (New-Object System.Text.UTF8Encoding($false)).GetBytes($nuevo)
   $psi = New-Object System.Diagnostics.ProcessStartInfo
   $psi.FileName = "cmd.exe"
   $psi.Arguments = "/c gcloud secrets versions add agoals-secreto-origen --data-file=-"
   $psi.UseShellExecute = $false
   $psi.RedirectStandardInput = $true; $psi.RedirectStandardOutput = $true; $psi.RedirectStandardError = $true
   $p = [System.Diagnostics.Process]::Start($psi)
   $p.StandardInput.BaseStream.Write($bytes, 0, $bytes.Length); $p.StandardInput.Close()
   ($p.StandardOutput.ReadToEnd() + $p.StandardError.ReadToEnd()).Trim(); $p.WaitForExit(); "código: $($p.ExitCode)"
   ```
   La salida dice el número de la versión creada (`N`). Si el valor llegara con espacios o corto, la revisión nueva no
   arrancaría y el tráfico seguiría en la anterior (el paso 4 fallaría sin corte).
2. **Cargarlo en Vercel sin publicarlo todavía.** `Set-Clipboard -Value $nuevo`; en Vercel, Settings → Environment
   Variables → `AGOALS_SECRETO_ORIGEN` → Edit, pegar y guardar (solo Production). **No redesplegar aún.** Después:
   `Set-Clipboard -Value "-"`, `Remove-Variable nuevo, b, bytes` y, si usas el historial del portapapeles de Windows
   (Win+V), borra la entrada.
3. **Apuntar el script a la versión nueva:** en `scripts/desplegar-backend.ps1`, en `$Secretos`,
   `agoals-secreto-origen:1` → `agoals-secreto-origen:N` (no bloquea el despliegue: `scripts/` no entra en la imagen).
4. **Corte (hacer 4 y 5 seguidos):** `.\scripts\desplegar-backend.ps1` y confirmar el deploy. Desde que termina, el
   despliegue vigente de Vercel manda el secreto viejo y `/api` da 404.
5. En Vercel: Deployments → el último de Production → ⋯ → **Redeploy**. Esperar a que quede Ready (~1 min).
6. **Comprobar:** abrir la app, entrar (o que «Recordarme» te deje entrar) y hacer una escritura.
7. **Commit** del cambio del script (p. ej. `chore: Secreto de origen en la versión N`). Al hacer push, Vercel publica un
   despliegue nuevo con las mismas variables: no molesta.
8. **Retirar la versión vieja:** `gcloud secrets versions disable <vieja> --secret=agoals-secreto-origen` en cuanto todo
   funcione, y `gcloud secrets versions destroy <vieja> --secret=agoals-secreto-origen` en la siguiente revisión mensual
   (destruir no se deshace). Desde aquí, `-VolverA` a una revisión anterior a la rotación no sirve: usar la fila
   «imagen anterior con los secretos actuales» de «Volver atrás».

### Los otros secretos (`agoals-db-*`)
Mismo esquema (versión nueva, número en `$Secretos`, desplegar, deshabilitar y destruir la vieja), pero sin Vercel. Ojo con
la contraseña de Neon: al reiniciarla en la consola de Neon, la vieja deja de valer en ese momento, así que el backend falla
hasta desplegar con la versión nueva. Hacerlo seguido, igual que los pasos 4 y 5.

## 3. Respaldos y restauración

### 3.1 Hacer un respaldo
`.\scripts\respaldo-db.ps1 [-Destino <carpeta>]`: `pg_dump -Fc` con `verify-full` y comprobación con `pg_restore --list`.
Pide la cadena libpq directa de Neon (sin `-pooler`) sin eco.
- **Cuándo:** antes de cada migración, antes de restaurar nada y en la revisión mensual.
- **Guardar:** los 3 últimos mensuales más los previos a cada migración. Llevan hashes de contraseñas y datos personales:
  si `Documents` se sincroniza con OneDrive u otra nube, considera otra carpeta.

### 3.2 Restaurar producción
**Elegir por antigüedad del problema:**

**a) Pasaron menos de 6 horas → instant restore de Neon** (Free: ventana de 6 h). En la consola de Neon, proyecto
`agoals` → la rama principal → Restore, eligiendo el momento (Time Travel Assist deja consultar ese momento antes de
restaurar). La cadena de conexión no cambia, así que no hay que tocar Cloud Run. Neon crea sola una rama de respaldo con el
estado previo: bórrala cuando confirmes que todo está bien (el plan Free limita las ramas). Los nombres de la consola pueden
cambiar; doc: https://neon.com/docs/introduction/branch-restore

**b) Más de 6 horas → desde un `pg_dump`** (sin ensayar todavía: ensayarlo una vez contra una base de prueba, ver abajo).
1. Respaldo del estado actual, aunque esté mal (`.\scripts\respaldo-db.ps1`), para poder volver.
2. Cerrar la app en todos los dispositivos (las pestañas abiertas consultan cada tanto).
3. Restaurar sobre la base de Neon en una sola transacción (si algo falla, no cambia nada). Mismo esquema de SSL que
   `respaldo-db.ps1` (raíces ISRG exportadas de `eclipse-temurin`, `verify-full`):

```powershell
$dump = "C:\ruta\agoals-prod-AAAAMMDD-HHMMSS.dump"
$carpeta = Split-Path $dump; $archivo = Split-Path $dump -Leaf

$g1 = @'
for x in x1 x2; do
  a=$(keytool -list -cacerts -storepass changeit 2>/dev/null | grep -i -E "isrg.?root.?$x" | sed -E 's/, [A-Z][a-z]{2} [0-9]{1,2}, [0-9]{4}, trustedCertEntry,.*$//' | head -n 1)
  [ -z "$a" ] && exit 3
  keytool -exportcert -rfc -cacerts -storepass changeit -alias "$a" || exit 4
done
# fin
'@
$g1 = $g1 -replace "`r`n", "`n"
$raices = ($g1 | docker run --rm -i --entrypoint sh eclipse-temurin:21-jre-noble -s) | Out-String
if (([regex]::Matches($raices, 'BEGIN CERTIFICATE')).Count -ne 2) { throw "No se obtuvieron ISRG X1/X2" }

$s = Read-Host "Cadena libpq de Neon (no se muestra)" -AsSecureString
$p = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)
try { $c = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($p) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($p) }
$m = [regex]::Match($c.Trim(), '^postgres(?:ql)?://([^:@/]+):([^@]+)@([^/:?]+)(?::(\d+))?/([^?]+)'); $c = $null
if (-not $m.Success -or $m.Groups[3].Value -like '*-pooler*') { throw "Cadena no válida o con -pooler" }

$env:PGHOST = $m.Groups[3].Value; $env:PGPORT = "5432"
$env:PGDATABASE = [uri]::UnescapeDataString($m.Groups[5].Value)
$env:PGUSER = [uri]::UnescapeDataString($m.Groups[1].Value)
$env:PGPASSWORD = [uri]::UnescapeDataString($m.Groups[2].Value)
$env:PGSSLMODE = "verify-full"; $env:PGCHANNELBINDING = "require"; $env:AGOALS_RAICES = $raices

$g2 = @'
printf '%s\n' "$AGOALS_RAICES" > /tmp/raices.pem
export PGSSLROOTCERT=/tmp/raices.pem
pg_restore --clean --if-exists --no-owner --no-acl --single-transaction --exit-on-error -d "$PGDATABASE" "/respaldo/$ARCHIVO"
# fin
'@
$g2 = $g2 -replace "`r`n", "`n"
$g2 | docker run --rm -i -e PGHOST -e PGPORT -e PGDATABASE -e PGUSER -e PGPASSWORD -e PGSSLMODE -e PGCHANNELBINDING `
    -e AGOALS_RAICES -e "ARCHIVO=$archivo" -v "${carpeta}:/respaldo:ro" postgres:16 sh -s
"código: $LASTEXITCODE"

foreach ($v in "PGHOST","PGPORT","PGDATABASE","PGUSER","PGPASSWORD","PGSSLMODE","PGCHANNELBINDING","AGOALS_RAICES") { Remove-Item "Env:$v" -ErrorAction SilentlyContinue }
```
4. Comprobar en la app. La tabla `persistent_logins` también vuelve al estado del respaldo: puede pedir login de nuevo en
   algún dispositivo. Si el backend da errores de conexión, desplegar de nuevo (reinicia el pool).
- **Ensayo (recomendado en una revisión mensual):** crear en Neon una base `ensayo` en el mismo proyecto, correr el bloque
  con `$env:PGDATABASE = "ensayo"` (en lugar de la de la cadena), revisar que estén las tablas y borrar la base. Si sale
  bien, vale la pena convertir el bloque en `scripts/restaurar-db.ps1` (tarea chica para claudito).

### 3.3 Restaurar en local (ensayo de migraciones e inspección)
Sobre una base **aparte** del contenedor de desarrollo, para no pisar los datos locales:
```powershell
docker compose up -d
$dump = "C:\ruta\agoals-prod-AAAAMMDD-HHMMSS.dump"
docker exec agoals-db dropdb -U agoals --if-exists agoals_restaurada
docker exec agoals-db createdb -U agoals agoals_restaurada
docker cp $dump agoals-db:/tmp/restaurar.dump        # docker cp, no un pipe: PowerShell 5.1 corrompe binarios en el pipe
docker exec agoals-db pg_restore -U agoals -d agoals_restaurada --no-owner --no-acl /tmp/restaurar.dump
docker exec agoals-db rm /tmp/restaurar.dump
```
`pg_restore` informa al final los errores que ignoró: con `--no-owner --no-acl` no debería haber ninguno.

Para usar la app contra esa copia (entras con tu contraseña de producción, porque el hash viene en el respaldo):
```powershell
$env:DB_URL = "jdbc:postgresql://localhost:5433/agoals_restaurada"
.\mvnw spring-boot:run      # y en otra consola, npm run dev en frontend/
# al terminar:
Remove-Item Env:DB_URL
```

**Ensayo de una migración nueva:** con el código de la rebanada (que trae `V<n>__...sql`), arrancar como arriba: Flyway la
aplica sobre la copia de producción. Revisar el log de arranque y probar la app. Recién entonces, respaldo y despliegue
(sección 1). Al terminar, `docker exec agoals-db dropdb -U agoals agoals_restaurada`.

## 4. Cambiar de proveedor

Todo está pensado para que la salida sea barata: contenedor estándar, Postgres 16 estándar (**no usar funciones exclusivas
de Neon**) y ningún secreto en el repo. Cambiar una pieza a la vez y comprobar con el checklist de D3 (recarga de rutas,
sesión, CSRF, logout, `no-store`, 401/404 en JSON y el freno: 5 fallos y el 6.º da 429 desde una IP, mientras otra sigue
en 401).

### Base de datos (Neon → otro Postgres 16)
1. Crear la base nueva (Postgres 16) en una región cercana a Virginia.
2. Respaldo de Neon (sección 3.1) y `pg_restore --no-owner --no-acl` en la base nueva (mismo esquema que 3.2 b, sin
   `--clean`, con la cadena del proveedor nuevo).
3. Versiones nuevas de `agoals-db-url`, `agoals-db-user` y `agoals-db-password`, números en `$Secretos` y desplegar.
   Flyway valida V1–V4 al arrancar.
4. **SSL:** `DB_URL` usa `DefaultJavaSSLFactory`, que valida con el almacén del JDK. Neon usa Let's Encrypt (ISRG), que
   el JDK trae; otros proveedores (p. ej. RDS o Cloud SQL) usan su propia CA, y entonces hace falta meter ese certificado
   en la imagen o ajustar `DB_URL`: es un cambio de código, a planificar como rebanada. Lo mismo para `respaldo-db.ps1`,
   que hoy solo confía en ISRG X1/X2.
5. Revisar el límite de conexiones del plan nuevo (el pool usa hasta 3) y dejar Neon unos días antes de borrarlo.

### Backend (Cloud Run → otro host de contenedores)
1. La imagen es la misma (`docker build --platform linux/amd64`). El host tiene que dar: HTTPS público, escuchar en
   `PORT`, las variables `DB_URL`, `DB_USER`, `DB_PASSWORD` y `AGOALS_SECRETO_ORIGEN` (desde su gestor de secretos, nunca en
   el repo) y **una sola instancia** (freno y gracia de «Recordarme» en memoria). ~410 MiB de RAM en uso; con 1 GiB sobra.
2. **`X-Forwarded-For`:** el freno toma la primera IP. Si el proxy del host nuevo pisa esa cabecera en lugar de agregar a la
   derecha, todos los visitantes parecerán la misma IP: comprobarlo con la prueba del freno.
3. `desplegar-backend.ps1` es específico de Cloud Run: hace falta su equivalente para el host nuevo.
4. En Vercel, cambiar `AGOALS_BACKEND_URL` y Redeploy (sección 1). Comprobar.
5. Recién entonces, apagar lo de Google Cloud: `gcloud run services delete agoals-backend --region=us-east4`, borrar el
   repositorio de Artifact Registry y los secretos, y revisar que la facturación quede en cero.

### Frontend (Vercel → otro)
1. El host nuevo tiene que reproducir `frontend/vercel.json`: `/api/*` al backend **fijando** `x-agoals-origen` desde una
   variable secreta (pisando lo que mande el cliente), `X-Forwarded-For` con la IP real del visitante como primera IP y
   sin que el cliente pueda falsearla, sin caché en `/api`, y el resto a `index.html` **excluyendo `/api`**.
2. Sin dominio propio la URL cambia: reinstalar la PWA en cada dispositivo, volver a entrar y se pierde lo guardado en el
   navegador (tema, accesos rápidos del Cofre). Los datos están en la base.
3. Recordar: Vercel Hobby es para uso no comercial; con publicidad habría que pasar a Pro o mudarse.

## 5. Revisión mensual (~15 min)

Primer fin de semana de cada mes. Si algo se acerca a un límite, anotarlo en el brief y decidir.

1. **Neon** (consola → proyecto `agoals` → uso): CU-h del mes contra las 100 del plan Free y almacenamiento contra el
   límite del plan. Si las CU-h suben, sospechar de una pestaña abierta todo el día.
2. **Vercel** (Usage): peticiones del mes contra el límite de Hobby (1M según el plan de despliegue). Que las variables
   sigan solo en Production.
3. **Google Cloud:**
   - Facturación → Informes: costo del mes (US$ 0 o centavos). La alerta de presupuesto de US$ 1 sigue activa.
   - Imágenes: `gcloud artifacts docker images list us-east4-docker.pkg.dev/agoals/agoals --include-tags` → 3 como
     máximo.
   - Cloud Run: el servicio sigue con 0–1 instancias (consola → `agoals-backend` → Revisiones) y sin errores 5xx raros en
     los registros.
   - Secret Manager: destruir las versiones deshabilitadas de la última rotación (sección 2, paso 8).
4. **Respaldo:** `.\scripts\respaldo-db.ps1` y borrar los viejos (sección 3.1). Cada 3 meses, restaurarlo en local
   (sección 3.3) y entrar a la app contra la copia: un respaldo que nunca se restauró no está probado.
5. **Fechas:** la prueba gratis de Google Cloud vence el **21/03/2027**; activar la cuenta paga antes (recordatorio el
   15/03/2027). Si no, se detiene todo (hay 30 días de gracia).

## 6. Si algo falla

| Síntoma | Causa probable | Qué hacer |
|---|---|---|
| La app carga pero `/api` da 404 sin cuerpo | El secreto de Vercel y el del backend no coinciden, o falta una variable en Production | Revisar las variables de Vercel y la versión en `$Secretos`; Redeploy en Vercel |
| La primera carga tarda ~15–20 s | Arranque en frío (Cloud Run y Neon) | Nada; si molesta de verdad, ver «Riesgos» en el plan de despliegue |
| Login da 429 «Espera N minutos» | Freno de login (5 fallos por email e IP, 20 por IP; el smoke suma 7) | Esperar 15 min; un despliegue del backend lo reinicia |
| Me pide login en todos lados de golpe | Despliegue nuevo sin «Recordarme», o el remember-me detectó un token robado y borró todos | Volver a entrar; si no desplegaste nada, revisar los registros |
| `gcloud run deploy` falla | La revisión nueva no arrancó (secreto, migración, Neon) | El tráfico sigue en la anterior; mirar los registros de esa revisión |
| `/calendario` al recargar da 404 de Vercel | Se rompió el `rewrites` de `vercel.json` | Instant Rollback y revisar el último cambio de `vercel.json` |
