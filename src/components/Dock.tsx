// The dock: the loose panel at the bottom with the open Roblox windows, on every screen while at
// least one is open. How many, one pill per account with a window (a click brings it forward),
// and the buttons of the windows: grid, minimize the others, the live screens, the saved places
// and close all (two clicks). It was the bar over the account cards.
import { useEffect, useState } from "react";
import { api } from "../api";
import { useT } from "../i18n";
import { useApp } from "../state";
import { notify, toast } from "../toast";
import { CloseIcon, GridIcon, MinimizeIcon, PinIcon, ScreenIcon } from "./icons";

export function Dock() {
  const t = useT();
  const app = useApp();
  const [confirm, setConfirm] = useState(false);
  useEffect(() => {
    if (!confirm) return;
    const timer = setTimeout(() => setConfirm(false), 4000);
    return () => clearTimeout(timer);
  }, [confirm]);
  const closeLabel = confirm ? t.closeConfirm : t.closeAll;
  // Three pills or more (a saved place adds a button): the buttons' names give way first (frame.css).
  const crowded = app.screenList.length + (app.clients.places.length > 0 ? 1 : 0) >= 3;
  return (
    <footer className={`dock kit-panel ${crowded ? "crowded" : ""}`} aria-label={t.dockLabel}>
      <span className="live-dot" />
      {/* Short of room, only the number shows (frame.css); the whole text stays for the tooltip,
          the screen reader and the wide dock. */}
      <span className="dock-count" title={t.dockCount(app.windowsOpen)} aria-label={t.dockCount(app.windowsOpen)}>
        <span className="dock-count-full">{t.dockCount(app.windowsOpen)}</span>
        <span className="dock-count-short" aria-hidden>
          {app.windowsOpen}
        </span>
      </span>
      <div className="dock-chips">
        {app.screenList.map((s) => {
          const face = app.avatarOf(s.key);
          return (
            <button key={s.key} className="dock-chip" onClick={() => api.focusClient(s.key).catch(toast)} title={t.dockFocus(s.name)}>
              {face ? <img className="dock-face" src={face} alt="" draggable={false} /> : <span className="dock-face" />}
              <span className="dock-name">{s.name}</span>
            </button>
          );
        })}
      </div>
      <div className="dock-actions">
        <button className="pill-btn ghost small dock-btn" onClick={() => api.grid().then((n) => notify(t.gridDone(n), "info")).catch(toast)} title={t.gridTitle} aria-label={t.dockGrid}>
          <GridIcon size={15} />
          <span className="dock-label">{t.dockGrid}</span>
        </button>
        <button className="pill-btn ghost small dock-btn" disabled={app.windowsOpen < 2} onClick={() => api.minimizeOthers().catch(toast)} title={t.minimizeOthersTitle} aria-label={t.dockMinimize}>
          <MinimizeIcon size={15} />
          <span className="dock-label">{t.dockMinimize}</span>
        </button>
        <button className="pill-btn ghost small dock-btn" onClick={() => app.setScreens(true)} title={t.screensTitle} aria-label={t.screens}>
          <ScreenIcon size={15} />
          <span className="dock-label">{t.screens}</span>
        </button>
        {app.clients.places.length > 0 && (
          <button className="pill-btn ghost small dock-btn" onClick={app.applyPlaces} title={t.applyPlacesTitle} aria-label={t.applyPlaces}>
            <PinIcon size={15} />
            <span className="dock-label">{t.applyPlaces}</span>
          </button>
        )}
        {app.openKeys.length > 0 && (
          <button
            className={`pill-btn ghost small dock-btn ${confirm ? "danger" : ""}`}
            title={t.closeAllTitle}
            aria-label={closeLabel}
            onClick={() => {
              if (!confirm) return setConfirm(true);
              setConfirm(false);
              app.closeMany(app.openKeys);
            }}
          >
            <CloseIcon size={15} />
            <span className="dock-label">{closeLabel}</span>
          </button>
        )}
      </div>
    </footer>
  );
}
