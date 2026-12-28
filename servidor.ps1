# Servidor local minimo para English Lab. Solo responde a este ordenador.
$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath($PSScriptRoot)
$url = 'http://localhost:4747/'
$types = @{ '.html' = 'text/html; charset=utf-8'; '.css' = 'text/css; charset=utf-8'; '.js' = 'text/javascript; charset=utf-8'; '.json' = 'application/json; charset=utf-8'; '.webmanifest' = 'application/manifest+json'; '.png' = 'image/png' }

$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add($url)
try { $listener.Start() } catch {
  Write-Host 'English Lab ya estaba en marcha (o el puerto 4747 esta ocupado). Abro el navegador.'
  Start-Process $url
  Start-Sleep -Seconds 4
  exit
}
Write-Host "English Lab funciona en $url"
Write-Host 'Deja esta ventana abierta mientras estudias. Para salir, cierrala.'
if (-not $env:ENGLISH_LAB_NO_BROWSER) {
  try { Start-Process 'chrome' $url } catch { Start-Process $url }
}
while ($listener.IsListening) {
  $ctx = $listener.GetContext()
  $res = $ctx.Response
  try {
    $rel = [Uri]::UnescapeDataString($ctx.Request.Url.AbsolutePath).TrimStart('/')
    if ($rel -eq '') { $rel = 'index.html' }
    $path = [IO.Path]::GetFullPath([IO.Path]::Combine($root, $rel))
    $type = $types[[IO.Path]::GetExtension($path).ToLower()]
    $inside = $path.StartsWith($root + [IO.Path]::DirectorySeparatorChar)
    if ($inside -and $type -and [IO.File]::Exists($path)) {
      $bytes = [IO.File]::ReadAllBytes($path)
      $res.ContentType = $type
      $res.Headers.Add('Cache-Control', 'no-cache')
      $res.ContentLength64 = $bytes.Length
      $res.OutputStream.Write($bytes, 0, $bytes.Length)
    } else { $res.StatusCode = 404 }
  } catch { Write-Host $_.Exception.Message } finally { try { $res.Close() } catch { } }
}
