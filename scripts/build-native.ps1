$ErrorActionPreference='Stop'
$projectRoot=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$sdk=if($env:DOTNET_ROOT -and (Test-Path (Join-Path $env:DOTNET_ROOT 'dotnet.exe'))){Join-Path $env:DOTNET_ROOT 'dotnet.exe'}elseif(Test-Path -LiteralPath 'D:\Development\dotnet\dotnet.exe'){'D:\Development\dotnet\dotnet.exe'}else{'dotnet'}
$version=(Get-Content -LiteralPath (Join-Path $projectRoot 'package.json') -Raw | ConvertFrom-Json).version
Push-Location -LiteralPath $projectRoot
try {
  & node --input-type=module -e "import {verifyWindowFrame} from './scripts/build-window-frame.mjs'; await verifyWindowFrame();" 2>$null
  if($LASTEXITCODE -ne 0){& (Join-Path $PSScriptRoot 'prepare-window-frame.ps1')}
} finally {Pop-Location}
$publishTarget=[IO.Path]::GetFullPath((Join-Path $projectRoot 'native\publish'))
$staging=[IO.Path]::GetFullPath((Join-Path $projectRoot ('.packaging\native-stage-'+[Guid]::NewGuid().ToString('N'))))
function Assert-PublishIdle {
  foreach($running in @(Get-Process -Name 'DiskManager - NTFS 快速扫描','DiskManager 磁盘扫描','DiskManager.Native' -ErrorAction SilentlyContinue)) {
    if($running.Path -and $running.Path.StartsWith($publishTarget+'\',[StringComparison]::OrdinalIgnoreCase)) { throw '请先正常退出开发版 DiskManager 及其扫描任务，再构建原生后台。' }
  }
}
Assert-PublishIdle
& $sdk publish (Join-Path $projectRoot 'native\DiskManager.Native.csproj') -c Release -p:Version=$version -o $staging
if($LASTEXITCODE -ne 0){throw 'Native build failed.'}
$helper=Get-Item -LiteralPath (Join-Path $staging 'DiskManager - NTFS 快速扫描.exe')
if($helper.Length -lt 5000000){throw 'Expected a self-contained native bundle.'}
if($helper.VersionInfo.FileDescription -cne $helper.BaseName -or $helper.VersionInfo.ProductName -cne 'DiskManager'){throw 'The helper name and file description must identify the product and action.'}
Assert-PublishIdle
$previous=Join-Path $projectRoot ('.packaging\native-previous-'+[Guid]::NewGuid().ToString('N'))
foreach($target in @($staging,$previous)){
  if(-not ([IO.Path]::GetFullPath($target)).StartsWith($projectRoot+'\',[StringComparison]::OrdinalIgnoreCase)){throw 'Native output path is outside the workspace.'}
}
if(Test-Path -LiteralPath $publishTarget){
  $resolved=(Resolve-Path -LiteralPath $publishTarget).Path
  if($resolved -ne $publishTarget -or -not $resolved.StartsWith($projectRoot+'\',[StringComparison]::OrdinalIgnoreCase) -or ((Get-Item -LiteralPath $publishTarget).Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'Native output path is outside the owned workspace.'}
  Move-Item -LiteralPath $publishTarget -Destination $previous
}
if(-not $staging.StartsWith($projectRoot+'\',[StringComparison]::OrdinalIgnoreCase)){throw 'Native staging path is outside the workspace.'}
try{Move-Item -LiteralPath $staging -Destination $publishTarget}
catch{
  if((Test-Path -LiteralPath $previous) -and -not (Test-Path -LiteralPath $publishTarget)){Move-Item -LiteralPath $previous -Destination $publishTarget}
  throw
}
