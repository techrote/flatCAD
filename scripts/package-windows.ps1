$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
if (-not (Test-Path 'dist/index.html')) { throw 'Build dist first' }
$sha = (git rev-parse HEAD).Trim()
if ($LASTEXITCODE -ne 0 -or $sha -notmatch '^[0-9a-f]{40}$') { throw 'Invalid source SHA' }
$stage = Join-Path $root 'portable-stage'
$out = Join-Path $root 'portable-output'
if (Test-Path $stage) { Remove-Item -LiteralPath $stage -Recurse -Force }
if (Test-Path $out) { Remove-Item -LiteralPath $out -Recurse -Force }
New-Item -ItemType Directory -Path $stage,$out | Out-Null
Copy-Item -LiteralPath 'dist' -Destination (Join-Path $stage 'app') -Recurse
Copy-Item -LiteralPath 'scripts/portable/serve.mjs','scripts/portable/Start-flatCAD.cmd','scripts/portable/README.txt' -Destination $stage
$runtime = Join-Path $stage 'runtime'
$notices = Join-Path $stage 'notices'
New-Item -ItemType Directory -Path $runtime,$notices | Out-Null
$node = (Get-Command node.exe).Source
Copy-Item -LiteralPath $node -Destination (Join-Path $runtime 'node.exe')
$nodeLicense = Join-Path (Split-Path -Parent $node) 'LICENSE'
if (-not (Test-Path $nodeLicense)) { throw 'Missing Node runtime license' }
Copy-Item -LiteralPath $nodeLicense -Destination (Join-Path $notices 'node-LICENSE.txt')
foreach ($pkg in @('three','replicad','replicad-opencascadejs')) {
  $pkgRoot = Join-Path 'node_modules' $pkg
  $pkgNotices = Join-Path $notices $pkg
  New-Item -ItemType Directory -Path $pkgNotices | Out-Null
  Copy-Item -LiteralPath (Join-Path $pkgRoot 'package.json') -Destination $pkgNotices
  $licenseFiles = Get-ChildItem -LiteralPath $pkgRoot -File | Where-Object { $_.Name -match '^(LICENSE|LICENCE|COPYING|NOTICE|README)' }
  foreach ($file in $licenseFiles) { Copy-Item -LiteralPath $file.FullName -Destination $pkgNotices }
}
Copy-Item -LiteralPath 'docs/DEPENDENCIES.md','docs/PRECISION-FABRICATION-002.md' -Destination $notices
if (Test-Path 'package-lock.json') { Copy-Item -LiteralPath 'package-lock.json' -Destination $stage }
$identity = [ordered]@{ source_sha = $sha; node = (& $node --version); architecture = (& $node -p 'process.arch'); disposition = 'experimental owner evaluation only' }
$identity | ConvertTo-Json | Set-Content -Encoding utf8 (Join-Path $stage 'source.json')
$manifest = Get-ChildItem -LiteralPath $stage -Recurse -File | ForEach-Object {
  [ordered]@{path = $_.FullName.Substring($stage.Length + 1).Replace('\','/'); sha256 = (Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash.ToLowerInvariant(); bytes = $_.Length}
}
@($manifest) | ConvertTo-Json -Depth 3 | Set-Content -Encoding utf8 (Join-Path $stage 'manifest.json')
$zip = Join-Path $out "flatCAD-owner-win-x64-$($sha.Substring(0,12)).zip"
Compress-Archive -Path (Join-Path $stage '*') -DestinationPath $zip -CompressionLevel Optimal
(Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash.ToLowerInvariant() | Set-Content -Encoding ascii "$zip.sha256"
Write-Host "Created $zip"
