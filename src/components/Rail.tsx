// The icon rail: one button per screen, Settings at the bottom. Each carries data-screen (the
// test rig's --screen step clicks it), its name as aria-label and a tooltip of its own.
import { useT } from "../i18n";
import { screenName, useApp, type ScreenId } from "../state";
import { BarsIcon, EyeIcon, GearIcon, PlayIcon, UsersIcon } from "./icons";

const ICONS: Record<ScreenId, (p: { size?: number }) => React.ReactNode> = {
  play: PlayIcon,
  groups: UsersIcon,
  watch: EyeIcon,
  hours: BarsIcon,
  settings: GearIcon,
};

export function Rail() {
  const t = useT();
  const app = useApp();
  const item = (s: ScreenId) => {
    const Icon = ICONS[s];
    const on = app.screen === s;
    return (
      <button key={s} className={`rail-btn ${on ? "on" : ""}`} data-screen={s} aria-label={screenName(t, s)} aria-current={on ? "page" : undefined} onClick={() => app.setScreen(s)}>
        <Icon size={19} />
        <span className="rail-tip" aria-hidden>
          {screenName(t, s)}
        </span>
      </button>
    );
  };
  return (
    <nav className="rail panel kit-panel" aria-label={t.railLabel}>
      {(["play", "groups", "watch", "hours"] as const).map(item)}
      <span className="rail-grow" />
      {item("settings")}
    </nav>
  );
}
