// The Roblox clients Quackblox opened, each tied to the account it opened it with. The link comes
// from the launch itself: ShellExecuteEx hands back the player's process (win::open_link), so no
// command line is ever read. A thread looks at every client once a second: its window (found
// about 7 s after the click, measured 28/10/26) gets the account's name in its title, its CPU
// and RAM go to the window, the economy mode stays applied, and its end is heard with the exit
// code. Its log is read as Roblox writes it: the join, and a drop, which leaves the client open
// with an error dialog (measured 28/10/26), are seen while it runs; vigia.rs acts on a drop. The
// links live in clients.json, so a Quackblox restarted (an update) finds the clients still open.
// Phase 6 added per account: the mute (audio.rs), a restart every N hours, the window's own place,
// and a notice when a client's memory stays high.
use std::collections::{HashMap, HashSet};
use std::path::PathBuf;
use std::sync::Mutex;
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager};
use windows::Win32::Foundation::{CloseHandle, ERROR_INVALID_PARAMETER, FILETIME, HANDLE, HWND, LPARAM, RECT, WAIT_OBJECT_0, WPARAM};
use windows::Win32::Graphics::Dwm::{DWMWA_EXTENDED_FRAME_BOUNDS, DwmGetWindowAttribute};
use windows::Win32::Graphics::Gdi::{GetMonitorInfoW, MONITOR_DEFAULTTOPRIMARY, MONITORINFO, MonitorFromWindow};
use windows::Win32::System::Diagnostics::ToolHelp::{CreateToolhelp32Snapshot, PROCESSENTRY32W, Process32FirstW, Process32NextW, TH32CS_SNAPPROCESS};
use windows::Win32::System::ProcessStatus::{K32GetProcessMemoryInfo, PROCESS_MEMORY_COUNTERS};
use windows::Win32::System::RemoteDesktop::ProcessIdToSessionId;
use windows::Win32::System::Threading::{
    AttachThreadInput, GetCurrentThreadId, GetExitCodeProcess, GetPriorityClass, GetProcessId, GetProcessTimes, IDLE_PRIORITY_CLASS, NORMAL_PRIORITY_CLASS, OpenProcess,
    PROCESS_POWER_THROTTLING_CURRENT_VERSION, PROCESS_POWER_THROTTLING_EXECUTION_SPEED, PROCESS_POWER_THROTTLING_STATE,
    PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_SET_INFORMATION, PROCESS_SYNCHRONIZE, PROCESS_TERMINATE, PROCESS_VM_READ,
    ProcessPowerThrottling, QueryFullProcessImageNameW, SetPriorityClass, SetProcessInformation, TerminateProcess, WaitForSingleObject,
};
use windows::Win32::UI::WindowsAndMessaging::{
    BringWindowToTop, EnumWindows, GW_OWNER, GetForegroundWindow, GetWindow, GetWindowRect, GetWindowTextW, GetWindowThreadProcessId, IsIconic, IsWindow, IsWindowVisible, IsZoomed,
    SMTO_ABORTIFHUNG, SW_MINIMIZE, SW_RESTORE, HWND_TOP, SWP_ASYNCWINDOWPOS, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SWP_NOZORDER, SendMessageTimeoutW, SetForegroundWindow,
    SetWindowPos, ShowWindowAsync, WM_SETTEXT,
};
use windows::core::BOOL;

const PLAYER_EXE: &str = "RobloxPlayerBeta.exe";
/// A reason in the log stands this long with no new join before it counts as a drop: a teleport
/// leaves one server and joins the next. 10 s when the server cut the client off (every real drop
/// measured said so), 60 s when not: no teleport was measured yet, and one must never read as a
/// drop that a rejoin would end.
const DROP_GRACE: Duration = Duration::from_secs(10);
const UNSURE_GRACE: Duration = Duration::from_secs(60);
/// A client whose log shows no game this long after it started never joined: a refused entry
/// shows only a dialog, and a server that does not exist leaves it on the loading screen (both
/// measured 28/10/26, neither writes a code).
const JOIN_LIMIT: u64 = 120;
/// How long after its start a client's log is looked for: it opens about 3 s in.
const LOG_LIMIT: u64 = 60;
/// How long a client's memory stays over the limit before it is told: a loading screen's peak is not.
const RAM_HOLD: Duration = Duration::from_secs(60);
/// How often the mute is set again on the clients (a client shows in the mixer only once it plays a sound).
const MUTE_EVERY: Duration = Duration::from_secs(2);
/// How often a Roblox window on screen has the players idle in the tray beside it looked for.
const TRAY_SWEEP: Duration = Duration::from_secs(5);
/// 1601-01-01 to 1970-01-01 in FILETIME's 100 ns units.
const UNIX_TO_FILETIME: u64 = 116_444_736_000_000_000;

/// A process handle owned by Quackblox, closed with it.
struct Proc(HANDLE);
// Process handles are plain kernel handles, usable from any thread.
unsafe impl Send for Proc {}
impl Drop for Proc {
    fn drop(&mut self) {
        let _ = unsafe { CloseHandle(self.0) };
    }
}

/// Where a client is, from its log.
#[derive(Clone, Copy, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum State {
    Starting,
    InGame,
    /// Out of the server, the error dialog on screen.
    Dropped,
    /// Never got into a game.
    JoinFailed,
}

struct Client {
    pid: u32,
    /// Process creation time: a pid reused by another process after a restart has another.
    created: u64,
    /// "app" or a saved account's id, as `play` takes it.
    account: String,
    /// The account's display name, for the title.
    name: String,
    /// The Roblox user it joined as, for finding its log. The app's account is whoever was logged
    /// in to the Roblox app at the click, which changes, so it is kept with the client.
    user: Option<u64>,
    /// What `play` was given for the game, to open it again; empty for a link saved before 0.5.
    game: String,
    proc: Proc,
    tail: Option<crate::logs::Tail>,
    /// The log was looked for once: a client restored after a restart gets one look.
    looked: bool,
    state: State,
    /// When the reason now in the log was first seen, for the teleport grace.
    reason_seen: Option<Instant>,
    /// Ended by Quackblox (before a rejoin), so its end is no crash.
    killed: bool,
    /// The card whose rejoin switch it follows when that is not its own: a client of the Roblox
    /// app's account that went back in by the account's saved login.
    from: Option<String>,
    /// Its drop was told, so its end later does not tell it again.
    told: bool,
    hwnd: Option<isize>,
    had_window: bool,
    /// The economy mode set on it, so turning it off restores only what Quackblox changed.
    eco_on: bool,
    /// Busy time (kernel plus user, 100 ns units) at the last look, for the CPU share.
    busy: u64,
    at: Instant,
    cpu: f32,
    ram: u64,
    /// Its window was put in the account's saved place (or it had none to go to).
    placed: bool,
    /// Since when its memory is over the limit, and whether that was told.
    ram_high: Option<Instant>,
    ram_told: bool,
    /// Being closed to open again (every N hours, or its memory): asked once.
    restarting: bool,
}

/// A window's place and size on the screen, as Windows gives it (the outer frame).
#[derive(Clone, Copy, Serialize, Deserialize)]
pub struct Spot {
    pub x: i32,
    pub y: i32,
    pub w: i32,
    pub h: i32,
}

#[derive(Serialize, Deserialize)]
struct Link {
    pid: u32,
    created: u64,
    account: String,
    name: String,
    #[serde(default)]
    user: Option<u64>,
    #[serde(default)]
    game: String,
    #[serde(default)]
    from: Option<String>,
}

#[derive(Serialize, Deserialize, Default)]
#[serde(default)]
struct File {
    links: Vec<Link>,
    /// Accounts with the economy mode on, kept for their next clients too.
    eco: Vec<String>,
    /// Accounts that go back in by themselves when they drop (vigia.rs).
    rejoin: Vec<String>,
    /// Accounts with their sound off (audio.rs).
    mute: Vec<String>,
    /// Accounts closed and opened again in the same game every N hours in a game.
    restart: HashMap<String, u32>,
    /// Where each account's window goes when it shows.
    places: HashMap<String, Spot>,
}

pub struct Clients {
    path: PathBuf,
    list: Mutex<Vec<Client>>,
    eco: Mutex<HashSet<String>>,
    rejoin: Mutex<HashSet<String>>,
    mute: Mutex<HashSet<String>>,
    restart: Mutex<HashMap<String, u32>>,
    places: Mutex<HashMap<String, Spot>>,
    /// The mute was used: from then on every client's sound is set, on or off. Before it, a sound
    /// he turned off himself in the mixer is left alone.
    mute_used: std::sync::atomic::AtomicBool,
    /// Clients seen ending (pid, when, as a FILETIME), newest last: a player process one of
    /// them started before it ended is a tray one. The time keeps a reused pid from counting.
    gone: Mutex<Vec<(u32, u64)>>,
    /// Every client seen starting (user, when, Unix seconds), open or ended, newest last: where a
    /// client's log window ends is the next start of the same user.
    starts: Mutex<Vec<(u64, u64)>>,
    /// The game each account's last client was opened in, kept after it ends (a reopen from the
    /// phone after a crash).
    last_games: Mutex<std::collections::HashMap<String, String>>,
    /// A look for tray players beside an open game is running (it waits up to 3 s on each).
    sweeping: std::sync::atomic::AtomicBool,
    /// The logs being read of Roblox clients Quackblox did not open, by path.
    strays: Mutex<HashMap<PathBuf, Stray>>,
    /// Recent Roblox logs read for a client started in the tray, by path.
    trays: Mutex<HashMap<PathBuf, crate::logs::TrayLog>>,
}

/// A recent Roblox log, read as it grows, for the client of no account that writes it.
struct Stray {
    tail: crate::logs::Tail,
    /// The UTC start in its name, as Unix seconds.
    start: u64,
    /// It already said its account joined elsewhere: acted on once, or seen in what was there
    /// when it was first read.
    done: bool,
}

/// What the window sees of a client.
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ClientInfo {
    pid: u32,
    account: String,
    /// Share of the whole machine, 0 to 100, as Task Manager shows it.
    cpu: f32,
    /// Working set in bytes.
    ram: u64,
    window: bool,
    state: State,
    /// Why it left the server, while it is out of one.
    reason: Option<u32>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Snapshot {
    clients: Vec<ClientInfo>,
    eco: Vec<String>,
    rejoin: Vec<String>,
    mute: Vec<String>,
    /// Hours between restarts, by account.
    restart: HashMap<String, u32>,
    /// The accounts with a saved window place.
    places: Vec<String>,
    /// Roblox player windows Quackblox did not open (the site's Play button, the app's own icon).
    others: usize,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct Exited {
    pid: u32,
    account: String,
    /// The process's exit code: 0 for a window closed by him, other values for a crash or a kill.
    code: u32,
    /// False when it ended before its window ever showed (a join that failed at the start).
    had_window: bool,
    /// Why it left its last server, from its log (Enum.ConnectionError, 285 when he left).
    reason: Option<u32>,
    /// "closed" (by him), "dropped", "crashed", "joinFailed" or "ended" (by Quackblox).
    kind: &'static str,
    /// For finding its log and telling a drop; not sent.
    #[serde(skip)]
    created: u64,
    #[serde(skip)]
    ended: u64,
    #[serde(skip)]
    user: Option<u64>,
    #[serde(skip)]
    join_failed: bool,
    #[serde(skip)]
    killed: bool,
    #[serde(skip)]
    told: bool,
    #[serde(skip)]
    name: String,
    #[serde(skip)]
    game: String,
    #[serde(skip)]
    from: Option<String>,
}

/// Why a client ended, from what its log and Windows say.
fn kind_of(e: &Exited) -> &'static str {
    match e.reason {
        _ if e.killed => "ended",
        Some(285) => "closed",
        Some(_) => "dropped",
        None if e.join_failed => "joinFailed",
        None if e.code != 0 => "crashed",
        // Gone before its window ever showed, with nothing in its log: it never started (a tray
        // player took its game, or Roblox ended it at once). He cannot close a window not shown.
        None if !e.had_window => "crashed",
        None => "closed",
    }
}

/// The ends.log line of an account's client that ended with no Quackblox end marked on it.
fn exit_line(e: &Exited, multi: bool, by_multi: bool) -> String {
    let by = if by_multi { "junto com o fechamento do multi" } else { "não foi o Quackblox" };
    let reason = e.reason.map_or("nenhum".to_string(), |r| r.to_string());
    format!(
        "pid {} ({}): saiu, {by}; visto como {}, código de saída 0x{:08X}, motivo no log {reason}, aberto por {} s, janela: {}, multi: {}",
        e.pid,
        e.name,
        e.kind,
        e.code,
        e.ended.saturating_sub(e.created) / 10_000_000,
        if e.had_window { "sim" } else { "nunca" },
        if multi { "ligado" } else { "desligado" },
    )
}

fn filetime(f: FILETIME) -> u64 {
    ((f.dwHighDateTime as u64) << 32) | f.dwLowDateTime as u64
}

/// Creation time and busy time of a process.
fn times(h: HANDLE) -> Option<(u64, u64)> {
    let (mut c, mut e, mut k, mut u) = Default::default();
    unsafe { GetProcessTimes(h, &mut c, &mut e, &mut k, &mut u) }.ok()?;
    Some((filetime(c), filetime(k) + filetime(u)))
}

/// When an ended process ended, from Windows itself.
fn exit_time(h: HANDLE) -> Option<u64> {
    let (mut c, mut e, mut k, mut u) = Default::default();
    unsafe { GetProcessTimes(h, &mut c, &mut e, &mut k, &mut u) }.ok()?;
    Some(filetime(e))
}

/// A FILETIME as Unix seconds.
fn unix(filetime: u64) -> u64 {
    filetime.saturating_sub(UNIX_TO_FILETIME) / 10_000_000
}

/// Now as a FILETIME, the clock process creation times use.
pub fn now_filetime() -> u64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| (d.as_nanos() / 100) as u64).unwrap_or(0) + UNIX_TO_FILETIME
}

/// Whether a process with this pid may be running. Only "no such process" reads as gone: a
/// process Quackblox may not open (access denied) counts as running, and so does a reused pid,
/// which only ever spares a tray player.
pub fn running(pid: u32) -> bool {
    match unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_SYNCHRONIZE, false, pid) } {
        Ok(h) => exit_code(Proc(h).0).is_none(),
        Err(e) => e.code() != ERROR_INVALID_PARAMETER.to_hresult(),
    }
}

fn exit_code(h: HANDLE) -> Option<u32> {
    if unsafe { WaitForSingleObject(h, 0) } != WAIT_OBJECT_0 {
        return None;
    }
    let mut code = 0;
    let _ = unsafe { GetExitCodeProcess(h, &mut code) };
    Some(code)
}

fn ram(h: HANDLE) -> u64 {
    let mut m = PROCESS_MEMORY_COUNTERS::default();
    let ok = unsafe { K32GetProcessMemoryInfo(h, &mut m, std::mem::size_of::<PROCESS_MEMORY_COUNTERS>() as u32) };
    if ok.as_bool() { m.WorkingSetSize as u64 } else { 0 }
}

/// Idle priority and Windows' Eco (EcoQoS: the CPU runs the process at its most efficient clock),
/// or back to normal priority with the throttling left for Windows to decide. Measured 28/10/26:
/// Roblox does not undo either.
fn set_eco(h: HANDLE, on: bool) {
    let state = PROCESS_POWER_THROTTLING_STATE {
        Version: PROCESS_POWER_THROTTLING_CURRENT_VERSION,
        ControlMask: if on { PROCESS_POWER_THROTTLING_EXECUTION_SPEED } else { 0 },
        StateMask: if on { PROCESS_POWER_THROTTLING_EXECUTION_SPEED } else { 0 },
    };
    let size = std::mem::size_of::<PROCESS_POWER_THROTTLING_STATE>() as u32;
    let _ = unsafe { SetProcessInformation(h, ProcessPowerThrottling, &state as *const _ as _, size) };
    let _ = unsafe { SetPriorityClass(h, if on { IDLE_PRIORITY_CLASS } else { NORMAL_PRIORITY_CLASS }) };
}

/// The process's main window: its largest visible window with no owner (the crash reporter's
/// dialogs and tool windows have one, or are smaller).
fn window_of(pid: u32) -> Option<HWND> {
    struct Find {
        pid: u32,
        best: Option<HWND>,
        area: i64,
    }
    unsafe extern "system" fn each(hwnd: HWND, lparam: LPARAM) -> BOOL {
        let find = unsafe { &mut *(lparam.0 as *mut Find) };
        let mut pid = 0;
        unsafe { GetWindowThreadProcessId(hwnd, Some(&mut pid)) };
        if pid != find.pid || !unsafe { IsWindowVisible(hwnd) }.as_bool() || unsafe { GetWindow(hwnd, GW_OWNER) }.is_ok_and(|o| !o.is_invalid()) {
            return true.into();
        }
        let mut r = RECT::default();
        let _ = unsafe { GetWindowRect(hwnd, &mut r) };
        let area = (r.right - r.left) as i64 * (r.bottom - r.top) as i64;
        if find.best.is_none() || area > find.area {
            find.best = Some(hwnd);
            find.area = area;
        }
        true.into()
    }
    let mut find = Find { pid, best: None, area: 0 };
    let _ = unsafe { EnumWindows(Some(each), LPARAM(&mut find as *mut Find as isize)) };
    find.best
}

/// Every Roblox player with a window on screen, opened by Quackblox or not, with its main window
/// (as window_of picks it), from one EnumWindows. The process list (player_procs) took about 50 ms
/// a call and the watch asked it two or three times a second: 0.04 of a core with nothing
/// happening (12/11/26). Whether a pid is a player is asked of Windows once and remembered while
/// that pid has a window, with its process handle kept open: Windows never gives a pid to a new
/// process while a handle to the old one is open, so a remembered answer is always that process's.
fn shown_players() -> HashMap<u32, HWND> {
    // The test rig (rig.rs) sees no Roblox window either.
    if crate::rig::on() {
        return HashMap::new();
    }
    unsafe extern "system" fn each(hwnd: HWND, lparam: LPARAM) -> BOOL {
        let found = unsafe { &mut *(lparam.0 as *mut HashMap<u32, (HWND, i64)>) };
        if !unsafe { IsWindowVisible(hwnd) }.as_bool() || unsafe { GetWindow(hwnd, GW_OWNER) }.is_ok_and(|o| !o.is_invalid()) {
            return true.into();
        }
        let mut pid = 0;
        unsafe { GetWindowThreadProcessId(hwnd, Some(&mut pid)) };
        let mut r = RECT::default();
        let _ = unsafe { GetWindowRect(hwnd, &mut r) };
        let area = (r.right - r.left) as i64 * (r.bottom - r.top) as i64;
        let best = found.entry(pid).or_insert((hwnd, area));
        if area > best.1 {
            *best = (hwnd, area);
        }
        true.into()
    }
    static IS_PLAYER: Mutex<Option<HashMap<u32, (Proc, bool)>>> = Mutex::new(None);
    let mut found: HashMap<u32, (HWND, i64)> = HashMap::new();
    let _ = unsafe { EnumWindows(Some(each), LPARAM(&mut found as *mut _ as isize)) };
    let mut known = IS_PLAYER.lock().unwrap_or_else(|e| e.into_inner());
    let known = known.get_or_insert_with(HashMap::new);
    // A pid with no window left is forgotten and its handle closed. A dead process has no window,
    // so its pid leaves here before Windows can give it to another.
    known.retain(|pid, _| found.contains_key(pid));
    found
        .into_iter()
        .filter(|(pid, _)| match known.get(pid) {
            Some((_, player)) => *player,
            // A process that cannot be opened is not remembered: asked again next time.
            None => exe_is_player(*pid).is_some_and(|(h, player)| {
                known.insert(*pid, (h, player));
                player
            }),
        })
        .map(|(pid, (hwnd, _))| (pid, hwnd))
        .collect()
}

/// Whether the process is a Roblox player, with its handle kept open so the pid stays its own.
fn exe_is_player(pid: u32) -> Option<(Proc, bool)> {
    let h = Proc(unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) }.ok()?);
    let player = exe_path(h.0)?.file_name().is_some_and(|name| name.eq_ignore_ascii_case(PLAYER_EXE));
    Some((h, player))
}

/// The file a process runs.
fn exe_path(h: HANDLE) -> Option<PathBuf> {
    let mut buf = [0u16; 1024];
    let mut len = buf.len() as u32;
    unsafe { QueryFullProcessImageNameW(h, PROCESS_NAME_WIN32, windows::core::PWSTR(buf.as_mut_ptr()), &mut len) }.ok()?;
    Some(PathBuf::from(String::from_utf16_lossy(&buf[..len as usize])))
}

/// Repairs the record a tray player left behind, whoever ended it (single.rs): looked at on every
/// pass through the players on screen, since it is only there while one runs.
fn mend_records(shown: &HashMap<u32, HWND>) {
    let exes: HashSet<PathBuf> = shown
        .keys()
        .filter_map(|&pid| unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) }.ok().map(Proc))
        .filter_map(|h| exe_path(h.0))
        .collect();
    for exe in exes {
        crate::single::mend_noted(&exe);
    }
}

/// Every Roblox player process running, opened by Quackblox or not.
fn player_pids() -> Vec<u32> {
    player_procs().into_iter().map(|(pid, _)| pid).collect()
}

/// Roblox players with a window in this Windows session, opened by Quackblox or not: the ones
/// that close when the multi's lock is left free (multi.rs). The tray's windowless players and
/// the auto-click session's are not counted.
pub fn windowed_players() -> usize {
    let session = session_of(std::process::id());
    player_pids().into_iter().filter(|&p| session.is_some() && session_of(p) == session && window_of(p).is_some()).count()
}

/// The processes that hold a file open, from Windows' Restart Manager: the one Roblox player
/// writing a log, with no guess from start times (07/12/26: two players born near a tray log
/// left the guess with no answer until the game had reached it). None when the lookup fails.
fn holders(path: &std::path::Path) -> Option<Vec<u32>> {
    use windows::Win32::System::RestartManager::{CCH_RM_SESSION_KEY, RM_PROCESS_INFO, RmEndSession, RmGetList, RmRegisterResources, RmStartSession};
    use windows::core::{PCWSTR, PWSTR};
    let mut session = 0u32;
    let mut key = [0u16; CCH_RM_SESSION_KEY as usize + 1];
    if unsafe { RmStartSession(&mut session, None, PWSTR(key.as_mut_ptr())) }.0 != 0 {
        return None;
    }
    use std::os::windows::ffi::OsStrExt;
    let wide: Vec<u16> = path.as_os_str().encode_wide().chain(Some(0)).collect();
    let out = (|| {
        if unsafe { RmRegisterResources(session, Some(&[PCWSTR(wide.as_ptr())]), None, None) }.0 != 0 {
            return None;
        }
        let mut infos = vec![RM_PROCESS_INFO::default(); 8];
        let (mut needed, mut count, mut reasons) = (0u32, infos.len() as u32, 0u32);
        if unsafe { RmGetList(session, &mut needed, &mut count, Some(infos.as_mut_ptr()), &mut reasons) }.0 != 0 {
            return None;
        }
        Some(infos[..count as usize].iter().map(|i| i.Process.dwProcessId).collect())
    })();
    let _ = unsafe { RmEndSession(session) };
    out
}

/// Whether a player was started in the tray, from the log it holds open: Some(false) for a game
/// client still loading, None when no log of its is found yet.
fn started_in_tray(pid: u32, created: u64) -> Option<bool> {
    // An answer never changes for a process, and the sweep asks every 5 s while one loads.
    static KNOWN: Mutex<Option<HashMap<(u32, u64), bool>>> = Mutex::new(None);
    let key = (pid, created);
    if let Some(&tray) = KNOWN.lock().unwrap_or_else(|e| e.into_inner()).get_or_insert_with(HashMap::new).get(&key) {
        return Some(tray);
    }
    let created = unix(created);
    let mut near = vec![];
    let mut own = None;
    for (path, start) in crate::logs::recent(Duration::from_secs(120)) {
        if start + 1 < created {
            continue;
        }
        match holders(&path) {
            Some(h) if h.contains(&pid) => {
                own = Some(path);
                break;
            }
            Some(_) => {}
            None if start <= created + 10 => near.push(path),
            None => {}
        }
    }
    let Some(path) = own else {
        // Windows gave no answer: the logs that started right after the process, and only when
        // they all say the same (a tray player may be born beside a game client). Not remembered.
        let said: Vec<Option<bool>> = near.iter().map(|p| crate::logs::started_in_tray(p)).collect();
        return said.first().copied().flatten().filter(|t| said.iter().all(|s| *s == Some(*t)));
    };
    let tray = crate::logs::started_in_tray(&path)?;
    let mut known = KNOWN.lock().unwrap_or_else(|e| e.into_inner());
    let known = known.get_or_insert_with(HashMap::new);
    if known.len() >= 64 {
        known.clear();
    }
    known.insert(key, tray);
    Some(tray)
}

/// A windowless player whose parent is gone or is another player is a tray one past this age...
const ORPHAN_AGE: u64 = 30;
/// ...unless its log does not say it started in the tray: a game client the site opened has a
/// parent that is gone too, and on a slow PC its window takes longer than 30 s. Ended only past
/// this age, when it is stuck.
const LOADING_LIMIT: u64 = 180;

/// Whether such a player, this many seconds old, is ended.
fn orphan_due(age: u64, tray: Option<bool>) -> bool {
    age > if tray == Some(true) { ORPHAN_AGE } else { LOADING_LIMIT }
}

/// The Windows session a process runs in (a second session's player has no window here).
fn session_of(pid: u32) -> Option<u32> {
    let mut id = 0;
    unsafe { ProcessIdToSessionId(pid, &mut id) }.ok().map(|_| id)
}

/// Every Roblox player process running, with its parent's pid.
fn player_procs() -> Vec<(u32, u32)> {
    // The test rig (rig.rs) sees no Roblox at all, so nothing in it can reach one.
    if crate::rig::on() {
        return vec![];
    }
    let Ok(snap) = (unsafe { CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) }) else { return vec![] };
    let mut out = vec![];
    let mut e = PROCESSENTRY32W { dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32, ..Default::default() };
    let mut more = unsafe { Process32FirstW(snap, &mut e) }.is_ok();
    while more {
        let len = e.szExeFile.iter().position(|&c| c == 0).unwrap_or(e.szExeFile.len());
        if String::from_utf16_lossy(&e.szExeFile[..len]).eq_ignore_ascii_case(PLAYER_EXE) {
            out.push((e.th32ProcessID, e.th32ParentProcessID));
        }
        more = unsafe { Process32NextW(snap, &mut e) }.is_ok();
    }
    let _ = unsafe { CloseHandle(snap) };
    out
}

fn title_of(hwnd: HWND) -> String {
    let mut buf = [0u16; 256];
    let n = unsafe { GetWindowTextW(hwnd, &mut buf) };
    String::from_utf16_lossy(&buf[..n.max(0) as usize])
}

/// Puts the account's name in the window's title when it is not there yet. Sent with a time
/// limit: a Roblox window that stopped answering never holds the thread.
fn ensure_title(hwnd: HWND, name: &str) {
    let want = format!("{name} · Roblox");
    if title_of(hwnd) == want {
        return;
    }
    let wide: Vec<u16> = want.encode_utf16().chain(std::iter::once(0)).collect();
    unsafe { SendMessageTimeoutW(hwnd, WM_SETTEXT, WPARAM(0), LPARAM(wide.as_ptr() as isize), SMTO_ABORTIFHUNG, 300, None) };
}

/// Brings a window forward, restored if it was minimized. Windows lets a process do it only
/// right after input of its own: a click in Quackblox or one of its hotkeys.
fn focus(hwnd: HWND) {
    // Even right after a hotkey Windows refused the focus now and then (2 of 3 times with
    // Discord in front, 28/10/26). Joined for a moment to the input of the window in front,
    // this thread is let through. No key is sent to anyone.
    let front = unsafe { GetWindowThreadProcessId(GetForegroundWindow(), None) };
    let me = unsafe { GetCurrentThreadId() };
    let joined = front != 0 && front != me && unsafe { AttachThreadInput(me, front, true) }.as_bool();
    // Foreground first, then restored: the other way round (measured 28/10/26) a minimized
    // window comes back behind the one in front.
    let _ = unsafe { SetForegroundWindow(hwnd) };
    let _ = unsafe { BringWindowToTop(hwnd) };
    if joined {
        let _ = unsafe { AttachThreadInput(me, front, false) };
    }
    if unsafe { IsIconic(hwnd) }.as_bool() {
        let _ = unsafe { ShowWindowAsync(hwnd, SW_RESTORE) };
    }
}

fn hwnd(raw: isize) -> HWND {
    HWND(raw as *mut _)
}

impl Clients {
    fn save(&self, list: &[Client]) {
        let file = File {
            links: list
                .iter()
                .map(|c| Link { pid: c.pid, created: c.created, account: c.account.clone(), name: c.name.clone(), user: c.user, game: c.game.clone(), from: c.from.clone() })
                .collect(),
            eco: self.eco.lock().unwrap().iter().cloned().collect(),
            rejoin: self.rejoin.lock().unwrap().iter().cloned().collect(),
            mute: self.mute.lock().unwrap().iter().cloned().collect(),
            restart: self.restart.lock().unwrap().clone(),
            places: self.places.lock().unwrap().clone(),
        };
        let Ok(text) = serde_json::to_string_pretty(&file) else { return };
        let tmp = self.path.with_extension("json.tmp");
        // Only links: a lost write costs the CPU/RAM line of clients already open, never an account.
        if let Err(e) = std::fs::write(&tmp, text).and_then(|_| std::fs::rename(&tmp, &self.path)) {
            eprintln!("clients: clients.json not saved: {e}");
        }
    }

    fn snapshot(&self, others: usize) -> Snapshot {
        let list = self.list.lock().unwrap();
        Snapshot {
            clients: list
                .iter()
                .map(|c| ClientInfo {
                    pid: c.pid,
                    account: c.account.clone(),
                    cpu: c.cpu,
                    ram: c.ram,
                    window: c.hwnd.is_some(),
                    state: c.state,
                    reason: if c.state == State::Dropped { c.tail.as_ref().and_then(|t| t.reason) } else { None },
                })
                .collect(),
            eco: self.eco.lock().unwrap().iter().cloned().collect(),
            rejoin: self.rejoin.lock().unwrap().iter().cloned().collect(),
            mute: self.mute.lock().unwrap().iter().cloned().collect(),
            restart: self.restart.lock().unwrap().clone(),
            places: self.places.lock().unwrap().keys().cloned().collect(),
            others,
        }
    }

    /// Ties a client just launched to its account.
    pub fn add(&self, process: HANDLE, account: &str, name: &str, user: Option<u64>, game: &str) {
        let proc = Proc(process);
        let pid = unsafe { GetProcessId(process) };
        let Some((created, busy)) = times(process) else { return };
        let eco_on = self.eco.lock().unwrap().contains(account);
        if eco_on {
            set_eco(process, true);
        }
        if let Some(u) = user {
            let mut starts = self.starts.lock().unwrap();
            starts.push((u, unix(created)));
            let extra = starts.len().saturating_sub(64);
            starts.drain(..extra);
        }
        if !game.is_empty() {
            self.last_games.lock().unwrap().insert(account.to_string(), game.to_string());
        }
        let mut list = self.list.lock().unwrap();
        list.push(Client {
            pid,
            created,
            account: account.into(),
            name: name.into(),
            user,
            game: game.into(),
            proc,
            tail: None,
            looked: false,
            state: State::Starting,
            reason_seen: None,
            killed: false,
            from: user.and_then(crate::vigia::take_from),
            told: false,
            hwnd: None,
            had_window: false,
            eco_on,
            busy,
            at: Instant::now(),
            cpu: 0.0,
            ram: 0,
            placed: false,
            ram_high: None,
            ram_told: false,
            restarting: false,
        });
        self.save(&list);
    }

    /// Ends a client of Quackblox's (a dropped one, before it goes back in) and waits up to 3 s
    /// for it. Its end is marked as Quackblox's, and the tray player it may leave counts as one
    /// for the next launch to end.
    /// Blocks up to 3 s: call it off the async runtime.
    pub fn end(&self, pid: u32, why: &str) -> bool {
        // Ended and marked under the lock: the watcher never sees it end unmarked, and a
        // terminate that failed leaves it unmarked, so its later drop or crash is still told.
        // The wait goes on a handle of its own: the watcher closes the client's once it ends.
        // The log line is written after the lock goes: the watcher waits on it.
        let (own, name) = {
            let mut list = self.list.lock().unwrap();
            let Some(c) = list.iter_mut().find(|c| c.pid == pid) else { return false };
            let name = c.name.clone();
            if unsafe { TerminateProcess(c.proc.0, 0) }.is_err() {
                drop(list);
                let state = if running(pid) { "ainda rodando" } else { "já tinha saído sozinho" };
                crate::ends::note(&format!("pid {pid} ({name}): não consegui fechar, {state} ({why})"));
                return false;
            }
            c.killed = true;
            (unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_SYNCHRONIZE, false, pid) }.ok().map(Proc), name)
        };
        crate::ends::note(&format!("pid {pid} ({name}): {why}"));
        // A wait that ran out has no end time yet: the time now stands in for it.
        let ended = own.as_ref().filter(|p| unsafe { WaitForSingleObject(p.0, 3000) } == WAIT_OBJECT_0).and_then(|p| exit_time(p.0));
        self.gone.lock().unwrap().push((pid, ended.unwrap_or_else(now_filetime)));
        true
    }

    pub fn pids(&self) -> Vec<u32> {
        self.list.lock().unwrap().iter().map(|c| c.pid).collect()
    }

    pub fn rejoin_on(&self, account: &str) -> bool {
        self.rejoin.lock().unwrap().contains(account)
    }

    /// Ends the Roblox players left in the tray: the process a client leaves behind when its
    /// window closes. Measured 28/10/26: with one running, the client a link opens ends at start
    /// with 0xC0000409 and hands the game to it (a fresh tray process opens it as a window of no
    /// account) or loses it (one 20 min old did, 5 launches in a row, the site's way too). Only a
    /// player with no window and of no account counts: one started by a client seen ending,
    /// before it ended, or one over 30 s old whose parent is gone or is another player and whose
    /// log says it started in the tray (orphan_due). A client the site just opened has no window
    /// yet either, and its parent may be gone: its log tells it apart. A player in another Windows session (the auto-click one) shows no window here
    /// and is left alone. Waits until each one has ended, up to 3 s: the new client must not
    /// find it. Says how many it ended.
    pub fn end_tray_players(&self, when: &str) -> usize {
        let ours: HashSet<u32> = self.list.lock().unwrap().iter().map(|c| c.pid).collect();
        let gone = self.gone.lock().unwrap().clone();
        let now = now_filetime();
        let session = session_of(std::process::id());
        let procs = player_procs();
        let players: HashSet<u32> = procs.iter().map(|&(pid, _)| pid).collect();
        let mut ended = 0;
        for (pid, parent) in procs {
            if ours.contains(&pid) || window_of(pid).is_some() || session.is_none() || session_of(pid) != session {
                continue;
            }
            let access = PROCESS_TERMINATE | PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_SYNCHRONIZE;
            let Ok(h) = (unsafe { OpenProcess(access, false, pid) }) else { continue };
            let proc = Proc(h);
            let Some((created, _)) = times(proc.0) else { continue };
            // A client still closing has its tray player already (seen 28/10/26: born 5 s before
            // its client ended, and the next launch went into it as a window of no account). A
            // client of Quackblox's starts no other player, so a windowless child of one is it.
            let left_by_client = gone.iter().any(|&(p, at)| p == parent && created <= at) || ours.contains(&parent);
            // Measured 05/11/26: Roblox opens a standby player in the tray next to the client a
            // link starts (both from the same launcher, gone a moment later) and another when a
            // client closes. One of them is left idle beside the game played in the other.
            let age = now.saturating_sub(created) / 10_000_000;
            let alone = !left_by_client && age > ORPHAN_AGE && (!running(parent) || players.contains(&parent));
            // Its log is looked for only here: the lookup costs more than the checks above.
            let tray = if alone { started_in_tray(pid, created) } else { None };
            let orphan = alone && orphan_due(age, tray);
            let exe = exe_path(proc.0);
            if (left_by_client || orphan) && unsafe { TerminateProcess(proc.0, 0) }.is_ok() {
                let gone = unsafe { WaitForSingleObject(proc.0, 3000) } == WAIT_OBJECT_0;
                if let Some(exe) = exe {
                    crate::single::mend_noted(&exe);
                }
                ended += 1;
                let late = if gone { "" } else { ", ainda não tinha saído depois de 3 s" };
                let rule = if left_by_client { "deixado por um cliente que fechou" } else { "órfão" };
                let log_says = match tray {
                    _ if left_by_client => "",
                    Some(true) => ", log: nasceu na bandeja",
                    Some(false) => ", log: cliente de jogo que nunca mostrou janela",
                    None => ", log não achado",
                };
                let parent_is = if players.contains(&parent) {
                    "outro Roblox"
                } else if running(parent) {
                    "vivo"
                } else {
                    "fechado"
                };
                crate::ends::note(&format!(
                    "pid {pid}: Roblox sem janela na bandeja, {rule} ({when}); aberto há {age} s, pai {parent} {parent_is}, {} Roblox rodando{log_says}{late}",
                    players.len()
                ));
            }
        }
        ended
    }

    /// When the account's newest client started, as Unix seconds, and the user it joined as.
    pub fn newest_of(&self, account: &str) -> Option<(u64, Option<u64>)> {
        self.list.lock().unwrap().iter().filter(|c| c.account == account).max_by_key(|c| c.created).map(|c| (unix(c.created), c.user))
    }

    /// Whether a client of the account has its window on screen.
    pub fn shown(&self, account: &str) -> bool {
        self.list.lock().unwrap().iter().any(|c| c.account == account && c.hwnd.is_some())
    }

    /// The main window of each client of the account, in launch order.
    fn windows_of(&self, account: &str) -> Vec<HWND> {
        self.list.lock().unwrap().iter().filter(|c| c.account == account).filter_map(|c| c.hwnd.map(hwnd)).collect()
    }

    /// The account's first client window, for a picture of it (capture.rs).
    pub fn window(&self, account: &str) -> Option<isize> {
        self.windows_of(account).first().map(|w| w.0 as isize)
    }

    /// Each open client, for the phone page and the camera wall (phase 5).
    pub fn live(&self) -> Vec<Live> {
        self.list
            .lock()
            .unwrap()
            .iter()
            .map(|c| Live {
                account: c.account.clone(),
                state: c.state,
                cpu: c.cpu,
                ram: c.ram,
                window: c.hwnd,
                game: c.game.clone(),
                reason: if c.state == State::Dropped { c.tail.as_ref().and_then(|t| t.reason) } else { None },
            })
            .collect()
    }

    /// The game the account's newest client was opened in, open or ended since this start.
    pub fn last_game(&self, account: &str) -> Option<String> {
        let list = self.list.lock().unwrap();
        if let Some(c) = list.iter().filter(|c| c.account == account && !c.game.is_empty()).max_by_key(|c| c.created) {
            return Some(c.game.clone());
        }
        drop(list);
        self.last_games.lock().unwrap().get(account).cloned()
    }

    pub fn eco_on(&self, account: &str) -> bool {
        self.eco.lock().unwrap().contains(account)
    }

    pub fn mute_on(&self, account: &str) -> bool {
        self.mute.lock().unwrap().contains(account)
    }

    /// The accounts with a client open, each once.
    pub fn accounts_open(&self) -> Vec<String> {
        let mut keys: Vec<String> = self.list.lock().unwrap().iter().map(|c| c.account.clone()).collect();
        keys.sort();
        keys.dedup();
        keys
    }

    /// A new name for the account's open clients (its nickname changed): their titles follow at
    /// the next look.
    pub fn rename(&self, account: &str, name: &str) {
        let mut list = self.list.lock().unwrap();
        let mut changed = false;
        for c in list.iter_mut().filter(|c| c.account == account && c.name != name) {
            c.name = name.to_string();
            changed = true;
        }
        if changed {
            self.save(&list);
        }
    }

    /// Turns the mute of an account on or off; its clients follow at the next look.
    pub fn set_mute(&self, account: &str, on: bool) {
        {
            let mut mute = self.mute.lock().unwrap();
            if on { mute.insert(account.to_string()) } else { mute.remove(account) };
        }
        self.mute_used.store(true, std::sync::atomic::Ordering::Relaxed);
        self.save(&self.list.lock().unwrap());
    }

    /// Ends the clients of each account given. Says how many clients it ended and how many are
    /// still running. Blocks up to 3 s a client: call it off the async runtime.
    pub fn end_accounts(&self, accounts: &[String], why: &str) -> (usize, usize) {
        let before = self.list.lock().unwrap().iter().filter(|c| accounts.contains(&c.account)).count();
        let left: usize = accounts.iter().map(|a| self.end_account(a, why)).sum();
        (before.saturating_sub(left), left)
    }

    /// The per-account switches of phase 6, for carrying them to another PC (transfer.rs).
    pub fn prefs(&self) -> Prefs {
        Prefs {
            eco: self.eco.lock().unwrap().iter().cloned().collect(),
            rejoin: self.rejoin.lock().unwrap().iter().cloned().collect(),
            mute: self.mute.lock().unwrap().iter().cloned().collect(),
            restart: self.restart.lock().unwrap().clone(),
            places: self.places.lock().unwrap().clone(),
        }
    }

    /// Takes the switches of the accounts in `prefs` (another PC's), leaving the others as they are.
    pub fn merge_prefs(&self, prefs: Prefs) {
        self.eco.lock().unwrap().extend(prefs.eco);
        self.rejoin.lock().unwrap().extend(prefs.rejoin);
        if !prefs.mute.is_empty() {
            self.mute.lock().unwrap().extend(prefs.mute);
            self.mute_used.store(true, std::sync::atomic::Ordering::Relaxed);
        }
        self.restart.lock().unwrap().extend(prefs.restart);
        self.places.lock().unwrap().extend(prefs.places);
        self.save(&self.list.lock().unwrap());
    }
}

/// The per-account switches, as another PC gets them.
#[derive(Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Prefs {
    pub eco: Vec<String>,
    pub rejoin: Vec<String>,
    pub mute: Vec<String>,
    pub restart: HashMap<String, u32>,
    pub places: HashMap<String, Spot>,
}

impl Clients {

    /// Ends every client of the account, each marked as ended by Quackblox (no drop told, no
    /// rejoin: one still waiting to start is called off). Says how many are still running after.
    /// Blocks up to 3 s a client: call it off the async runtime.
    pub fn end_account(&self, account: &str, why: &str) -> usize {
        crate::vigia::cancel(account);
        let pids: Vec<u32> = self.list.lock().unwrap().iter().filter(|c| c.account == account).map(|c| c.pid).collect();
        for &pid in &pids {
            self.end(pid, why);
        }
        pids.into_iter().filter(|&p| running(p) && self.pids().contains(&p)).count()
    }
}

/// What the phone page and the camera wall see of an open client. Nothing of the login.
pub struct Live {
    pub account: String,
    pub state: State,
    pub cpu: f32,
    pub ram: u64,
    pub window: Option<isize>,
    /// What `play` was given.
    pub game: String,
    pub reason: Option<u32>,
}

/// Reads clients.json, keeps the links whose process still runs with the same creation time, and
/// starts the thread that looks at them.
pub fn start(app: &AppHandle) {
    let dir = app.path().app_data_dir().unwrap_or_else(|_| PathBuf::from("."));
    let path = dir.join("clients.json");
    let file: File = std::fs::read_to_string(&path).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default();
    // Terminate too: a dropped client found after a restart is ended before it goes back in.
    let access = PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_SET_INFORMATION | PROCESS_SYNCHRONIZE | PROCESS_VM_READ | PROCESS_TERMINATE;
    let eco: HashSet<String> = file.eco.into_iter().collect();
    let rejoin: HashSet<String> = file.rejoin.into_iter().collect();
    let mute: HashSet<String> = file.mute.into_iter().collect();
    let mute_used = !mute.is_empty();
    let list: Vec<Client> = file
        .links
        .into_iter()
        .filter_map(|l| {
            let h = unsafe { OpenProcess(access, false, l.pid) }.ok()?;
            let proc = Proc(h);
            let (created, busy) = times(h)?;
            if created != l.created || exit_code(h).is_some() {
                return None;
            }
            let eco_on = eco.contains(&l.account);
            // Links saved before the user was kept: a saved account's key is its user id.
            let user = l.user.or(l.account.parse().ok());
            Some(Client {
                pid: l.pid,
                created,
                account: l.account,
                name: l.name,
                user,
                game: l.game,
                proc,
                tail: None,
                looked: false,
                state: State::Starting,
                reason_seen: None,
                killed: false,
                from: l.from,
                told: false,
                hwnd: None,
                had_window: false,
                eco_on,
                busy,
                at: Instant::now(),
                cpu: 0.0,
                ram: 0,
                // Already where he left it: a restart of Quackblox does not move it back.
                placed: true,
                ram_high: None,
                ram_told: false,
                restarting: false,
            })
        })
        .collect();
    let starts = list.iter().filter_map(|c| Some((c.user?, unix(c.created)))).collect();
    let clients = Clients {
        path,
        list: Mutex::new(list),
        eco: Mutex::new(eco),
        rejoin: Mutex::new(rejoin),
        mute: Mutex::new(mute),
        restart: Mutex::new(file.restart),
        places: Mutex::new(file.places),
        mute_used: std::sync::atomic::AtomicBool::new(mute_used),
        gone: Mutex::new(vec![]),
        starts: Mutex::new(starts),
        last_games: Mutex::new(std::collections::HashMap::new()),
        sweeping: std::sync::atomic::AtomicBool::new(false),
        strays: Mutex::new(HashMap::new()),
        trays: Mutex::new(HashMap::new()),
    };
    clients.save(&clients.list.lock().unwrap());
    app.manage(clients);
    // The test rig (rig.rs) keeps the list for the commands but never looks at a Roblox.
    if crate::rig::on() {
        return;
    }

    let app = app.clone();
    std::thread::spawn(move || {
        let cores = std::thread::available_parallelism().map(|n| n.get()).unwrap_or(1) as f64;
        crate::audio::init_thread();
        let mut muted_at = Instant::now() - MUTE_EVERY;
        let mut swept_at = Instant::now();
        loop {
            std::thread::sleep(Duration::from_secs(1));
            let clients = app.state::<Clients>();
            let settings = crate::settings::current();
            let ram_limit = settings.ram_limit_mb as u64 * 1024 * 1024;
            let restart = clients.restart.lock().unwrap().clone();
            let places = clients.places.lock().unwrap().clone();
            let mute = clients.mute.lock().unwrap().clone();
            let mute_used = clients.mute_used.load(std::sync::atomic::Ordering::Relaxed);
            let mut sound = vec![];
            let mut to_place = vec![];
            let mut to_restart: Vec<(String, String, String, &'static str)> = vec![];
            let mut ram_high = vec![];
            let mut exited = vec![];
            let mut eco_gone = vec![];
            let mut ended_at = vec![];
            let mut fell = vec![];
            let mut joined = vec![];
            let mut in_game = vec![];
            // Lines for ends.log, written once the list's lock is gone.
            let mut notes: Vec<String> = vec![];
            // A later client of the same user, open or ended: its log is not this one's.
            let starts = clients.starts.lock().unwrap().clone();
            let next_start = |user: Option<u64>, started: u64| user.and_then(|u| starts.iter().filter(|&&(su, at)| su == u && at > started).map(|&(_, at)| at).min());
            let now = unix(now_filetime());
            {
                let mut list = clients.list.lock().unwrap();
                let before = list.len();
                list.retain_mut(|c| {
                    let h = c.proc.0;
                    if let Some(code) = exit_code(h) {
                        if c.eco_on {
                            eco_gone.push(c.pid);
                        }
                        // The real end, not this look's: a pid reused in between must not count.
                        let ended = exit_time(h).unwrap_or_else(now_filetime);
                        ended_at.push((c.pid, ended));
                        exited.push(Exited {
                            pid: c.pid,
                            account: c.account.clone(),
                            code,
                            had_window: c.had_window,
                            reason: None,
                            kind: "",
                            created: c.created,
                            ended,
                            user: c.user,
                            join_failed: c.state == State::JoinFailed,
                            killed: c.killed,
                            told: c.told,
                            name: c.name.clone(),
                            game: c.game.clone(),
                            from: c.from.clone(),
                        });
                        return false;
                    }
                    let started = unix(c.created);
                    if c.tail.is_none() && (!c.looked || now.saturating_sub(started) < LOG_LIMIT) {
                        c.looked = true;
                        c.tail = crate::logs::of(c.user, started, next_start(c.user, started)).map(crate::logs::Tail::new);
                    }
                    let was = c.state;
                    if let Some(tail) = c.tail.as_mut() {
                        tail.read();
                        // 285 is him leaving: the client ends in a moment and is no drop.
                        match (tail.joined, tail.reason.filter(|&r| r != 285)) {
                            (Some(_), None) => {
                                c.reason_seen = None;
                                c.state = State::InGame;
                            }
                            (_, Some(_)) => {
                                let grace = if tail.lost { DROP_GRACE } else { UNSURE_GRACE };
                                if c.reason_seen.get_or_insert_with(Instant::now).elapsed() >= grace {
                                    c.state = State::Dropped;
                                }
                            }
                            (None, None) => {
                                // Only a log that exists and shows no game: a client restored with
                                // no log found is not taken for a failed join.
                                if c.state == State::Starting && now.saturating_sub(started) > JOIN_LIMIT {
                                    c.state = State::JoinFailed;
                                }
                            }
                        }
                        if c.state == State::InGame {
                            if let (Some(u), Some(place)) = (c.user, tail.joined) {
                                in_game.push((u, place));
                            }
                        }
                        // The same account joined somewhere else: this client only shows an error
                        // dialog from now on, so it is closed (he asked, 05/11/26). Marked as
                        // Quackblox's end: no drop is told and no rejoin starts.
                        if tail.taken_elsewhere() && !c.killed && unsafe { TerminateProcess(h, 0) }.is_ok() {
                            c.killed = true;
                            notes.push(format!("pid {} ({}): a conta entrou em outro lugar", c.pid, c.name));
                        }
                    }
                    if c.state == State::InGame && was != State::InGame {
                        joined.push((c.account.clone(), c.user));
                    }
                    if matches!(c.state, State::Dropped | State::JoinFailed) && !c.told && !c.killed {
                        c.told = true;
                        fell.push(crate::vigia::Fall {
                            pid: Some(c.pid),
                            account: c.account.clone(),
                            user: c.user,
                            name: c.name.clone(),
                            game: c.game.clone(),
                            reason: c.tail.as_ref().and_then(|t| t.reason),
                            kind: if c.state == State::Dropped { "dropped" } else { "joinFailed" },
                            from: c.from.clone(),
                        });
                    }
                    if !c.hwnd.is_some_and(|w| unsafe { IsWindow(Some(hwnd(w))) }.as_bool()) {
                        c.hwnd = window_of(c.pid).map(|w| w.0 as isize);
                    }
                    if let Some(w) = c.hwnd {
                        c.had_window = true;
                        ensure_title(hwnd(w), &c.name);
                        if !c.placed {
                            c.placed = true;
                            if let Some(spot) = places.get(&c.account) {
                                to_place.push((w, *spot));
                            }
                        }
                    }
                    if mute_used {
                        sound.push((c.pid, mute.contains(&c.account)));
                    }
                    // Every N hours in a game, counted from its start: never while it joins or sits
                    // on a drop's dialog (the watch has that one).
                    if let Some(&hours) = restart.get(&c.account) {
                        let age = now.saturating_sub(started);
                        if hours > 0 && c.state == State::InGame && !c.restarting && !c.game.is_empty() && age >= hours as u64 * hour_secs() {
                            c.restarting = true;
                            to_restart.push((c.account.clone(), c.name.clone(), c.game.clone(), "hours"));
                        }
                    }
                    // Kept applied: another tool (or the game's own launcher) may put the priority back.
                    if c.eco_on && unsafe { GetPriorityClass(h) } != IDLE_PRIORITY_CLASS.0 {
                        set_eco(h, true);
                    }
                    if let Some((_, busy)) = times(h) {
                        let wall = c.at.elapsed().as_nanos() as f64 / 100.0;
                        if wall > 0.0 {
                            c.cpu = ((busy.saturating_sub(c.busy)) as f64 / wall / cores * 100.0).clamp(0.0, 100.0) as f32;
                        }
                        c.busy = busy;
                        c.at = Instant::now();
                    }
                    c.ram = ram(h);
                    if ram_limit > 0 && c.ram > ram_limit {
                        if c.ram_high.get_or_insert_with(Instant::now).elapsed() >= RAM_HOLD && !c.ram_told {
                            c.ram_told = true;
                            ram_high.push((c.account.clone(), c.name.clone(), c.ram));
                            if settings.ram_reopen && !c.restarting && !c.game.is_empty() {
                                c.restarting = true;
                                to_restart.push((c.account.clone(), c.name.clone(), c.game.clone(), "ram"));
                            }
                        }
                    } else if ram_limit == 0 || c.ram < ram_limit / 10 * 9 {
                        // Told again only after it came well down: a client that hovers at the limit
                        // is told once.
                        c.ram_high = None;
                        c.ram_told = false;
                    }
                    true
                });
                if list.len() != before {
                    clients.save(&list);
                }
                let mut gone = clients.gone.lock().unwrap();
                gone.extend(ended_at);
                let extra = gone.len().saturating_sub(64);
                gone.drain(..extra);
            }
            // A client closing leaves a player process in the tray, born with its parent's idle
            // priority (seen 28/10/26): it goes back to normal, so nothing of Roblox stays slow
            // with no Eco shown on any card.
            if !eco_gone.is_empty() {
                for (pid, _) in player_procs().into_iter().filter(|(_, parent)| eco_gone.contains(parent)) {
                    if let Ok(h) = unsafe { OpenProcess(PROCESS_SET_INFORMATION, false, pid) } {
                        let child = Proc(h);
                        set_eco(child.0, false);
                    }
                }
            }
            // The tray player a closed client leaves is ended now, not only at the next Play: he
            // saw the other clients lose mouse and keyboard now and then after closing one by X
            // (30/10/26, not reproduced here), and that player is what the close leaves running.
            // Off this thread, which it would hold up to 3 s; looked for again a moment later in
            // case it starts after its client ended.
            if !exited.is_empty() {
                let app = app.clone();
                std::thread::spawn(move || {
                    let clients = app.state::<Clients>();
                    let mut ended = clients.end_tray_players("depois de um cliente fechar");
                    std::thread::sleep(Duration::from_secs(5));
                    ended += clients.end_tray_players("depois de um cliente fechar");
                    eprintln!("clients: tray players ended after a client closed: {ended}");
                });
            }
            // A player idle in the tray beside a game on screen is ended too: a tool reading the
            // newest Roblox log (his Quack Presence, 05/11/26) reads the idle one's half the time
            // and loses the game, and the next link may go into it. Only while some Roblox window
            // shows, so with no game open Roblox keeps its tray.
            // One look at the windows for the sweep, the strays and the count of others; the
            // process list only for the sweep, and only with a game on screen.
            let shown = shown_players();
            if swept_at.elapsed() >= TRAY_SWEEP && !shown.is_empty() {
                swept_at = Instant::now();
                let players = player_pids().len();
                if shown.len() < players && !clients.sweeping.swap(true, std::sync::atomic::Ordering::Relaxed) {
                    let app = app.clone();
                    std::thread::spawn(move || {
                        let clients = app.state::<Clients>();
                        let ended = clients.end_tray_players("ao lado de um jogo aberto");
                        clients.sweeping.store(false, std::sync::atomic::Ordering::Relaxed);
                        if ended > 0 {
                            eprintln!("clients: tray players ended beside an open game: {ended}");
                        }
                    });
                }
            }
            // Every pass (1 s): a link can hand a fresh tray client a game 3.3 s after it starts
            // (02/12/26), which a 5 s look missed.
            if crate::multi::active() {
                end_waiting_trays(&app, &clients);
                mend_records(&shown);
            }
            if !sound.is_empty() && muted_at.elapsed() >= MUTE_EVERY {
                muted_at = Instant::now();
                crate::audio::apply(&sound);
            }
            for (w, spot) in to_place {
                // Off this thread: it waits for Roblox to settle the window.
                std::thread::spawn(move || place(hwnd(w), spot));
            }
            for (account, name, bytes) in ram_high {
                crate::vigia::ram_high(&app, &account, &name, bytes / (1024 * 1024), settings.ram_limit_mb, settings.ram_reopen);
            }
            // Each account once, even with two clients due.
            to_restart.sort_by(|a, b| a.0.cmp(&b.0));
            to_restart.dedup_by(|a, b| a.0 == b.0);
            for (account, name, game, why) in to_restart {
                let app = app.clone();
                tauri::async_runtime::spawn(async move { crate::launch::restart(&app, account, name, game, why).await });
            }
            for n in notes {
                crate::ends::note(&n);
            }
            crate::stats::add(&app, &in_game);
            for (account, user) in joined {
                crate::vigia::joined(&app, &account, user);
            }
            for f in fell {
                crate::vigia::fell(&app, f);
            }
            // The log is read off this thread: a long session's log is megabytes.
            for mut e in exited {
                let next = next_start(e.user, unix(e.created));
                let app = app.clone();
                std::thread::spawn(move || {
                    e.reason = crate::logs::of(e.user, unix(e.created), next).and_then(|p| crate::logs::reason_in(&p));
                    e.kind = kind_of(&e);
                    // Ends Quackblox made have their own line. This one is for a Roblox that
                    // vanished (taskkill /F leaves the exit code 1): who was told it "closed by itself", and what Windows said.
                    if !e.killed {
                        crate::ends::note(&exit_line(&e, crate::multi::active(), e.code == 1 && crate::multi::closed_at(e.ended)));
                    }
                    // A drop told while the client ran is not told again when its dialog is closed.
                    if !e.told && matches!(e.kind, "dropped" | "crashed") {
                        let fall = crate::vigia::Fall { pid: None, account: e.account.clone(), user: e.user, name: e.name.clone(), game: e.game.clone(), reason: e.reason, kind: e.kind, from: e.from.clone() };
                        crate::vigia::fell(&app, fall);
                    }
                    let _ = app.emit("client-exited", e);
                });
            }
            close_strays_taken(&clients, &shown);
            let _ = app.emit("clients", clients.snapshot(others_in(&clients, &shown)));
        }
    });
}

/// Closes a Roblox client Quackblox did not open (the site's Play, the way he opens most) once
/// its log says its account joined somewhere else, as Quackblox's own clients are. The log has
/// no pid: its client is the one player on screen that started up to 10 s before the log did
/// (logs::of), and with two such players nothing is closed. Only what a log says after it was
/// first read counts: an old drop in a log is not acted on, and neither is a dead client's that
/// started beside a live one (the site starts a client and a tray player together).
fn close_strays_taken(clients: &Clients, players: &HashMap<u32, HWND>) {
    let ours: HashSet<u32> = clients.list.lock().unwrap().iter().map(|c| c.pid).collect();
    let shown: Vec<u32> = players.keys().copied().filter(|p| !ours.contains(p)).collect();
    let mut strays = clients.strays.lock().unwrap();
    if shown.is_empty() {
        strays.clear();
        return;
    }
    let logs = crate::logs::recent(Duration::from_secs(120));
    strays.retain(|path, _| logs.iter().any(|(p, _)| p == path));
    for (path, start) in logs {
        let first = !strays.contains_key(&path);
        let s = strays.entry(path.clone()).or_insert_with(|| Stray { tail: crate::logs::Tail::new(path), start, done: false });
        s.tail.read();
        if first || s.done {
            s.done = s.tail.taken_elsewhere();
            continue;
        }
        if !s.tail.taken_elsewhere() {
            continue;
        }
        s.done = true;
        let started = |pid: u32| {
            let h = unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) }.ok().map(Proc)?;
            times(h.0).map(|(created, _)| unix(created))
        };
        let near: Vec<u32> = player_pids().into_iter().filter(|&p| started(p).is_some_and(|c| c + 10 >= s.start && c <= s.start + 1)).collect();
        match near.as_slice() {
            [pid] if shown.contains(pid) => {
                let ended = unsafe { OpenProcess(PROCESS_TERMINATE, false, *pid) }.ok().map(Proc).is_some_and(|h| unsafe { TerminateProcess(h.0, 0) }.is_ok());
                crate::ends::note(&format!("pid {pid} (aberto fora do Quackblox): a conta entrou em outro lugar, fechou: {ended}"));
            }
            _ => eprintln!("clients: a Roblox log says its account joined elsewhere, but its client is not certain ({near:?})"),
        }
    }
}

/// How long a tray client's log is let run before it is ended: its first lines are written by then.
/// While Quackblox holds the multi's lock, a Roblox client started in the tray waits for that lock
/// and closes after 120 s with Windows' "Roblox has timed out. Try restarting." (28/11/26,
/// logs.rs TrayLog), the game a link handed it included. Looked at every second:
/// - with no game yet, it is ended: the next link then opens a client of its own (measured
///   28/11/26). A link hands it the game at the earliest 2.7 s after the click (02/12/26: tray
///   born 0.55 s before the click, game 3.27 s after its start), so a 1 s look gets there first.
/// - with a game already (the race lost), it dies at 120 s anyway. When it joined a public server
///   as an account Quackblox can open, it is ended right after the join and that account opens
///   the same server again: seconds lost instead of the game at two minutes. Otherwise (a private
///   server, an account it lacks) it is ended at once with a notice to click again (his call,
///   07/12/26: one played two minutes and dropped). Giving it the lock instead was ruled out: a client that
///   takes the lock lets the next link close it (no multi), and the lock it leaves behind closes
///   the clients one by one (Memória, 05/11/26).
/// Its log has no pid: its process is the one player not opened by Quackblox that started up to
/// 10 s before the log did, and with two such players nothing is ended. Only the logs directory
/// is read every pass; the process list only for a tray log Quackblox has to act on.
fn end_waiting_trays(app: &AppHandle, clients: &Clients) {
    let mut trays = clients.trays.lock().unwrap();
    let logs = crate::logs::recent(Duration::from_secs(10));
    trays.retain(|path, _| logs.iter().any(|(p, _)| p == path));
    let mut due = vec![];
    for (path, start) in logs {
        let t = trays.entry(path.clone()).or_insert_with(|| crate::logs::TrayLog::new(path, start));
        if t.tray == Some(false) || t.done {
            continue;
        }
        t.read();
        if t.tray == Some(true) && (!t.handed || t.joined_as.is_some()) {
            due.push(t.path.clone());
        }
    }
    if due.is_empty() {
        return;
    }
    let ours: HashSet<u32> = clients.list.lock().unwrap().iter().map(|c| c.pid).collect();
    let session = session_of(std::process::id());
    let created = |pid: u32| {
        let h = unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) }.ok().map(Proc)?;
        times(h.0).map(|(c, _)| unix(c))
    };
    let others: Vec<(u32, u64)> = player_pids()
        .into_iter()
        .filter(|&p| !ours.contains(&p) && session.is_some() && session_of(p) == session)
        .filter_map(|p| Some((p, created(p)?)))
        .collect();
    let now = unix(now_filetime());
    for path in due {
        let Some(t) = trays.get_mut(&path) else { continue };
        let age = now.saturating_sub(t.start);
        // The player holding the log open, when Windows says; the start-time guess otherwise.
        let held: Option<Vec<(u32, u64)>> = holders(&t.path).map(|h| others.iter().filter(|(p, _)| h.contains(p)).copied().collect());
        let near: Vec<(u32, u64)> = match held {
            Some(h) if !h.is_empty() => h,
            _ => others.iter().filter(|&&(_, c)| c + 10 >= t.start && c <= t.start + 1).copied().collect(),
        };
        let [(pid, _)] = near.as_slice() else {
            let found: Vec<String> = near.iter().map(|&(p, c)| format!("pid {p} nascido {}s", c as i64 - t.start as i64)).collect();
            t.skip(format!("aos {age} s, {} candidatos [{}]", near.len(), found.join(", ")));
            continue;
        };
        let pid = *pid;
        // Read once more right before: a link may have handed it a game a moment ago.
        t.read();
        if !t.handed {
            if window_of(pid).is_some() {
                t.skip(format!("aos {age} s, pid {pid} já tinha janela sem a entrega no log"));
                continue;
            }
            let ended = terminate(pid);
            t.done = true;
            crate::ends::note(&format!("pid {pid}: Roblox da bandeja esperando a trava do multi (fecharia sozinho em 120 s com o aviso do Windows); aberto há {age} s, fechou: {ended}{}", t.skipped()));
            continue;
        }
        let (Some((job, place)), Some((user, private))) = (t.joined.clone(), t.joined_as) else { continue };
        t.done = true;
        let account = crate::accounts::saved_key(app, user).or_else(|| crate::accounts::app_user_cached().filter(|u| u.id == user).map(|_| "app".to_string()));
        let Some(account) = account.filter(|_| !private) else {
            // It cannot be opened again here, and at 120 s it closes with the game anyway: ended
            // now, with a notice, so his next click opens a client that stays (his call, 07/12/26).
            let why = if private { "servidor privado" } else { "conta que o Quackblox não tem" };
            let ended = terminate(pid);
            crate::ends::note(&format!("pid {pid}: Roblox da bandeja recebeu um jogo antes de ser fechado; não dá pra reabrir ({why}), fechado agora em vez de aos 120 s: {ended}; aberto há {age} s{}", t.skipped()));
            if ended {
                let text = if private {
                    tr!("Fechei um Roblox que ia cair em 2 minutos (\"Roblox has timed out\"). Era um servidor privado, que eu não sei reabrir: clica de novo no link.", "Closed a Roblox that would drop in 2 minutes (\"Roblox has timed out\"). It was a private server, which I can't reopen: click the link again.")
                } else {
                    tr!("Fechei um Roblox que ia cair em 2 minutos (\"Roblox has timed out\"). A conta não está salva no Quackblox, então não sei reabrir: clica de novo pra entrar.", "Closed a Roblox that would drop in 2 minutes (\"Roblox has timed out\"). The account isn't saved in Quackblox, so I can't reopen it: click again to join.")
                };
                crate::phone::notice(text.clone());
                crate::vigia::alert(app, &text);
            }
            continue;
        };
        if !terminate(pid) {
            crate::ends::note(&format!("pid {pid}: Roblox da bandeja recebeu um jogo antes de ser fechado; não consegui fechar, ele deve fechar sozinho aos 120 s{}", t.skipped()));
            continue;
        }
        crate::ends::note(&format!("pid {pid}: Roblox da bandeja recebeu um jogo antes de ser fechado (fecharia sozinho em 120 s com o jogo); fechado e reaberto no mesmo servidor {job}; aberto há {age} s{}", t.skipped()));
        let game = same_server(place, &job);
        let app = app.clone();
        tauri::async_runtime::spawn(async move {
            if let Err(e) = crate::accounts::play(app.clone(), account, game).await {
                let text = tr!("O Roblox da bandeja ia fechar com o jogo; não consegui reabrir: {e}", "The tray Roblox was about to close with the game; couldn't reopen it: {e}");
                crate::phone::notice(text.clone());
                crate::vigia::alert(&app, &text);
            }
        });
    }
}

/// The game input that opens this server of this place again.
fn same_server(place: u64, job: &str) -> String {
    format!("https://www.roblox.com/games/start?placeId={place}&gameInstanceId={job}")
}

/// Ends a process and waits up to 3 s for it to be gone: the next client must not find it, nor
/// the record it leaves (single.rs).
fn terminate(pid: u32) -> bool {
    let Ok(h) = (unsafe { OpenProcess(PROCESS_TERMINATE | PROCESS_SYNCHRONIZE | PROCESS_QUERY_LIMITED_INFORMATION, false, pid) }).map(Proc) else { return false };
    let exe = exe_path(h.0);
    if unsafe { TerminateProcess(h.0, 0) }.is_err() {
        return false;
    }
    let _ = unsafe { WaitForSingleObject(h.0, 3000) };
    if let Some(exe) = exe {
        crate::single::mend_noted(&exe);
    }
    true
}

/// Roblox player windows open that Quackblox did not open.
fn others(clients: &Clients) -> usize {
    others_in(clients, &shown_players())
}

/// The same, out of the players already found on screen.
fn others_in(clients: &Clients, players: &HashMap<u32, HWND>) -> usize {
    let ours: HashSet<u32> = clients.list.lock().unwrap().iter().map(|c| c.pid).collect();
    players.keys().filter(|p| !ours.contains(p)).count()
}

/// Every Roblox player window: Quackblox's own in the order of the account cards, then the rest.
fn all_windows(app: &AppHandle) -> Vec<HWND> {
    let clients = app.state::<Clients>();
    let mut out: Vec<HWND> = crate::accounts::order(app).iter().flat_map(|a| clients.windows_of(a)).collect();
    let ours: HashSet<isize> = out.iter().map(|w| w.0 as isize).collect();
    let mut rest: Vec<u32> = player_pids();
    rest.sort();
    out.extend(rest.into_iter().filter_map(window_of).filter(|w| !ours.contains(&(w.0 as isize))));
    out
}

/// The main client: the first open in card order (the Roblox app's account comes last).
fn principal(app: &AppHandle) -> Option<HWND> {
    let clients = app.state::<Clients>();
    crate::accounts::order(app).iter().find_map(|a| clients.windows_of(a).into_iter().next())
}

/// Focuses the client of the saved account N, in card order. Used by a hotkey; the Roblox app's
/// account has no number, since it changes with whoever is logged in to Roblox.
pub fn focus_nth(app: &AppHandle, n: usize) {
    let order = crate::accounts::saved_order(app);
    if let Some(w) = order.get(n.wrapping_sub(1)).and_then(|a| app.state::<Clients>().windows_of(a).into_iter().next()) {
        focus(w);
    }
}

/// Minimizes every Roblox window but the main one, which comes forward. Used by a hotkey too.
pub fn minimize_others(app: &AppHandle) -> usize {
    let main = principal(app);
    let mut n = 0;
    for w in all_windows(app) {
        if Some(w) == main {
            continue;
        }
        if !unsafe { IsIconic(w) }.as_bool() {
            let _ = unsafe { ShowWindowAsync(w, SW_MINIMIZE) };
            n += 1;
        }
    }
    if let Some(w) = main {
        focus(w);
    }
    n
}

#[tauri::command]
pub fn clients_get(clients: tauri::State<Clients>) -> Snapshot {
    clients.snapshot(others(&clients))
}

/// Turns the economy mode of an account on or off, on its open clients at once and on the ones
/// it opens later.
#[tauri::command]
pub fn clients_set_eco(clients: tauri::State<Clients>, account: String, on: bool) -> Snapshot {
    {
        let mut eco = clients.eco.lock().unwrap();
        if on { eco.insert(account.clone()) } else { eco.remove(&account) };
    }
    {
        let mut list = clients.list.lock().unwrap();
        for c in list.iter_mut().filter(|c| c.account == account) {
            if c.eco_on != on {
                set_eco(c.proc.0, on);
                c.eco_on = on;
            }
        }
        clients.save(&list);
    }
    clients.snapshot(others(&clients))
}

/// Turns going back in by itself on or off for an account (vigia.rs).
#[tauri::command]
pub fn clients_set_rejoin(clients: tauri::State<Clients>, account: String, on: bool) -> Snapshot {
    {
        let mut rejoin = clients.rejoin.lock().unwrap();
        if on { rejoin.insert(account.clone()) } else { rejoin.remove(&account) };
    }
    if !on {
        crate::vigia::cancel(&account);
    }
    clients.save(&clients.list.lock().unwrap());
    clients.snapshot(others(&clients))
}

#[tauri::command]
pub fn clients_focus(clients: tauri::State<Clients>, account: String) {
    if let Some(w) = clients.windows_of(&account).into_iter().next() {
        focus(w);
    }
}

#[tauri::command]
pub fn clients_minimize_others(app: AppHandle) -> usize {
    minimize_others(&app)
}

/// Lays every Roblox window out in a grid over the main client's monitor (taskbar left free),
/// in the order of the account cards. Says how many it placed.
#[tauri::command]
pub async fn clients_grid(app: AppHandle) -> Result<usize, String> {
    tauri::async_runtime::spawn_blocking(move || grid(&app)).await.map_err(|e| e.to_string())?
}

pub fn grid(app: &AppHandle) -> Result<usize, String> {
    let windows = all_windows(app);
    if windows.is_empty() {
        return Err(tr!("nenhum Roblox aberto pra organizar", "no Roblox open to arrange"));
    }
    let anchor = principal(app).unwrap_or(windows[0]);
    let mut info = MONITORINFO { cbSize: std::mem::size_of::<MONITORINFO>() as u32, ..Default::default() };
    let _ = unsafe { GetMonitorInfoW(MonitorFromWindow(anchor, MONITOR_DEFAULTTOPRIMARY), &mut info) };
    let area = info.rcWork;
    // Restored first: a maximized or minimized window ignores the size it is given, and its
    // frame is measured only once it is a plain window.
    for &w in &windows {
        if unsafe { IsIconic(w) }.as_bool() || unsafe { IsZoomed(w) }.as_bool() {
            let _ = unsafe { ShowWindowAsync(w, SW_RESTORE) };
        }
    }
    std::thread::sleep(Duration::from_millis(300));
    let n = windows.len();
    let cols = (n as f64).sqrt().ceil() as i32;
    let rows = (n as i32 + cols - 1) / cols;
    let (area_w, area_h) = (area.right - area.left, area.bottom - area.top);
    let (w, h) = (area_w / cols, area_h / rows);
    let flags = SWP_NOZORDER | SWP_NOACTIVATE | SWP_ASYNCWINDOWPOS;
    // First the size of a cell. Roblox refuses to shrink below about 800x630 (1004x789 pixels
    // at 125%, measured 28/10/26), so from 3 windows up a cell may be smaller than the window.
    for &win in &windows {
        let (l, t, r, b) = frame(win);
        let _ = unsafe { SetWindowPos(win, None, area.left - l, area.top - t, w + l + r, h + t + b, flags | SWP_NOMOVE) };
    }
    std::thread::sleep(Duration::from_millis(300));
    // Then the place, from the size each one took: one that did not fit its cell is spread
    // evenly across the monitor instead, overlapping its neighbours and never past the edge.
    let spread = |cell: i32, size: i32, span: i32, index: i32, count: i32| {
        if size <= cell || count < 2 { index * cell } else { index * (span - size).max(0) / (count - 1) }
    };
    for (i, &win) in windows.iter().enumerate() {
        let (col, row) = (i as i32 % cols, i as i32 / cols);
        let (l, t, _, _) = frame(win);
        let mut visible = RECT::default();
        let _ = unsafe { DwmGetWindowAttribute(win, DWMWA_EXTENDED_FRAME_BOUNDS, &mut visible as *mut _ as _, std::mem::size_of::<RECT>() as u32) };
        let x = area.left + spread(w, visible.right - visible.left, area_w, col, cols);
        let y = area.top + spread(h, visible.bottom - visible.top, area_h, row, rows);
        // Raised one after another without taking the focus, so a window that covered the grid
        // goes behind it, and where two overlap the later one (its title bar and chat) is on top.
        let _ = unsafe { SetWindowPos(win, Some(HWND_TOP), x - l, y - t, 0, 0, SWP_NOACTIVATE | SWP_ASYNCWINDOWPOS | SWP_NOSIZE) };
    }
    Ok(n)
}

/// An hour, for the restarts. QUACKBLOX_HOUR_SECS shortens it for tests, Dev builds only.
fn hour_secs() -> u64 {
    if let Some(s) = crate::variant::test_var("QUACKBLOX_HOUR_SECS").and_then(|s| s.to_str()?.parse().ok()) {
        return s;
    }
    3600
}

/// Puts a client's window in its account's place. Roblox sets its own size a moment after the
/// window shows, so the place is set, looked at 3 s later, and set again if it moved.
fn place(win: HWND, spot: Spot) {
    std::thread::sleep(Duration::from_millis(1500));
    for _ in 0..3 {
        if !unsafe { IsWindow(Some(win)) }.as_bool() {
            return;
        }
        if unsafe { IsIconic(win) }.as_bool() || unsafe { IsZoomed(win) }.as_bool() {
            let _ = unsafe { ShowWindowAsync(win, SW_RESTORE) };
            std::thread::sleep(Duration::from_millis(300));
        }
        let _ = unsafe { SetWindowPos(win, None, spot.x, spot.y, spot.w, spot.h, SWP_NOZORDER | SWP_NOACTIVATE | SWP_ASYNCWINDOWPOS) };
        std::thread::sleep(Duration::from_secs(3));
        let mut r = RECT::default();
        let _ = unsafe { GetWindowRect(win, &mut r) };
        if (r.left - spot.x).abs() <= 2 && (r.top - spot.y).abs() <= 2 && (r.right - r.left - spot.w).abs() <= 2 && (r.bottom - r.top - spot.h).abs() <= 2 {
            return;
        }
    }
}

/// The account's window where it is now, to keep as its place. Refused when it has no window, or
/// the window is minimized or maximized (no place of its own to keep).
fn spot_of(clients: &Clients, account: &str) -> Result<Spot, String> {
    let win = clients.windows_of(account).into_iter().next().ok_or_else(|| tr!("essa conta não tem Roblox aberto", "that account has no Roblox open"))?;
    if unsafe { IsIconic(win) }.as_bool() || unsafe { IsZoomed(win) }.as_bool() {
        return Err(tr!(
            "a janela está minimizada ou maximizada: deixa ela do tamanho que quer e tenta de novo",
            "the window is minimized or maximized: give it the size you want and try again"
        ));
    }
    let mut r = RECT::default();
    unsafe { GetWindowRect(win, &mut r) }.map_err(|e| e.to_string())?;
    Ok(Spot { x: r.left, y: r.top, w: r.right - r.left, h: r.bottom - r.top })
}

/// Keeps where the account's window is now as its place: its next clients open there.
#[tauri::command]
pub fn clients_save_place(clients: tauri::State<Clients>, account: String) -> Result<Snapshot, String> {
    let spot = spot_of(&clients, &account)?;
    clients.places.lock().unwrap().insert(account, spot);
    clients.save(&clients.list.lock().unwrap());
    Ok(clients.snapshot(others(&clients)))
}

/// Forgets the account's window place: its clients open where Roblox puts them.
#[tauri::command]
pub fn clients_forget_place(clients: tauri::State<Clients>, account: String) -> Snapshot {
    clients.places.lock().unwrap().remove(&account);
    clients.save(&clients.list.lock().unwrap());
    clients.snapshot(others(&clients))
}

/// Puts every open window of an account with a place in it now. Says how many.
#[tauri::command]
pub fn clients_apply_places(clients: tauri::State<Clients>) -> usize {
    let places = clients.places.lock().unwrap().clone();
    let mut n = 0;
    for (account, spot) in places {
        for w in clients.windows_of(&account) {
            let raw = w.0 as isize;
            std::thread::spawn(move || place(hwnd(raw), spot));
            n += 1;
        }
    }
    n
}

#[tauri::command]
pub fn clients_set_mute(clients: tauri::State<Clients>, account: String, on: bool) -> Snapshot {
    clients.set_mute(&account, on);
    clients.snapshot(others(&clients))
}

/// Hours between restarts of the account in the same game; 0 turns it off.
#[tauri::command]
pub fn clients_set_restart(clients: tauri::State<Clients>, account: String, hours: u32) -> Result<Snapshot, String> {
    if hours > 72 {
        return Err(tr!("no máximo 72 horas", "72 hours at most"));
    }
    {
        let mut restart = clients.restart.lock().unwrap();
        if hours == 0 { restart.remove(&account) } else { restart.insert(account, hours) };
    }
    clients.save(&clients.list.lock().unwrap());
    Ok(clients.snapshot(others(&clients)))
}

/// Closes the clients of the accounts given (a group, a profile, or every one open). Says how
/// many clients it closed.
#[tauri::command]
pub async fn clients_close(app: AppHandle, accounts: Vec<String>) -> Result<usize, String> {
    let (closed, left) = tauri::async_runtime::spawn_blocking(move || app.state::<Clients>().end_accounts(&accounts, "fechado por ti no Quackblox")).await.map_err(|e| e.to_string())?;
    if left > 0 {
        return Err(tr!("{closed} fechado(s), mas {left} Roblox não fechou", "{closed} closed, but {left} Roblox didn't close"));
    }
    Ok(closed)
}

/// The invisible resize border Windows 11 draws around a window (left, top, right, bottom): the
/// visible frame (DWM's bounds) is what goes edge to edge.
fn frame(win: HWND) -> (i32, i32, i32, i32) {
    let (mut outer, mut visible) = (RECT::default(), RECT::default());
    let _ = unsafe { GetWindowRect(win, &mut outer) };
    let measured = unsafe { DwmGetWindowAttribute(win, DWMWA_EXTENDED_FRAME_BOUNDS, &mut visible as *mut _ as _, std::mem::size_of::<RECT>() as u32) };
    if measured.is_ok() {
        (visible.left - outer.left, visible.top - outer.top, outer.right - visible.right, outer.bottom - visible.bottom)
    } else {
        (0, 0, 0, 0)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Needs a Roblox client running: the log written last is held by exactly one player.
    #[test]
    #[ignore]
    fn the_log_names_its_player() {
        let newest = crate::logs::recent(Duration::from_secs(30)).into_iter().max_by_key(|(_, s)| *s).expect("no Roblox log written in the last 30 s");
        let t = Instant::now();
        let held = holders(&newest.0).expect("Restart Manager gave no answer");
        println!("{} held by {held:?} in {:.1} ms", newest.0.display(), t.elapsed().as_secs_f64() * 1000.0);
        let players = player_pids();
        let held: Vec<u32> = held.into_iter().filter(|p| players.contains(p)).collect();
        assert_eq!(held.len(), 1, "players holding it: {held:?}");
        assert!(holders(std::path::Path::new("C:\\nope\\no.log")).unwrap_or_default().is_empty());
    }

    #[test]
    fn a_game_client_still_loading_is_not_a_tray_player() {
        assert!(!orphan_due(30, Some(true)));
        assert!(orphan_due(31, Some(true)));
        // The site's client, 31 s in with no window yet: the one that was ended by mistake.
        assert!(!orphan_due(31, Some(false)));
        assert!(!orphan_due(31, None));
        assert!(orphan_due(181, Some(false)));
        assert!(orphan_due(181, None));
    }

    #[test]
    fn exit_line_says_what_windows_said() {
        let e = Exited {
            pid: 7, account: "1".into(), code: 0xC000_0005, had_window: true, reason: None, kind: "crashed", created: 10_000_000, ended: 610_000_000,
            user: None, join_failed: false, killed: false, told: false, name: "Ana".into(), game: String::new(), from: None,
        };
        assert_eq!(
            exit_line(&e, true, false),
            "pid 7 (Ana): saiu, não foi o Quackblox; visto como crashed, código de saída 0xC0000005, motivo no log nenhum, aberto por 60 s, janela: sim, multi: ligado"
        );
        assert!(exit_line(&e, false, true).contains("junto com o fechamento do multi"));
    }

    /// Needs Roblox windows open: each one's log says it is a game client, so the sweep would spare
    /// it while it loads. cargo test real_clients -- --ignored --nocapture
    #[test]
    #[ignore]
    fn real_clients_are_not_tray_players() {
        let shown = shown_players();
        assert!(!shown.is_empty(), "no Roblox on screen");
        for pid in shown.into_keys() {
            let h = Proc(unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) }.unwrap());
            let (created, _) = times(h.0).unwrap();
            let (tray, age) = (started_in_tray(pid, created), (now_filetime() - created) / 10_000_000);
            println!("pid {pid}: {age} s old, started in the tray: {tray:?}");
            assert_eq!(tray, Some(false), "pid {pid}");
        }
    }

    /// The case of 01/01/27: a tray player ended 0 to 1 s after it started, beside an open
    /// Roblox that keeps the record alive. The next link must not be sent to it. Needs no Roblox.
    #[test]
    fn ending_a_newborn_tray_player_leaves_no_trace_of_it() {
        let dir = std::env::temp_dir().join(format!("quackblox-newborn-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let exe = dir.join("newborn.exe");
        std::fs::copy(r"C:\Windows\System32\PING.EXE", &exe).unwrap();
        let mut tray = std::process::Command::new(&exe).args(["-n", "60", "127.0.0.1"]).stdout(std::process::Stdio::null()).spawn().unwrap();
        // The open Roblox's part: the memory stays after the tray player is gone.
        let record = crate::single::Fake::new(&exe, 0x7FFF_FFF0, tray.id(), true);
        let before = record.read();
        let ended = terminate(tray.id());
        let _ = tray.kill();
        let _ = tray.wait();
        let _ = std::fs::remove_dir_all(&dir);
        assert_eq!((before, ended, record.read()), ((tray.id(), true), true, (tray.id(), false)));
    }

    /// On this PC's real Roblox: the watcher's look, which repairs a record left by a tray player
    /// that is gone. cargo test mends_the_real_record -- --ignored --nocapture
    #[test]
    #[ignore]
    fn mends_the_real_record() {
        mend_records(&shown_players());
    }

    /// The whole sweep on fake players with no window and no parent left, one with the log of a
    /// tray start and one with a game client's, both past 30 s. Takes 35 s, and needs no Roblox
    /// open. cargo test the_sweep_spares -- --ignored --nocapture
    #[test]
    #[ignore]
    fn the_sweep_spares_a_loading_client() {
        assert!(player_pids().is_empty(), "a Roblox is open: this test would end its tray player");
        let dir = std::env::temp_dir().join(format!("quackblox-sweep-{}", std::process::id()));
        let logs = dir.join("Roblox").join("logs");
        std::fs::create_dir_all(&logs).unwrap();
        let exe = dir.join(PLAYER_EXE);
        std::fs::copy(r"C:\Windows\System32\PING.EXE", &exe).unwrap();
        // Only this test process reads its logs there; put back at the end.
        let real = std::env::var_os("LOCALAPPDATA").unwrap();
        unsafe { std::env::set_var("LOCALAPPDATA", &dir) };
        let fake = |id: &str, state: &str| {
            use std::io::Write;
            let before = player_pids();
            let t = unsafe { windows::Win32::System::SystemInformation::GetSystemTime() };
            let name = format!("0.751.0.1_{:04}{:02}{:02}T{:02}{:02}{:02}Z_Player_{id}_last.log", t.wYear, t.wMonth, t.wDay, t.wHour, t.wMinute, t.wSecond);
            let mut log = std::fs::File::create(logs.join(name)).unwrap();
            writeln!(log, "a\nb\nc\nx userAgent: Roblox/WinInetRobloxApp/0.751.0.1 (GlobalDist; RobloxDirectDownload){state}").unwrap();
            // The cmd in between ends at once, as the site's launcher does; the player keeps the log open.
            std::process::Command::new("cmd").args(["/c", "start", "/b", ""]).arg(&exe).args(["-n", "60", "127.0.0.1"]).stdout(log).status().unwrap();
            std::thread::sleep(Duration::from_millis(500));
            player_pids().into_iter().find(|p| !before.contains(p)).expect("the fake player started")
        };
        let tray = fake("TRAY", " AppState/TrayMode");
        let game = fake("GAME", "");
        // The tray one's record, as a real one leaves it (the orphan of 01/01/27 16:23:39).
        let record = crate::single::Fake::new(&exe_path(unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, tray) }.ok().map(Proc).unwrap().0).unwrap(), 0x7FFF_FFF0, tray, true);
        std::thread::sleep(Duration::from_secs(33));
        let clients = Clients {
            path: dir.join("clients.json"), list: Mutex::default(), eco: Mutex::default(), rejoin: Mutex::default(), mute: Mutex::default(), restart: Mutex::default(),
            places: Mutex::default(), mute_used: Default::default(), gone: Mutex::default(), starts: Mutex::default(), last_games: Mutex::default(),
            sweeping: Default::default(), strays: Mutex::default(), trays: Mutex::default(),
        };
        let ended = clients.end_tray_players("teste");
        let (tray_left, game_left) = (running(tray), running(game));
        for pid in [tray, game] {
            if player_pids().contains(&pid) {
                terminate(pid);
            }
        }
        unsafe { std::env::set_var("LOCALAPPDATA", real) };
        let _ = std::fs::remove_dir_all(&dir);
        assert_eq!((ended, tray_left, game_left), (1, false, true), "ended, tray still running, game still running");
        assert_eq!(record.read(), (tray, false), "the next link is not sent to the tray player that was ended");
    }

    #[test]
    fn reopens_the_same_server() {
        let p = crate::roblox::parse_game(&same_server(119925538689885, "3b28dbfa-1cd9-42d7-b549-8606135ce658")).expect("a game");
        assert_eq!((p.place_id, p.job_id.as_deref(), p.link_code), (119925538689885, Some("3b28dbfa-1cd9-42d7-b549-8606135ce658"), None));
    }

    /// With Roblox open: the one look at the windows finds the players and windows the process
    /// list found, and costs less. cargo test shown_players -- --ignored --nocapture
    #[test]
    #[ignore]
    fn shown_players_match_the_process_list() {
        let t = Instant::now();
        let old: HashMap<u32, HWND> = player_pids().into_iter().filter_map(|p| window_of(p).map(|w| (p, w))).collect();
        let old_ms = t.elapsed().as_secs_f64() * 1000.0;
        let t = Instant::now();
        let new = shown_players();
        let new_ms = t.elapsed().as_secs_f64() * 1000.0;
        println!("process list: {old_ms:.1} ms, {} players; windows: {new_ms:.1} ms, {} players", old.len(), new.len());
        assert!(!old.is_empty(), "no Roblox on screen to compare");
        assert_eq!(old, new);
        // Again from what was remembered, as every tick after the first.
        let t = Instant::now();
        let again = shown_players();
        println!("remembered: {:.2} ms", t.elapsed().as_secs_f64() * 1000.0);
        assert_eq!(old, again);
    }

    fn pid_of(exe: &str) -> Option<u32> {
        let snap = unsafe { CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) }.ok()?;
        let mut e = PROCESSENTRY32W { dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32, ..Default::default() };
        let mut more = unsafe { Process32FirstW(snap, &mut e) }.is_ok();
        let mut found = None;
        while more && found.is_none() {
            let len = e.szExeFile.iter().position(|&c| c == 0).unwrap_or(e.szExeFile.len());
            if String::from_utf16_lossy(&e.szExeFile[..len]).eq_ignore_ascii_case(exe) {
                found = Some(e.th32ProcessID);
            }
            more = unsafe { Process32NextW(snap, &mut e) }.is_ok();
        }
        let _ = unsafe { CloseHandle(snap) };
        found
    }

    #[test]
    fn exit_time_is_when_the_process_ended() {
        use std::os::windows::io::AsRawHandle;
        let before = now_filetime();
        let mut child = std::process::Command::new("cmd").args(["/c", "exit 0"]).spawn().unwrap();
        child.wait().unwrap();
        // Read a while after the end: the time must still be the end's, not the reading's.
        std::thread::sleep(Duration::from_millis(600));
        let ended = exit_time(HANDLE(child.as_raw_handle())).unwrap();
        let read_at = now_filetime();
        assert!(ended >= before, "ended before the start");
        assert!(read_at - ended >= 5_000_000, "exit time is the reading time, not the end");
    }

    #[test]
    fn running_reads_only_a_missing_process_as_gone() {
        assert!(running(std::process::id()));
        // Pids are multiples of 4: this one never exists.
        assert!(!running(0xFFFF_FFF1));
        // csrss.exe denies even a limited query: it must still count as running.
        let csrss = pid_of("csrss.exe").expect("csrss.exe runs on every Windows");
        assert!(unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_SYNCHRONIZE, false, csrss) }.is_err());
        assert!(running(csrss));
    }
}
