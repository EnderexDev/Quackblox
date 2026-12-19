import { useT } from "../i18n";
import { screenName, useApp, type ScreenId } from "../state";
import { EyeIcon, GearIcon } from "./icons";

export function Tabs() {
  const t = useT();
  const app = useApp();
  const item = (s: ScreenId) => {
    const name = screenName(t, s);
    return (
      <button key={s} data-screen={s} aria-label={name} title={name}
        aria-current={app.screen === s ? "page" : undefined} onClick={() => app.setScreen(s)}>
        {s === "watch" ? <EyeIcon size={16} /> : s === "settings" ? <GearIcon size={16} /> : name}
      </button>
    );
  };
  return (
    <nav className="tabs" aria-label={t.railLabel}>
      {(["play", "groups", "hours", "watch", "settings"] as const).map(item)}
    </nav>
  );
}
