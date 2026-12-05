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

static OPEN: AtomicBool = AtomicBool::new(false);

/// True while the watcher last saw an official Quackblox process.
pub fn open() -> bool {
    OPEN.load(Ordering::Relaxed)
}

/// A folder path compared the way Windows does: no case, either slash, no trailing slash.
fn folder(p: &str) -> String {
    p.replace('/', "\\").trim_end_matches('\\').to_ascii_lowercase()
}

fn starts_with_ci(s: &str, prefix: &str) -> bool {
    s.len() >= prefix.len() && s.is_char_boundary(prefix.len()) && s[..prefix.len()].eq_ignore_ascii_case(prefix)
}

/// Whether a process is an official Quackblox: `image` its exe's file name, `path` its full path
/// when it could be read, `official_dir` the official's install folder. The official's
/// quackblox.exe only from that folder (a debug Dev's exe has the same name elsewhere), or its
/// temp copies that hold the lock while it is closed or updating. Never this process.
pub fn is_official(image: &str, path: Option<&str>, pid: u32, own_pid: u32, official_dir: Option<&str>) -> bool {
    if pid == own_pid {
        return false;
    }
    if image.eq_ignore_ascii_case(OFFICIAL_EXE) {
        let (Some(path), Some(dir)) = (path, official_dir) else { return false };
        let path = folder(path);
        let Some((parent, name)) = path.rsplit_once('\\') else { return false };
        return name.eq_ignore_ascii_case(OFFICIAL_EXE) && !dir.trim().is_empty() && parent == folder(dir);
    }
    let temp = Variant::Official.temp();
    let copy = [temp.holder, temp.updater].iter().any(|p| starts_with_ci(image, p));
    copy && image.len() > 4 && image.is_char_boundary(image.len() - 4) && image[image.len() - 4..].eq_ignore_ascii_case(".exe")
}

/// The official's install folder: the one its installer wrote to the registry, or the default.
fn official_dir() -> Option<String> {
    use winreg::RegKey;
    use winreg::enums::HKEY_CURRENT_USER;
    let key = format!("Software\\enderex\\{}", Variant::Official.app_name());
    if let Ok(k) = RegKey::predef(HKEY_CURRENT_USER).open_subkey(key) {
        if let Ok(dir) = k.get_value::<String, _>("") {
            if !dir.trim().is_empty() {
                return Some(dir);
            }
        }
    }
    let local = std::env::var("LOCALAPPDATA").ok()?;
    Some(format!("{local}\\{}", Variant::Official.app_name()))
}

fn path_of(pid: u32) -> Option<String> {
    let h = unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) }.ok()?;
    let mut buf = [0u16; 1024];
    let mut len = buf.len() as u32;
    let ok = unsafe { QueryFullProcessImageNameW(h, PROCESS_NAME_WIN32, windows::core::PWSTR(buf.as_mut_ptr()), &mut len) }.is_ok();
    let _ = unsafe { CloseHandle(h) };
    ok.then(|| String::from_utf16_lossy(&buf[..len as usize]))
}

/// One read of the process list.
fn running() -> bool {
    let Ok(snap) = (unsafe { CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) }) else { return false };
    let own = std::process::id();
    let dir = official_dir();
    let mut found = false;
    let mut e = PROCESSENTRY32W { dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32, ..Default::default() };
    let mut more = unsafe { Process32FirstW(snap, &mut e) }.is_ok();
    while more && !found {
        let len = e.szExeFile.iter().position(|&c| c == 0).unwrap_or(e.szExeFile.len());
        let image = String::from_utf16_lossy(&e.szExeFile[..len]);
        // The path is read only for a quackblox.exe, the one name that needs it.
        let path = if image.eq_ignore_ascii_case(OFFICIAL_EXE) { path_of(e.th32ProcessID) } else { None };
        found = is_official(&image, path.as_deref(), e.th32ProcessID, own, dir.as_deref());
        more = unsafe { Process32NextW(snap, &mut e) }.is_ok();
    }
    let _ = unsafe { CloseHandle(snap) };
    found
}

/// The Dev's watcher: "multi" once at start and on each change, with whether the official runs.
pub fn watch(app: AppHandle) {
    std::thread::spawn(move || {
        let mut first = true;
        loop {
            let now = running();
            if OPEN.swap(now, Ordering::Relaxed) != now || first {
                let _ = app.emit("multi", now);
            }
            first = false;
            std::thread::sleep(Duration::from_secs(2));
        }
    });
}

#[cfg(test)]
mod tests {
    use super::is_official;

    const DIR: &str = r"C:\Users\Bruno\AppData\Local\Quackblox";
    const OWN: u32 = 100;

    /// This PC's process list, read only: `cargo test official_running_now -- --ignored --nocapture`.
    #[test]
    #[ignore]
    fn official_running_now() {
        println!("official dir {:?}, official running {}", super::official_dir(), super::running());
    }

    #[test]
    fn the_official_exe_by_its_folder() {
        let p = Some(r"C:\Users\Bruno\AppData\Local\Quackblox\quackblox.exe");
        assert!(is_official("quackblox.exe", p, 7, OWN, Some(DIR)));
        // Case, slashes and a trailing slash do not matter to Windows.
        assert!(is_official("Quackblox.EXE", Some("c:/users/bruno/appdata/local/QUACKBLOX/QuackBlox.exe"), 7, OWN, Some(r"C:\Users\Bruno\AppData\Local\Quackblox\")));
        // A folder the registry gave.
        assert!(is_official("quackblox.exe", Some(r"D:\Apps\Quackblox\quackblox.exe"), 7, OWN, Some(r"D:\Apps\Quackblox")));
    }

    #[test]
    fn never_a_dev_nor_this_process() {
        // A debug or release Dev built from a checkout: the same image name, another folder.
        assert!(!is_official("quackblox.exe", Some(r"D:\dev-cache\quackblox\target\debug\quackblox.exe"), 7, OWN, Some(DIR)));
        // The installed Dev.
        assert!(!is_official("quackblox-dev.exe", Some(r"C:\Users\Bruno\AppData\Local\Quackblox Dev\quackblox-dev.exe"), 7, OWN, Some(DIR)));
        assert!(!is_official("quackblox.exe", Some(r"C:\Users\Bruno\AppData\Local\Quackblox Dev\quackblox.exe"), 7, OWN, Some(DIR)));
        // A subfolder of the official's is not it.
        assert!(!is_official("quackblox.exe", Some(r"C:\Users\Bruno\AppData\Local\Quackblox\old\quackblox.exe"), 7, OWN, Some(DIR)));
        // This process, even from the official's folder.
        assert!(!is_official("quackblox.exe", Some(r"C:\Users\Bruno\AppData\Local\Quackblox\quackblox.exe"), OWN, OWN, Some(DIR)));
        assert!(!is_official("Quackblox-Holder-1.exe", None, OWN, OWN, Some(DIR)));
        // A path that could not be read, or no install folder: not proven, so not official.
        assert!(!is_official("quackblox.exe", None, 7, OWN, Some(DIR)));
        assert!(!is_official("quackblox.exe", Some(r"C:\Users\Bruno\AppData\Local\Quackblox\quackblox.exe"), 7, OWN, None));
        assert!(!is_official("quackblox.exe", Some(r"\quackblox.exe"), 7, OWN, Some("")));
    }

    #[test]
    fn the_officials_temp_copies() {
        assert!(is_official("Quackblox-Holder-0b5e8f3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b.exe", None, 7, OWN, None));
        assert!(is_official("quackblox-updater-0b5e8f3a.EXE", None, 7, OWN, Some(DIR)));
        // The Dev's copies, the installers (they hold no lock) and other names.
        for no in [
            "QuackbloxDev-Holder-1.exe",
            "QuackbloxDev-Updater-1.exe",
            "Quackblox-Install-1.exe",
            "Quackblox-Update-1.exe",
            "Quackblox-Holder-1.txt",
            "Quackblox-Holder-",
            "Quackblox Dev.exe",
            "RobloxPlayerBeta.exe",
            "",
        ] {
            assert!(!is_official(no, None, 7, OWN, Some(DIR)), "{no}");
        }
    }
}
