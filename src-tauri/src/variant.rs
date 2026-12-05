// Which Quackblox this build is: the official app, or a Dev that runs beside it (an installed
// "Quackblox Dev", `npm run app:dev`, tools/dev2.sh, the test rig). Every value that would clash
// between the two on one PC (the multi's lock and handover events, the phone port, the Windows
// startup entry, temp file prefixes) is a function of the variant here, and the running build's
// variant is applied in one place: CURRENT.
//
// OFFICIAL is a release build whose identifier is exactly OFFICIAL_IDENTIFIER. Everything else
// is DEV: any other identifier (".dev", ".dev2", ".rig") and every debug build. When in doubt,
// Dev. The identifier is the one Tauri compiles in, resolved by build.rs from tauri.conf.json
// and the CLI's --config overrides (TAURI_CONFIG), and checked against the context at start
// (`check`), so a build cannot run as the official by a stale value.
//
// The Dev never touches the official's lock: the multi belongs to the official Quackblox. With
// it open, clients the Dev launches open beside the others because the official holds the lock;
// with it closed the Dev has no multi. A Dev given QUACKBLOX_LOCK=<name> runs the whole lock
// machinery on that name, with its own event names.

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Variant {
    Official,
    Dev,
}

/// The official app's identifier (tauri.conf.json).
pub const OFFICIAL_IDENTIFIER: &str = "dev.enderex.quackblox";

/// The official app's exe in its install folder (the crate's name, NSIS's main binary).
pub const OFFICIAL_EXE: &str = "quackblox.exe";

/// The identifier this build was compiled with (build.rs).
pub const IDENTIFIER: &str = env!("QUACKBLOX_IDENTIFIER");

/// The running build's variant.
pub const CURRENT: Variant = of(IDENTIFIER, !cfg!(debug_assertions));

/// Found in the exe's bytes, one or the other, never both: how a built exe is proven to carry its
/// variant without starting it. Kept alive by `check`.
pub const MARKER: &str = match CURRENT {
    Variant::Official => "quackblox-variant-marker:official:end",
    Variant::Dev => "quackblox-variant-marker:dev:end",
};

const fn same(a: &str, b: &str) -> bool {
    let (a, b) = (a.as_bytes(), b.as_bytes());
    if a.len() != b.len() {
        return false;
    }
    let mut i = 0;
    while i < a.len() {
        if a[i] != b[i] {
            return false;
        }
        i += 1;
    }
    true
}

/// The variant of a build with this identifier, `release` when it is not a debug build.
pub const fn of(identifier: &str, release: bool) -> Variant {
    if release && same(identifier, OFFICIAL_IDENTIFIER) { Variant::Official } else { Variant::Dev }
}

/// The machine-wide names of the multi's lock chain (multi.rs) and the installer (setup.rs).
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub struct Names {
    pub updater_waiting: &'static str,
    pub updater_holding: &'static str,
    pub app_waiting: &'static str,
    /// One installer or update window at a time.
    pub setup: &'static str,
}

/// Temp folder names (setup.rs). The official's `clean_up` deletes every file starting with one of
/// its prefixes on each start, so no Dev prefix may start with an official one.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub struct Temp {
    pub updater: &'static str,
    pub holder: &'static str,
    pub install: &'static str,
    pub update: &'static str,
    /// The installer window's WebView2 data folder.
    pub setup_webview: &'static str,
}

impl Temp {
    pub const fn prefixes(self) -> [&'static str; 4] {
        [self.updater, self.holder, self.install, self.update]
    }
}

/// The lock Roblox looks for.
const ROBLOX_LOCK: &str = "ROBLOX_singletonMutex";

impl Variant {
    /// The Windows startup entry's name, the tray tooltip, the installer's folder and shortcut.
    pub const fn app_name(self) -> &'static str {
        match self {
            Variant::Official => "Quackblox",
            Variant::Dev => "Quackblox Dev",
        }
    }

    /// The phone page's port (phone.rs).
    pub const fn phone_port(self) -> u16 {
        match self {
            Variant::Official => 38250,
            Variant::Dev => 38251,
        }
    }

    pub const fn names(self) -> Names {
        match self {
            Variant::Official => Names {
                updater_waiting: "StarX_Quackblox_UpdaterWaiting",
                updater_holding: "StarX_Quackblox_UpdaterHolding",
                app_waiting: "StarX_Quackblox_AppWaiting",
                setup: "StarX_Quackblox_Setup",
            },
            Variant::Dev => Names {
                updater_waiting: "StarX_QuackbloxDev_UpdaterWaiting",
                updater_holding: "StarX_QuackbloxDev_UpdaterHolding",
                app_waiting: "StarX_QuackbloxDev_AppWaiting",
                setup: "StarX_QuackbloxDev_Setup",
            },
        }
    }

    pub const fn temp(self) -> Temp {
        match self {
            Variant::Official => Temp {
                updater: "Quackblox-Updater-",
                holder: "Quackblox-Holder-",
                install: "Quackblox-Install-",
                update: "Quackblox-Update-",
                setup_webview: "Quackblox-Setup-WebView",
            },
            Variant::Dev => Temp {
                updater: "QuackbloxDev-Updater-",
                holder: "QuackbloxDev-Holder-",
                install: "QuackbloxDev-Install-",
                update: "QuackbloxDev-Update-",
                setup_webview: "QuackbloxDev-Setup-WebView",
            },
        }
    }

    /// The multi's lock: Roblox's own for the official (QUACKBLOX_LOCK ignored, as always); for a
    /// Dev only the test lock `test` names, and none without it. A test name that is one of the
    /// official's objects (in any namespace or case) counts as none.
    pub fn lock(self, test: Option<&str>) -> Option<String> {
        match self {
            Variant::Official => Some(ROBLOX_LOCK.into()),
            Variant::Dev => {
                let name = test?.trim();
                let bare = name.rsplit('\\').next().unwrap_or(name);
                let official = Variant::Official.names();
                let taken = [ROBLOX_LOCK, official.updater_waiting, official.updater_holding, official.app_waiting, official.setup];
                let safe = !bare.is_empty() && !taken.iter().any(|t| t.eq_ignore_ascii_case(bare));
                safe.then(|| name.to_string())
            }
        }
    }

    /// The multi's taskkill of every Roblox, automatic or "Fechar agora".
    pub const fn closes_roblox(self) -> bool {
        matches!(self, Variant::Official)
    }

    /// Looks for, downloads and installs a new version.
    pub const fn updates(self) -> bool {
        matches!(self, Variant::Official)
    }

    /// Ctrl+Shift+0 to 9 in a fresh settings file. The Dev's would take the keys from the official.
    pub const fn hotkeys_default(self) -> bool {
        matches!(self, Variant::Official)
    }

    /// QUACKBLOX_LOCK, QUACKBLOX_NO_LAUNCH, QUACKBLOX_HOUR_SECS, QUACKBLOX_REJOIN_ANY.
    pub const fn test_hooks(self) -> bool {
        matches!(self, Variant::Dev)
    }

    /// What the window reads as `window.__QUACKBLOX_VARIANT__`.
    pub const fn front(self) -> &'static str {
        match self {
            Variant::Official => "official",
            Variant::Dev => "dev",
        }
    }

    /// The initialization script that runs before any page script in every window. Tauri runs it
    /// in every webview, the roblox.com ones (site.rs, the login window) included, so it sets the
    /// global only on a page whose origin is one of `origins`, the app's own.
    pub fn init_script(self, origins: &[String]) -> String {
        let origins = serde_json::to_string(origins).expect("origins are strings");
        format!("if ({origins}.includes(window.location.origin)) window.__QUACKBLOX_VARIANT__ = \"{}\";", self.front())
    }
}

/// The origins of the app's own pages: the embedded assets Tauri serves (http or https
/// tauri.localhost on Windows, tauri://localhost elsewhere) and, in `tauri dev` (`dev`), the
/// devUrl. A remote page (roblox.com) or about:blank has none of them.
pub fn app_origins(dev_url: Option<&tauri::Url>, dev: bool) -> Vec<String> {
    let mut origins: Vec<String> = ["http://tauri.localhost", "https://tauri.localhost", "tauri://localhost"].map(String::from).into();
    if let Some(url) = dev_url.filter(|_| dev) {
        origins.push(url.origin().ascii_serialization());
    }
    origins
}

/// The script every window gets: none in a test rig run, whose window takes its look from the
/// page's build mode (import.meta.env.DEV), the plain rig the official's and `win-rig --dev` the
/// Dev's; the variant's otherwise, on the app's own pages only.
pub fn init_script_for(variant: Variant, rig: bool, origins: &[String]) -> Option<String> {
    (!rig).then(|| variant.init_script(origins))
}

/// The variant the settings' defaults follow: the test rig (a Dev build) takes the official's,
/// so its pictures stay what they were.
pub fn looks() -> Variant {
    if crate::rig::on() { Variant::Official } else { CURRENT }
}

/// The multi's lock for this build (QUACKBLOX_LOCK read once).
pub fn lock() -> Option<&'static str> {
    static LOCK: std::sync::OnceLock<Option<String>> = std::sync::OnceLock::new();
    LOCK.get_or_init(|| {
        let test = std::env::var("QUACKBLOX_LOCK").ok().filter(|_| CURRENT.test_hooks());
        CURRENT.lock(test.as_deref())
    })
    .as_deref()
}

/// A Dev that leaves the multi to the official Quackblox (no test lock).
pub fn by_official() -> bool {
    lock().is_none()
}

/// A test hook's variable, read only in a Dev.
pub fn test_var(name: &str) -> Option<std::ffi::OsString> {
    if CURRENT.test_hooks() { std::env::var_os(name) } else { None }
}

/// First thing `run` does, before any service: the identifier this code was compiled for must be
/// the one in the context Tauri compiled (read before rig::prepare rewrites it). False: stop.
pub fn check(context_identifier: &str) -> bool {
    std::hint::black_box(MARKER);
    if context_identifier == IDENTIFIER {
        return true;
    }
    eprintln!("variant: compiled for {IDENTIFIER:?} but the context says {context_identifier:?}; not starting");
    false
}

/// A Tauri plugin that sets `window.__QUACKBLOX_VARIANT__` in the app's own pages (none in a rig
/// run, never on a remote page). `dev_url`: the context's build.devUrl.
pub fn plugin<R: tauri::Runtime>(dev_url: Option<&tauri::Url>) -> tauri::plugin::TauriPlugin<R> {
    let builder = tauri::plugin::Builder::new("quackblox-variant");
    match init_script_for(CURRENT, crate::rig::on(), &app_origins(dev_url, tauri::is_dev())) {
        Some(script) => builder.js_init_script(script).build(),
        None => builder.build(),
    }
}

/// A name as a null-terminated UTF-16 buffer, at compile time (multi.rs's const PCWSTRs). Names
/// are ASCII and shorter than WIDE.
pub const WIDE: usize = 64;
pub const fn wide(s: &str) -> [u16; WIDE] {
    let b = s.as_bytes();
    assert!(b.len() < WIDE, "name too long");
    let mut out = [0u16; WIDE];
    let mut i = 0;
    while i < b.len() {
        assert!(b[i].is_ascii(), "name not ASCII");
        out[i] = b[i] as u16;
        i += 1;
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    const DEV_IDS: [&str; 6] = ["dev.enderex.quackblox.dev", "dev.enderex.quackblox.dev2", "dev.enderex.quackblox.rig", "dev.enderex.quackbloxx", "", "Dev.Enderex.Quackblox"];

    #[test]
    fn the_variant_rule() {
        assert_eq!(of(OFFICIAL_IDENTIFIER, true), Variant::Official);
        assert_eq!(of(OFFICIAL_IDENTIFIER, false), Variant::Dev);
        for id in DEV_IDS {
            assert_eq!(of(id, true), Variant::Dev, "{id}");
            assert_eq!(of(id, false), Variant::Dev, "{id}");
        }
        // A test binary is a debug build.
        assert_eq!(CURRENT, Variant::Dev);
        assert_eq!(MARKER, "quackblox-variant-marker:dev:end");
    }

    /// The official's values, pinned to what 0.8.12 uses: any change here changes the installed app.
    #[test]
    fn official_values_are_todays() {
        let o = Variant::Official;
        assert_eq!(o.app_name(), "Quackblox");
        assert_eq!(o.phone_port(), 38250);
        assert_eq!(o.lock(None).as_deref(), Some("ROBLOX_singletonMutex"));
        // QUACKBLOX_LOCK ignored in the official, as today.
        assert_eq!(o.lock(Some("Test_Lock")).as_deref(), Some("ROBLOX_singletonMutex"));
        assert_eq!(
            o.names(),
            Names {
                updater_waiting: "StarX_Quackblox_UpdaterWaiting",
                updater_holding: "StarX_Quackblox_UpdaterHolding",
                app_waiting: "StarX_Quackblox_AppWaiting",
                setup: "StarX_Quackblox_Setup",
            }
        );
        assert_eq!(
            o.temp(),
            Temp {
                updater: "Quackblox-Updater-",
                holder: "Quackblox-Holder-",
                install: "Quackblox-Install-",
                update: "Quackblox-Update-",
                setup_webview: "Quackblox-Setup-WebView",
            }
        );
        assert!(o.closes_roblox());
        assert!(o.updates());
        assert!(o.hotkeys_default());
        assert!(!o.test_hooks());
        assert_eq!(o.front(), "official");
    }

    #[test]
    fn dev_values_stay_off_the_officials() {
        let (d, o) = (Variant::Dev, Variant::Official);
        assert_eq!(d.app_name(), "Quackblox Dev");
        assert_eq!(d.phone_port(), 38251);
        assert!(!d.closes_roblox());
        assert!(!d.updates());
        assert!(!d.hotkeys_default());
        assert!(d.test_hooks());
        assert_eq!(d.front(), "dev");
        // No lock without a test name, and never one of the official's objects.
        assert_eq!(d.lock(None), None);
        assert_eq!(d.lock(Some("Quackblox_Test")).as_deref(), Some("Quackblox_Test"));
        let on = o.names();
        for bad in [
            "",
            "  ",
            "ROBLOX_singletonMutex",
            "roblox_singletonmutex",
            "Local\\ROBLOX_singletonMutex",
            "Global\\ROBLOX_singletonMutex",
            on.updater_waiting,
            on.updater_holding,
            on.app_waiting,
            on.setup,
            "Local\\StarX_Quackblox_AppWaiting",
        ] {
            assert_eq!(d.lock(Some(bad)), None, "{bad:?}");
        }
        // Every kernel object name apart.
        let dn = d.names();
        let official: Vec<&str> = vec![ROBLOX_LOCK, on.updater_waiting, on.updater_holding, on.app_waiting, on.setup];
        for name in [dn.updater_waiting, dn.updater_holding, dn.app_waiting, dn.setup] {
            assert!(official.iter().all(|o| !o.eq_ignore_ascii_case(name)), "{name}");
        }
        // Temp names: none equal, and no Dev name the official's clean_up would sweep.
        let (dt, ot) = (d.temp(), o.temp());
        let dev_names = [dt.updater, dt.holder, dt.install, dt.update, dt.setup_webview];
        let official_names = [ot.updater, ot.holder, ot.install, ot.update, ot.setup_webview, "Quackblox-Updater.exe"];
        for dn in dev_names {
            for on in official_names {
                assert!(!dn.eq_ignore_ascii_case(on), "{dn} {on}");
                assert!(!dn.to_ascii_lowercase().starts_with(&on.to_ascii_lowercase()), "{dn} starts with {on}");
            }
        }
        for dn in dt.prefixes() {
            for op in ot.prefixes() {
                assert!(!op.to_ascii_lowercase().starts_with(&dn.to_ascii_lowercase()), "{op} starts with {dn}");
            }
        }
    }

    #[test]
    fn init_script_per_case() {
        let built = app_origins(None, false);
        // Official and Dev: the variant's value, on the app's own origins only.
        const GUARD: &str = r#"if (["http://tauri.localhost","https://tauri.localhost","tauri://localhost"].includes(window.location.origin)) "#;
        assert_eq!(init_script_for(Variant::Official, false, &built), Some(format!(r#"{GUARD}window.__QUACKBLOX_VARIANT__ = "official";"#)));
        assert_eq!(init_script_for(Variant::Dev, false, &built), Some(format!(r#"{GUARD}window.__QUACKBLOX_VARIANT__ = "dev";"#)));
        // A rig run (a Dev build, plain or win-rig --dev): no script, the page's build mode decides.
        assert_eq!(init_script_for(Variant::Dev, true, &built), None);
        assert_eq!(init_script_for(Variant::Official, true, &built), None);
    }

    /// The global never reaches a remote page: roblox.com's windows (site.rs, the login) get the
    /// same plugin script, and its guard leaves them alone.
    #[test]
    fn app_origins_only() {
        let dev_url: tauri::Url = "http://localhost:1420".parse().unwrap();
        let built = app_origins(Some(&dev_url), false);
        assert_eq!(built, ["http://tauri.localhost", "https://tauri.localhost", "tauri://localhost"]);
        // `tauri dev` serves the page from the devUrl; a built app never does.
        let dev = app_origins(Some(&dev_url), true);
        assert_eq!(dev.last().map(String::as_str), Some("http://localhost:1420"));
        assert_eq!(app_origins(None, true), built);
        for remote in ["https://www.roblox.com", "https://roblox.com", "https://auth.roblox.com", "null", "about:blank", "http://tauri.localhost.roblox.com"] {
            assert!(!dev.iter().any(|o| o == remote), "{remote}");
        }
    }

    #[test]
    fn the_check() {
        assert!(check(IDENTIFIER));
        assert!(!check("dev.enderex.quackblox.other"));
    }

    #[test]
    fn wide_names() {
        let w = wide("StarX_Quackblox_AppWaiting");
        let s: Vec<u16> = "StarX_Quackblox_AppWaiting".encode_utf16().collect();
        assert_eq!(&w[..s.len()], &s[..]);
        assert_eq!(w[s.len()], 0);
    }
}
