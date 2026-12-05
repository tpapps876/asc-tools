param([string[]]$Cases = @('B'), [int]$TimeoutSec = 240)
# Runs batch_test.py and auto-clicks "Finish" on any Tedds calc interface dialog (#32770) owned by TeddsCalc.exe.
$dev = 'C:\Dev\Asc-tools\Asc-TEDDS\_dev'
Add-Type @'
using System; using System.Text; using System.Runtime.InteropServices; using System.Collections.Generic;
public static class AF { public delegate bool EP(IntPtr h, IntPtr l);
[DllImport("user32.dll")] static extern bool EnumWindows(EP f, IntPtr l);
[DllImport("user32.dll")] static extern int GetWindowThreadProcessId(IntPtr h, out int pid);
[DllImport("user32.dll")] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
[DllImport("user32.dll")] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
[DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
[DllImport("user32.dll")] static extern bool IsWindowEnabled(IntPtr h);
[DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr h, EP f, IntPtr l);
[DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
public static string ClickFinish(int pid){ string done=null; EnumWindows((h,l)=>{int p; GetWindowThreadProcessId(h,out p);
  if(p!=pid || !IsWindowVisible(h)) return true; var cn=new StringBuilder(256); GetClassName(h,cn,256); if(cn.ToString()!="#32770") return true;
  var t=new StringBuilder(512); GetWindowText(h,t,512); IntPtr btn=IntPtr.Zero;
  EnumChildWindows(h,(c,l2)=>{var s=new StringBuilder(256); GetWindowText(c,s,256); if(s.ToString()=="Finish" && IsWindowVisible(c) && IsWindowEnabled(c)){btn=c; return false;} return true;},IntPtr.Zero);
  if(btn!=IntPtr.Zero){ SendMessage(btn,0x00F5,IntPtr.Zero,IntPtr.Zero); done="clicked Finish on '"+t+"'"; return false; }
  done="dialog without enabled Finish: '"+t+"'"; return true; },IntPtr.Zero); return done; } }
'@
$pre = @(Get-Process TeddsCalc -EA SilentlyContinue | % Id)
$out = "$dev\log_autofinish.txt"; $err = "$dev\log_autofinish_err.txt"
$p = Start-Process python -ArgumentList (@("`"$dev\batch_test.py`"") + $Cases) -NoNewWindow -PassThru -RedirectStandardOutput $out -RedirectStandardError $err
$sw = [Diagnostics.Stopwatch]::StartNew()
while (-not $p.HasExited -and $sw.Elapsed.TotalSeconds -lt $TimeoutSec) {
  Start-Sleep -Milliseconds 700
  foreach ($tp in Get-Process TeddsCalc -EA SilentlyContinue) { if ($pre -notcontains $tp.Id) { $r = [AF]::ClickFinish($tp.Id); if ($r) { "{0:N1}s {1}" -f $sw.Elapsed.TotalSeconds, $r } } }
}
if (-not $p.HasExited) { "TIMEOUT"; $p.Kill() }
Get-Content $out, $err
Start-Sleep 3
foreach ($tp in Get-Process TeddsCalc -EA SilentlyContinue) { if ($pre -notcontains $tp.Id) { "TeddsCalc pid $($tp.Id) still alive after client exit - killing"; Stop-Process -Id $tp.Id -Force } }
