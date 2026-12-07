param([Parameter(Mandatory=$true)][string]$Archive,[Parameter(Mandatory=$true)][string]$Destination)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$root=[System.IO.Path]::GetFullPath($Destination).TrimEnd('\')+'\'
[System.IO.Directory]::CreateDirectory($root) | Out-Null
$zip=[System.IO.Compression.ZipFile]::OpenRead($Archive)
try {
  foreach($entry in $zip.Entries) {
    if($entry.FullName -notmatch '^pgsql/(bin|lib|share)/' -and $entry.FullName -ne 'pgsql/server_license.txt'){ continue }
    $target=[System.IO.Path]::GetFullPath((Join-Path $root $entry.FullName))
    if(-not $target.StartsWith($root,[System.StringComparison]::OrdinalIgnoreCase)){throw 'Entrada fuera del destino'}
    if($entry.FullName.EndsWith('/')){[System.IO.Directory]::CreateDirectory($target) | Out-Null;continue}
    [System.IO.Directory]::CreateDirectory([System.IO.Path]::GetDirectoryName($target)) | Out-Null
    if(-not [System.IO.File]::Exists($target)){[System.IO.Compression.ZipFileExtensions]::ExtractToFile($entry,$target)}
  }
} finally {$zip.Dispose()}
