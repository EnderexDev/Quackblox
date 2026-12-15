import { getIdentifier as appIdentifier } from "@tauri-apps/api/app";
import React from "react";
import ReactDOM from "react-dom/client";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import App from "./App";
import { Setup } from "./components/Setup";
import { WindowStrip } from "./components/WindowControls";
import { startUpdateChecks } from "./update";
import { setLang } from "./i18n";
import { IS_DEV } from "./components/Logo";
import type { Settings } from "./api";
import "./styles/index.css";

// Invented data in place of the Rust side, for tools/ui-shot.mjs. Only a build made with
// VITE_FIXTURE set carries it: without the flag this line and src/fixtures/ are left out. App and
// the kit's WindowControls.tsx are imported above it: neither touches Tauri as it loads.
if (import.meta.env.VITE_FIXTURE) await import("./fixtures");

/**
 * The main window has no Windows frame (tauri.conf.json): a render error would leave it blank,
 * with nothing to move or close it by. Blank as before, with the window's strip (kit).
 */
class MainWindowGuard extends React.Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? <WindowStrip /> : this.props.children;
  }
}

// No browser menu on a right click, except in text fields (cut, copy, paste).
window.addEventListener("contextmenu", (e) => {
  const el = e.target as HTMLElement | null;
  if (!el?.closest("input, textarea")) e.preventDefault();
});

// Quackblox Dev's colours are green (tokens.css).
if (IS_DEV) document.documentElement.classList.add("dev");

/** Quackblox-Setup.exe opens this page in its "setup" window (setup.rs), in place of the app. */
const isSetup = getCurrentWindow().label === "setup";

// body.idle while the window has no focus (minimizing takes it too): endless animations pause
// (app.css) and the polls wait (App.tsx). A window covered by another stays "visible" to
// visibilitychange, so focus is what tells the app nobody is looking at it.
document.body.classList.toggle("idle", !document.hasFocus());
getCurrentWindow()
  .onFocusChanged(({ payload: focused }) => {
    document.body.classList.toggle("idle", !focused);
    window.dispatchEvent(new Event(focused ? "app-focus" : "app-blur"));
  })
  .catch(() => {});
// The main window asks for updates; the installer does not.
if (!isSetup) startUpdateChecks();

const root = ReactDOM.createRoot(document.getElementById("root") as HTMLElement);
// The main window is already on screen (desktop.rs shows it at start): its strip until the app
// draws its own top bar, so it can be moved and closed from the first frame. Same place and size.
if (!isSetup) root.render(<WindowStrip />);
// The language first, so the first frame and the first notices are already in it.
invoke<Settings>("settings_get")
  .then((s) => setLang(s.language))
  .catch(() => {})
  .finally(() =>
    root.render(
      <React.StrictMode>
        {isSetup ? (
          <Setup />
        ) : (
          <MainWindowGuard>
            <App />
          </MainWindowGuard>
        )}
      </React.StrictMode>,
    ),
  );

// A desktop Dev build uses the same Vite output as the official app.
appIdentifier().then((id) => {
  if (!id.endsWith(".dev")) return;
  document.documentElement.classList.add("dev");
  const link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
  if (link) link.href = "/favicon-dev.png";
  document.title = "Quackblox Dev";
}).catch(() => {});
