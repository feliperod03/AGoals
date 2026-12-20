# Despliega el backend de AGoals en Cloud Run (solo producción). Sin secretos: los valores viven en Secret Manager y el
# servicio solo lleva referencias a una versión fija (ver CLAUDE.md, «Producción» → «D2»).
#
# Uso:
#   .\scripts\desplegar-backend.ps1                      construye (o reusa) la imagen del commit actual, la sube y despliega
#   .\scripts\desplegar-backend.ps1 -Revisiones          lista las revisiones y a cuál va el tráfico
#   .\scripts\desplegar-backend.ps1 -VolverA <revisión>  manda el 100 % del tráfico a una revisión anterior
#
# La etiqueta de la imagen es el hash corto (12) del commit: lo desplegado siempre coincide con un commit. El repositorio de
# Artifact Registry es inmutable (--immutable-tags): una etiqueta no se puede pisar. Si ya existe, se reusa y no se reconstruye.
# No borra imágenes: de eso se encarga la política de limpieza del repositorio (scripts\politica-limpieza-ar.json).
param(
    [switch]$Revisiones,
    [string]$VolverA = ""
)

$Proyecto = "agoals"
$Region = "us-east4"
$Servicio = "agoals-backend"
$Repositorio = "agoals"
$Registro = "$Region-docker.pkg.dev"
$CuentaDeServicio = "agoals-run@$Proyecto.iam.gserviceaccount.com"
# Variable de entorno = secreto:versión. La versión va fija (la doc de Cloud Run recomienda no usar «latest» en variables:
# se resuelven al arrancar la instancia). Para rotar un secreto: versión nueva, cambiar el número aquí y desplegar.
$Secretos = "DB_URL=agoals-db-url:1,DB_USER=agoals-db-user:1,DB_PASSWORD=agoals-db-password:1,AGOALS_SECRETO_ORIGEN=agoals-secreto-origen:1"

function Fallar($mensaje) {
    Write-Host $mensaje -ForegroundColor Red
    exit 1
}

function Confirmar($pregunta) {
    $r = Read-Host ($pregunta + " [s/N]")
    return ($r -match '^(s|S|si|SI|sí|Sí)$')
}

function ComprobarSalida($paso) {
    if ($LASTEXITCODE -ne 0) { Fallar ("Falló: " + $paso + " (código " + $LASTEXITCODE + ").") }
}

# --- Comprobaciones comunes ---
$configurado = (gcloud config get-value project 2>$null)
if ("$configurado".Trim() -ne $Proyecto) {
    Fallar "El proyecto de gcloud es '$configurado' y debería ser '$Proyecto' (gcloud config set project $Proyecto)."
}

# --- Solo lectura: revisiones ---
if ($Revisiones) {
    Write-Host "Revisiones de $Servicio (la más nueva primero):" -ForegroundColor Cyan
    gcloud run revisions list --service=$Servicio --region=$Region --format="table(metadata.name,metadata.creationTimestamp.date('%Y-%m-%d %H:%M'),spec.containers[0].image.basename())"
    ComprobarSalida "listar las revisiones"
    Write-Host "Tráfico actual:" -ForegroundColor Cyan
    gcloud run services describe $Servicio --region=$Region --format="table(status.traffic.revisionName,status.traffic.percent)"
    ComprobarSalida "leer el tráfico"
    exit 0
}

# --- Volver a una revisión anterior ---
if ($VolverA) {
    Write-Host "Se mandará el 100 % del tráfico de $Servicio a la revisión '$VolverA'." -ForegroundColor Yellow
    Write-Host "(El próximo despliegue normal vuelve a mandar el tráfico a la revisión más nueva.)"
    if (-not (Confirmar "¿Continuar?")) { Fallar "Cancelado." }
    gcloud run services update-traffic $Servicio --region=$Region --to-revisions="$VolverA=100"
    ComprobarSalida "cambiar el tráfico"
    Write-Host "Listo." -ForegroundColor Green
    exit 0
}

# --- Despliegue normal ---
$raiz = (git rev-parse --show-toplevel).Trim()
Set-Location $raiz

docker info *> $null
if ($LASTEXITCODE -ne 0) { Fallar "Docker no responde: abre Docker Desktop." }

$configDocker = Join-Path $HOME ".docker\config.json"
if (-not ((Test-Path $configDocker) -and (Select-String -Path $configDocker -Pattern $Registro -SimpleMatch -Quiet))) {
    Fallar "Docker no está configurado para $Registro. Corre una vez: gcloud auth configure-docker $Registro"
}

# Solo lo que entra en la imagen (los COPY del Dockerfile): así scripts\ o CLAUDE.md pendientes no bloquean el despliegue.
$sucio = git status --porcelain -- src pom.xml mvnw .mvn Dockerfile .dockerignore
if ($sucio) {
    Write-Host "Hay cambios sin commitear en lo que entra en la imagen:" -ForegroundColor Red
    $sucio | ForEach-Object { Write-Host ("  " + $_) }
    Fallar "Commitea primero (la imagen debe coincidir con un commit)."
}

$etiqueta = (git rev-parse --short=12 HEAD).Trim()
$imagen = "$Registro/$Proyecto/$Repositorio/backend`:$etiqueta"
Write-Host "Commit: $etiqueta`nImagen: $imagen" -ForegroundColor Cyan

gcloud artifacts docker images describe $imagen --format="value(image_summary.digest)" *> $null
$yaExiste = ($LASTEXITCODE -eq 0)

if ($yaExiste) {
    Write-Host "La imagen con esa etiqueta ya está en Artifact Registry: se reusa (no se reconstruye ni se sube)." -ForegroundColor Yellow
} else {
    Write-Host "Construyendo (linux/amd64)..." -ForegroundColor Cyan
    docker build --platform linux/amd64 -t $imagen .
    ComprobarSalida "docker build"
    if (-not (Confirmar "¿Subir la imagen a $Registro/$Proyecto/$Repositorio? (gasta almacenamiento del registro)")) { Fallar "Cancelado antes del push." }
    docker push $imagen
    ComprobarSalida "docker push"
}

if (-not (Confirmar "¿Desplegar $imagen en el servicio $Servicio ($Region)?")) { Fallar "Cancelado antes del deploy." }

# Facturación por petición (--cpu-throttling), escala a cero, 1 instancia como máximo (el freno de login y la gracia del
# remember-me viven en memoria). --allow-unauthenticated: Vercel llama sin credenciales de Google; la protección es
# FiltroDeOrigen (404 sin la cabecera secreta). Sin --clear-env-vars: --set-secrets ya reemplaza todos los secretos y el
# servicio no lleva variables en texto plano. Sonda de arranque: la de Cloud Run por defecto (TCP).
gcloud run deploy $Servicio `
    --image=$imagen `
    --region=$Region `
    --service-account=$CuentaDeServicio `
    --allow-unauthenticated `
    --ingress=all `
    --cpu=1 `
    --memory=1Gi `
    --cpu-boost `
    --cpu-throttling `
    --min-instances=0 `
    --max-instances=1 `
    --concurrency=80 `
    --timeout=60 `
    --port=8080 `
    --set-secrets=$Secretos
ComprobarSalida "gcloud run deploy"

# Si antes se usó -VolverA, el tráfico quedó fijado en una revisión: esto lo devuelve a «la más nueva».
gcloud run services update-traffic $Servicio --region=$Region --to-latest
ComprobarSalida "update-traffic --to-latest"

Write-Host "`nURL del servicio:" -ForegroundColor Green
gcloud run services describe $Servicio --region=$Region --format="value(status.url)"
Write-Host "`nImágenes en el repositorio:" -ForegroundColor Cyan
gcloud artifacts docker images list "$Registro/$Proyecto/$Repositorio" --include-tags --format="table(package.basename(),tags,createTime.date('%Y-%m-%d %H:%M'))"
