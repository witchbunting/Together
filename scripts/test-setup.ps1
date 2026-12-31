$ErrorActionPreference='Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
$root=(Resolve-Path -LiteralPath '.sdk').Path
$version=(Get-Content package.json -Raw | ConvertFrom-Json).version
$exe=(Resolve-Path -LiteralPath "release\Together-$version-Setup-x64.exe").Path
$target=Join-Path $root ("setup-test-"+[guid]::NewGuid().ToString("N"))
if(Test-Path -LiteralPath $target){throw 'Test folder must be new'}
$process=Start-Process -FilePath $exe -ArgumentList "/S /TEST /D=$target" -WindowStyle Hidden -PassThru -Wait
if ($process.ExitCode -ne 0) {throw 'Install failed'}
$test=(Resolve-Path -LiteralPath $target).Path
if ($test -ne $target -or (Split-Path $test -Parent) -ne $root){throw 'Invalid install path'}
$zip=[IO.Compression.ZipFile]::OpenRead((Resolve-Path -LiteralPath "release\Together-$version-win-x64.zip").Path)
$files=0
try {
 foreach($entry in $zip.Entries){
  if (!$entry.Name){continue}
  $src=$entry.Open()
  try {
   $path=Join-Path $target ($entry.FullName -replace '^Together/','')
   if((Get-FileHash -InputStream $src).Hash -ne (Get-FileHash -LiteralPath $path).Hash){throw "Different $path"}
   $files++
  }finally{$src.Dispose()}
 }
}finally{$zip.Dispose()}
if($files -lt 10){throw 'Incomplete archive'}
Write-Output "Installed and verified $files files against ZIP"
$env:TOGETHER_EXE=Join-Path $target 'Together.exe'
node_modules\.bin\playwright.cmd test start.e2e --output=test-results-setup
$code=$LASTEXITCODE
$sentinel=Join-Path $target 'user-test.txt'
Set-Content -LiteralPath $sentinel -Value 'keep'
$process=Start-Process -FilePath (Join-Path $target 'Uninstall.exe') -ArgumentList '/S' -WindowStyle Hidden -Wait -PassThru
for($n=0;$n -lt 30 -and (Test-Path (Join-Path $target 'Uninstall.exe'));$n++){Start-Sleep -Milliseconds 300}
$left=@(Get-ChildItem -LiteralPath $target -Force)
if ($process.ExitCode -ne 0 -or $left.Count -ne 1 -or $left[0].FullName -ne $sentinel){throw 'Uninstall check failed'}
Write-Output 'Uninstalled, preserved unrelated file'
Remove-Item -LiteralPath $sentinel
Remove-Item -LiteralPath $target
exit $code
