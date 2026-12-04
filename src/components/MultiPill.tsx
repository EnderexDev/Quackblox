// The multi's state in the top bar, and the button that closes the Roblox holding it.
import { api } from "../api";
import { useT } from "../i18n";
import { toast } from "../toast";

export function MultiPill({ active, autoClose, stuck }: { active: boolean | null; autoClose: boolean; stuck: boolean }) {
  const t = useT();
  if (active === null) return null;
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
