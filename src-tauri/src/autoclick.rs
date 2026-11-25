// The auto clicker: clicks only while a Roblox player window is the one in front and the cursor is
// over its game area. Another window in front, the cursor outside the game or over a window on top
// of it, and it pauses at once; back in the game, it goes on. Two modes: where the cursor is, or a
// set of points one after another (1, 2, ... and back to 1). A point is kept as a fraction of the
// game area, so it stays right when the window changes size or place. Sets are saved per game in
// autoclick.json, a file of its own for the same reason as organize.json.
//
// Measured 29/10/26: Roblox reads the mouse's place only when it moves. SetCursorPos alone leaves
// the click where the mouse last moved, so a point gets a 1 px move and back before the click.
// Clicking a window in the background was tried and dropped (Memória: "Auto clique em segundo
// plano"): nothing here ever sends input to a window that is not in front.
use std::path::PathBuf;
use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager};
use windows::Win32::Foundation::{HWND, POINT, RECT};
use windows::Win32::Graphics::Gdi::ClientToScreen;
use windows::Win32::System::Diagnostics::Debug::MessageBeep;
use windows::Win32::UI::Input::KeyboardAndMouse::{
    INPUT, INPUT_0, INPUT_MOUSE, MOD_ALT, MOD_CONTROL, MOD_SHIFT, MOUSE_EVENT_FLAGS, MOUSEEVENTF_LEFTDOWN, MOUSEEVENTF_LEFTUP, MOUSEEVENTF_MOVE, MOUSEINPUT, SendInput,
};
use windows::Win32::UI::WindowsAndMessaging::{
    GA_ROOT, GetAncestor, GetClientRect, GetCursorPos, GetForegroundWindow, MB_ICONHAND, MB_OK, SetCursorPos, WindowFromPoint,
};

/// How often the thread looks at the window in front: a pause shows at once even with a long
/// interval between clicks.
const TICK: Duration = Duration::from_millis(15);
/// The fastest clicking allowed.
const MIN_INTERVAL: u32 = 20;
const MAX_INTERVAL: u32 = 60_000;
/// Between the 1 px move to a point and the click on it, so Roblox has a frame to read the new
/// place. Not measured: the knob if a click lands where the mouse was before.
const SETTLE: Duration = Duration::from_millis(16);
/// Whether the window in front is a Roblox one is asked again this often (it takes a process
/// list), and whenever the window in front changes.
const RECHECK: Duration = Duration::from_secs(2);
/// Hotkey ids in hotkeys.rs (0 to 9 are Ctrl+Shift+0 to 9).
pub const TOGGLE_ID: i32 = 10;
pub const RECORD_ID: i32 = 11;

#[derive(Clone, Copy, PartialEq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Mode {
    /// Where the cursor is.
    #[default]
    Single,
    /// The active set's points, one after another.
    Points,
}

/// A place in the game area, 0 to 1 from its top left.
#[derive(Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct Point {
    pub x: f64,
    pub y: f64,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Set {
    pub id: String,
    pub name: String,
    /// The game the set is for (the start place a client of Quackblox was opened in). Taken from
    /// the client at the first point recorded when none was given.
    #[serde(default)]
    pub place_id: Option<u64>,
    #[serde(default)]
    pub points: Vec<Point>,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Config {
    /// "F6", "Ctrl+Shift+F6", "Alt+K" (parse_key).
    pub toggle_key: String,
    /// Records the point under the cursor, in points mode only.
    pub record_key: String,
    pub interval_ms: u32,
    pub mode: Mode,
    /// The set clicked in points mode, and the one F7 adds to.
    pub active: Option<String>,
    pub sets: Vec<Set>,
    /// Goes up at every save. The window sends back the one it read: an older one means a point
    /// was recorded (or another save came) meanwhile, and its copy would write over it.
    pub rev: u64,
}

impl Default for Config {
    fn default() -> Self {
        Config { toggle_key: "F6".into(), record_key: "F7".into(), interval_ms: 100, mode: Mode::Single, active: None, sets: vec![], rev: 0 }
    }
}

/// What the window shows: off, clicking, or on and paused with why.
#[derive(Clone, Copy, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    pub on: bool,
    pub clicking: bool,
    /// "notRoblox", "outside", "noPoints", "otherGame" or "blocked" (Windows refused the click:
    /// the lock screen, a window of an administrator in front).
    pub reason: Option<&'static str>,
}

const OFF: Status = Status { on: false, clicking: false, reason: None };
const CLICKING: Status = Status { on: true, clicking: true, reason: None };
const fn paused(reason: &'static str) -> Status {
    Status { on: true, clicking: false, reason: Some(reason) }
}

/// Always off when the app starts, whatever was on before.
static ON: AtomicBool = AtomicBool::new(false);
/// The window is waiting for a new key: the auto clicker's hotkeys are let go, or the key in use
/// would never reach it.
static CAPTURING: AtomicBool = AtomicBool::new(false);
/// What autoclick_set answers when the window's copy is older than the disk's.
pub const STALE: &str = "stale";
static STATUS: Mutex<Status> = Mutex::new(OFF);

struct Store {
    path: PathBuf,
    config: Config,
}

static STORE: Mutex<Option<Store>> = Mutex::new(None);

fn with<T>(app: &AppHandle, f: impl FnOnce(&mut Store) -> T) -> T {
    let mut guard = STORE.lock().unwrap();
    let store = guard.get_or_insert_with(|| {
        let dir = app.path().app_data_dir().unwrap_or_else(|_| PathBuf::from("."));
        let path = dir.join("autoclick.json");
        let config = match std::fs::read_to_string(&path) {
            Err(_) => Config::default(),
            Ok(text) => serde_json::from_str(&text).unwrap_or_else(|e| {
                // Kept aside, so the next save never writes over the sets in it.
                let aside = path.with_extension(format!("broken-{}.json", crate::win::unix_now()));
                eprintln!("autoclick: autoclick.json unreadable ({e}), moved to {}", aside.display());
                let _ = std::fs::rename(&path, &aside);
                Config::default()
            }),
        };
        Store { path, config }
    });
    f(store)
}

fn save(store: &Store) -> Result<(), String> {
    let text = serde_json::to_string_pretty(&store.config).map_err(|e| e.to_string())?;
    let tmp = store.path.with_extension("json.tmp");
    std::fs::write(&tmp, text)
        .and_then(|_| std::fs::rename(&tmp, &store.path))
        .map_err(|e| tr!("não consegui salvar no disco: {e}", "couldn't save to disk: {e}"))
}

/// A hotkey as he writes it: modifiers (Ctrl, Shift, Alt) and a key, joined by "+". Gives the
/// modifiers for RegisterHotKey, the virtual key, and the text written back the same way each time.
/// A letter or digit alone is refused (it would stop typing it in every program), and so is F12
/// (Windows keeps it for the debugger) and Ctrl+Shift+0 to 9 (the app's own).
pub fn parse_key(text: &str) -> Result<(u32, u32, String), String> {
    let parts: Vec<&str> = text.split('+').map(str::trim).filter(|p| !p.is_empty()).collect();
    let bad = || tr!("atalho inválido: {}", "invalid hotkey: {}", text.trim());
    let (key, mods) = parts.split_last().ok_or_else(bad)?;
    let (mut ctrl, mut shift, mut alt) = (false, false, false);
    for m in mods {
        match m.to_ascii_lowercase().as_str() {
            "ctrl" | "control" => ctrl = true,
            "shift" => shift = true,
            "alt" => alt = true,
            _ => return Err(bad()),
        }
    }
    let upper = key.to_ascii_uppercase();
    let vk = if let Some(n) = upper.strip_prefix('F').and_then(|n| n.parse::<u32>().ok()).filter(|n| (1..=24).contains(n)) {
        if n == 12 {
            return Err(tr!("o F12 é reservado pelo Windows; escolhe outra tecla", "Windows keeps F12 for itself; pick another key"));
        }
        0x70 + n - 1
    } else if upper.len() == 1 && upper.chars().all(|c| c.is_ascii_alphanumeric()) {
        // Shift alone types the capital or the symbol: the same as a letter alone.
        if !(ctrl || alt) {
            return Err(tr!("uma letra ou número sozinho (ou com Shift) atrapalharia a digitação; junta Ctrl ou Alt", "a letter or digit alone (or with Shift) would get in the way of typing; add Ctrl or Alt"));
        }
        // AltGr is Ctrl+Alt on an ABNT2 keyboard (hotkeys.rs): AltGr+Q types /.
        if ctrl && alt && !shift {
            return Err(tr!("Ctrl+Alt é o AltGr no teclado ABNT2; usa Ctrl+Shift ou Alt", "Ctrl+Alt is AltGr on many keyboards; use Ctrl+Shift or Alt"));
        }
        if ctrl && shift && !alt && upper.chars().all(|c| c.is_ascii_digit()) {
            return Err(tr!("Ctrl+Shift+0 a 9 já são atalhos do Quackblox", "Ctrl+Shift+0 to 9 are already Quackblox hotkeys"));
        }
        upper.as_bytes()[0] as u32
    } else {
        return Err(bad());
    };
    let mut bits = 0;
    let mut name = String::new();
    for (on, flag, label) in [(ctrl, MOD_CONTROL.0, "Ctrl+"), (shift, MOD_SHIFT.0, "Shift+"), (alt, MOD_ALT.0, "Alt+")] {
        if on {
            bits |= flag;
            name.push_str(label);
        }
    }
    name.push_str(&upper);
    Ok((bits, vk, name))
}

/// The hotkeys to register (hotkeys.rs): the switch always, the record key in points mode only, so
/// F7 is left to other programs while it does nothing here.
pub fn keys(app: &AppHandle) -> Vec<(i32, u32, u32, String)> {
    if CAPTURING.load(Ordering::SeqCst) {
        return vec![];
    }
    with(app, |s| {
        let mut out = vec![];
        if let Ok((m, vk, name)) = parse_key(&s.config.toggle_key) {
            out.push((TOGGLE_ID, m, vk, name));
        }
        if s.config.mode == Mode::Points
            && let Ok((m, vk, name)) = parse_key(&s.config.record_key)
        {
            out.push((RECORD_ID, m, vk, name));
        }
        out
    })
}

/// The game area on screen: the window's client area, without its title bar and border.
fn game_area(win: HWND) -> Option<RECT> {
    let mut r = RECT::default();
    unsafe { GetClientRect(win, &mut r) }.ok()?;
    let mut origin = POINT { x: 0, y: 0 };
    if !unsafe { ClientToScreen(win, &mut origin) }.as_bool() {
        return None;
    }
    (r.right > 0 && r.bottom > 0).then(|| RECT { left: origin.x, top: origin.y, right: origin.x + r.right, bottom: origin.y + r.bottom })
}

/// Whether a click at `p` lands in the game: inside its area, and the window under it is the
/// game's own (no other window on top of it there).
fn lands_in(win: HWND, area: &RECT, p: POINT) -> bool {
    if p.x < area.left || p.x >= area.right || p.y < area.top || p.y >= area.bottom {
        return false;
    }
    let under = unsafe { WindowFromPoint(p) };
    !under.is_invalid() && unsafe { GetAncestor(under, GA_ROOT) } == win
}

/// A pixel on screen as a fraction of the area, taken at the pixel's middle.
fn to_fraction(area: &RECT, p: POINT) -> Point {
    let (w, h) = ((area.right - area.left) as f64, (area.bottom - area.top) as f64);
    Point { x: ((p.x - area.left) as f64 + 0.5) / w, y: ((p.y - area.top) as f64 + 0.5) / h }
}

fn to_screen(area: &RECT, f: Point) -> POINT {
    let (w, h) = (area.right - area.left, area.bottom - area.top);
    let x = ((f.x * w as f64).floor() as i32).clamp(0, w - 1);
    let y = ((f.y * h as f64).floor() as i32).clamp(0, h - 1);
    POINT { x: area.left + x, y: area.top + y }
}

fn mouse(flags: MOUSE_EVENT_FLAGS, dx: i32) -> INPUT {
    INPUT { r#type: INPUT_MOUSE, Anonymous: INPUT_0 { mi: MOUSEINPUT { dx, dy: 0, dwFlags: flags, ..Default::default() } } }
}

fn send(inputs: &[INPUT]) -> bool {
    (unsafe { SendInput(inputs, std::mem::size_of::<INPUT>() as i32) }) as usize == inputs.len()
}

/// The window in front, when it is a Roblox player's game window, with the game its client was
/// opened in. Asked of the process list only when the window in front changes, or every RECHECK.
#[derive(Default)]
struct Front {
    hwnd: isize,
    at: Option<Instant>,
    roblox: bool,
    place: Option<u64>,
}

impl Front {
    fn look(&mut self, app: &AppHandle, fg: HWND) -> bool {
        let raw = fg.0 as isize;
        if raw != self.hwnd || self.at.is_none_or(|t| t.elapsed() >= RECHECK) {
            self.hwnd = raw;
            self.at = Some(Instant::now());
            self.roblox = !fg.is_invalid() && crate::clients::is_game_window(fg);
            self.place = if self.roblox { app.state::<crate::clients::Clients>().place_of(raw) } else { None };
        }
        self.roblox
    }
}

/// One look of the clicking thread: says what it is doing now, and clicks when a click is due.
struct Clicker {
    front: Front,
    due: Instant,
    next: usize,
    set: Option<String>,
}

impl Clicker {
    fn tick(&mut self, app: &AppHandle, was: Status) -> Status {
        let fg = unsafe { GetForegroundWindow() };
        if !self.front.look(app, fg) {
            return paused("notRoblox");
        }
        let Some(area) = game_area(fg) else { return paused("notRoblox") };
        let mut cursor = POINT::default();
        if unsafe { GetCursorPos(&mut cursor) }.is_err() {
            return paused("blocked");
        }
        // His own cursor, read before the clicker moves it: that is where he says "not here".
        if !lands_in(fg, &area, cursor) {
            return paused("outside");
        }
        // Only the point due is read, not the whole set, at each look.
        let next = &mut self.next;
        let seen = &mut self.set;
        let (interval, mode, set) = with(app, |s| {
            let c = &s.config;
            let set = c.active.as_ref().and_then(|id| c.sets.iter().find(|x| &x.id == id)).filter(|x| !x.points.is_empty()).map(|x| {
                if seen.as_ref() != Some(&x.id) {
                    *seen = Some(x.id.clone());
                    *next = 0;
                }
                (x.place_id, x.points[*next % x.points.len()])
            });
            (Duration::from_millis(c.interval_ms as u64), c.mode, set)
        });
        let target = match mode {
            Mode::Single => None,
            Mode::Points => {
                let Some((place, point)) = set else { return paused("noPoints") };
                // Points recorded in one game are never clicked in another. A Roblox not opened by
                // Quackblox has no known game, and is clicked: he picked the set for it.
                if place.is_some() && self.front.place.is_some() && place != self.front.place {
                    return paused("otherGame");
                }
                let p = to_screen(&area, point);
                if !lands_in(fg, &area, p) {
                    return paused("outside");
                }
                Some(p)
            }
        };
        let now = Instant::now();
        // Back from a pause: one click now, none of the ones missed meanwhile.
        if !was.clicking {
            self.due = now;
        }
        if now < self.due {
            return CLICKING;
        }
        if let Some(p) = target {
            if unsafe { SetCursorPos(p.x, p.y) }.is_err() || !send(&[mouse(MOUSEEVENTF_MOVE, 1), mouse(MOUSEEVENTF_MOVE, -1)]) {
                return paused("blocked");
            }
            std::thread::sleep(SETTLE);
        }
        // Looked at again right before the click: he may have switched windows, or pulled the
        // mouse away during SETTLE, and the click lands where the cursor is now.
        if !ON.load(Ordering::SeqCst) {
            return OFF;
        }
        if unsafe { GetForegroundWindow() } != fg {
            return paused("notRoblox");
        }
        if unsafe { GetCursorPos(&mut cursor) }.is_err() || !lands_in(fg, &area, cursor) {
            return paused("outside");
        }
        if !send(&[mouse(MOUSEEVENTF_LEFTDOWN, 0), mouse(MOUSEEVENTF_LEFTUP, 0)]) {
            return paused("blocked");
        }
        // Only a point's click moves the sequence on: one point mode never skips the points.
        if target.is_some() {
            self.next = self.next.wrapping_add(1);
        }
        self.due += interval;
        if self.due < now {
            self.due = now + interval;
        }
        CLICKING
    }
}

pub fn start(app: AppHandle) {
    std::thread::spawn(move || {
        let mut clicker = Clicker { front: Front::default(), due: Instant::now(), next: 0, set: None };
        let mut last = OFF;
        loop {
            std::thread::sleep(TICK);
            let now = if ON.load(Ordering::SeqCst) {
                clicker.tick(&app, last)
            } else {
                clicker.next = 0;
                OFF
            };
            if now != last {
                last = now;
                *STATUS.lock().unwrap() = now;
                let _ = app.emit("autoclick", now);
            }
        }
    });
}

/// The switch's hotkey (F6).
pub fn toggle() {
    ON.fetch_xor(true, Ordering::SeqCst);
}

/// The record hotkey (F7): adds the point under the cursor to the active set, or to a new one when
/// none is picked. Only over a Roblox game: anywhere else it beeps and records nothing. A short
/// sound says which, since he is looking at the game and not at Quackblox.
pub fn record(app: &AppHandle) {
    let fg = unsafe { GetForegroundWindow() };
    let mut cursor = POINT::default();
    let spot = (!fg.is_invalid() && crate::clients::is_game_window(fg) && unsafe { GetCursorPos(&mut cursor) }.is_ok())
        .then(|| game_area(fg))
        .flatten()
        .filter(|area| lands_in(fg, area, cursor));
    let Some(area) = spot else {
        let _ = unsafe { MessageBeep(MB_ICONHAND) };
        let _ = app.emit("autoclick-record-failed", ());
        return;
    };
    let point = to_fraction(&area, cursor);
    let place = app.state::<crate::clients::Clients>().place_of(fg.0 as isize);
    // Changed on a copy, kept only once it is on the disk.
    let saved: Result<Config, String> = with(app, |s| {
        let mut copy = s.config.clone();
        let c = &mut copy;
        let index = match c.active.as_ref().and_then(|id| c.sets.iter().position(|x| &x.id == id)) {
            Some(i) => i,
            None => {
                let name = tr!("Conjunto {}", "Set {}", c.sets.len() + 1);
                c.sets.push(Set { id: uuid::Uuid::new_v4().to_string(), name, place_id: None, points: vec![] });
                c.active = Some(c.sets.last().unwrap().id.clone());
                c.sets.len() - 1
            }
        };
        let set = &mut c.sets[index];
        if set.place_id.is_some() && place.is_some() && set.place_id != place {
            return Err(tr!("o conjunto {} é de outro jogo: escolhe ou cria um conjunto pra este", "the set {} is for another game: pick or make a set for this one", set.name));
        }
        if set.place_id.is_none() {
            set.place_id = place;
        }
        set.points.push(point);
        c.rev += 1;
        let before = std::mem::replace(&mut s.config, copy);
        save(s).map(|_| s.config.clone()).inspect_err(|_| s.config = before)
    });
    match saved {
        Ok(config) => {
            let _ = unsafe { MessageBeep(MB_OK) };
            let _ = app.emit("autoclick-config", config);
        }
        Err(e) => {
            let _ = unsafe { MessageBeep(MB_ICONHAND) };
            let _ = app.emit("account-error", e);
        }
    }
}

#[derive(Serialize)]
pub struct AutoClick {
    config: Config,
    status: Status,
}

#[tauri::command]
pub fn autoclick_get(app: AppHandle) -> AutoClick {
    // A window that loads is waiting for no key: one reloaded mid-capture would leave the
    // hotkeys let go for good.
    if CAPTURING.swap(false, Ordering::SeqCst) {
        crate::hotkeys::reload();
    }
    AutoClick { config: with(&app, |s| s.config.clone()), status: *STATUS.lock().unwrap() }
}

/// The window sends the whole config. The hotkeys are registered again when a key or the mode
/// changed (the record key is held in points mode only).
#[tauri::command]
pub fn autoclick_set(app: AppHandle, mut config: Config) -> Result<Config, String> {
    let (_, _, toggle) = parse_key(&config.toggle_key)?;
    let (_, _, record) = parse_key(&config.record_key)?;
    if toggle == record {
        return Err(tr!("ligar e gravar ponto precisam de teclas diferentes", "on/off and record point need different keys"));
    }
    config.toggle_key = toggle;
    config.record_key = record;
    config.interval_ms = config.interval_ms.clamp(MIN_INTERVAL, MAX_INTERVAL);
    for set in &mut config.sets {
        set.name = set.name.trim().to_string();
        if set.name.is_empty() {
            return Err(tr!("dá um nome pro conjunto", "give the set a name"));
        }
        set.points.retain(|p| (0.0..=1.0).contains(&p.x) && (0.0..=1.0).contains(&p.y));
    }
    if config.active.as_ref().is_some_and(|id| !config.sets.iter().any(|s| &s.id == id)) {
        config.active = None;
    }
    let (config, reload) = with(&app, |s| {
        if config.rev != s.config.rev {
            return Err(STALE.to_string());
        }
        let reload = s.config.toggle_key != config.toggle_key || s.config.record_key != config.record_key || s.config.mode != config.mode;
        config.rev += 1;
        let before = std::mem::replace(&mut s.config, config);
        save(s).map(|_| (s.config.clone(), reload)).inspect_err(|_| s.config = before)
    })?;
    if reload {
        crate::hotkeys::reload();
    }
    Ok(config)
}

/// The switch in the window. With the window in front it shows paused until a Roblox is.
#[tauri::command]
pub fn autoclick_toggle(on: bool) {
    ON.store(on, Ordering::SeqCst);
}

/// The window starts or stops waiting for a new key.
#[tauri::command]
pub fn autoclick_capture(on: bool) {
    if CAPTURING.swap(on, Ordering::SeqCst) != on {
        crate::hotkeys::reload();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keys_are_read_and_written_back_the_same_way() {
        assert_eq!(parse_key("F6").unwrap(), (0, 0x75, "F6".into()));
        assert_eq!(parse_key(" shift + ctrl + f7 ").unwrap(), (MOD_CONTROL.0 | MOD_SHIFT.0, 0x76, "Ctrl+Shift+F7".into()));
        assert!(parse_key("Shift+F6").is_ok());
        assert_eq!(parse_key("Alt+k").unwrap(), (MOD_ALT.0, b'K' as u32, "Alt+K".into()));
        assert_eq!(parse_key("F24").unwrap().1, 0x87);
        assert!(parse_key("Ctrl+Shift+Alt+1").is_ok());
    }

    #[test]
    fn keys_that_would_get_in_the_way_are_refused() {
        for bad in ["", "K", "1", "Shift+K", "Shift+1", "F12", "F25", "F0", "Ctrl+Shift+3", "Ctrl+Alt+Q", "Win+F6", "Ctrl+", "Space"] {
            assert!(parse_key(bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn a_point_comes_back_on_the_pixel_it_was_taken_on() {
        for (w, h) in [(800, 600), (1004, 789), (1, 1), (1920, 1017)] {
            let area = RECT { left: -300, top: 40, right: -300 + w, bottom: 40 + h };
            for (x, y) in [(0, 0), (w - 1, h - 1), (w / 3, h / 7), (w / 2, h / 2)] {
                let p = POINT { x: area.left + x, y: area.top + y };
                let back = to_screen(&area, to_fraction(&area, p));
                assert_eq!((back.x, back.y), (p.x, p.y), "{w}x{h} at {x},{y}");
            }
        }
    }

    #[test]
    fn a_point_follows_the_window_when_it_changes_size() {
        let small = RECT { left: 0, top: 0, right: 800, bottom: 600 };
        let big = RECT { left: 100, top: 50, right: 1700, bottom: 1250 };
        let back = to_screen(&big, to_fraction(&small, POINT { x: 400, y: 150 }));
        assert_eq!((back.x, back.y), (100 + 801, 50 + 301));
        // Never past the edge, even from a fraction of exactly 1.
        let edge = to_screen(&big, Point { x: 1.0, y: 1.0 });
        assert_eq!((edge.x, edge.y), (1699, 1249));
    }
}
