# Respaldo de la base de producción (Neon): pg_dump -Fc con la imagen postgres:16, hacia una carpeta FUERA del repo, y
# comprobación con pg_restore --list. Sin secretos en el script: la cadena de conexión (libpq) se pide por consola sin eco
# y solo vive en variables del proceso, que se borran al terminar.
#
# Uso:  .\scripts\respaldo-db.ps1 [-Destino <carpeta>]
#
# El respaldo incluye hashes de contraseñas y datos personales: guárdalo como un secreto.
#
# SSL: la imagen postgres:16 no trae certificados raíz, así que se exportan ISRG Root X1/X2 (las raíces públicas de la cadena
# de Neon) del almacén de la JRE de eclipse-temurin y se usan con sslmode=verify-full. Si no se encuentran, el script se
# detiene: nunca baja a sslmode=require.
param(
    [string]$Destino = (Join-Path $HOME "Documents\AGoals-respaldos")
)

function Fallar($mensaje) {
    Write-Host $mensaje -ForegroundColor Red
    exit 1
}

$raiz = (git -C $PSScriptRoot rev-parse --show-toplevel).Trim()
$raizRepo = [System.IO.Path]::GetFullPath($raiz).TrimEnd('\', '/')
if (-not (Test-Path $Destino)) { New-Item -ItemType Directory -Path $Destino | Out-Null }
$destinoCompleto = (Resolve-Path $Destino).Path.TrimEnd('\', '/')
if ($destinoCompleto -ieq $raizRepo -or $destinoCompleto.StartsWith($raizRepo + [System.IO.Path]::DirectorySeparatorChar, [System.StringComparison]::OrdinalIgnoreCase)) {
    Fallar "El destino queda dentro del repo ($raizRepo). Elige una carpeta fuera de él."
}

docker info *> $null
if ($LASTEXITCODE -ne 0) { Fallar "Docker no responde: abre Docker Desktop." }

# Exportar las raíces ISRG de la JRE (certificados públicos). El script llega por la entrada estándar (sin problemas de
# comillas en PowerShell 5.1) con saltos de línea LF; la última línea es un comentario por si sobra un CR.
$guionRaices = @'
for x in x1 x2; do
  a=$(keytool -list -cacerts -storepass changeit 2>/dev/null | grep -i -E "isrg.?root.?$x" | sed -E 's/, [A-Z][a-z]{2} [0-9]{1,2}, [0-9]{4}, trustedCertEntry,.*$//' | head -n 1)
  if [ -z "$a" ]; then echo "NO_ENCONTRADO_$x" >&2; exit 3; fi
  keytool -exportcert -rfc -cacerts -storepass changeit -alias "$a" || exit 4
done
# fin
'@
$guionRaices = $guionRaices -replace "`r`n", "`n"
$raices = $guionRaices | docker run --rm -i --entrypoint sh eclipse-temurin:21-jre-noble -s
$codigo = $LASTEXITCODE
if ($codigo -ne 0) {
    Fallar "No se encontraron en la imagen eclipse-temurin los certificados ISRG Root X1/X2 (código $codigo). No se hace el respaldo sin verificación SSL completa (nunca se baja a sslmode=require)."
}
$raices = ($raices | Out-String)
if (([regex]::Matches($raices, 'BEGIN CERTIFICATE')).Count -ne 2) {
    Fallar "Se esperaban 2 certificados (ISRG Root X1 y X2) y no se obtuvieron. No se hace el respaldo."
}

# Cadena libpq de Neon: postgresql://USUARIO:CLAVE@HOST/BASE?... (endpoint directo, sin -pooler)
$segura = Read-Host "Cadena de conexión libpq de Neon (no se muestra)" -AsSecureString
$bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($segura)
$cadena = ""
try { $cadena = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
$m = [regex]::Match($cadena.Trim(), '^postgres(?:ql)?://([^:@/]+):([^@]+)@([^/:?]+)(?::(\d+))?/([^?]+)')
$cadena = $null
if (-not $m.Success) { Fallar "No pude leer la cadena (formato esperado: postgresql://usuario:clave@host/base?...)." }
if ($m.Groups[3].Value -like '*-pooler*') { Fallar "Usa la conexión directa (sin -pooler): pg_dump no funciona bien con el pooler." }

$nombre = "agoals-prod-" + (Get-Date -Format "yyyyMMdd-HHmmss") + ".dump"
$variables = @("PGHOST", "PGPORT", "PGDATABASE", "PGUSER", "PGPASSWORD", "PGSSLMODE", "PGCHANNELBINDING", "AGOALS_RAICES")
try {
    $env:PGHOST = $m.Groups[3].Value
    $env:PGPORT = $(if ($m.Groups[4].Success) { $m.Groups[4].Value } else { "5432" })
    $env:PGDATABASE = [uri]::UnescapeDataString($m.Groups[5].Value)
    $env:PGUSER = [uri]::UnescapeDataString($m.Groups[1].Value)
    $env:PGPASSWORD = [uri]::UnescapeDataString($m.Groups[2].Value)
    $env:PGSSLMODE = "verify-full"
    $env:PGCHANNELBINDING = "require"
    $env:AGOALS_RAICES = $raices

    $guionDump = @'
printf '%s\n' "$AGOALS_RAICES" > /tmp/raices.pem
export PGSSLROOTCERT=/tmp/raices.pem
pg_dump -Fc --no-password -f "/respaldo/$ARCHIVO"
# fin
'@
    $guionDump = $guionDump -replace "`r`n", "`n"
    Write-Host "Respaldando a $destinoCompleto\$nombre ..." -ForegroundColor Cyan
    $guionDump | docker run --rm -i `
        -e PGHOST -e PGPORT -e PGDATABASE -e PGUSER -e PGPASSWORD -e PGSSLMODE -e PGCHANNELBINDING -e AGOALS_RAICES `
        -e "ARCHIVO=$nombre" -v "${destinoCompleto}:/respaldo" postgres:16 sh -s
    if ($LASTEXITCODE -ne 0) { Fallar "pg_dump falló (código $LASTEXITCODE). Si el archivo quedó a medias, bórralo: $destinoCompleto\$nombre" }
} finally {
    foreach ($v in $variables) { Remove-Item "Env:$v" -ErrorAction SilentlyContinue }
}

$archivo = Join-Path $destinoCompleto $nombre
if (-not (Test-Path $archivo)) { Fallar "No apareció el archivo $archivo." }

# Comprobación: pg_restore --list lee el archivo (solo lectura) y debe nombrar las tablas clave.
$lista = docker run --rm -v "${destinoCompleto}:/respaldo:ro" postgres:16 pg_restore --list "/respaldo/$nombre"
if ($LASTEXITCODE -ne 0) { Fallar "pg_restore --list no pudo leer el respaldo (código $LASTEXITCODE)." }
$texto = ($lista | Out-String)
foreach ($tabla in @("flyway_schema_history", "usuario", "tarea")) {
    if ($texto -notmatch "TABLE public $tabla ") { Fallar "El respaldo no contiene la tabla '$tabla': no lo des por bueno." }
}
$entradas = @($lista | Where-Object { $_ -and -not $_.StartsWith(";") }).Count
$kb = [math]::Round((Get-Item $archivo).Length / 1KB, 1)
Write-Host "Respaldo correcto: $archivo ($kb KB, $entradas entradas en el índice)." -ForegroundColor Green
