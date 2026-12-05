// The app's identifier, resolved the way tauri-build and generate_context! resolve it
// (tauri.conf.json, then tauri.windows.conf.json, then the CLI's --config overrides merged from
// TAURI_CONFIG), and handed to the code as QUACKBLOX_IDENTIFIER (src/variant.rs). The value is
// checked against the compiled context at start, so a difference stops the app; anything this
// script cannot read stops the build instead of guessing.
use std::path::Path;

fn identifier_in(value: &serde_json::Value, from: &str) -> Option<String> {
    match value.get("identifier") {
        None => None,
        Some(serde_json::Value::String(s)) => Some(s.clone()),
        Some(other) => panic!("quackblox build: \"identifier\" in {from} is not a string: {other}"),
    }
}

fn read(path: &Path) -> serde_json::Value {
    let text = std::fs::read_to_string(path).unwrap_or_else(|e| panic!("quackblox build: cannot read {}: {e}", path.display()));
    serde_json::from_str(&text).unwrap_or_else(|e| panic!("quackblox build: cannot parse {}: {e}", path.display()))
}

fn identifier() -> String {
    println!("cargo:rerun-if-env-changed=TAURI_CONFIG");
    println!("cargo:rerun-if-changed=tauri.conf.json");
    // Tauri also reads json5 and toml configs: none here, and one appearing must not go unseen.
    for other in ["tauri.conf.json5", "Tauri.toml", "tauri.windows.conf.json5", "Tauri.windows.toml"] {
        assert!(!Path::new(other).exists(), "quackblox build: {other} is not read by build.rs");
    }
    let mut id = identifier_in(&read(Path::new("tauri.conf.json")), "tauri.conf.json").expect("quackblox build: tauri.conf.json has no identifier");
    let platform = Path::new("tauri.windows.conf.json");
    // Only when it exists, as tauri-build does: a missing file marks the crate dirty on every build.
    if platform.exists() {
        println!("cargo:rerun-if-changed=tauri.windows.conf.json");
        if let Some(v) = identifier_in(&read(platform), "tauri.windows.conf.json") {
            id = v;
        }
    }
    if let Ok(env) = std::env::var("TAURI_CONFIG") {
        let patch: serde_json::Value = serde_json::from_str(&env).unwrap_or_else(|e| panic!("quackblox build: TAURI_CONFIG is not JSON: {e}"));
        if let Some(v) = identifier_in(&patch, "TAURI_CONFIG") {
            id = v;
        }
    }
    id
}

fn main() {
    let id = identifier();
    println!("cargo:rustc-env=QUACKBLOX_IDENTIFIER={id}");
    tauri_build::build()
}
