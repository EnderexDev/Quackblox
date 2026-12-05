// Test rig only (tools/win-rig.mjs): QUACKBLOX_RIG=<run id> starts the real window inert, for
// what a browser cannot show (the frame, the window buttons, the hit test at the edges, close to
// tray) while the owner's own Quackblox and Roblox clients run on the same PC. Next to
// QUACKBLOX_NO_LAUNCH (accounts.rs), which only refuses `play`.
//
// In this mode:
// - the identifier is "dev.enderex.quackblox.rig.<run id>": its own empty data folders and its
//   own WebView2 profile, and no single-instance lock (the plugin is not registered);
// - none of the services start: no multi (no mutex, no Roblox ended), no client watcher (no tray
//   sweep, no taskkill), no global hotkeys, no phone port, no Discord, no schedule, no login
//   check, no temp clean-up, no tray icon, no autostart read or write;
// - the commands that would touch a Roblox window, open a window or dialog, read the Roblox
//   app's login or write outside the rig's folder answer an error (or an empty value) instead;
// - the main window is created hidden and shown without activation only once it is off screen and
//   cloaked in DWM (composed, so PrintWindow and the page work, but never drawn on a monitor nor
//   given the mouse), and a
//   subclass keeps it off screen: a move that would touch a monitor lands at one spot off screen
//   nearest the primary monitor (so its scale is kept), nothing activates it or changes its
//   z-order, a window that still reaches a monitor (a maximize does) is sent back at once, and it
//   keeps WS_EX_NOACTIVATE whatever style the app sets later; a drag or resize by the frame is
//   refused (Windows' move loop would follow the real mouse) and logged as "rig: drag";
// - any other top-level window the process or its WebView2 processes show (Chromium's native
//   popups: a <select> list, a tooltip, a picker) is cloaked when it can be and sent off screen by
//   WinEvent hooks; the right-click menu and the link status bar are off.
//
// A rig build (identifier "dev.enderex.quackblox.rig", set by tools/win-rig.mjs) refuses to start
// without the variable, and any other build refuses to start with it.
//
// The desktop mode (QUACKBLOX_RIG_DESKTOP=<name>, `win-rig.mjs start --desktop`): the process runs
// on a separate Windows desktop the rig created, which is never the input desktop, so nothing on
// it is ever drawn on the owner's monitors or takes his focus. There the window is a normal one
// (not cloaked, not kept off screen, placed at 80,80 of that desktop), so a maximize, a restore and
// a minimize really happen. It refuses to start unless the thread's desktop is that name and not
// Default or Winlogon. The services stay off as in the cloaked mode, and a drag or resize by the
// frame is still refused (Windows' move loop follows a mouse that desktop never has).
use std::sync::OnceLock;
use std::sync::atomic::{AtomicI32, Ordering};

use tauri::{App, Manager};
use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, POINT, RECT, WPARAM};
use windows::Win32::Graphics::Dwm::{DWMWA_CLOAK, DwmSetWindowAttribute};
use windows::Win32::Graphics::Gdi::{GetMonitorInfoW, MONITOR_DEFAULTTONEAREST, MONITOR_DEFAULTTONULL, MONITOR_DEFAULTTOPRIMARY, MONITORINFO, MonitorFromPoint, MonitorFromRect};
use windows::Win32::UI::Accessibility::{HWINEVENTHOOK, SetWinEventHook};
use windows::Win32::UI::Shell::{DefSubclassProc, SetWindowSubclass};
use windows::Win32::UI::WindowsAndMessaging::{
    EVENT_OBJECT_CREATE, EVENT_OBJECT_LOCATIONCHANGE, EVENT_OBJECT_SHOW, GetWindowThreadProcessId, WINEVENT_SKIPOWNPROCESS, GA_ROOT, GWL_EXSTYLE, GWL_STYLE, GetAncestor, GetClassNameW, HTBOTTOMRIGHT, HTCAPTION, HTLEFT, IsWindowVisible, WM_NCLBUTTONDOWN, WM_SYSCOMMAND, GetWindowLongPtrW, GetWindowRect, MA_NOACTIVATE, OBJID_WINDOW, WINEVENT_OUTOFCONTEXT,
    WS_EX_LAYERED, WS_EX_TRANSPARENT, STYLESTRUCT, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SWP_NOZORDER, SetWindowLongPtrW, SetWindowPos,
    WINDOWPOS, WM_MOUSEACTIVATE, WM_STYLECHANGING, WM_WINDOWPOSCHANGED, WM_WINDOWPOSCHANGING, WS_EX_NOACTIVATE,
};

pub const VAR: &str = "QUACKBLOX_RIG";
const PREFIX: &str = "dev.enderex.quackblox.rig";
/// How far from the primary monitor's edge the window lives, in physical pixels: far from any
/// monitor, and inside the signed 16 bits WM_NCHITTEST carries a point in.
const AWAY: i32 = 18000;
/// Where the config puts it at creation, in logical pixels; setup then moves it to the spot.
const OFF_LOGICAL: f64 = -9000.0;
/// The spot (top left, physical px), chosen once at setup by `spot`.
static SPOT_X: AtomicI32 = AtomicI32::new(-25000);
static SPOT_Y: AtomicI32 = AtomicI32::new(-25000);

fn spot() -> (i32, i32) {
    (SPOT_X.load(Ordering::Relaxed), SPOT_Y.load(Ordering::Relaxed))
}

/// Off screen on the side of the primary monitor that no other monitor is nearer to, so the
/// window and WebView2 take the primary's scale and keep it. Measured 04/12/26: at -25000,-25000
/// the nearest monitor was a 150% one left of the 125% primary, and a maximize sent there and back
/// changed the window to 150%.
fn choose_spot() -> (i32, i32) {
    let primary = unsafe { MonitorFromPoint(POINT { x: 0, y: 0 }, MONITOR_DEFAULTTOPRIMARY) };
    let mut info = MONITORINFO { cbSize: std::mem::size_of::<MONITORINFO>() as u32, ..Default::default() };
    if !unsafe { GetMonitorInfoW(primary, &mut info) }.as_bool() {
        return spot();
    }
    let m = info.rcMonitor;
    let (w, h) = (m.right - m.left, m.bottom - m.top);
    // Sized as the whole monitor, so a maximized window there is still nearest the primary.
    let candidates = [(m.left, m.top - AWAY - h), (m.left, m.bottom + AWAY), (m.left - AWAY - w, m.top), (m.right + AWAY, m.top)];
    for (x, y) in candidates {
        let r = RECT { left: x, top: y, right: x + w, bottom: y + h };
        let fits16 = [r.left, r.top, r.right, r.bottom].iter().all(|v| (-32000..32000).contains(v));
        if fits16 && !on_a_monitor(&r) && unsafe { MonitorFromRect(&r, MONITOR_DEFAULTTONEAREST) } == primary {
            return (x, y);
        }
    }
    spot()
}

static RUN: OnceLock<Option<String>> = OnceLock::new();

/// The run id when this start is the rig.
fn run_id() -> Option<&'static str> {
    RUN.get_or_init(|| {
        let id = std::env::var(VAR).ok()?;
        let clean: String = id.chars().filter(|c| c.is_ascii_alphanumeric() || *c == '-').take(40).collect();
        (!clean.is_empty()).then_some(clean)
    })
    .as_deref()
}

pub fn on() -> bool {
    run_id().is_some()
}

pub const DESK_VAR: &str = "QUACKBLOX_RIG_DESKTOP";

/// The separate desktop's name when this run uses the desktop mode.
fn desk_name() -> Option<String> {
    let name = std::env::var(DESK_VAR).ok()?;
    let clean: String = name.chars().filter(|c| c.is_ascii_alphanumeric() || *c == '-').take(60).collect();
    (!clean.is_empty()).then_some(clean)
}

#[link(name = "user32")]
unsafe extern "system" {
    fn GetThreadDesktop(thread: u32) -> isize;
    fn GetUserObjectInformationW(obj: isize, index: i32, info: *mut u16, len: u32, needed: *mut u32) -> i32;
}

/// The name of the desktop this thread runs on (UOI_NAME), as Windows has it.
fn thread_desktop() -> Option<String> {
    let desk = unsafe { GetThreadDesktop(windows::Win32::System::Threading::GetCurrentThreadId()) };
    if desk == 0 {
        return None;
    }
    let mut buf = [0u16; 256];
    let mut need = 0u32;
    let ok = unsafe { GetUserObjectInformationW(desk, 2, buf.as_mut_ptr(), (buf.len() * 2) as u32, &mut need) };
    if ok == 0 {
        return None;
    }
    let n = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
    Some(String::from_utf16_lossy(&buf[..n]))
}

/// The desktop mode, checked: Some(name) only when the process really runs on that desktop and
/// it is not the owner's (Default) nor the logon one.
fn desk_checked() -> Result<Option<String>, String> {
    let Some(want) = desk_name() else { return Ok(None) };
    let have = thread_desktop().unwrap_or_default();
    if have != want || have.eq_ignore_ascii_case("Default") || have.eq_ignore_ascii_case("Winlogon") {
        return Err(format!("{DESK_VAR}={want} but this thread runs on desktop '{have}'"));
    }
    Ok(Some(want))
}

static DESK: OnceLock<Option<String>> = OnceLock::new();

fn desk() -> Option<&'static str> {
    DESK.get().and_then(|d| d.as_deref())
}

/// First thing `run` does. False: this start must end now (a rig build without the variable, or
/// the variable on a build of the real app, whose identifier and data are the owner's).
pub fn prepare(context: &mut tauri::Context<tauri::Wry>) -> bool {
    let rig_build = context.config().identifier.starts_with(PREFIX);
    let set = std::env::var_os(VAR).is_some();
    match (rig_build, run_id()) {
        (false, None) if !set => true,
        (true, Some(id)) => {
            // Before any window exists: a desktop mode that is not on its own desktop never starts.
            let desk = match desk_checked() {
                Ok(d) => d,
                Err(e) => {
                    eprintln!("rig: {e}; not starting");
                    return false;
                }
            };
            let separate = desk.is_some();
            let _ = DESK.set(desk);
            let config = context.config_mut();
            config.identifier = format!("{PREFIX}.{id}");
            for w in config.app.windows.iter_mut() {
                // The cloaked mode's window is born hidden and shown by `setup` once it is cloaked
                // and off screen. Measured 05/12/26: born visible, it sat at Windows' default spot
                // (64,64 and 288,288 in two starts; the x and y below were not applied yet),
                // uncloaked, for about 1.45 s before setup ran, and the start watch caught it once
                // on the owner's screen. The desktop mode's window is on a desktop no one sees.
                w.visible = separate;
                w.focus = false;
                w.skip_taskbar = true;
                let at = if separate { 80.0 } else { OFF_LOGICAL };
                w.x = Some(at);
                w.y = Some(at);
            }
            true
        }
        _ => {
            eprintln!("rig: {VAR} and the build do not match (rig build: {rig_build}, variable set: {set}); not starting");
            false
        }
    }
}

/// What a command answers in the rig instead of running: Some(Ok) an empty value, Some(Err) a
/// refusal, None runs it.
pub fn intercept(command: &str) -> Option<Result<serde_json::Value, String>> {
    let refuse = || Some(Err(format!("{command}: off in the test rig")));
    match command {
        // Read the Windows startup entry of the Dev build: answered as off.
        "startup_get" => Some(Ok(serde_json::Value::Bool(false))),
        // The multi never starts here: answered as a normal app holding it, nothing closed.
        "multi_status" => Some(Ok(serde_json::json!({ "active": true, "stuck": false, "closed": 0 }))),
        // Open or end Roblox clients, or move, focus or minimize every RobloxPlayerBeta window.
        "play" | "launch_run" | "profile_run" | "clients_close" | "clients_focus" | "clients_minimize_others" | "clients_grid" | "clients_apply_places" => refuse(),
        // Open a window, a dialog, Explorer or a Windows notice (each can take the focus).
        "accounts_add" | "site_open" | "site_open_list" | "transfer_export" | "transfer_import" | "vigia_test_windows" | "capture_reveal" => refuse(),
        // Read the Roblox app's login, write the autostart entry, start the update window, send to
        // Discord, save a print in Pictures, or touch the multi.
        "app_account" | "startup_set" | "update_in_window" | "vigia_test_discord" | "capture_print" | "multi_close_now" => refuse(),
        _ => None,
    }
}

/// The rig's `desktop::setup`: no tray, the main window cloaked, off screen and inactive.
pub fn setup(app: &App) -> tauri::Result<()> {
    if let Some(name) = desk() {
        return setup_desktop(app, name);
    }
    if let Some(w) = app.get_webview_window("main") {
        let hwnd = HWND(w.hwnd()?.0);
        // Cloaked first: DWM still composes the window (PrintWindow and the page work) but never
        // draws it on a monitor and never gives it the mouse, wherever it lands. Measured
        // 04/12/26: a maximize sent the window to the primary monitor for under 0.2 s before the
        // subclass below existed; with the cloak a slip like that draws nothing.
        let cloak: i32 = 1;
        let cloaked = unsafe { DwmSetWindowAttribute(hwnd, DWMWA_CLOAK, &cloak as *const i32 as *const _, 4) };
        let (x, y) = choose_spot();
        SPOT_X.store(x, Ordering::Relaxed);
        SPOT_Y.store(y, Ordering::Relaxed);
        let subclassed = unsafe { SetWindowSubclass(hwnd, Some(keep_away), 0x51_6b_72_69, 0) }.as_bool();
        unsafe {
            let ex = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
            SetWindowLongPtrW(hwnd, GWL_EXSTYLE, ex | WS_EX_NOACTIVATE.0 as isize);
            let _ = SetWindowPos(hwnd, None, x, y, 0, 0, SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE);
        }
        // Shown only now, cloaked, off screen and unable to activate (prepare kept it hidden), and
        // its WebView2 told it is visible so the page paints.
        let webview: &tauri::Webview = w.as_ref();
        let _ = webview.show();
        unsafe {
            let _ = windows::Win32::UI::WindowsAndMessaging::ShowWindow(hwnd, windows::Win32::UI::WindowsAndMessaging::SW_SHOWNOACTIVATE);
        }
        // tao's own visible flag too: it re-applies its flags on every maximize and restore, and
        // with the flag still false (prepare's hidden start) it hid the window after each one
        // (measured 05/12/26: maximize left it maximized but not visible). Already shown above
        // without activation; the subclass adds SWP_NOACTIVATE to tao's ShowWindow.
        let _ = w.show();
        // Far from every monitor, WebView2 takes the scale of the nearest one, which can differ
        // from the window's own (on a PC with a 150% monitor left of a 125% primary, the page laid
        // out at 817 css px in a 980 px window). Pinned to the window's scale instead.
        let scale = w.scale_factor()?;
        w.with_webview(move |wv| unsafe {
            use webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2Controller3;
            use windows_core::Interface;
            if let Ok(c) = wv.controller().cast::<ICoreWebView2Controller3>() {
                let _ = c.SetShouldDetectMonitorScaleChanges(false);
                let _ = c.SetRasterizationScale(scale);
            }
            // Two of the native popups Chromium draws from its own process, off here: the right
            // click menu and the address shown at the bottom left over a link.
            if let Ok(settings) = wv.controller().CoreWebView2().and_then(|c| c.Settings()) {
                let _ = settings.SetAreDefaultContextMenusEnabled(false);
                let _ = settings.SetIsStatusBarEnabled(false);
            }
        })?;
        // Any other window this process shows (one Windows or WebView2 makes on its own) is
        // cloaked and sent off screen too, as soon as it is created or shown.
        let hooked = unsafe {
            !SetWinEventHook(EVENT_OBJECT_CREATE, EVENT_OBJECT_SHOW, None, Some(other_window), std::process::id(), 0, WINEVENT_OUTOFCONTEXT).is_invalid()
        };
        // The popups Chromium draws natively (a <select>'s list, a title= tooltip, a date or time
        // picker) belong to the WebView2 processes, not to this one: a second hook watches every
        // process's windows as they show or move, and keeps those of this process's children.
        std::thread::spawn(|| loop {
            refresh_family();
            std::thread::sleep(std::time::Duration::from_secs(1));
        });
        refresh_family();
        let family_hooked = unsafe {
            !SetWinEventHook(EVENT_OBJECT_SHOW, EVENT_OBJECT_SHOW, None, Some(family_window), 0, 0, WINEVENT_OUTOFCONTEXT | WINEVENT_SKIPOWNPROCESS).is_invalid()
                && !SetWinEventHook(EVENT_OBJECT_LOCATIONCHANGE, EVENT_OBJECT_LOCATIONCHANGE, None, Some(family_window), 0, 0, WINEVENT_OUTOFCONTEXT | WINEVENT_SKIPOWNPROCESS)
                    .is_invalid()
        };
        MAIN.store(hwnd.0 as isize, std::sync::atomic::Ordering::Relaxed);
        eprintln!("rig: other windows hooked {}", hooked && family_hooked);
        // tools/win-rig.mjs reads this line and refuses to go on without both.
        eprintln!("rig: main window {:?} cloaked {} subclassed {subclassed} at {x},{y}, scale {scale}", hwnd.0, cloaked.is_ok());
    }
    Ok(())
}

/// The desktop mode's setup: a normal window on the separate desktop, only the drag and resize
/// by the frame refused, and the right-click menu and link status bar off as in the cloaked mode.
fn setup_desktop(app: &App, name: &str) -> tauri::Result<()> {
    if let Some(w) = app.get_webview_window("main") {
        let hwnd = HWND(w.hwnd()?.0);
        let subclassed = unsafe { SetWindowSubclass(hwnd, Some(no_drag), 0x51_6b_72_6a, 0) }.as_bool();
        w.with_webview(|wv| unsafe {
            if let Ok(settings) = wv.controller().CoreWebView2().and_then(|c| c.Settings()) {
                let _ = settings.SetAreDefaultContextMenusEnabled(false);
                let _ = settings.SetIsStatusBarEnabled(false);
            }
        })?;
        let on = thread_desktop().unwrap_or_default();
        // tools/win-rig.mjs reads this line and refuses to go on without it.
        eprintln!("rig: main window {:?} on desktop {on} (asked {name}) subclassed {subclassed}", hwnd.0);
    }
    Ok(())
}

unsafe extern "system" fn no_drag(hwnd: HWND, msg: u32, wparam: WPARAM, lparam: LPARAM, _id: usize, _data: usize) -> LRESULT {
    match msg {
        WM_NCLBUTTONDOWN if wparam.0 as u32 == HTCAPTION || (HTLEFT..=HTBOTTOMRIGHT).contains(&(wparam.0 as u32)) => {
            eprintln!("rig: drag or resize by the frame (hit {}) refused", wparam.0);
            return LRESULT(0);
        }
        WM_SYSCOMMAND if matches!(wparam.0 & 0xFFF0, 0xF000 | 0xF010) => {
            eprintln!("rig: system move or size ({:#x}) refused", wparam.0);
            return LRESULT(0);
        }
        _ => {}
    }
    unsafe { DefSubclassProc(hwnd, msg, wparam, lparam) }
}

static MAIN: std::sync::atomic::AtomicIsize = std::sync::atomic::AtomicIsize::new(0);

/// The WebView2 processes this one started, at any depth, each with its creation time.
static FAMILY: std::sync::Mutex<Vec<(u32, u64)>> = std::sync::Mutex::new(Vec::new());

/// When the process was created (100 ns units), or None when it cannot be opened.
fn created(pid: u32) -> Option<u64> {
    use windows::Win32::Foundation::{CloseHandle, FILETIME};
    use windows::Win32::System::Threading::{GetProcessTimes, OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION};
    let h = unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) }.ok()?;
    let (mut c, mut e, mut k, mut u) = (FILETIME::default(), FILETIME::default(), FILETIME::default(), FILETIME::default());
    let ok = unsafe { GetProcessTimes(h, &mut c, &mut e, &mut k, &mut u) }.is_ok();
    let _ = unsafe { CloseHandle(h) };
    ok.then(|| ((c.dwHighDateTime as u64) << 32) | c.dwLowDateTime as u64)
}

/// The family again, trusting a parent pid only with the image and the times: a child counts
/// when it is msedgewebview2.exe and was created after its parent. Windows keeps a dead parent's
/// pid in its children and reuses pids, so a pid alone could pull in one of the owner's programs
/// whose dead parent once had this pid (measured 04/12/26: 66 of 854 processes on his PC had a
/// dead or reused parent pid).
fn refresh_family() {
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::System::Diagnostics::ToolHelp::{CreateToolhelp32Snapshot, PROCESSENTRY32W, Process32FirstW, Process32NextW, TH32CS_SNAPPROCESS};
    let Ok(snap) = (unsafe { CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) }) else { return };
    let mut webviews = vec![];
    let mut e = PROCESSENTRY32W { dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32, ..Default::default() };
    let mut more = unsafe { Process32FirstW(snap, &mut e) }.is_ok();
    while more {
        let len = e.szExeFile.iter().position(|&c| c == 0).unwrap_or(e.szExeFile.len());
        if String::from_utf16_lossy(&e.szExeFile[..len]).eq_ignore_ascii_case("msedgewebview2.exe") {
            webviews.push((e.th32ProcessID, e.th32ParentProcessID));
        }
        more = unsafe { Process32NextW(snap, &mut e) }.is_ok();
    }
    let _ = unsafe { CloseHandle(snap) };
    let Some(own) = created(std::process::id()) else { return };
    let mut family: Vec<(u32, u64)> = vec![(std::process::id(), own)];
    let mut i = 0;
    while i < family.len() {
        let (parent, parent_created) = family[i];
        for &(pid, pp) in &webviews {
            if pp != parent || family.iter().any(|&(p, _)| p == pid) {
                continue;
            }
            if let Some(c) = created(pid).filter(|&c| c > parent_created) {
                family.push((pid, c));
            }
        }
        i += 1;
    }
    family.remove(0);
    *FAMILY.lock().unwrap_or_else(|e| e.into_inner()) = family;
}

/// A window of any other process shown or moved: one of this process's WebView2 processes (the
/// same pid with the same creation time, so a pid reused since the last refresh is not) goes the
/// way of `other_window`.
unsafe extern "system" fn family_window(_hook: HWINEVENTHOOK, _event: u32, hwnd: HWND, object: i32, child: i32, _thread: u32, _time: u32) {
    if object != OBJID_WINDOW.0 || child != 0 || hwnd.is_invalid() {
        return;
    }
    let mut pid = 0;
    unsafe { GetWindowThreadProcessId(hwnd, Some(&mut pid)) };
    let known = FAMILY.lock().unwrap_or_else(|e| e.into_inner()).iter().find(|&&(p, _)| p == pid).map(|&(_, c)| c);
    if known.is_none() || created(pid) != known {
        return;
    }
    // Layered or not: a Chromium popup can be layered and click-through and still draw.
    guard(hwnd, false);
}

/// A window of this process (or of its WebView2 processes) created, shown or moved: a top-level
/// one other than the main window gets cloaked, and goes to the spot when it touches a monitor.
/// Layered windows that let clicks through (tao's event target) draw nothing and are left alone.
unsafe extern "system" fn other_window(_hook: HWINEVENTHOOK, _event: u32, hwnd: HWND, object: i32, child: i32, _thread: u32, _time: u32) {
    if object != OBJID_WINDOW.0 || child != 0 || hwnd.is_invalid() {
        return;
    }
    guard(hwnd, true);
}

fn guard(hwnd: HWND, skip_clickthrough: bool) {
    if hwnd.0 as isize == MAIN.load(std::sync::atomic::Ordering::Relaxed) || unsafe { GetAncestor(hwnd, GA_ROOT) } != hwnd {
        return;
    }
    let ex = unsafe { GetWindowLongPtrW(hwnd, GWL_EXSTYLE) } as u32;
    if skip_clickthrough && ex & (WS_EX_LAYERED.0 | WS_EX_TRANSPARENT.0) == (WS_EX_LAYERED.0 | WS_EX_TRANSPARENT.0) {
        return;
    }
    let cloak: i32 = 1;
    // Fails for a window of another process (DWM lets only the owner cloak): the move below is
    // what keeps those off the monitors.
    let cloaked = unsafe { DwmSetWindowAttribute(hwnd, DWMWA_CLOAK, &cloak as *const i32 as *const _, 4) }.is_ok();
    let mut r = RECT::default();
    if unsafe { GetWindowRect(hwnd, &mut r) }.is_ok() && on_a_monitor(&r) {
        let mut class = [0u16; 64];
        let n = unsafe { GetClassNameW(hwnd, &mut class) }.max(0) as usize;
        let style = unsafe { GetWindowLongPtrW(hwnd, GWL_STYLE) } as u32;
        let visible = unsafe { IsWindowVisible(hwnd) }.as_bool();
        let (x, y) = spot();
        let _ = unsafe { SetWindowPos(hwnd, None, x, y, 0, 0, SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE) };
        eprintln!(
            "rig: another window {:?} ({}, style {style:#010x}, ex {ex:#010x}, visible {visible}) at {},{} {}x{} cloaked {cloaked}, sent off screen",
            hwnd.0,
            String::from_utf16_lossy(&class[..n]),
            r.left,
            r.top,
            r.right - r.left,
            r.bottom - r.top
        );
    }
}

/// True when any part of the rect is on a monitor.
fn on_a_monitor(r: &RECT) -> bool {
    !unsafe { MonitorFromRect(r, MONITOR_DEFAULTTONULL) }.is_invalid()
}

/// Sets the main window's DWM cloak again (a no-op when it is already set).
fn recloak(hwnd: HWND) {
    let cloak: i32 = 1;
    let _ = unsafe { DwmSetWindowAttribute(hwnd, DWMWA_CLOAK, &cloak as *const i32 as *const _, 4) };
}

unsafe extern "system" fn keep_away(hwnd: HWND, msg: u32, wparam: WPARAM, lparam: LPARAM, _id: usize, _data: usize) -> LRESULT {
    match msg {
        WM_WINDOWPOSCHANGING => {
            // Cloaked again before every move: a minimize drops the cloak (measured 04/12/26),
            // and a maximize after it reached the primary monitor at -9,-9 before being sent back.
            recloak(hwnd);
            let pos = unsafe { &mut *(lparam.0 as *mut WINDOWPOS) };
            pos.flags |= SWP_NOACTIVATE | SWP_NOZORDER;
            // Only a move that would touch a monitor is changed: one that stays off screen (a
            // minimize parks the window at -32000,-32000) goes as Windows asked. Measured
            // 04/12/26: with the minimized window held at the spot instead, the restore after it
            // showed a window of class Static from this process on the primary monitor.
            if !pos.flags.contains(SWP_NOMOVE) {
                let (w, h) = if pos.flags.contains(SWP_NOSIZE) {
                    let mut r = RECT::default();
                    let _ = unsafe { GetWindowRect(hwnd, &mut r) };
                    (r.right - r.left, r.bottom - r.top)
                } else {
                    (pos.cx, pos.cy)
                };
                let target = RECT { left: pos.x, top: pos.y, right: pos.x + w, bottom: pos.y + h };
                if on_a_monitor(&target) {
                    let (x, y) = spot();
                    eprintln!("rig: a move to {},{} kept at {x},{y}", pos.x, pos.y);
                    pos.x = x;
                    pos.y = y;
                }
            }
        }
        // The last line: whatever moved it onto a monitor, it goes back at once.
        WM_WINDOWPOSCHANGED => {
            recloak(hwnd);
            let mut r = RECT::default();
            if unsafe { GetWindowRect(hwnd, &mut r) }.is_ok() && on_a_monitor(&r) {
                eprintln!("rig: the window reached a monitor at {},{}; sent back", r.left, r.top);
                let (x, y) = spot();
                let _ = unsafe { SetWindowPos(hwnd, None, x, y, 0, 0, SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE) };
            }
        }
        WM_STYLECHANGING if wparam.0 as i32 == GWL_EXSTYLE.0 => {
            let style = unsafe { &mut *(lparam.0 as *mut STYLESTRUCT) };
            style.styleNew |= WS_EX_NOACTIVATE.0;
        }
        WM_MOUSEACTIVATE => return LRESULT(MA_NOACTIVATE as isize),
        // A drag or a resize by the frame (a drag region's start_dragging posts WM_NCLBUTTONDOWN
        // with HTCAPTION) would start Windows' modal move loop, which follows the real mouse.
        // Refused and logged, so a test can still see that the drag was asked for.
        WM_NCLBUTTONDOWN if wparam.0 as u32 == HTCAPTION || (HTLEFT..=HTBOTTOMRIGHT).contains(&(wparam.0 as u32)) => {
            eprintln!("rig: drag or resize by the frame (hit {}) refused", wparam.0);
            return LRESULT(0);
        }
        WM_SYSCOMMAND if matches!(wparam.0 & 0xFFF0, 0xF000 | 0xF010) => {
            eprintln!("rig: system move or size ({:#x}) refused", wparam.0);
            return LRESULT(0);
        }
        _ => {}
    }
    unsafe { DefSubclassProc(hwnd, msg, wparam, lparam) }
}
