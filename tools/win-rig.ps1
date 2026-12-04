# Test only: the Win32 half of tools/win-rig.mjs (read it first). Every call is read-only on the
# desktop or aimed at one window handle the rig started; nothing here moves the mouse, sends a key,
# activates a window or changes the foreground. Prints one JSON object.
#   win-rig.ps1 find <pid>                      the rig's main window (top level, title Quackblox)
#   win-rig.ps1 check <pid> <exe> <hwnd>        whether the pid is still the rig's exe and the hwnd still its window
#   win-rig.ps1 state <hwnd> <pid>              visible, minimized, maximized, styles, rects, dpi, foreground
#   win-rig.ps1 shot <hwnd> <out.png> [client] [page.png]  PrintWindow flag 2, the client area from page.png when given
#   win-rig.ps1 hit <hwnd> <x> <y>              WM_NCHITTEST by SendMessageTimeout, x y in physical px from the window's top left
#   win-rig.ps1 size <hwnd> <w> <h>             client area of w x h logical px, no move, no activation, no z-order change
#   win-rig.ps1 sys <hwnd> <min|max|restore|close>   posts WM_SYSCOMMAND (close: WM_CLOSE)
#   win-rig.ps1 fg                              the foreground window and its process
#   win-rig.ps1 watch <pid> <ms> <exe>          foreground every 100 ms for ms; flags any window of the rig or its
#                                               WebView2 processes in front or drawn on a monitor, and ends the rig
param([string]$Cmd, [string]$P1, [string]$P2, [string]$P3, [string]$P4)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
if (-not ('RigWin' -as [type])) {
Add-Type -ReferencedAssemblies System.Drawing @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
public static class RigWin {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
  public delegate bool EnumProc(IntPtr h, IntPtr p);
  [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr c);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc f, IntPtr p);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern IntPtr GetWindow(IntPtr h, uint cmd);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowTextW(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassNameW(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsZoomed(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool ClientToScreen(IntPtr h, ref System.Drawing.Point p);
  [DllImport("user32.dll", EntryPoint = "GetWindowLongPtrW")] public static extern IntPtr GetWindowLongPtr(IntPtr h, int i);
  [DllImport("user32.dll")] public static extern uint GetDpiForWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr MonitorFromRect(ref RECT r, uint flags);
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h, IntPtr dc, uint f);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint f);
  [DllImport("user32.dll")] public static extern bool PostMessageW(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] public static extern IntPtr SendMessageTimeoutW(IntPtr h, uint m, IntPtr w, IntPtr l, uint flags, uint ms, out IntPtr result);
  [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr h, int a, out RECT r, int size);
  [DllImport("dwmapi.dll", EntryPoint = "DwmGetWindowAttribute")] static extern int DwmGetInt(IntPtr h, int a, out int v, int size);

  // DWMWA_CLOAKED: composed by DWM but never drawn on a monitor nor given the mouse.
  public static bool Cloaked(IntPtr h) { int v; return DwmGetInt(h, 14, out v, 4) == 0 && v != 0; }

  // Per-monitor aware: every rect, point and picture here is in physical pixels.
  public static void Aware() { SetThreadDpiAwarenessContext(new IntPtr(-4)); }

  public static string Text(IntPtr h) { var s = new StringBuilder(256); GetWindowTextW(h, s, 256); return s.ToString(); }
  public static string Class(IntPtr h) { var s = new StringBuilder(256); GetClassNameW(h, s, 256); return s.ToString(); }
  public static uint Pid(IntPtr h) { uint p; GetWindowThreadProcessId(h, out p); return p; }

  public static List<IntPtr> TopLevel(uint pid) {
    var list = new List<IntPtr>();
    EnumWindows((h, p) => { if (Pid(h) == pid) list.Add(h); return true; }, IntPtr.Zero);
    return list;
  }

  // Any visible window of the rig (pid) or of its WebView2 processes (family: Chromium draws the
  // <select> list, tooltips and pickers from there) that touches a monitor and can be drawn there.
  // A window of the rig itself that is layered and lets clicks through (never given an alpha)
  // draws nothing: tao's event target window is one, visible on purpose so it gets WM_PAINT. The
  // family's layered windows count: Chromium's popups are layered and do draw. A cloaked window
  // draws nothing (cloaked = true counts those too).
  public static IntPtr OnScreen(uint pid, uint[] family, bool cloaked) {
    var ids = new HashSet<uint>(family); ids.Add(pid);
    var list = new List<IntPtr>();
    EnumWindows((h, p) => { if (ids.Contains(Pid(h))) list.Add(h); return true; }, IntPtr.Zero);
    foreach (var h in list) {
      if (!IsWindowVisible(h) || IsIconic(h)) continue;
      if (!cloaked && Cloaked(h)) continue;
      long ex = GetWindowLongPtr(h, -20).ToInt64();
      if (Pid(h) == pid && (ex & 0x80020) == 0x80020) continue;
      RECT r; GetWindowRect(h, out r);
      if (r.R <= r.L || r.B <= r.T) continue;
      if (MonitorFromRect(ref r, 0) != IntPtr.Zero) return h;
    }
    return IntPtr.Zero;
  }

  public static RECT Frame(IntPtr h) {
    RECT r;
    if (DwmGetWindowAttribute(h, 9, out r, Marshal.SizeOf(typeof(RECT))) != 0) GetWindowRect(h, out r);
    return r;
  }

  // The frame from PrintWindow; the client area from `page` (the page's own DevTools capture)
  // when given: PrintWindow of the WebView2 content left white streaks and once a missing button
  // (measured 04/12/26), the DevTools capture of the same moment had neither.
  public static void Shot(IntPtr h, string path, bool client, string page) {
    RECT w; GetWindowRect(h, out w);
    RECT c; GetClientRect(h, out c);
    var p = new System.Drawing.Point(0, 0); ClientToScreen(h, ref p);
    var bmp = new System.Drawing.Bitmap(w.R - w.L, w.B - w.T);
    using (var g = System.Drawing.Graphics.FromImage(bmp)) {
      var dc = g.GetHdc();
      PrintWindow(h, dc, 2);
      g.ReleaseHdc(dc);
      if (!string.IsNullOrEmpty(page)) {
        using (var img = System.Drawing.Image.FromFile(page)) {
          g.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic;
          g.DrawImage(img, new System.Drawing.Rectangle(p.X - w.L, p.Y - w.T, c.R, c.B));
        }
      }
    }
    System.Drawing.Rectangle crop;
    if (client) {
      crop = new System.Drawing.Rectangle(p.X - w.L, p.Y - w.T, c.R, c.B);
    } else {
      // Without the invisible resize borders Windows 11 keeps around a framed window.
      var f = Frame(h);
      crop = new System.Drawing.Rectangle(f.L - w.L, f.T - w.T, f.R - f.L, f.B - f.T);
    }
    crop.Intersect(new System.Drawing.Rectangle(0, 0, bmp.Width, bmp.Height));
    using (var cut = bmp.Clone(crop, bmp.PixelFormat)) cut.Save(path, System.Drawing.Imaging.ImageFormat.Png);
    bmp.Dispose();
  }
}
"@
}
[RigWin]::Aware()

function Out-Json($o) { $o | ConvertTo-Json -Compress -Depth 5 }
function ToHwnd($s) { [IntPtr][int64]$s }
function Rect($r) { @{ left = $r.L; top = $r.T; right = $r.R; bottom = $r.B; width = $r.R - $r.L; height = $r.B - $r.T } }

$WS = [ordered]@{ WS_POPUP = 0x80000000; WS_CHILD = 0x40000000; WS_MINIMIZE = 0x20000000; WS_VISIBLE = 0x10000000; WS_DISABLED = 0x08000000; WS_CLIPSIBLINGS = 0x04000000; WS_CLIPCHILDREN = 0x02000000; WS_MAXIMIZE = 0x01000000; WS_CAPTION = 0x00C00000; WS_BORDER = 0x00800000; WS_DLGFRAME = 0x00400000; WS_VSCROLL = 0x00200000; WS_HSCROLL = 0x00100000; WS_SYSMENU = 0x00080000; WS_THICKFRAME = 0x00040000; WS_MINIMIZEBOX = 0x00020000; WS_MAXIMIZEBOX = 0x00010000 }
$WSEX = [ordered]@{ WS_EX_NOACTIVATE = 0x08000000; WS_EX_NOREDIRECTIONBITMAP = 0x00200000; WS_EX_LAYERED = 0x00080000; WS_EX_APPWINDOW = 0x00040000; WS_EX_CONTROLPARENT = 0x00010000; WS_EX_TOOLWINDOW = 0x00000080; WS_EX_CLIENTEDGE = 0x00000200; WS_EX_WINDOWEDGE = 0x00000100; WS_EX_TOPMOST = 0x00000008; WS_EX_TRANSPARENT = 0x00000020; WS_EX_ACCEPTFILES = 0x00000010; WS_EX_DLGMODALFRAME = 0x00000001 }
function Bits($v, $table) { @($table.Keys | Where-Object { ($v -band $table[$_]) -eq $table[$_] -and $table[$_] -ne 0 }) }

# The processes the rig started, at any depth (its WebView2 processes).
function Family([uint32]$root) {
  $all = @(Get-CimInstance Win32_Process -Property ProcessId, ParentProcessId)
  $out = New-Object System.Collections.Generic.List[uint32]
  $queue = New-Object System.Collections.Generic.Queue[uint32]
  $queue.Enqueue($root)
  while ($queue.Count) {
    $p = $queue.Dequeue()
    foreach ($c in $all) {
      if ($c.ParentProcessId -eq $p -and $c.ProcessId -ne $p -and -not $out.Contains([uint32]$c.ProcessId)) {
        $out.Add([uint32]$c.ProcessId); $queue.Enqueue([uint32]$c.ProcessId)
      }
    }
  }
  ,$out.ToArray()
}

# Whether pid is still the exe this run launched, and hwnd still a window of it.
function Ours([uint32]$p, [string]$exe) {
  $proc = Get-Process -Id $p -ErrorAction SilentlyContinue
  $proc -and $proc.Path -and ($proc.Path -ieq $exe)
}

function Fg {
  $f = [RigWin]::GetForegroundWindow()
  @{ hwnd = [int64]$f; pid = [int64][RigWin]::Pid($f); title = [RigWin]::Text($f) }
}

switch ($Cmd) {
  'find' {
    $pid_ = [uint32]$P1
    $all = [RigWin]::TopLevel($pid_)
    $main = $all | Where-Object { [RigWin]::GetWindow($_, 4) -eq [IntPtr]::Zero -and [RigWin]::Text($_) -eq 'Quackblox' -and [RigWin]::IsWindowVisible($_) } | Select-Object -First 1
    Out-Json @{ hwnd = if ($main) { [int64]$main } else { 0 }; windows = @($all | ForEach-Object { @{ hwnd = [int64]$_; title = [RigWin]::Text($_); class = [RigWin]::Class($_); visible = [RigWin]::IsWindowVisible($_) } }) }
  }
  'check' {
    $alive = [bool](Ours ([uint32]$P1) $P2)
    $h = ToHwnd $P3
    $hwndOk = $alive -and [RigWin]::IsWindow($h) -and ([RigWin]::Pid($h) -eq [uint32]$P1)
    Out-Json @{ alive = $alive; hwndOk = [bool]$hwndOk }
  }
  'state' {
    $h = ToHwnd $P1
    $family = Family ([uint32]$P2)
    if (-not [RigWin]::IsWindow($h)) { Out-Json @{ exists = $false }; break }
    $style = [int64][RigWin]::GetWindowLongPtr($h, -16) -band 0xFFFFFFFF
    $ex = [int64][RigWin]::GetWindowLongPtr($h, -20) -band 0xFFFFFFFF
    $r = New-Object RigWin+RECT; [RigWin]::GetWindowRect($h, [ref]$r) | Out-Null
    $c = New-Object RigWin+RECT; [RigWin]::GetClientRect($h, [ref]$c) | Out-Null
    $p = New-Object System.Drawing.Point 0, 0; [RigWin]::ClientToScreen($h, [ref]$p) | Out-Null
    $dpi = [RigWin]::GetDpiForWindow($h)
    $fg = Fg
    Out-Json ([ordered]@{
      exists = $true; hwnd = [int64]$h; title = [RigWin]::Text($h)
      visible = [RigWin]::IsWindowVisible($h); minimized = [RigWin]::IsIconic($h); maximized = [RigWin]::IsZoomed($h)
      style = ('0x{0:X8}' -f $style); styleBits = Bits $style $WS
      exStyle = ('0x{0:X8}' -f $ex); exStyleBits = Bits $ex $WSEX
      rect = Rect $r; frame = Rect ([RigWin]::Frame($h))
      client = @{ left = $p.X; top = $p.Y; width = $c.R; height = $c.B }
      dpi = $dpi; scale = $dpi / 96
      cloaked = [RigWin]::Cloaked($h)
      onScreen = ([RigWin]::OnScreen([uint32]$P2, $family, $true) -ne [IntPtr]::Zero)
      drawnOnScreen = ([RigWin]::OnScreen([uint32]$P2, $family, $false) -ne [IntPtr]::Zero)
      family = $family
      foreground = $fg; isForeground = ($fg.hwnd -eq [int64]$h) -or ($fg.pid -eq [int64]$P2) -or ($family -contains [uint32]$fg.pid)
    })
  }
  'shot' {
    [RigWin]::Shot((ToHwnd $P1), [IO.Path]::GetFullPath($P2), $P3 -eq 'client', $P4)
    Out-Json @{ saved = [IO.Path]::GetFullPath($P2) }
  }
  'hit' {
    $h = ToHwnd $P1
    $r = New-Object RigWin+RECT; [RigWin]::GetWindowRect($h, [ref]$r) | Out-Null
    $x = $r.L + [int]$P2; $y = $r.T + [int]$P3
    $l = [IntPtr](([int64]($y -band 0xFFFF) -shl 16) -bor ([int64]($x -band 0xFFFF)))
    $res = [IntPtr]::Zero
    $ok = [RigWin]::SendMessageTimeoutW($h, 0x84, [IntPtr]::Zero, $l, 0x0002, 2000, [ref]$res)
    $names = @{ -2 = 'HTERROR'; -1 = 'HTTRANSPARENT'; 0 = 'HTNOWHERE'; 1 = 'HTCLIENT'; 2 = 'HTCAPTION'; 3 = 'HTSYSMENU'; 4 = 'HTGROWBOX'; 5 = 'HTMENU'; 6 = 'HTHSCROLL'; 7 = 'HTVSCROLL'; 8 = 'HTMINBUTTON'; 9 = 'HTMAXBUTTON'; 10 = 'HTLEFT'; 11 = 'HTRIGHT'; 12 = 'HTTOP'; 13 = 'HTTOPLEFT'; 14 = 'HTTOPRIGHT'; 15 = 'HTBOTTOM'; 16 = 'HTBOTTOMLEFT'; 17 = 'HTBOTTOMRIGHT'; 18 = 'HTBORDER'; 20 = 'HTCLOSE'; 21 = 'HTHELP' }
    $v = [int]([int64]$res)
    Out-Json @{ answered = ($ok -ne [IntPtr]::Zero); value = $v; name = $names[$v]; screen = @{ x = $x; y = $y } }
  }
  'size' {
    $h = ToHwnd $P1
    $scale = [RigWin]::GetDpiForWindow($h) / 96
    $r = New-Object RigWin+RECT; [RigWin]::GetWindowRect($h, [ref]$r) | Out-Null
    $c = New-Object RigWin+RECT; [RigWin]::GetClientRect($h, [ref]$c) | Out-Null
    $w = [int][Math]::Round([double]$P2 * $scale) + (($r.R - $r.L) - $c.R)
    $ht = [int][Math]::Round([double]$P3 * $scale) + (($r.B - $r.T) - $c.B)
    # SWP_NOMOVE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_NOOWNERZORDER
    $ok = [RigWin]::SetWindowPos($h, [IntPtr]::Zero, 0, 0, $w, $ht, 0x0002 -bor 0x0004 -bor 0x0010 -bor 0x0200)
    Out-Json @{ ok = $ok; outer = @{ width = $w; height = $ht } }
  }
  'sys' {
    $h = ToHwnd $P1
    $codes = @{ min = 0xF020; max = 0xF030; restore = 0xF120 }
    if ($P2 -eq 'close') { $ok = [RigWin]::PostMessageW($h, 0x10, [IntPtr]::Zero, [IntPtr]::Zero) }
    elseif ($codes.ContainsKey($P2)) { $ok = [RigWin]::PostMessageW($h, 0x112, [IntPtr]$codes[$P2], [IntPtr]::Zero) }
    else { throw "sys takes min, max, restore or close" }
    Out-Json @{ posted = $ok; what = $P2 }
  }
  'fg' { Out-Json (Fg) }
  'watch' {
    $pid_ = [uint32]$P1
    $exe = $P3
    if (-not (Ours $pid_ $exe)) { throw "pid $pid_ is not the rig's exe $exe" }
    $family = Family $pid_
    $until = [DateTime]::UtcNow.AddMilliseconds([int]$P2)
    $seen = [ordered]@{}
    $bad = @()
    $slips = [ordered]@{}
    $looks = 0
    while ([DateTime]::UtcNow -lt $until) {
      $f = Fg
      $looks++
      # The WebView2 processes come and go: read again every 2 s or so.
      if ($looks % 20 -eq 0) { $family = Family $pid_ }
      if (-not $seen.Contains("$($f.hwnd)")) {
        # A new foreground: its process and its parents, so a window of the rig's WebView2
        # processes counts as the rig's too.
        $chain = @()
        $p = [int64]$f.pid
        for ($i = 0; $i -lt 6 -and $p -gt 0; $i++) {
          $proc = Get-CimInstance Win32_Process -Filter "ProcessId=$p" -ErrorAction SilentlyContinue
          if (-not $proc) { break }
          $chain += "$($proc.Name)#$p"
          if ($p -eq $pid_) { $bad += "foreground was a window of the rig's process tree ($($f.hwnd), $($chain -join ' < '))" }
          $p = [int64]$proc.ParentProcessId
        }
        $f.process = $chain -join ' < '
        $f.at = $looks
        $seen["$($f.hwnd)"] = $f
      }
      if ($f.pid -eq $pid_ -or $family -contains [uint32]$f.pid) { $bad += "foreground was the rig's window $($f.hwnd)" }
      $slip = [RigWin]::OnScreen($pid_, $family, $true)
      if ($slip -ne [IntPtr]::Zero -and -not $slips.Contains("$slip")) { $slips["$slip"] = $looks }
      $on = [RigWin]::OnScreen($pid_, $family, $false)
      if ($on -ne [IntPtr]::Zero) {
        $r = New-Object RigWin+RECT; [RigWin]::GetWindowRect($on, [ref]$r) | Out-Null
        $ex = [int64][RigWin]::GetWindowLongPtr($on, -20) -band 0xFFFFFFFF
        $bad += "rig window $([int64]$on) of pid $([RigWin]::Pid($on)) on screen (title '$([RigWin]::Text($on))', class $([RigWin]::Class($on)), rect $($r.L),$($r.T),$($r.R),$($r.B), exstyle 0x$('{0:X8}' -f $ex))"
      }
      if ($bad.Count) {
        # Ended at once, and only while the pid is still the exe this run launched: never left in
        # front of him while node waits, never another process that took the pid over.
        if (Ours $pid_ $exe) { Stop-Process -Id $pid_ -Force -ErrorAction SilentlyContinue }
        break
      }
      Start-Sleep -Milliseconds 100
    }
    # cloakedOnMonitor: a rig window on a monitor while cloaked (drawn nowhere), at which look.
    Out-Json @{ looks = $looks; foregrounds = @($seen.Values); violations = $bad; cloakedOnMonitor = $slips }
  }
  default { throw "unknown command '$Cmd'" }
}
