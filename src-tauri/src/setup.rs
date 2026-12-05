// Quackblox's own installer and update window, adapted from Quackify's (its branch
// t3/quackify-self-update, setup.rs). The NSIS installer Tauri builds still does the installing
// (files, registry, uninstaller, shortcuts), run silently under a window in Quackblox's look.
// - Quackblox-Setup.exe is quackblox.exe with the NSIS installer appended and a trailer saying
//   how long it is (scripts/build-setup.mjs): finding it in its own file, the exe opens the
//   installer window instead of the app.
// - An update: the app copies itself to the temp folder as Quackblox-Updater.exe, starts it with
//   --quackblox-update and closes. The copy downloads the update (its signature checked against
//   tauri.conf.json's key), runs NSIS with /UPDATE /R, and NSIS opens the new Quackblox. From
//   the temp folder, because NSIS overwrites the install folder, and by another name, because
//   NSIS closes the Quackblox running from the install folder before it starts.
use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};

use serde::Serialize;
use tauri::ipc::Channel;
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};

pub const LABEL: &str = "setup";
/// The end of Quackblox-Setup.exe: the installer's length (u64, little endian), then this.
const MAGIC: &[u8; 8] = b"QBSETUP1";
/// The install folder, its registry key and the desktop shortcut: "Quackblox" in the official.
const NAME: &str = crate::variant::CURRENT.app_name();
/// The NSIS script's binary (the crate's name).
const BINARY: &str = "quackblox.exe";
const UPDATE_ARG: &str = "--quackblox-update";
/// The temp names, each the Dev's own (variant.rs): the official's clean_up sweeps its prefixes.
const TEMP: crate::variant::Temp = crate::variant::CURRENT.temp();
/// The temp copy that runs an update: this, a random id, ".exe".
const UPDATER_PREFIX: &str = TEMP.updater;
/// The temp copy that keeps the multi's lock with Quackblox closed: this, a random id, ".exe".
const HOLDER_PREFIX: &str = TEMP.holder;

pub enum Mode {
    /// Quackblox-Setup.exe: the installer starts this many bytes from the end of the exe.
    Install { offset: u64, len: u64 },
    /// The temp copy, updating the Quackblox installed in `dir`.
    Update { dir: PathBuf },
}

/// What this start of the exe is for, read before anything else starts.
pub fn mode() -> Option<Mode> {
    let args: Vec<String> = std::env::args().collect();
    if let Some(i) = args.iter().position(|a| a == UPDATE_ARG) {
        return args.get(i + 1).map(|dir| Mode::Update { dir: PathBuf::from(dir) });
    }
    let exe = std::env::current_exe().ok()?;
    let mut file = File::open(exe).ok()?;
    let size = file.metadata().ok()?.len();
    if size < 16 {
        return None;
    }
    let mut tail = [0u8; 16];
    file.seek(SeekFrom::End(-16)).ok()?;
    file.read_exact(&mut tail).ok()?;
    if &tail[8..] != MAGIC {
        return None;
    }
    let len = u64::from_le_bytes(tail[..8].try_into().ok()?);
    // size >= 16 here, so the subtraction cannot wrap whatever the trailer claims.
    (len > 0 && len <= size - 16).then(|| Mode::Install { offset: size - 16 - len, len })
}

/// Runs the installer window in place of the app: no tray, multi or single instance.
pub fn run(mut context: tauri::Context<tauri::Wry>, mode: Mode) {
    // One installer or update window at a time: a second would share its WebView2 folder and
    // could run a second NSIS. The handle lives as long as this process.
    const SETUP: &[u16; crate::variant::WIDE] = &crate::variant::wide(crate::variant::CURRENT.names().setup);
    // A Dev never updates itself (variant.rs): its update window does not open.
    if let Mode::Update { .. } = mode {
        if !crate::variant::CURRENT.updates() {
            return;
        }
    }
    let _one = unsafe { windows::Win32::System::Threading::CreateMutexW(None, true, windows::core::PCWSTR(SETUP.as_ptr())) };
    if unsafe { windows::Win32::Foundation::GetLastError() } == windows::Win32::Foundation::ERROR_ALREADY_EXISTS {
        return;
    }
    // Before anything slower: the app that started this window closes as soon as it hears this
    // one is waiting for the lock its Roblox clients need (multi.rs).
    if let Mode::Update { .. } = mode {
        crate::multi::bridge();
    }
    context.config_mut().app.windows.clear();
    tauri::Builder::default()
        .plugin(crate::variant::plugin(context.config().build.dev_url.as_ref()))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(mode)
        .setup(|app| {
            // The language the app was left in (settings.rs), for this window's texts.
            crate::settings::load(app.handle());
            // Its own WebView2 data: the install may run while Quackblox is open.
            let data = std::env::temp_dir().join(TEMP.setup_webview);
            WebviewWindowBuilder::new(app, LABEL, WebviewUrl::App("index.html".into()))
                .title(NAME)
                .inner_size(560.0, 440.0)
                .resizable(false)
                .maximizable(false)
                .decorations(false)
                .center()
                .background_color(tauri::window::Color(10, 10, 12, 255))
                .data_directory(data)
                .build()?;
            Ok(())
        })
        // While NSIS runs, Alt+F4 does not close the window: closing would end this process
        // under a running install and leave its temp copy behind.
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                if INSTALLING.load(Ordering::SeqCst) {
                    api.prevent_close();
                } else if crate::multi::holding_for_clients() {
                    // Alt+F4 after an update that failed: the way of setup_close, off this thread.
                    api.prevent_close();
                    let app = window.app_handle().clone();
                    std::thread::spawn(move || {
                        crate::multi::keep_for_clients();
                        app.exit(0);
                    });
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            setup_info,
            crate::settings::settings_get,
            setup_installed,
            setup_pick_folder,
            setup_install,
            setup_update,
            setup_launch,
            setup_close
        ])
        .run(context)
        .expect("error while running the Quackblox installer");
}

#[derive(Serialize)]
pub struct Info {
    /// "install" or "update".
    mode: &'static str,
    /// The version this installer carries; "" for an update, which learns it from GitHub.
    version: String,
    /// Where it installs: the folder of an earlier install, or the NSIS default.
    dir: String,
    /// Quackblox is already there (the button says Atualizar instead of Instalar).
    installed: bool,
}

#[tauri::command]
fn setup_info(app: AppHandle) -> Info {
    let (kind, version, dir) = match app.state::<Mode>().inner() {
        Mode::Install { .. } => ("install", app.package_info().version.to_string(), default_dir()),
        Mode::Update { dir } => ("update", String::new(), dir.clone()),
    };
    Info { mode: kind, version, installed: dir.join(BINARY).exists(), dir: dir.display().to_string() }
}

/// The folder of the last install (the key NSIS writes), or %LOCALAPPDATA%\Quackblox.
fn default_dir() -> PathBuf {
    use winreg::RegKey;
    use winreg::enums::HKEY_CURRENT_USER;
    if let Ok(key) = RegKey::predef(HKEY_CURRENT_USER).open_subkey(format!("Software\\enderex\\{NAME}")) {
        if let Ok(dir) = key.get_value::<String, _>("") {
            if !dir.is_empty() {
                return PathBuf::from(dir);
            }
        }
    }
    let local = std::env::var_os("LOCALAPPDATA").map(PathBuf::from).unwrap_or_else(std::env::temp_dir);
    local.join(NAME)
}

#[tauri::command]
fn setup_installed(dir: String) -> bool {
    Path::new(&dir).join(BINARY).exists()
}

#[tauri::command]
async fn setup_pick_folder(app: AppHandle) -> Option<String> {
    use tauri_plugin_dialog::DialogExt;
    let dialog = app.dialog().clone();
    tauri::async_runtime::spawn_blocking(move || dialog.file().set_title(tr!("Onde instalar o Quackblox", "Where to install Quackblox")).blocking_pick_folder())
        .await
        .ok()
        .flatten()
        .and_then(|p| p.into_path().ok())
        // NSIS puts the files straight in the folder given: a Quackblox folder inside the one picked.
        // Windows folder names ignore case: "quackblox" picked is the install folder itself.
        .map(|p| {
            let is_ours = p.file_name().and_then(|n| n.to_str()).is_some_and(|n| n.eq_ignore_ascii_case(NAME));
            if is_ours { p } else { p.join(NAME) }
        })
        .map(|p| p.display().to_string())
}

/// Installs from the installer inside this exe. `desktop`: keep the desktop shortcut NSIS makes.
#[tauri::command]
async fn setup_install(app: AppHandle, dir: String, desktop: bool) -> Result<(), String> {
    let (offset, len) = match app.state::<Mode>().inner() {
        Mode::Install { offset, len } => (*offset, *len),
        Mode::Update { .. } => return Err(tr!("isto não é um instalador", "this is not an installer")),
    };
    let shortcut = desktop_shortcut();
    let busy = Busy::claim()?;
    let result = tauri::async_runtime::spawn_blocking(move || {
        // A name nobody can guess ahead, so no one holds the file open before it is written.
        let installer = std::env::temp_dir().join(format!("{}{}.exe", TEMP.install, uuid::Uuid::new_v4()));
        let bytes = extract(offset, len)?;
        install_from(&installer, &bytes, &[], Path::new(&dir))?;
        // Silent NSIS always makes the desktop shortcut (/NS would skip the Start menu's too).
        // Switched off, there is none afterwards, even one an earlier install made.
        if !desktop {
            if let Some(p) = shortcut {
                let _ = std::fs::remove_file(p);
            }
        }
        Ok(())
    })
    .await;
    drop(busy);
    result.map_err(|e| e.to_string())?
}

/// True while an install or update runs: the window will not close, and a second one is refused.
static INSTALLING: AtomicBool = AtomicBool::new(false);

/// Holds INSTALLING for one install or update, and lets it go however that ends.
struct Busy;

impl Busy {
    fn claim() -> Result<Busy, String> {
        INSTALLING
            .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
            .map(|_| Busy)
            .map_err(|_| tr!("já tem uma instalação rodando", "an install is already running"))
    }
}

impl Drop for Busy {
    fn drop(&mut self) {
        INSTALLING.store(false, Ordering::SeqCst);
    }
}

fn extract(offset: u64, len: u64) -> Result<Vec<u8>, String> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let mut from = File::open(exe).map_err(|e| e.to_string())?;
    from.seek(SeekFrom::Start(offset)).map_err(|e| e.to_string())?;
    let mut bytes = Vec::with_capacity(len as usize);
    from.take(len).read_to_end(&mut bytes).map_err(|e| tr!("não consegui ler o instalador: {e}", "couldn't read the installer: {e}"))?;
    Ok(bytes)
}

/// Writes `bytes` to a new file at `path` and hands back a handle that holds it: created new
/// (it fails on anything put there first) and written shared for reading only, then reopened
/// without following links (a link swapped in is refused), shared for reading only, so nothing
/// can write, rename or delete it while the handle lives (Windows still runs it), and checked
/// against `bytes`. On any failure the file is gone.
fn write_held(path: &Path, bytes: &[u8]) -> Result<File, String> {
    use std::io::Write;
    use std::os::windows::fs::OpenOptionsExt;
    const FILE_FLAG_OPEN_REPARSE_POINT: u32 = 0x0020_0000;
    let held = (|| {
        let mut file = std::fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .share_mode(0x1)
            .open(path)
            .map_err(|e| tr!("não consegui gravar o arquivo: {e}", "couldn't write the file: {e}"))?;
        file.write_all(bytes).map_err(|e| tr!("não consegui gravar o arquivo: {e}", "couldn't write the file: {e}"))?;
        drop(file);
        let mut held = std::fs::OpenOptions::new()
            .read(true)
            .share_mode(0x1)
            .custom_flags(FILE_FLAG_OPEN_REPARSE_POINT)
            .open(path)
            .map_err(|e| tr!("não consegui abrir o arquivo: {e}", "couldn't open the file: {e}"))?;
        let meta = held.metadata().map_err(|e| e.to_string())?;
        if !meta.is_file() || meta.file_type().is_symlink() {
            return Err(tr!("o arquivo virou um atalho antes de rodar", "the file turned into a link before it ran"));
        }
        // A different size is a different file: refused before reading, and never read past
        // the expected size, whatever was put there.
        if meta.len() != bytes.len() as u64 {
            return Err(tr!("o arquivo mudou no disco antes de rodar", "the file changed on disk before it ran"));
        }
        let mut on_disk = Vec::with_capacity(bytes.len());
        (&mut held).take(bytes.len() as u64 + 1).read_to_end(&mut on_disk).map_err(|e| tr!("não consegui ler o arquivo: {e}", "couldn't read the file: {e}"))?;
        if on_disk != bytes {
            return Err(tr!("o arquivo mudou no disco antes de rodar", "the file changed on disk before it ran"));
        }
        Ok(held)
    })();
    if held.is_err() {
        let _ = std::fs::remove_file(path);
    }
    held
}

/// Writes `bytes` to `path` and runs them as NSIS, the file held from the check to the end of
/// the run (write_held), then deleted.
fn install_from(path: &Path, bytes: &[u8], flags: &[&str], dir: &Path) -> Result<(), String> {
    let held = write_held(path, bytes)?;
    let result = run_nsis(path, flags, dir);
    drop(held);
    let _ = std::fs::remove_file(path);
    result
}

/// Runs NSIS silently into `dir` and waits for it.
fn run_nsis(installer: &Path, flags: &[&str], dir: &Path) -> Result<(), String> {
    use std::os::windows::process::CommandExt;
    // /D= has to be the last argument and unquoted, spaces and all: NSIS reads the rest of the
    // line as the folder. raw_arg keeps Rust from quoting it.
    let status = Command::new(installer)
        .arg("/S")
        .args(flags)
        .raw_arg(format!("/D={}", dir.display()))
        .status()
        .map_err(|e| tr!("não consegui iniciar o instalador: {e}", "couldn't start the installer: {e}"))?;
    if status.success() {
        Ok(())
    } else {
        Err(tr!("o instalador parou com o código {}", "the installer stopped with code {}", status.code().unwrap_or(-1)))
    }
}

fn desktop_shortcut() -> Option<PathBuf> {
    use windows::Win32::System::Com::CoTaskMemFree;
    use windows::Win32::UI::Shell::{FOLDERID_Desktop, KF_FLAG_DEFAULT, SHGetKnownFolderPath};
    unsafe {
        let path = SHGetKnownFolderPath(&FOLDERID_Desktop, KF_FLAG_DEFAULT, None).ok()?;
        let desktop = path.to_string().ok();
        CoTaskMemFree(Some(path.0 as _));
        desktop.map(|d| PathBuf::from(d).join(format!("{NAME}.lnk")))
    }
}

/// Opens the Quackblox installed in `dir` and closes this window, once that Quackblox waits
/// for the lock this window may hold (an update that failed).
#[tauri::command]
async fn setup_launch(app: AppHandle, dir: String) -> Result<(), String> {
    Command::new(Path::new(&dir).join(BINARY))
        .spawn()
        .map_err(|e| tr!("não consegui abrir o Quackblox: {e}", "couldn't open Quackblox: {e}"))?;
    let _ = tauri::async_runtime::spawn_blocking(crate::multi::hand_over).await;
    app.exit(0);
    Ok(())
}

/// Closes this window. After an update that failed, the lock it holds for the Roblox clients
/// goes to the holder first (multi::keep_for_clients).
#[tauri::command]
async fn setup_close(app: AppHandle) {
    let _ = tauri::async_runtime::spawn_blocking(crate::multi::keep_for_clients).await;
    app.exit(0);
}

#[derive(Clone, Serialize)]
#[serde(tag = "stage", rename_all = "lowercase")]
pub enum Progress {
    Found { version: String },
    Downloading { percent: Option<u8> },
    Installing,
}

/// The update window's whole job: the newest version from GitHub, downloaded and checked, then
/// installed over the folder; NSIS opens the new Quackblox and this window closes.
#[tauri::command]
async fn setup_update(app: AppHandle, progress: Channel<Progress>) -> Result<(), String> {
    use tauri_plugin_updater::UpdaterExt;
    let dir = match app.state::<Mode>().inner() {
        Mode::Update { dir } => dir.clone(),
        Mode::Install { .. } => return Err(tr!("isto não é uma atualização", "this is not an update")),
    };
    if !crate::variant::CURRENT.updates() {
        return Err(tr!("o Quackblox Dev não se atualiza", "Quackblox Dev does not update itself"));
    }
    // From the check on: a second click waits for this one instead of starting another.
    let busy = Busy::claim()?;
    let update = app
        .updater()
        .map_err(|e| e.to_string())?
        .check()
        .await
        .map_err(|e| e.to_string())?
        .ok_or_else(|| tr!("o Quackblox já está na versão mais nova", "Quackblox is already on the newest version"))?;
    let _ = progress.send(Progress::Found { version: update.version.clone() });
    // Some(None): a download whose size the server did not give, shown without a number.
    let (mut got, mut shown) = (0u64, None::<Option<u8>>);
    let bytes = update
        .download(
            |chunk, total| {
                got += chunk as u64;
                let percent = total.filter(|t| *t > 0).map(|t| (got * 100 / t).min(100) as u8);
                // Only when the number shown moves: thousands of chunks.
                if shown != Some(percent) {
                    shown = Some(percent);
                    let _ = progress.send(Progress::Downloading { percent });
                }
            },
            || {},
        )
        .await
        .map_err(|e| e.to_string())?;
    let _ = progress.send(Progress::Installing);
    let result = tauri::async_runtime::spawn_blocking(move || {
        let installer = std::env::temp_dir().join(format!("{}{}.exe", TEMP.update, uuid::Uuid::new_v4()));
        install_from(&installer, &bytes, &["/UPDATE", "/R"], &dir)?;
        // NSIS opened the new Quackblox: this window leaves once it waits for the lock.
        crate::multi::hand_over();
        Ok::<(), String>(())
    })
    .await;
    drop(busy);
    result.map_err(|e| e.to_string())??;
    app.exit(0);
    Ok(())
}

/// From the app: hands the update to a copy of this exe in the temp folder and quits, once the
/// copy waits for the multi's lock (the Roblox clients close when it is left free, multi.rs).
#[tauri::command]
pub async fn update_in_window(app: AppHandle) -> Result<(), String> {
    // Before anything is copied: a Dev would run the official's installer over itself.
    if !crate::variant::CURRENT.updates() {
        return Err(tr!("o Quackblox Dev não se atualiza", "Quackblox Dev does not update itself"));
    }
    let bridge = crate::multi::before_update();
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let dir = exe.parent().ok_or_else(|| tr!("sem pasta de instalação", "no install folder"))?.to_path_buf();
    // A name nobody can guess ahead, held from the check until the copy has started
    // (write_held); clean_up deletes it after the update.
    let copy = std::env::temp_dir().join(format!("{UPDATER_PREFIX}{}.exe", uuid::Uuid::new_v4()));
    let bytes = std::fs::read(&exe).map_err(|e| tr!("não consegui copiar o Quackblox pra atualizar: {e}", "couldn't copy Quackblox to update it: {e}"))?;
    let held = write_held(&copy, &bytes).map_err(|e| tr!("não consegui copiar o Quackblox pra atualizar: {e}", "couldn't copy Quackblox to update it: {e}"))?;
    let started = Command::new(&copy).arg(UPDATE_ARG).arg(&dir).spawn();
    drop(held);
    if let Err(e) = started {
        let _ = std::fs::remove_file(&copy);
        return Err(tr!("não consegui iniciar a atualização: {e}", "couldn't start the update: {e}"));
    }
    if let Some(wait) = bridge {
        let _ = tauri::async_runtime::spawn_blocking(wait).await;
    }
    crate::desktop::quit(&app);
    Ok(())
}

/// Starts the copy that keeps the multi's lock with Quackblox closed (multi::run_holder). A copy
/// in the temp folder, like the updater's: an update closes the Quackblox running from the
/// install folder and writes over its exe, and the holder may still be running then.
pub fn start_holder() -> Result<(), String> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let copy = std::env::temp_dir().join(format!("{HOLDER_PREFIX}{}.exe", uuid::Uuid::new_v4()));
    let bytes = std::fs::read(&exe).map_err(|e| e.to_string())?;
    let held = write_held(&copy, &bytes)?;
    let started = Command::new(&copy).arg(crate::multi::HOLD_ARG).spawn();
    drop(held);
    started.map(|_| ()).map_err(|e| {
        let _ = std::fs::remove_file(&copy);
        e.to_string()
    })
}

/// The updater copies a past update left in the temp folder (one cannot delete its own file).
/// Tried at start and again a minute later: NSIS's /R opens this app while the copy that ran it
/// may still be closing.
pub fn clean_up() {
    let sweep = || {
        let Ok(entries) = std::fs::read_dir(std::env::temp_dir()) else { return };
        for e in entries.flatten() {
            let name = e.file_name().to_string_lossy().into_owned();
            // "Quackblox-Updater.exe": the fixed name 0.2.0 and 0.2.1 used.
            // Also the NSIS copies an install or update killed midway left behind.
            // A holder still running is in use and stays: the minute's sweep or a later start
            // gets it.
            // A Dev sweeps only its own prefixes.
            let ours = TEMP.prefixes().iter().any(|p| name.starts_with(p));
            let old_fixed = crate::variant::CURRENT == crate::variant::Variant::Official && name == "Quackblox-Updater.exe";
            if (ours && name.ends_with(".exe")) || old_fixed {
                let _ = std::fs::remove_file(e.path());
            }
        }
    };
    sweep();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_secs(60));
        sweep();
    });
}
