// Whether the official Quackblox is running, for a Dev that leaves the multi to it (variant.rs).
// The official holds Roblox's lock, so while it runs the Dev's launches open beside the others;
// with it closed they would close each other. The Dev cannot ask the lock without touching it, so
// it reads the process list instead: read only, every 2 s. Nothing here creates, opens or waits
// on the lock or any official event, and no process is ended.
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use tauri::{AppHandle, Emitter};
use windows::Win32::Foundation::CloseHandle;
use windows::Win32::System::Diagnostics::ToolHelp::{CreateToolhelp32Snapshot, PROCESSENTRY32W, Process32FirstW, Process32NextW, TH32CS_SNAPPROCESS};
use windows::Win32::System::Threading::{OpenProcess, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION, QueryFullProcessImageNameW};

use crate::variant::{OFFICIAL_EXE, Variant};

/// The watcher's last read; only the watcher writes it, so each change reaches the window.
static OPEN: AtomicBool = AtomicBool::new(false);

/// True while the watcher last saw an official Quackblox process: what the window and the phone
/// show.
pub fn open() -> bool {
    OPEN.load(Ordering::Relaxed)
}

/// A path compared the way Windows does: no case (Unicode, so an accented folder matches too),
/// either slash, no trailing slash.
fn folder(p: &str) -> String {
    p.replace('/', "\\").trim_end_matches('\\').to_lowercase()
}

/// The id of a temp copy: what Uuid::new_v4 prints (8-4-4-4-12 hex digits).
fn is_uuid(s: &str) -> bool {
    s.len() == 36 && s.char_indices().all(|(i, c)| if [8, 13, 18, 23].contains(&i) { c == '-' } else { c.is_ascii_hexdigit() })
}

/// Splits `path` into its folder and file name, both compared as `folder` does.
fn split(path: &str) -> Option<(String, String)> {
    let path = folder(path);
    let (parent, name) = path.rsplit_once('\\')?;
    Some((parent.to_string(), name.to_string()))
}

/// Whether a process is an official Quackblox: `image` its exe's file name, `path` its full path
/// when it could be read, `official_dir` the official's install folder, `temp_dir` this user's
/// temp folder (the official's too: same user). The official's quackblox.exe only from its folder
/// (a debug Dev's exe has the same name elsewhere), or its temp copies that hold the lock while it
/// is closed or updating: Quackblox-Holder- or Quackblox-Updater-, a uuid, ".exe", in the temp
/// folder. Never this process. Anything not proven is not official.
pub fn is_official(image: &str, path: Option<&str>, pid: u32, own_pid: u32, official_dir: Option<&str>, temp_dir: Option<&str>) -> bool {
    if pid == own_pid {
        return false;
    }
    let Some((parent, name)) = path.and_then(split) else { return false };
    if !name.eq_ignore_ascii_case(image) {
        return false;
    }
    if name == OFFICIAL_EXE {
        return official_dir.is_some_and(|d| !d.trim().is_empty() && parent == folder(d));
    }
    let temp = Variant::Official.temp();
    let copy = [temp.holder, temp.updater].iter().any(|p| {
        let p = p.to_lowercase();
        name.strip_prefix(&p).and_then(|rest| rest.strip_suffix(".exe")).is_some_and(is_uuid)
    });
    copy && temp_dir.is_some_and(|t| !t.trim().is_empty() && parent == folder(t))
}

/// The official's install folder: the one its installer wrote to the registry, or the default.
fn official_dir() -> Option<String> {
    use winreg::RegKey;
    use winreg::enums::HKEY_CURRENT_USER;
    let key = format!("Software\\enderex\\{}",Variant::Official.app_name());
    if let Ok(k) = RegKey::predef(HKEY_CURRENT_USER).open_subkey(key) {
        if let Ok(dir) = k.get_value::<String, _>("") {
            if !dir.trim().is_empty() {
                return Some(dir);
            }
        }
    }
    let local = std::env::var("LOCALAPPDATA").ok()?;
    Some(format!("{local}\\{}",Variant::Official.app_name()))
}

/// The names worth a path: quackblox.exe and the official's temp copies.
fn candidate(image: &str) -> bool {
    let temp = Variant::Official.temp();
    image.eq_ignore_ascii_case(OFFICIAL_EXE) || [temp.holder, temp.updater].iter().any(|p| image.to_lowercase().starts_with(&p.to_lowercase()))
}

fn path_of(pid: u32) -> Option<String> {
    let h = unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) }.ok()?;
    // The longest path Windows has (\\?\ paths), so a deep install folder is read too.
    let mut buf = vec![0u16; 32768];
    let mut len = buf.len() as u32;
    let ok = unsafe { QueryFullProcessImageNameW(h, PROCESS_NAME_WIN32, windows::core::PWSTR(buf.as_mut_ptr()), &mut len) }.is_ok();
    let _ = unsafe { CloseHandle(h) };
    ok.then(|| String::from_utf16_lossy(&buf[..len as usize]))
}

/// A path in its long form, with links resolved: %TEMP% can come as 8.3 short names
/// (C:\Users\BRUNOS~1\...) while a process's image path is long. The path as given when it
/// cannot be resolved (gone, no access).
fn long(path: &str) -> String {
    let Ok(full) = std::fs::canonicalize(path) else { return path.to_string() };
    let full = full.display().to_string();
    if let Some(unc) = full.strip_prefix(r"\\?\UNC\") {
        return format!(r"\\{unc}");
    }
    full.strip_prefix(r"\\?\").map(str::to_string).unwrap_or(full)
}

/// One read of the process list; None when the list could not be read.
fn running() -> Option<bool> {
    let snap = unsafe { CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) }.ok()?;
    let own = std::process::id();
    let dir = official_dir().map(|d| long(&d));
    let temp = long(&std::env::temp_dir().display().to_string());
    let mut e = PROCESSENTRY32W { dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32, ..Default::default() };
    let mut more = unsafe { Process32FirstW(snap, &mut e) }.is_ok();
    // The first entry not read at all: the list is unknown, not empty.
    let read = more;
    let mut found = false;
    while more && !found {
        let len = e.szExeFile.iter().position(|&c| c == 0).unwrap_or(e.szExeFile.len());
        let image = String::from_utf16_lossy(&e.szExeFile[..len]);
        if candidate(&image) {
            let path = path_of(e.th32ProcessID).map(|p| long(&p));
            found = is_official(&image, path.as_deref(), e.th32ProcessID, own, dir.as_deref(), Some(&temp));
        }
        more = unsafe { Process32NextW(snap, &mut e) }.is_ok();
    }
    let _ = unsafe { CloseHandle(snap) };
    read.then_some(found)
}

/// Whether the official runs right now, read fresh (the watcher's flag can be 2 s old): what a
/// launch gate asks. A list that could not be read is not proof, so false. It leaves the
/// watcher's flag alone: the watcher's next read emits the change.
pub fn open_now() -> bool {
    running().unwrap_or(false)
}

/// The Dev's watcher: "multi" once at the first read and on each change, with whether the official
/// runs. A read that failed keeps the last state and says nothing.
pub fn watch(app: AppHandle) {
    std::thread::spawn(move || {
        let mut first = true;
        loop {
            if let Some(now) = running() {
                if OPEN.swap(now, Ordering::Relaxed) != now || first {
                    let _ = app.emit("multi", now);
                }
                first = false;
            }
            std::thread::sleep(Duration::from_secs(2));
        }
    });
}

#[cfg(test)]
mod tests {
    const DIR: &str = r"C:\Users\Bruno\AppData\Local\Quackblox";
    const TEMP: &str = r"C:\Users\Bruno\AppData\Local\Temp";
    const OWN: u32 = 100;
    const ID: &str = "0b5e8f3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b";

    fn is(image: &str, path: Option<&str>) -> bool {
        super::is_official(image, path, 7, OWN, Some(DIR), Some(TEMP))
    }

    /// This PC's process list, read only: `cargo test official_running_now -- --ignored --nocapture`.
    #[test]
    #[ignore]
    fn official_running_now() {
        println!("official dir {:?}, official running {:?}, open now {}", super::official_dir(), super::running(), super::open_now());
    }

    /// The long form of this user's temp folder (no \\?\ prefix, still a folder), and its 8.3 short
    /// form, when Windows has one, back to the same long path. A path that cannot be resolved
    /// comes back as given.
    #[test]
    fn long_paths() {
        let temp = super::long(&std::env::temp_dir().display().to_string());
        assert!(!temp.starts_with(r"\\?\") && std::path::Path::new(&temp).is_dir(), "{temp}");
        // A folder whose name is past 8.3 has a short name on a volume that keeps them.
        let folder = std::env::var("ProgramFiles").unwrap();
        let short = short_name(&folder);
        println!("short form of {folder}: {short:?}");
        if let Some(short) = short {
            assert_eq!(super::long(&short).to_lowercase(), super::long(&folder).to_lowercase(), "{short}");
            assert_eq!(super::long(&short).to_lowercase(), folder.to_lowercase());
        }
        assert_eq!(super::long(r"Z:\no\such\folder"), r"Z:\no\such\folder");
    }

    /// The 8.3 name Windows keeps for a folder, when the volume keeps one.
    fn short_name(path: &str) -> Option<String> {
        let script = format!("(New-Object -ComObject Scripting.FileSystemObject).GetFolder('{}').ShortPath", path.replace('\'', "''"));
        let out = std::process::Command::new("powershell").args(["-NoProfile", "-Command", &script]).output().ok()?;
        let s = String::from_utf8_lossy(&out.stdout).trim().to_string();
        (!s.is_empty() && s.contains('~')).then_some(s)
    }

    #[test]
    fn the_official_exe_by_its_folder() {
        assert!(is("quackblox.exe", Some(r"C:\Users\Bruno\AppData\Local\Quackblox\quackblox.exe")));
        // Case, slashes and a trailing slash do not matter to Windows.
        assert!(super::is_official("Quackblox.EXE", Some("c:/users/bruno/appdata/local/QUACKBLOX/QuackBlox.exe"), 7, OWN, Some(r"C:\Users\Bruno\AppData\Local\Quackblox\"), None));
        // Nor the case of an accented letter (a user folder like João).
        assert!(super::is_official("quackblox.exe", Some(r"C:\Users\JOÃO\AppData\Local\Quackblox\quackblox.exe"), 7, OWN, Some(r"C:\Users\João\AppData\Local\Quackblox"), None));
        // A folder the registry gave.
        assert!(super::is_official("quackblox.exe", Some(r"D:\Apps\Quackblox\quackblox.exe"), 7, OWN, Some(r"D:\Apps\Quackblox"), None));
    }

    #[test]
    fn never_a_dev_nor_this_process() {
        // A debug or release Dev built from a checkout: the same image name, another folder.
        assert!(!is("quackblox.exe", Some(r"D:\dev-cache\quackblox\target\debug\quackblox.exe")));
        // The installed Dev.
        assert!(!is("quackblox-dev.exe", Some(r"C:\Users\Bruno\AppData\Local\Quackblox Dev\quackblox-dev.exe")));
        assert!(!is("quackblox.exe", Some(r"C:\Users\Bruno\AppData\Local\Quackblox Dev\quackblox.exe")));
        // A subfolder of the official's is not it.
        assert!(!is("quackblox.exe", Some(r"C:\Users\Bruno\AppData\Local\Quackblox\old\quackblox.exe")));
        // This process, even from the official's folder.
        assert!(!super::is_official("quackblox.exe", Some(r"C:\Users\Bruno\AppData\Local\Quackblox\quackblox.exe"), OWN, OWN, Some(DIR), Some(TEMP)));
        // A path that could not be read, no install folder, or a path that names another image.
        assert!(!is("quackblox.exe", None));
        assert!(!super::is_official("quackblox.exe", Some(r"C:\Users\Bruno\AppData\Local\Quackblox\quackblox.exe"), 7, OWN, None, Some(TEMP)));
        assert!(!super::is_official("quackblox.exe", Some(r"\quackblox.exe"), 7, OWN, Some(""), Some(TEMP)));
        assert!(!is("quackblox.exe", Some(r"C:\Users\Bruno\AppData\Local\Quackblox\other.exe")));
    }

    #[test]
    fn the_officials_temp_copies() {
        let holder = format!("Quackblox-Holder-{ID}.exe");
        let updater = format!("quackblox-updater-{}.EXE", ID.to_uppercase());
        assert!(is(&holder, Some(&format!(r"{TEMP}\{holder}"))));
        assert!(is(&updater, Some(&format!(r"{TEMP}\{updater}"))));
        // Only in the temp folder, only with its path read, never this process.
        assert!(!is(&holder, None));
        assert!(!is(&holder, Some(&format!(r"D:\Downloads\{holder}"))));
        assert!(!super::is_official(&holder, Some(&format!(r"{TEMP}\{holder}")), 7, OWN, Some(DIR), None));
        assert!(!super::is_official(&holder, Some(&format!(r"{TEMP}\{holder}")), OWN, OWN, Some(DIR), Some(TEMP)));
        // The Dev's copies, the installers (they hold no lock), a suffix that is not a uuid.
        for no in [
            format!("QuackbloxDev-Holder-{ID}.exe"),
            format!("QuackbloxDev-Updater-{ID}.exe"),
            format!("Quackblox-Install-{ID}.exe"),
            format!("Quackblox-Update-{ID}.exe"),
            format!("Quackblox-Holder-{ID}.txt"),
            "Quackblox-Holder-1.exe".to_string(),
            "Quackblox-Holder-.exe".to_string(),
            "Quackblox-Holder-0b5e8f3a-1c2d-4e5f-8a9b-0c1d2e3f4a5g.exe".to_string(),
            "Quackblox-Holder-0b5e8f3a1c2d-4e5f-8a9b-0c1d2e3f4a5b-.exe".to_string(),
            "RobloxPlayerBeta.exe".to_string(),
        ] {
            assert!(!is(&no, Some(&format!(r"{TEMP}\{no}"))), "{no}");
        }
    }
}
