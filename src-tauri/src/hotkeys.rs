// Global hotkeys: Ctrl+Shift+1 to 9 bring forward the client of the saved account in that place
// (the Roblox app's account has none: it changes with whoever is logged in), Ctrl+Shift+0
// minimizes every Roblox but the main one. Not Ctrl+Alt:
// on a Brazilian ABNT2 keyboard AltGr is Ctrl+Alt, and AltGr+1 types ¹. Each key acts on one
// window only; nothing is ever sent to the game. The auto clicker's keys (F6 and F7 unless he
// changed them, autoclick.rs) live here too, and stay on when the Ctrl+Shift ones are off.
use std::sync::atomic::{AtomicU32, Ordering};

use tauri::{AppHandle, Emitter};
use windows::Win32::System::Threading::GetCurrentThreadId;
use windows::Win32::UI::Input::KeyboardAndMouse::{HOT_KEY_MODIFIERS, MOD_CONTROL, MOD_NOREPEAT, MOD_SHIFT, RegisterHotKey, UnregisterHotKey};
use windows::Win32::UI::WindowsAndMessaging::{GetMessageW, MSG, PM_NOREMOVE, PeekMessageW, PostThreadMessageW, WM_APP, WM_HOTKEY};
use windows::Win32::Foundation::{LPARAM, WPARAM};

use crate::autoclick;

/// The thread that owns the hotkeys (a hotkey belongs to the thread that registered it).
static THREAD: AtomicU32 = AtomicU32::new(0);
/// Id 0 is Ctrl+Shift+0; ids 1 to 9 are the cards; then the auto clicker's.
const KEYS: u32 = 10;
const ALL: i32 = autoclick::RECORD_ID + 1;

fn register(app: &AppHandle) {
    let mut failed = vec![];
    if crate::settings::hotkeys() {
        for id in 0..KEYS {
            let vk = b'0' as u32 + id;
            if unsafe { RegisterHotKey(None, id as i32, MOD_CONTROL | MOD_SHIFT | MOD_NOREPEAT, vk) }.is_err() {
                failed.push(format!("Ctrl+Shift+{id}"));
            }
        }
    }
    for (id, mods, vk, name) in autoclick::keys(app) {
        if unsafe { RegisterHotKey(None, id, HOT_KEY_MODIFIERS(mods) | MOD_NOREPEAT, vk) }.is_err() {
            failed.push(name);
        }
    }
    // Another program holds them (the installed Quackblox beside the Dev build, a game overlay):
    // the others still work, and the window says which ones did not.
    if !failed.is_empty() {
        eprintln!("hotkeys: taken by another program: {}", failed.join(", "));
        let _ = app.emit("hotkeys-failed", failed.join(", "));
    }
}

fn unregister() {
    for id in 0..ALL {
        let _ = unsafe { UnregisterHotKey(None, id) };
    }
}

pub fn start(app: AppHandle) {
    std::thread::spawn(move || {
        let mut msg = MSG::default();
        // Creates the thread's message queue before anyone posts to it.
        let _ = unsafe { PeekMessageW(&mut msg, None, 0, 0, PM_NOREMOVE) };
        THREAD.store(unsafe { GetCurrentThreadId() }, Ordering::SeqCst);
        register(&app);
        // 0 when the thread is told to quit, -1 on an error: both end the loop.
        while unsafe { GetMessageW(&mut msg, None, 0, 0) }.0 > 0 {
            match msg.message {
                WM_HOTKEY => match msg.wParam.0 as i32 {
                    0 => {
                        crate::clients::minimize_others(&app);
                    }
                    autoclick::TOGGLE_ID => autoclick::toggle(),
                    autoclick::RECORD_ID => autoclick::record(&app),
                    n => crate::clients::focus_nth(&app, n as usize),
                },
                WM_APP => {
                    unregister();
                    register(&app);
                }
                _ => {}
            }
        }
    });
}

/// Registers every hotkey again, after the Ctrl+Shift switch or an auto clicker key changed.
pub fn reload() {
    let thread = THREAD.load(Ordering::SeqCst);
    if thread != 0 {
        let _ = unsafe { PostThreadMessageW(thread, WM_APP, WPARAM(0), LPARAM(0)) };
    }
}
