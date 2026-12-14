# FLOW: al entrar al equipo (una vez al día) abre los perfiles de Chrome que tienen FLOW, de uno en uno.
# No activa nada: un FLOW en pausa sigue en pausa. No guarda contraseñas ni lee datos de LinkedIn.
param([switch]$Instalar, [switch]$Abrir, [switch]$Quitar, [switch]$Probar, [string[]]$Perfiles)
$ErrorActionPreference = 'Stop'
$carpeta = Join-Path $env:LOCALAPPDATA 'NovaFLOW'
$config = Join-Path $carpeta 'perfiles.txt'
$marca = Join-Path $carpeta 'ultimo-dia.txt'
$tarea = 'NovaFLOW - abrir Chrome'
$datos = Join-Path $env:LOCALAPPDATA 'Google\Chrome\User Data'

Add-Type -AssemblyName System.Web.Extensions
$json = New-Object System.Web.Script.Serialization.JavaScriptSerializer
$json.MaxJsonLength = [int]::MaxValue
function Leer($ruta) { if (Test-Path -LiteralPath $ruta) { try { return $json.DeserializeObject([IO.File]::ReadAllText($ruta)) } catch {} } return $null }

function PerfilesConFlow {
  $estado = Leer (Join-Path $datos 'Local State')
  if (-not $estado) { return }
  foreach ($p in $estado['profile']['info_cache'].GetEnumerator()) {
    $hay = $false
    foreach ($f in 'Preferences', 'Secure Preferences') {
      $pref = Leer (Join-Path (Join-Path $datos $p.Key) $f)
      if (-not $pref -or -not $pref['extensions'] -or -not $pref['extensions']['settings']) { continue }
      foreach ($e in $pref['extensions']['settings'].Values) {
        $ruta = [string]$e['path']
        if (-not $ruta.Contains(':')) { continue }   # FLOW se instala desde una carpeta
        $m = Leer (Join-Path $ruta 'manifest.json')
        if ($m -and [string]$m['name'] -match '\bFLOW\b') { $hay = $true }
      }
    }
    if ($hay) { [pscustomobject]@{ Carpeta = $p.Key; Nombre = [string]$p.Value['name'] } }
  }
}

if ($Probar) { PerfilesConFlow | ForEach-Object { "{0}  ->  {1}" -f $_.Carpeta, $_.Nombre }; return }

if ($Quitar) {
  Unregister-ScheduledTask -TaskName $tarea -Confirm:$false -ErrorAction SilentlyContinue
  Write-Host 'Listo: ya no se abrirá nada solo.'; return
}

if ($Instalar) {
  $todos = @(PerfilesConFlow)
  if (-not $todos.Count) { Write-Host 'No encontré ningún perfil de Chrome con FLOW en este equipo.'; return }
  if (-not $Perfiles) {
    for ($i = 0; $i -lt $todos.Count; $i++) { Write-Host ("  {0}. {1}" -f ($i + 1), $todos[$i].Nombre) }
    $r = Read-Host 'Escribe los números que quieres abrir, separados por coma (Enter = todos)'
    $Perfiles = if ($r.Trim()) { $r -split ',' | ForEach-Object { $todos[[int]$_.Trim() - 1].Carpeta } } else { $todos.Carpeta }
  }
  New-Item -ItemType Directory -Force $carpeta | Out-Null
  $destino = Join-Path $carpeta 'flow-arranque.ps1'
  if ($PSCommandPath -ne $destino) { Copy-Item -LiteralPath $PSCommandPath $destino -Force }
  Set-Content -LiteralPath $config -Value $Perfiles -Encoding UTF8
  Set-Content -LiteralPath $marca -Value (Get-Date -Format 'yyyy-MM-dd')   # empieza a actuar mañana
  $yo = "$env:USERDOMAIN\$env:USERNAME"
  $accion = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$destino`" -Abrir"
  $alEntrar = New-ScheduledTaskTrigger -AtLogOn -User $yo
  $clase = Get-CimClass -Namespace 'Root/Microsoft/Windows/TaskScheduler' -ClassName 'MSFT_TaskSessionStateChangeTrigger'
  $alDesbloquear = New-CimInstance -CimClass $clase -ClientOnly -Property @{ StateChange = [uint32]8; UserId = $yo }
  $quien = New-ScheduledTaskPrincipal -UserId $yo -LogonType Interactive
  $ajustes = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew
  Register-ScheduledTask -TaskName $tarea -Action $accion -Trigger $alEntrar, $alDesbloquear -Principal $quien -Settings $ajustes -Force | Out-Null
  Write-Host ('Instalado. Se abrirán: ' + (($todos | Where-Object { $Perfiles -contains $_.Carpeta }).Nombre -join ', '))
  return
}

if ($Abrir) {
  $hoy = Get-Date -Format 'yyyy-MM-dd'
  if (-not (Test-Path -LiteralPath $config) -or ((Test-Path -LiteralPath $marca) -and (Get-Content -LiteralPath $marca) -eq $hoy)) { return }
  Set-Content -LiteralPath $marca -Value $hoy
  $chrome = "$env:ProgramFiles\Google\Chrome\Application\chrome.exe", "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe", "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe" | Where-Object { Test-Path $_ } | Select-Object -First 1
  if (-not $chrome) { return }
  Start-Sleep -Seconds 30   # deja que el equipo y el internet terminen de arrancar
  foreach ($p in @(Get-Content -LiteralPath $config -Encoding UTF8)) {
    if (-not (Test-Path -LiteralPath (Join-Path $datos $p))) { continue }
    Start-Process $chrome -ArgumentList "--profile-directory=`"$p`"", 'https://www.linkedin.com/feed/'
    Start-Sleep -Seconds (Get-Random -Minimum 60 -Maximum 121)
  }
}
