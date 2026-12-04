import { useEffect, useState } from "react";
import { api, type PhoneInfo } from "../../api";
import { useT } from "../../i18n";
import { notify, toast } from "../../toast";
import { SwitchRow } from "./SwitchRow";

/** The phone page and Discord's Rich Presence, both off until he turns them on. */
export function ExtrasBlock(p: { phone: boolean; richPresence: boolean; saving: boolean; onSave: (change: { phone?: boolean; richPresence?: boolean }) => Promise<boolean> }) {
  const t = useT();
  const [info, setInfo] = useState<PhoneInfo | null>(null);
  const [rpAvailable, setRpAvailable] = useState(false);
  useEffect(() => {
    api.richPresenceAvailable().then(setRpAvailable);
  }, []);
  // Read again after each change of the switch: the server starts or stops with the setting.
  useEffect(() => {
    api.phoneInfo().then(setInfo).catch(toast);
  }, [p.phone]);
  const newKey = () => {
    if (!confirm(t.phoneNewKeyConfirm)) return;
    api
      .phoneNewKey()
      .then((i) => {
        setInfo(i);
        notify(t.phoneKeyChanged, "info");
      })
      .catch(toast);
  };
  return (
    <div className="kit-card settings-card block extras">
      <div className="set-head">
        <h2>{t.extrasTitle}</h2>
        <p className="set-hint">{t.extrasHint}</p>
      </div>
      <div className="set-rows">
        <SwitchRow label={t.phone} hint={t.phoneTitle} on={p.phone} disabled={p.saving} onChange={(v) => p.onSave({ phone: v })} />
        {p.phone && info?.error && <p className="set-hint error-text">{info.error}</p>}
        {info?.listening && (
          <div className="phone-pair">
            <p className="set-hint">{t.phoneScan}</p>
            {info.links.length === 0 && <p className="set-hint">{t.phoneNoAddress}</p>}
            <div className="phone-links">
              {info.links.map((l) => (
                <div key={l.kind} className="phone-link">
                  {/* Made by the Rust side from the link alone (qrcodegen): no outside markup. */}
                  <div className="phone-qr" dangerouslySetInnerHTML={{ __html: l.qr }} />
                  <span className="phone-link-kind">{l.kind === "lan" ? t.phoneLan : t.phoneTailscale}</span>
                  <button className="pill-btn ghost small" onClick={() => navigator.clipboard.writeText(l.url).then(() => notify(t.linkCopied, "info"))}>
                    {t.copyLink}
                  </button>
                </div>
              ))}
            </div>
            {!info.links.some((l) => l.kind === "tailscale") && <p className="set-hint">{t.phoneTailscaleHint}</p>}
            <p className="set-hint">{t.phoneFirewall}</p>
            <button className="pill-btn ghost small phone-new-key" onClick={newKey}>
              {t.phoneNewKey}
            </button>
          </div>
        )}
        {rpAvailable && <SwitchRow label={t.richPresence} hint={t.richPresenceTitle} on={p.richPresence} disabled={p.saving} onChange={(v) => p.onSave({ richPresence: v })} />}
      </div>
    </div>
  );
}
