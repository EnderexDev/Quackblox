// Tauri's deep drag region skips the buttons in the title bar.
import { Tabs } from "./Rail";
import { useT } from "../i18n";
import { useApp } from "../state";
import { CommandIcon } from "./icons";
import { APP_NAME, Logo } from "./Logo";
import { MultiPill } from "./MultiPill";
import { WindowControls } from "./WindowControls";

export function TopBar() {
  const t = useT();
  const app = useApp();
  return (
    <header className="topbar" data-tauri-drag-region="deep">
      <div className="topbar-brand">
        <Logo size={23} />
        <div className="topbar-title">
          <span className="topbar-crumb">
            {APP_NAME}
          </span>
          <span className={`topbar-mood ${app.mood}`} title={app.moodText}>
            {app.moodText}
          </span>
        </div>
        <MultiPill active={app.multi} autoClose={app.autoClose} stuck={app.stuck} byOfficial={app.byOfficial} />
      </div>
      <Tabs />
      <div className="topbar-tools" data-tauri-drag-region="deep">
        <button className="kit-icon-btn palette-btn" onClick={app.openPalette} title={t.paletteButton} aria-label={t.paletteButton}>
          <CommandIcon size={16} />
        </button>
        {/* Its own drag region too: WindowLayer finds the bar by the unbroken run of them from the
            buttons up (kit, WindowControls.tsx). */}
        <div className="topbar-end" data-tauri-drag-region>
          <WindowControls />
        </div>
      </div>
    </header>
  );
}
