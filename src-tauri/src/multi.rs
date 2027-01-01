// The multi: Roblox lets one client run per PC by owning a named mutex. If Quackblox owns it
// first, no client can, and each client launched by link (the site's Play button, or Play here)
// opens next to the others instead of closing them. Measured 27/10/26 (Notion, Quackblox >
// Memória): the Roblox app opened from its own icon uses another lock and stays single.
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::time::Duration;

use tauri::{AppHandle, Emitter};
use windows::Win32::Foundation::{CloseHandle, ERROR_ALREADY_EXISTS, GetLastError, HANDLE, WAIT_ABANDONED, WAIT_OBJECT_0};
use windows::Win32::System::Threading::{
    CreateEventW, CreateMutexW, EVENT_MODIFY_STATE, INFINITE, OpenEventW, ReleaseMutex, ResetEvent, SYNCHRONIZATION_SYNCHRONIZE, SetEvent,
    WaitForSingleObject,
};
use windows::core::PCWSTR;

static ACTIVE: AtomicBool = AtomicBool::new(false);

/// The lock Roblox looks for (variant.rs). A Dev has none: the multi is the official
/// Quackblox's, and nothing here touches its lock or events. A Dev given QUACKBLOX_LOCK runs the
/// whole machinery on that name, to test the handovers while the installed Quackblox holds the
/// real one.
fn lock_name() -> Option<PCWSTR> {
    static NAME: std::sync::OnceLock<Option<Vec<u16>>> = std::sync::OnceLock::new();
    let name = NAME.get_or_init(|| crate::variant::lock().map(|n| n.encode_utf16().chain([0]).collect()));
    name.as_ref().map(|n| PCWSTR(n.as_ptr()))
}

/// True while Quackblox owns the lock. Always false in a Dev without a test lock: only `start`'s
/// thread sets it, and that thread exists only with a lock.
pub fn active() -> bool {
    ACTIVE.load(Ordering::Relaxed)
}

/// Whether launches open beside the clients already open: this process owns the lock, or it is a
/// Dev that leaves the multi to the official Quackblox and the official is running.
fn launches(active: bool, by_official: bool, official_open: bool) -> bool {
    active || (by_official && official_open)
}

/// "Multi launches work", as the window and the phone show it (the watcher's last read, no cost).
pub fn launches_work() -> bool {
    launches(active(), crate::variant::by_official(), crate::official::open())
}

/// The same, asked by a launch gate right before it opens a client: a Dev reads the process list
/// now, since the official may have closed after the watcher's last read.
pub fn launches_now() -> bool {
    let by_official = crate::variant::by_official();
    launches(active(), by_official, by_official && crate::official::open_now())
}

/// Takes the lock on a thread of its own, which keeps it for the life of the app (a mutex
/// belongs to the thread that took it). While a Roblox opened before Quackblox holds it, it
/// retries every 2 s; the window hears "multi" each time the state changes.
pub fn start(app: AppHandle) {
    if lock_name().is_none() {
        // A Dev without a test lock: the multi is the official's, watched by its processes.
        if crate::variant::by_official() {
            crate::official::watch(app);
        }
        return;
    }
    std::thread::spawn(move || {
        let Some(lock) = lock_name() else { return };
        let mut first = true;
        // Passes that ended Roblox processes and still found the lock held: past 3, something
        // else holds it, and the automatic close stops instead of looping forever.
        let mut futile = 0;
        let mut open_errors = 0;
        loop {
            let handle = unsafe { CreateMutexW(None, true, lock) };
            // The lock could not even be opened: nothing says a Roblox holds it, so nothing is closed.
            if handle.is_err() {
                // Counted apart from the closing passes, so a passing error never turns the
                // automatic close off. Three in a row: the window says it is stuck. A click on
                // "Fechar agora" starts the count over.
                open_errors += 1;
                if CLOSE_NOW.swap(false, Ordering::Relaxed) {
                    open_errors = 0;
                    STUCK.store(false, Ordering::Relaxed);
                }
                if open_errors >= 3 && !STUCK.swap(true, Ordering::Relaxed) {
                    let _ = app.emit("multi-stuck", true);
                }
                std::thread::sleep(Duration::from_secs(2));
                continue;
            }
            open_errors = 0;
            let taken = match handle {
                // It already exists: a Roblox may own it, or only keep a handle to one whose
                // owner is gone (a Roblox opened while an earlier Quackblox held it). A zero wait
                // takes it in the second case, as the Account Manager does.
                Ok(h) if unsafe { GetLastError() } == ERROR_ALREADY_EXISTS => {
                    let mut r = unsafe { WaitForSingleObject(h, 0) };
                    // The update window holds it for the clients (bridge): this Quackblox gets
                    // in line before the window leaves, instead of closing them as a Roblox
                    // that blocks the multi.
                    // Never on to the close while the window holds it: an update that failed
                    // keeps its window open, and the window hands it over when it hears this.
                    if r != WAIT_OBJECT_0 && r != WAIT_ABANDONED && updater_holding() {
                        signal(APP_WAITING);
                        loop {
                            r = unsafe { WaitForSingleObject(h, 2000) };
                            if r == WAIT_OBJECT_0 || r == WAIT_ABANDONED || !updater_holding() {
                                break;
                            }
                        }
                    }
                    let ours = r == WAIT_OBJECT_0 || r == WAIT_ABANDONED;
                    if !ours {
                        let _ = unsafe { CloseHandle(h) };
                    }
                    ours
                }
                Ok(_) => true,
                Err(_) => false,
            };
            if ACTIVE.swap(taken, Ordering::Relaxed) != taken || first {
                let _ = app.emit("multi", taken);
            }
            first = false;
            if taken {
                // Holding it is the whole job: this thread only stays alive.
                loop {
                    std::thread::park();
                }
            }
            // A Roblox holds it. With the setting on (or a click on "Fechar agora"), it is
            // closed; its lock goes with it and the next pass takes it.
            let asked = CLOSE_NOW.swap(false, Ordering::Relaxed);
            if asked {
                futile = 0;
                STUCK.store(false, Ordering::Relaxed);
            }
            let auto = crate::settings::AUTO_CLOSE.load(Ordering::Relaxed) && futile < 3;
            if auto || asked {
                let closed = close_roblox();
                if closed > 0 {
                    futile += 1;
                    CLOSED.fetch_add(closed, Ordering::Relaxed);
                    let _ = app.emit("roblox-closed", closed);
                    std::thread::sleep(Duration::from_millis(700));
                    continue;
                }
                // Nothing to close and still held: not a Roblox player, so the automatic close
                // gives up and the window offers the button instead.
                futile = 3;
            }
            if futile >= 3 && !STUCK.swap(true, Ordering::Relaxed) {
                let _ = app.emit("multi-stuck", true);
            }
            std::thread::sleep(Duration::from_secs(2));
        }
    });
}

// The lock across an update. Measured 05/11/26 (Notion, Quackblox > Memória): each Roblox
// client tries for the lock every 250 ms; the one that takes it (its owner gone) closes within
// 2 s, and the next takes it from that one, until no client is left. Between the app closing
// for an update and the new one starting, nobody held it, and every client closed. So the lock
// goes down the chain old app, update window, new app, each one waiting for it before the one
// that holds it leaves: a wait that never stopped is served before the clients' 250 ms ones,
// which start over each time (25 of 25 in the test of 05/11/26).
// Each variant's own names (variant.rs): a Dev's never reach the official's.
const NAMES: crate::variant::Names = crate::variant::CURRENT.names();
const UPDATER_WAITING_W: &[u16; crate::variant::WIDE] = &crate::variant::wide(NAMES.updater_waiting);
const UPDATER_HOLDING_W: &[u16; crate::variant::WIDE] = &crate::variant::wide(NAMES.updater_holding);
const APP_WAITING_W: &[u16; crate::variant::WIDE] = &crate::variant::wide(NAMES.app_waiting);
const UPDATER_WAITING: PCWSTR = PCWSTR::from_raw(UPDATER_WAITING_W.as_ptr());
const UPDATER_HOLDING: PCWSTR = PCWSTR::from_raw(UPDATER_HOLDING_W.as_ptr());
const APP_WAITING: PCWSTR = PCWSTR::from_raw(APP_WAITING_W.as_ptr());
/// How long the one leaving waits past the other's signal, so the other's wait has started.
const HANDOVER_GAP: Duration = Duration::from_millis(500);
/// True in the update window once it holds the lock.
static BRIDGING: AtomicBool = AtomicBool::new(false);
/// True in the update window once it let the lock go to the new app.
static HANDED: AtomicBool = AtomicBool::new(false);

/// A named event (manual reset), created unsignaled when it was not there yet.
struct Event(HANDLE);

// A kernel handle, usable from any thread.
unsafe impl Send for Event {}

impl Event {
    fn new(name: PCWSTR) -> Option<Event> {
        unsafe { CreateEventW(None, true, false, name) }.ok().map(Event)
    }

    /// Waits for it to be signaled, up to `ms`.
    fn wait(&self, ms: u32) -> bool {
        (unsafe { WaitForSingleObject(self.0, ms) }) == WAIT_OBJECT_0
    }
}

impl Drop for Event {
    fn drop(&mut self) {
        let _ = unsafe { CloseHandle(self.0) };
    }
}

fn signal(name: PCWSTR) {
    if let Some(e) = Event::new(name) {
        let _ = unsafe { SetEvent(e.0) };
    }
}

fn updater_holding() -> bool {
    unsafe { OpenEventW(SYNCHRONIZATION_SYNCHRONIZE, false, UPDATER_HOLDING) }.ok().map(Event).is_some()
}

/// In the app, before starting the update window: Some while this app holds the lock, to wait
/// on with `wait_for_updater` once the window started.
pub fn before_update() -> Option<impl FnOnce() + Send> {
    if !active() {
        return None;
    }
    let waiting = Event::new(UPDATER_WAITING)?;
    // Left signaled by an update window still open from before: this one has to say it again.
    let _ = unsafe { ResetEvent(waiting.0) };
    Some(move || {
        // Up to 10 s for the window to start; past that the app closes as before the bridge.
        if waiting.wait(10_000) {
            std::thread::sleep(HANDOVER_GAP);
        }
    })
}

/// In the update window, first thing: when the app that started it holds the lock, waits for it
/// on a thread of its own and keeps it until the window closes.
pub fn bridge() {
    if lock_name().is_none() {
        return;
    }
    let Ok(waiting) = (unsafe { OpenEventW(SYNCHRONIZATION_SYNCHRONIZE | EVENT_MODIFY_STATE, false, UPDATER_WAITING) }).map(Event) else {
        return;
    };
    std::thread::spawn(move || {
        // The whole Event moves here, not only its handle.
        let waiting = waiting;
        let Some(name) = lock_name() else { return };
        let Ok(lock) = (unsafe { CreateMutexW(None, false, name) }) else { return };
        let _ = unsafe { SetEvent(waiting.0) };
        let r = unsafe { WaitForSingleObject(lock, INFINITE) };
        if r != WAIT_OBJECT_0 && r != WAIT_ABANDONED {
            return;
        }
        // The new app looks for `holding` to know whose lock it is, and signals `app_waiting`
        // once it waits for it: opened by NSIS after the update, or by hand after one that
        // failed, with this window still open.
        // `app_waiting` first: a new app that sees `holding` signals at once and drops its
        // handle, and an event nobody else held then would be gone before this one opens it.
        let app_waiting = Event::new(APP_WAITING);
        let holding = Event::new(UPDATER_HOLDING);
        BRIDGING.store(true, Ordering::SeqCst);
        let Some(app_waiting) = app_waiting else {
            // No way to hear the new app: the lock goes when this window closes.
            loop {
                std::thread::park();
            }
        };
        app_waiting.wait(INFINITE);
        std::thread::sleep(HANDOVER_GAP);
        // Let go before `holding` goes: the new app, already waiting, takes it now.
        let _ = unsafe { ReleaseMutex(lock) };
        drop(holding);
        HANDED.store(true, Ordering::SeqCst);
        loop {
            std::thread::park();
        }
    });
}

/// In the update window, before it closes: while it holds the lock, waits (up to a minute) for
/// bridge to hand it to the new app. Blocks: call it off the async runtime.
pub fn hand_over() {
    let start = std::time::Instant::now();
    while BRIDGING.load(Ordering::SeqCst) && !HANDED.load(Ordering::SeqCst) && start.elapsed() < Duration::from_secs(60) {
        std::thread::sleep(Duration::from_millis(100));
    }
}

/// True in the update window while it holds the lock nobody took yet.
pub fn holding_for_clients() -> bool {
    BRIDGING.load(Ordering::SeqCst) && !HANDED.load(Ordering::SeqCst)
}

// The lock with Quackblox closed. Quitting it (tray, or the window of an update that failed)
// would free the lock and every Roblox open would close (see above). With a Roblox window open,
// a copy of the exe with HOLD_ARG takes the lock down the same chain as an update and keeps it
// with no window, until the last Roblox window closes or Quackblox opens again and takes it back.
pub const HOLD_ARG: &str = "--quackblox-hold";
/// No Roblox window this long, and the holder leaves: a client a link just started has its
/// window by then.
const HOLD_EMPTY: Duration = Duration::from_secs(10);

/// This start of the exe is the holder.
pub fn hold_mode() -> bool {
    std::env::args().any(|a| a == HOLD_ARG)
}

/// The holder's whole life: takes the lock from the one quitting, and leaves once it handed it
/// to a Quackblox or no Roblox window is left (then the lock goes free with nobody to close).
pub fn run_holder() {
    bridge();
    let start = std::time::Instant::now();
    let mut empty_since: Option<std::time::Instant> = None;
    loop {
        std::thread::sleep(Duration::from_secs(1));
        if HANDED.load(Ordering::SeqCst) {
            return;
        }
        // Never got it: the one quitting did not hold it, or another took it first.
        if !BRIDGING.load(Ordering::SeqCst) {
            if start.elapsed() > Duration::from_secs(30) {
                return;
            }
            continue;
        }
        if crate::clients::windowed_players() > 0 {
            empty_since = None;
        } else if empty_since.get_or_insert_with(std::time::Instant::now).elapsed() >= HOLD_EMPTY {
            return;
        }
    }
}

/// Before Quackblox or a failed update's window quits: while it holds the lock and a Roblox
/// window is open, starts the holder and waits (up to 10 s) until it waits for the lock. Blocks:
/// call it off the async runtime and the main thread.
pub fn keep_for_clients() {
    if !(active() || holding_for_clients()) || crate::clients::windowed_players() == 0 {
        return;
    }
    let Some(waiting) = Event::new(UPDATER_WAITING) else { return };
    let _ = unsafe { ResetEvent(waiting.0) };
    if let Err(e) = crate::setup::start_holder() {
        eprintln!("multi: no holder: {e}");
        return;
    }
    if waiting.wait(10_000) {
        std::thread::sleep(HANDOVER_GAP);
    }
}

static CLOSE_NOW: AtomicBool = AtomicBool::new(false);
/// True once the automatic close gave up.
static STUCK: AtomicBool = AtomicBool::new(false);
/// Roblox processes ended so far, for a window that loads after the fact.
static CLOSED: AtomicUsize = AtomicUsize::new(0);

/// The multi's last taskkills, each from before it started to after it returned, as FILETIMEs.
/// Open ended while it runs: the watcher may see a client end before taskkill returns.
static CLOSING: std::sync::Mutex<Vec<(u64, u64)>> = std::sync::Mutex::new(vec![]);

/// Whether a process that ended at this FILETIME did while one of them ran.
pub fn closed_at(ended: u64) -> bool {
    CLOSING.lock().unwrap_or_else(|e| e.into_inner()).iter().any(|&(from, to)| (from..=to).contains(&ended))
}

/// Ends every Roblox player process (the window and the one left in the tray after closing it),
/// and says how many ended.
fn close_roblox() -> usize {
    // A Dev would find the official Quackblox holding the lock and close the Roblox windows it
    // opened.
    if !crate::variant::CURRENT.closes_roblox() {
        eprintln!("multi: a Dev build does not close Roblox");
        return 0;
    }
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    // By full path: a bare name is searched in the app's own folder first.
    let system = std::env::var("SystemRoot").unwrap_or_else(|_| r"C:\Windows".into());
    {
        let mut closing = CLOSING.lock().unwrap_or_else(|e| e.into_inner());
        if closing.len() >= 8 {
            closing.remove(0);
        }
        closing.push((crate::clients::now_filetime(), u64::MAX));
    }
    let out = std::process::Command::new(format!(r"{system}\System32\taskkill.exe"))
        .args(["/F", "/IM", "RobloxPlayerBeta.exe"])
        .creation_flags(CREATE_NO_WINDOW)
        .output();
    let closed = match out {
        // taskkill prints one line per process ended; the words follow the Windows language. The
        // ones it could not end go to stderr, and fail the whole call even when others ended.
        Ok(o) => String::from_utf8_lossy(&o.stdout).lines().filter(|l| !l.trim().is_empty()).count().max(o.status.success() as usize),
        Err(_) => 0,
    };
    {
        let mut closing = CLOSING.lock().unwrap_or_else(|e| e.into_inner());
        if closed == 0 {
            closing.pop();
        } else if let Some(last) = closing.last_mut() {
            last.1 = crate::clients::now_filetime();
        }
    }
    if closed > 0 {
        crate::ends::note(&format!("{closed} Roblox: fechados pelo multi, um Roblox segurava a trava (fechar automático ou \"Fechar agora\")"));
    }
    closed
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    active: bool,
    stuck: bool,
    /// Roblox processes the multi has ended since the app started.
    closed: usize,
    /// A Dev that leaves the multi to the official Quackblox. `active` means multi launches work
    /// (`launches_work`): in such a Dev, whether an official Quackblox is running.
    by_official: bool,
}

#[tauri::command]
pub fn multi_status() -> Status {
    Status { active: launches_work(), stuck: STUCK.load(Ordering::Relaxed), closed: CLOSED.load(Ordering::Relaxed), by_official: crate::variant::by_official() }
}

/// The "Fechar agora" of the waiting pill: closes the Roblox in the multi's next pass.
#[tauri::command]
pub fn multi_close_now() {
    if crate::variant::CURRENT.closes_roblox() {
        CLOSE_NOW.store(true, Ordering::Relaxed);
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn status_says_by_official() {
        let s = super::Status { active: false, stuck: false, closed: 0, by_official: true };
        assert_eq!(serde_json::to_value(&s).unwrap(), serde_json::json!({ "active": false, "stuck": false, "closed": 0, "byOfficial": true }));
    }

    #[test]
    fn closed_at_only_inside_the_taskkill() {
        assert!(!super::closed_at(0));
        *super::CLOSING.lock().unwrap() = vec![(10, 20), (100, u64::MAX)];
        assert!(super::closed_at(15) && super::closed_at(150) && !super::closed_at(99));
        *super::CLOSING.lock().unwrap() = vec![(100, 200)];
        assert!(super::closed_at(200) && !super::closed_at(201));
    }

    #[test]
    fn launches_rule() {
        // The official and a Dev with a test lock: the lock decides.
        assert!(super::launches(true, false, false));
        assert!(!super::launches(false, false, true));
        // A Dev that leaves it to the official: the official running decides.
        assert!(super::launches(false, true, true));
        assert!(!super::launches(false, true, false));
    }

    /// A test binary is a Dev with no test lock: it never owns the lock.
    #[test]
    fn a_dev_never_owns_the_lock() {
        if std::env::var_os("QUACKBLOX_LOCK").is_none() {
            assert!(super::lock_name().is_none());
            assert!(crate::variant::by_official());
            assert!(!super::active());
            assert!(super::before_update().is_none());
        }
    }

    /// A test binary is a Dev: its event names are never the official's.
    #[test]
    fn dev_event_names() {
        let read = |p: windows::core::PCWSTR| unsafe { p.to_string() }.unwrap();
        assert_eq!(read(super::UPDATER_WAITING), "StarX_QuackbloxDev_UpdaterWaiting");
        assert_eq!(read(super::UPDATER_HOLDING), "StarX_QuackbloxDev_UpdaterHolding");
        assert_eq!(read(super::APP_WAITING), "StarX_QuackbloxDev_AppWaiting");
    }
}
