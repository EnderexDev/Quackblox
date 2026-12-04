// Living on the Windows desktop: the tray icon and its menu, closing to the tray (the multi
// only works while Quackblox runs), starting with Windows straight to the tray.
use auto_launch::{AutoLaunch, AutoLaunchBuilder, WindowsEnableMode};
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{App, AppHandle, Emitter, Manager, WebviewWindow, WindowEvent};

/// Passed by the Windows startup entry: start in the tray, without the window.
pub const MINIMIZED_ARG: &str = "--minimized";

static QUITTING: AtomicBool = AtomicBool::new(false);

/// `npm run app:dev` runs as "Quackblox Dev" (tauri.dev.conf.json): its own data, tray icon and
/// Windows startup entry, so it runs beside the installed Quackblox without touching it.
pub const APP_NAME: &str = if cfg!(debug_assertions) { "Quackblox Dev" } else { "Quackblox" };

pub struct TrayStartup(CheckMenuItem<tauri::Wry>);
/// The menu's other items, renamed when the language changes.
struct TrayItems(MenuItem<tauri::Wry>, MenuItem<tauri::Wry>);

fn show_text() -> String {
    tr!("Mostrar o Quackblox", "Show Quackblox")
}
fn startup_text() -> String {
    tr!("Iniciar com o Windows", "Start with Windows")
}
fn quit_text() -> String {
    tr!("Sair do Quackblox", "Quit Quackblox")
}

/// The tray menu in the language just picked.
pub fn retranslate(app: &AppHandle) {
    if let Some(items) = app.try_state::<TrayItems>() {
        let _ = items.0.set_text(show_text());
        let _ = items.1.set_text(quit_text());
    }
    if let Some(startup) = app.try_state::<TrayStartup>() {
        let _ = startup.0.set_text(startup_text());
    }
}

fn launcher() -> Result<AutoLaunch, String> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    AutoLaunchBuilder::new()
        .set_app_name(APP_NAME)
        .set_app_path(&exe.display().to_string())
        .set_args(&[MINIMIZED_ARG])
        .set_windows_enable_mode(WindowsEnableMode::CurrentUser)
        .build()
        .map_err(|e| e.to_string())
}

fn start_with_windows() -> bool {
    launcher().and_then(|l| l.is_enabled().map_err(|e| e.to_string())).unwrap_or(false)
}

/// `by` names the caller in the log: on 28/10/26 the option turned on once with no click seen,
/// and this line says who did it if it happens again.
fn set_start_with_windows(on: bool, by: &str) -> Result<(), String> {
    eprintln!("startup: set to {on} by {by}");
    let l = launcher()?;
    if on { l.enable() } else { l.disable() }.map_err(|e| e.to_string())
}

/// Quits for real (closing the window only hides it).
pub fn quit(app: &AppHandle) {
    QUITTING.store(true, Ordering::Relaxed);
    app.exit(0);
}

pub fn show_window(app: &AppHandle) {
    // The test rig (rig.rs) never brings its window forward.
    if crate::rig::on() {
        return;
    }
    if let Some(w) = app.get_webview_window("main") {
        show(&w);
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}

/// Shows the window and its WebView2. A window hidden only by Windows leaves WebView2 thinking the
/// page is on screen, drawing its frames (Quack Presence, 0.6 of a core measured 12/11/26).
fn show(window: &WebviewWindow) {
    let webview: &tauri::Webview = window.as_ref();
    let _ = webview.show();
    let _ = window.show();
}

/// Hides the window and tells WebView2 (SetIsVisible false), which then stops drawing.
fn hide(window: &WebviewWindow) {
    let _ = window.hide();
    let webview: &tauri::Webview = window.as_ref();
    let _ = webview.hide();
}

pub fn setup(app: &App) -> tauri::Result<()> {
    let show = MenuItem::with_id(app, "show", show_text(), true, None::<&str>)?;
    let autostart = CheckMenuItem::with_id(app, "autostart", startup_text(), true, start_with_windows(), None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", quit_text(), true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&show, &autostart, &PredefinedMenuItem::separator(app)?, &quit])?;
    let autostart_item = autostart.clone();
    // Kept so the window's switch can move the tray's check mark too.
    app.manage(TrayStartup(autostart.clone()));
    app.manage(TrayItems(show.clone(), quit.clone()));
    TrayIconBuilder::with_id("main")
        .icon(app.default_window_icon().cloned().expect("app icon"))
        .tooltip(APP_NAME)
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(move |app, event| match event.id().as_ref() {
            "show" => show_window(app),
            "autostart" => {
                let _ = set_start_with_windows(!start_with_windows(), "tray menu");
                let now = start_with_windows();
                let _ = autostart_item.set_checked(now);
                // The window's switch follows, even while it is on screen.
                let _ = app.emit("startup", now);
            }
            // The Roblox windows open stay open: the lock goes to the holder first (multi.rs),
            // off this thread, which the wait would freeze.
            "quit" => {
                let app = app.clone();
                std::thread::spawn(move || {
                    crate::multi::keep_for_clients();
                    self::quit(&app);
                });
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                show_window(tray.app_handle());
            }
        })
        .build(app)?;

    // The window is born hidden (tauri.conf.json), but its WebView2 is born visible.
    if let Some(w) = app.get_webview_window("main") {
        hide(&w);
    }
    if !std::env::args().any(|a| a == MINIMIZED_ARG) {
        show_window(app.handle());
    }
    Ok(())
}

/// Closing the main window hides it: the multi has to stay on.
pub fn on_window_event(window: &tauri::Window, event: &WindowEvent) {
    if window.label().starts_with(crate::site::LABEL) {
        return crate::site::on_window_event(window, event);
    }
    if window.label() != "main" {
        return;
    }
    if let WindowEvent::CloseRequested { api, .. } = event {
        if !QUITTING.load(Ordering::Relaxed) {
            api.prevent_close();
            if let Some(w) = window.app_handle().get_webview_window(window.label()) {
                hide(&w);
            }
        }
    }
}

#[tauri::command]
pub fn startup_get() -> bool {
    start_with_windows()
}

#[tauri::command]
pub fn startup_set(tray: tauri::State<TrayStartup>, on: bool) -> Result<bool, String> {
    set_start_with_windows(on, "window switch")?;
    let now = start_with_windows();
    let _ = tray.0.set_checked(now);
    Ok(now)
}
