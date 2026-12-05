// The top bar: the logo, "Quackblox / <screen>" with what the clients are doing, the multi's pill,
// the command palette and the window's own buttons. It is also the window's title bar (decorations
// off in tauri.conf.json): the whole bar drags the window and a double click maximizes it, except
// on a button ("deep" region: Tauri's drag script skips buttons, links and inputs on the way up).
import { useT } from "../i18n";
import { screenName, useApp } from "../state";
import { CommandIcon } from "./icons";
import { APP_NAME, Logo } from "./Logo";
import { MultiPill } from "./MultiPill";
import { WindowControls } from "./WindowControls";

export function TopBar() {
  const t = useT();
  const app = useApp();
  return (
    <header className="topbar" data-tauri-drag-region="deep">
      <Logo size={26} />
      <div className="topbar-title">
        <span className="topbar-crumb">
          {APP_NAME} / <b>{screenName(t, app.screen)}</b>
        </span>
        <span className={`topbar-mood ${app.mood}`} title={app.moodText}>
          {app.moodText}
        </span>
      </div>
      <MultiPill active={app.multi} autoClose={app.autoClose} stuck={app.stuck} byOfficial={app.byOfficial} />
      <span className="topbar-grow" />
      <button className="kit-icon-btn palette-btn" onClick={app.openPalette} title={t.paletteButton} aria-label={t.paletteButton}>
        <CommandIcon size={16} />
      </button>
      {/* Its own drag region too: WindowLayer finds the bar by the unbroken run of them from the
          buttons up (kit, WindowControls.tsx). */}
      <div className="topbar-end" data-tauri-drag-region>
        <WindowControls />
      </div>
    </header>
  );
}
