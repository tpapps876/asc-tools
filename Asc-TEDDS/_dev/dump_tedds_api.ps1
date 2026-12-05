param([string]$dir='C:\Program Files\Tekla\Structural\Tedds', [string]$out)
$names = 'Tedds.TeddsCalcIA.dll','Tedds.TeddsIA.dll','Tedds.Interop.dll','Tedds.Application.dll','Tedds.RtfToPdfIA.dll','Tedds.ExpressoLibIA.dll','Tedds.LibraryAccessSystemIA.dll'
$sb = New-Object System.Text.StringBuilder
foreach($n in $names){
  $p = Join-Path $dir $n
  try { $a = [Reflection.Assembly]::LoadFrom($p) } catch { [void]$sb.AppendLine("## $n LOAD FAILED: $($_.Exception.Message)"); continue }
  [void]$sb.AppendLine("## $n  ($($a.FullName))")
  try { $types = $a.GetExportedTypes() } catch [Reflection.ReflectionTypeLoadException] { $types = $_.Exception.Types | ? {$_} }
  foreach($t in ($types | Sort-Object FullName)){
    $kind = if($t.IsInterface){'interface'}elseif($t.IsEnum){'enum'}else{'class'}
    $guid = ($t.GetCustomAttributes($false) | ? { $_.GetType().Name -eq 'GuidAttribute' } | % { $_.Value }) -join ''
    $coc = ($t.GetCustomAttributes($false) | ? { $_.GetType().Name -eq 'CoClassAttribute' } | % { $_.CoClass.FullName }) -join ''
    [void]$sb.AppendLine("### $kind $($t.FullName) $(if($guid){"GUID=$guid"}) $(if($coc){"CoClass=$coc"})")
    if($t.IsEnum){ [void]$sb.AppendLine('    ' + (([Enum]::GetNames($t) | % { "$_=$([int][Enum]::Parse($t,$_))" }) -join ', ')); continue }
    foreach($m in $t.GetMembers([Reflection.BindingFlags]'Public,Instance,Static,DeclaredOnly') | Sort-Object Name){
      if($m.MemberType -eq 'Method'){ if($m.IsSpecialName){continue}
        $ps = ($m.GetParameters() | % { $o = if($_.IsOut){'out '}elseif($_.ParameterType.IsByRef){'ref '}else{''}; $opt = if($_.IsOptional){'[opt] '}else{''}; "$opt$o$($_.ParameterType.Name) $($_.Name)" }) -join ', '
        [void]$sb.AppendLine("    $($m.ReturnType.Name) $($m.Name)($ps)") }
      elseif($m.MemberType -eq 'Property'){ $acc = @(); if($m.CanRead){$acc+='get'}; if($m.CanWrite){$acc+='set'}
        $ip = ($m.GetIndexParameters() | % { "$($_.ParameterType.Name) $($_.Name)" }) -join ', '
        [void]$sb.AppendLine("    prop $($m.PropertyType.Name) $($m.Name)$(if($ip){"[$ip]"}) {$($acc -join ';')}") }
    }
  }
}
$sb.ToString() | Out-File -Encoding utf8 $out
