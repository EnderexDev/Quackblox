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
// - the main window is created off screen and shown without activation, and a subclass keeps it
//   there: every move lands off screen, never activates and never changes the z-order, and the
//   window keeps WS_EX_NOACTIVATE whatever style the app sets later (maximize and restore too).
//
// A rig build (identifier "dev.enderex.quackblox.rig", set by tools/win-rig.mjs) refuses to start
// without the variable, and any other build refuses to start with it.
use std::sync::OnceLock;

use tauri::{App, Manager};
use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, WPARAM};
use windows::Win32::UI::Shell::{DefSubclassProc, SetWindowSubclass};
use windows::Win32::UI::WindowsAndMessaging::{
    GWL_EXSTYLE, GetWindowLongPtrW, MA_NOACTIVATE, STYLESTRUCT, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SWP_NOZORDER, SetWindowLongPtrW, SetWindowPos,
    WINDOWPOS, WM_MOUSEACTIVATE, WM_STYLECHANGING, WM_WINDOWPOSCHANGING, WS_EX_NOACTIVATE,
};

pub const VAR: &str = "QUACKBLOX_RIG";
const PREFIX: &str = "dev.enderex.quackblox.rig";
/// Where the window lives, in physical pixels: far from any monitor, and inside the signed 16 bits
/// WM_NCHITTEST carries a point in (a 2560 px wide window still ends at -22440).
pub const OFF: i32 = -25000;
/// Where the config puts it at creation, in logical pixels: off screen at any scale up to 250%
/// without leaving the 16 bits; the subclass then moves it to OFF.
const OFF_LOGICAL: f64 = -9000.0;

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

/// First thing `run` does. False: this start must end now (a rig build without the variable, or
/// the variable on a build of the real app, whose identifier and data are the owner's).
pub fn prepare(context: &mut tauri::Context<tauri::Wry>) -> bool {
    let rig_build = context.config().identifier.starts_with(PREFIX);
    let set = std::env::var_os(VAR).is_some();
    match (rig_build, run_id()) {
        (false, None) if !set => true,
        (true, Some(id)) => {
            let config = context.config_mut();
            config.identifier = format!("{PREFIX}.{id}");
            for w in config.app.windows.iter_mut() {
                w.visible = true;
                w.focus = false;
                w.skip_taskbar = true;
                w.x = Some(OFF_LOGICAL);
                w.y = Some(OFF_LOGICAL);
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

/// The rig's `desktop::setup`: no tray, the main window kept off screen and inactive.
pub fn setup(app: &App) -> tauri::Result<()> {
    if let Some(w) = app.get_webview_window("main") {
        let hwnd = HWND(w.hwnd()?.0);
        unsafe {
            let _ = SetWindowSubclass(hwnd, Some(keep_away), 0x51_6b_72_69, 0);
            let ex = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
            SetWindowLongPtrW(hwnd, GWL_EXSTYLE, ex | WS_EX_NOACTIVATE.0 as isize);
            let _ = SetWindowPos(hwnd, None, OFF, OFF, 0, 0, SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE);
        }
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
        })?;
        eprintln!("rig: main window {:?} off screen at {OFF},{OFF}, scale {scale}", hwnd.0);
    }
    Ok(())
}

unsafe extern "system" fn keep_away(hwnd: HWND, msg: u32, wparam: WPARAM, lparam: LPARAM, _id: usize, _data: usize) -> LRESULT {
    match msg {
        WM_WINDOWPOSCHANGING => {
            let pos = unsafe { &mut *(lparam.0 as *mut WINDOWPOS) };
            pos.flags |= SWP_NOACTIVATE | SWP_NOZORDER;
            if !pos.flags.contains(SWP_NOMOVE) {
                pos.x = OFF;
                pos.y = OFF;
            }
        }
        WM_STYLECHANGING if wparam.0 as i32 == GWL_EXSTYLE.0 => {
            let style = unsafe { &mut *(lparam.0 as *mut STYLESTRUCT) };
            style.styleNew |= WS_EX_NOACTIVATE.0;
        }
        WM_MOUSEACTIVATE => return LRESULT(MA_NOACTIVATE as isize),
        _ => {}
    }
    unsafe { DefSubclassProc(hwnd, msg, wparam, lparam) }
}
