param([string]$Step, [int]$TimeoutSec = 90, [string[]]$Exprs = @(), [string]$Script = 'smoke_calc.py')
# Runs one smoke_calc.py step with a timeout; dumps any TeddsCalc windows if it hangs; kills TeddsCalc afterwards.
$dev = 'C:\Dev\Asc-tools\Asc-TEDDS\_dev'
Add-Type @'
using System; using System.Text; using System.Runtime.InteropServices; using System.Collections.Generic;
public static class W { public delegate bool EP(IntPtr h, IntPtr l);
[DllImport("user32.dll")] public static extern bool EnumWindows(EP f, IntPtr l);
[DllImport("user32.dll")] public static extern int GetWindowThreadProcessId(IntPtr h, out int pid);
[DllImport("user32.dll")] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
[DllImport("user32.dll")] public static extern int GetClassName(IntPtr h, StringBuilder s, int n);
[DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
[DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr h, EP f, IntPtr l);
public static List<string> Get(int pid){ var r=new List<string>(); EnumWindows((h,l)=>{int p; GetWindowThreadProcessId(h,out p); if(p==pid && IsWindowVisible(h)){var sb=new StringBuilder(512); GetWindowText(h,sb,512); var cn=new StringBuilder(256); GetClassName(h,cn,256); string s="TOP["+cn+"]: "+sb; EnumChildWindows(h,(c,l2)=>{var sb2=new StringBuilder(2048); GetWindowText(c,sb2,2048); if(sb2.Length>0) s+=" | "+sb2; return true;},IntPtr.Zero); r.Add(s);} return true;},IntPtr.Zero); return r; } }
'@
$pre = @(Get-Process TeddsCalc -EA SilentlyContinue | % Id)
if ($Script -eq 'smoke_calc.py') { $argList = @("`"$dev\smoke_calc.py`"", $Step, 'x') + ($Exprs | % { "`"$_`"" }) } else { $argList = @("`"$dev\$Script`"") + $Exprs }
$out = "$dev\log_$Step.txt"; $err = "$dev\log_${Step}_err.txt"
$p = Start-Process python -ArgumentList $argList -NoNewWindow -PassThru -RedirectStandardOutput $out -RedirectStandardError $err
if (-not $p.WaitForExit($TimeoutSec * 1000)) {
  "TIMEOUT after $TimeoutSec s - windows owned by Tedds processes:"
  foreach ($tp in Get-Process | ? { $_.ProcessName -match 'Tedds' }) { "  pid $($tp.Id) $($tp.ProcessName)"; [W]::Get($tp.Id) | % { "    $_" } }
  $p.Kill()
}
Get-Content $out, $err
foreach ($tp in Get-Process TeddsCalc -EA SilentlyContinue) { if ($pre -notcontains $tp.Id) { "killing TeddsCalc pid $($tp.Id)"; Stop-Process -Id $tp.Id -Force } }
