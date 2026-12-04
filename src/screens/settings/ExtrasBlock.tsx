import { useEffect, useState } from "react";
import { api, type PhoneInfo } from "../../api";
import { Toggle } from "../../components/Toggle";
import { useT } from "../../i18n";
import { notify, toast } from "../../toast";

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
    <section className="block extras">
      <div className="block-head">
        <h2>{t.extrasTitle}</h2>
        <span className="muted small">{t.extrasHint}</span>
      </div>
      <div className="vigia-rows">
        <div className="vigia-row">
          <label className="footer-toggle" title={t.phoneTitle}>
            <Toggle on={p.phone} disabled={p.saving} onChange={(v) => p.onSave({ phone: v })} />
            {t.phone}
          </label>
          {info?.listening && (
            <button className="pill-btn ghost small" onClick={newKey}>
              {t.phoneNewKey}
            </button>
          )}
        </div>
        {p.phone && info?.error && <span className="muted small error-text">{info.error}</span>}
        {info?.listening && (
          <>
            <span className="muted small">{t.phoneScan}</span>
            {info.links.length === 0 && <span className="muted small">{t.phoneNoAddress}</span>}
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
            {!info.links.some((l) => l.kind === "tailscale") && <span className="muted small">{t.phoneTailscaleHint}</span>}
            <span className="muted small">{t.phoneFirewall}</span>
          </>
        )}
        {rpAvailable && (
          <div className="vigia-row">
            <label className="footer-toggle" title={t.richPresenceTitle}>
              <Toggle on={p.richPresence} disabled={p.saving} onChange={(v) => p.onSave({ richPresence: v })} />
              {t.richPresence}
            </label>
          </div>
        )}
      </div>
    </section>
  );
}
