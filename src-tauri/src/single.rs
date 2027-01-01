// Roblox's own record of which player answers for this install, and its repair. Measured 01/01/27
// on 0.751, with real clients: every player writes its window, its pid and a mark (a game or the
// tray) in a shared memory named after its exe, and the memory lives while any player runs. A
// client a link opens reads it first. A tray mark makes it send the link to that window and leave
// ("NoReload Detector: WebPlay NoReload with Tray only!"). A tray player that Quackblox ended
// leaves its mark there, so with another Roblox open every link's client sent its game to a
// window that was gone and died within 3 s (0xC0000409, SingleInstanceGuard.cpp, error 1400),
// with no window, until every Roblox was closed. A record whose game window is gone does no harm:
// the client opens as usual. So the repair turns the dead tray's mark into a game's.
use std::path::Path;
use std::sync::atomic::{AtomicU64, Ordering};

use windows::Win32::Foundation::{CloseHandle, HWND};
use windows::Win32::System::Memory::{FILE_MAP_READ, FILE_MAP_WRITE, MEMORY_MAPPED_VIEW_ADDRESS, MapViewOfFile, OpenFileMappingW, UnmapViewOfFile};
use windows::Win32::UI::WindowsAndMessaging::IsWindow;
use windows::core::HSTRING;

/// The marks seen in the record, on 0.751: a game's window and the tray's.
const GAME: u32 = 0x2010;
const TRAY: u32 = 0x2021;

/// The shared memory of the players started from this exe.
fn name(exe: &str) -> String {
    format!("{}.shm", exe.replace('\\', "_"))
}

/// What the record holds: the window in the first 8 bytes, then the pid, then the mark.
fn with_record<T>(exe: &str, f: impl FnOnce(&AtomicU64, &AtomicU64) -> T) -> Option<T> {
    let access = FILE_MAP_READ | FILE_MAP_WRITE;
    let h = unsafe { OpenFileMappingW(access.0, false, &HSTRING::from(name(exe))) }.ok()?;
    let view = unsafe { MapViewOfFile(h, access, 0, 0, 16) };
    let out = (!view.Value.is_null()).then(|| {
        // A view starts on a page, so both halves are aligned, and a view is never under a page.
        let at = view.Value as *const AtomicU64;
        f(unsafe { &*at }, unsafe { &*at.add(1) })
    });
    if out.is_some() {
        let _ = unsafe { UnmapViewOfFile(MEMORY_MAPPED_VIEW_ADDRESS { Value: view.Value }) };
    }
    let _ = unsafe { CloseHandle(h) };
    out
}

/// Repairs the record of this exe's players when it points at a tray player that is gone, and
/// says that player's pid. Anything else is left as it is: a live tray, a game, a mark of a
/// Roblox version not seen yet. The pid and the mark change together or not at all, so a client
/// writing its own in the same moment wins.
pub fn mend(exe: &str) -> Option<u32> {
    with_record(exe, |window, owner| {
        let was = owner.load(Ordering::SeqCst);
        let (pid, mark) = (was as u32, (was >> 32) as u32);
        let hwnd = HWND(window.load(Ordering::SeqCst) as usize as *mut _);
        if mark != TRAY || hwnd.0.is_null() || unsafe { IsWindow(Some(hwnd)) }.as_bool() || crate::clients::running(pid) {
            return None;
        }
        let now = (GAME as u64) << 32 | pid as u64;
        owner.compare_exchange(was, now, Ordering::SeqCst, Ordering::SeqCst).is_ok().then_some(pid)
    })?
}

/// The same, with a line in ends.log when there was something to repair.
pub fn mend_noted(exe: &Path) {
    if let Some(pid) = mend(&exe.to_string_lossy()) {
        crate::ends::note(&format!("pid {pid}: o registro do Roblox ainda apontava pra esse Roblox da bandeja, já fechado; corrigido, o próximo link abre normal"));
    }
}

/// A stand-in for the record a tray player leaves, kept while the value lives.
#[cfg(test)]
pub struct Fake {
    exe: String,
    handle: windows::Win32::Foundation::HANDLE,
}

#[cfg(test)]
impl Fake {
    pub fn new(exe: &Path, hwnd: u64, pid: u32, tray: bool) -> Fake {
        use windows::Win32::Foundation::INVALID_HANDLE_VALUE;
        use windows::Win32::System::Memory::{CreateFileMappingW, PAGE_READWRITE};
        let exe = exe.to_string_lossy().into_owned();
        let handle = unsafe { CreateFileMappingW(INVALID_HANDLE_VALUE, None, PAGE_READWRITE, 0, 64, &HSTRING::from(name(&exe))) }.unwrap();
        let mark = if tray { TRAY } else { GAME };
        with_record(&exe, |w, o| {
            w.store(hwnd, Ordering::SeqCst);
            o.store((mark as u64) << 32 | pid as u64, Ordering::SeqCst);
        })
        .unwrap();
        Fake { exe, handle }
    }

    /// The pid in it, and whether a link's client would send its game to the tray.
    pub fn read(&self) -> (u32, bool) {
        with_record(&self.exe, |_, o| o.load(Ordering::SeqCst)).map(|v| (v as u32, (v >> 32) as u32 == TRAY)).unwrap()
    }
}

#[cfg(test)]
impl Drop for Fake {
    fn drop(&mut self) {
        let _ = unsafe { CloseHandle(self.handle) };
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// No window has this handle.
    const GONE: u64 = 0x7FFF_FFF0;

    fn exe(id: &str) -> std::path::PathBuf {
        std::path::PathBuf::from(format!(r"C:\quackblox-test-{}-{id}\RobloxPlayerBeta.exe", std::process::id()))
    }

    #[test]
    fn named_as_roblox_names_it() {
        assert_eq!(name(r"C:\Users\Ana\Roblox\RobloxPlayerBeta.exe"), "C:_Users_Ana_Roblox_RobloxPlayerBeta.exe.shm");
    }

    #[test]
    fn mends_only_a_tray_that_is_gone() {
        // A pid no process has: Windows' pids are multiples of 4.
        let dead = 0x7FFF_FFFD;
        let left = Fake::new(&exe("dead"), GONE, dead, true);
        assert_eq!(mend(&left.exe), Some(dead));
        assert_eq!(left.read(), (dead, false));
        assert_eq!(mend(&left.exe), None, "once is enough");
        // Its process still runs: a tray player still starting or closing.
        let alive = Fake::new(&exe("alive"), GONE, std::process::id(), true);
        assert_eq!((mend(&alive.exe), alive.read().1), (None, true));
        // Its window is there.
        let desktop = unsafe { windows::Win32::UI::WindowsAndMessaging::GetDesktopWindow() }.0 as u64;
        let shown = Fake::new(&exe("shown"), desktop, dead, true);
        assert_eq!((mend(&shown.exe), shown.read().1), (None, true));
        // A player that has not written its window yet, and no record at all.
        let empty = Fake::new(&exe("empty"), 0, 0, false);
        assert_eq!(mend(&empty.exe), None);
        assert_eq!(mend(&exe("none").to_string_lossy()), None);
    }
}
