// The multi's state in the top bar, and the button that closes the Roblox holding it. In a
// Quackblox Dev that leaves the lock to the official app (byOfficial) it only says so: the Dev
// never closes a Roblox, so no button.
import { api } from "../api";
import { useT } from "../i18n";
import { toast } from "../toast";

export function MultiPill({ active, autoClose, stuck, byOfficial }: { active: boolean | null; autoClose: boolean; stuck: boolean; byOfficial: boolean }) {
  const t = useT();
  if (active === null) return null;
  if (byOfficial)
    return (
      <div className="multi-pill official" title={t.multiOfficialTitle}>
        <span className="dot" />
        <span className="multi-text">{t.multiOfficial}</span>
      </div>
    );
  // Closing on its own: unless that already failed, then the button is back.
  const closing = autoClose && !stuck;
  return (
    <div className={`multi-pill ${active ? "on" : "wait"}`} title={active ? t.multiOnTitle : t.multiWaitTitle}>
      <span className="dot" />
      {/* Its own box, so a narrow window cuts the text with an ellipsis and keeps the dot and the button. */}
      <span className="multi-text">{active ? t.multiOn : closing ? t.multiClosing : stuck ? t.multiStuck : t.multiBlocked}</span>
      {!active && !closing && (
        <button className="pill-link" onClick={() => api.closeRobloxNow().catch(toast)}>
          {t.closeNow}
        </button>
      )}
    </div>
  );
}
