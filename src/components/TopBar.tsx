// The top bar: the logo, "Quackblox / <screen>" with what the clients are doing, the multi's pill
// and the command palette. `end` is the slot at the right for the window's own buttons (the title
// bar task mounts WindowControls there; the bar keeps room for them until then).
import type { ReactNode } from "react";
import { useT } from "../i18n";
import { screenName, useApp } from "../state";
import { CommandIcon } from "./icons";
import { APP_NAME, Logo } from "./Logo";
import { MultiPill } from "./MultiPill";

export function TopBar({ end }: { end?: ReactNode }) {
  const t = useT();
  const app = useApp();
  return (
    <header className="topbar">
      <Logo size={26} />
      <div className="topbar-title">
        <span className="topbar-crumb">
          {APP_NAME} / <b>{screenName(t, app.screen)}</b>
        </span>
        <span className={`topbar-mood ${app.mood}`} title={app.moodText}>
          {app.moodText}
        </span>
      </div>
      <MultiPill active={app.multi} autoClose={app.autoClose} stuck={app.stuck} />
      <span className="topbar-grow" />
      <button className="kit-icon-btn palette-btn" onClick={app.openPalette} title={t.paletteButton} aria-label={t.paletteButton}>
        <CommandIcon size={16} />
      </button>
      <div className="topbar-end">{end}</div>
    </header>
  );
}
