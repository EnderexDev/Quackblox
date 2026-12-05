import { useEffect, useState } from "react";
import { COLORS, type Account } from "../api";
import { useT } from "../i18n";
import { CloseIcon } from "./icons";
import { useWindowModal } from "./WindowControls";

/** Hours a restart can be set to (clients.rs takes up to 72). */
const RESTART_HOURS = [1, 2, 3, 4, 6, 8, 12, 24];

/** One account's own settings: nickname and color (a saved account), restart hours, window place. */
export function AccountSheet(p: {
  /** The saved account, or the one the Roblox app is logged in to; none for an app login not saved. */
  account?: Account;
  isApp: boolean;
  name: string;
  restart: number;
  placeSaved: boolean;
  hasWindow: boolean;
  onRestart: (hours: number) => void;
  onSavePlace: () => void;
  onForgetPlace: () => void;
  onLabel: (a: Account, nickname: string, color: string) => Promise<boolean>;
  onClose: () => void;
}) {
  // Over the whole window: the window's buttons and drag area stay above it (kit).
  useWindowModal();
  const t = useT();
  const [nickname, setNickname] = useState(p.account?.nickname ?? "");
  const [color, setColor] = useState(p.account?.color ?? "");
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && p.onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [p.onClose]);
  const changed = !!p.account && (nickname.trim() !== p.account.nickname || color !== p.account.color);
  return (
    <div className="sheet-backdrop" onMouseDown={(e) => e.target === e.currentTarget && p.onClose()}>
      <div className="sheet play-sheet" role="dialog" aria-label={t.accountSettings}>
        <div className="sheet-head">
          <h3>
            {t.accountSettings}: {p.name}
          </h3>
          <button className="kit-icon-btn" onClick={p.onClose} aria-label={t.close} title={t.close}>
            <CloseIcon size={14} />
          </button>
        </div>
        <div className="sheet-body">
          {p.isApp ? (
            <span className="muted small">{t.appLabelHint}</span>
          ) : (
            p.account && (
              <>
                <span className="muted small">{t.nickname}</span>
                <input className="sheet-input" value={nickname} placeholder={t.nicknamePlaceholder} maxLength={24} onChange={(e) => setNickname(e.target.value)} />
                <span className="muted small">{t.nicknameHint}</span>
                <span className="muted small">{t.color}</span>
                <div className="swatches" role="radiogroup" aria-label={t.color}>
                  <button className={`swatch none ${color === "" ? "on" : ""}`} role="radio" aria-checked={color === ""} title={t.noColor} aria-label={t.noColor} onClick={() => setColor("")} />
                  {COLORS.map((c) => (
                    <button key={c} className={`swatch ${color === c ? "on" : ""}`} role="radio" aria-checked={color === c} aria-label={c} style={{ background: c }} onClick={() => setColor(c)} />
                  ))}
                </div>
                <div className="sheet-foot">
                  <button className="pill-btn small" disabled={!changed} onClick={() => p.account && p.onLabel(p.account, nickname.trim(), color)}>
                    {t.save}
                  </button>
                </div>
              </>
            )
          )}
          <span className="muted small">{t.restartEvery}</span>
          <div className="slot-days" role="group" aria-label={t.restartEvery}>
            {[0, ...RESTART_HOURS].map((h) => (
              <button key={h} className={`day ${p.restart === h ? "on" : ""}`} aria-pressed={p.restart === h} onClick={() => p.onRestart(h)}>
                {h === 0 ? t.restartOff : t.restartHours(h)}
              </button>
            ))}
          </div>
          <span className="muted small">{t.restartHint}</span>
          <span className="muted small">{t.windowPlace}</span>
          <div className="vigia-row">
            <button className="pill-btn ghost small" disabled={!p.hasWindow} title={p.hasWindow ? undefined : t.placeNeedsWindow} onClick={p.onSavePlace}>
              {t.savePlace}
            </button>
            {p.placeSaved && (
              <button className="pill-btn ghost small" onClick={p.onForgetPlace}>
                {t.forgetPlace}
              </button>
            )}
          </div>
          <span className="muted small">{t.windowPlaceHint}</span>
        </div>
      </div>
    </div>
  );
}
