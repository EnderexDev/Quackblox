import { useEffect, useState } from "react";
import { api } from "../../api";
import { Toggle } from "../../components/Toggle";
import { useT } from "../../i18n";
import type { VigiaSettings } from "../../lib/settings";
import { notify, toast } from "../../toast";

/** What to do when an account drops: the notices, and the login check. */
export function VigiaBlock({ settings, saving, onSave }: { settings: VigiaSettings; saving: boolean; onSave: (change: Partial<VigiaSettings>) => Promise<boolean> }) {
  const t = useT();
  const [webhook, setWebhook] = useState(settings.discordWebhook);
  const [checking, setChecking] = useState(false);
  const [ram, setRam] = useState(String(settings.ramLimitMb || 3000));
  useEffect(() => setWebhook(settings.discordWebhook), [settings.discordWebhook]);
  useEffect(() => {
    if (settings.ramLimitMb) setRam(String(settings.ramLimitMb));
  }, [settings.ramLimitMb]);
  const typed = webhook.trim();
  const checkNow = () => {
    setChecking(true);
    api
      .checkLogins()
      .then((names) => (names.length ? toast(t.loginsExpired(names.join(", "))) : notify(t.loginsFine, "info")))
      .catch(toast)
      .finally(() => setChecking(false));
  };
  return (
    <section className="block vigia">
      <div className="block-head">
        <h2>{t.vigiaTitle}</h2>
        <span className="muted small">{t.vigiaHint}</span>
      </div>
      <div className="vigia-rows">
        <div className="vigia-row">
          <label className="footer-toggle">
            <Toggle on={settings.alertWindows} disabled={saving} onChange={(v) => onSave({ alertWindows: v })} />
            {t.alertWindows}
          </label>
          <button className="pill-btn ghost small" onClick={() => api.testWindows().catch(toast)}>
            {t.test}
          </button>
        </div>
        <div className="vigia-row">
          <label className="footer-toggle" title={t.alertDiscordTitle}>
            <Toggle
              on={settings.alertDiscord}
              disabled={saving}
              onChange={(v) => onSave(v && typed !== settings.discordWebhook ? { alertDiscord: v, discordWebhook: typed } : { alertDiscord: v })}
            />
            {t.alertDiscord}
          </label>
        </div>
        <form
          className="job-paste webhook"
          onSubmit={(e) => {
            e.preventDefault();
            onSave({ discordWebhook: typed, alertDiscord: typed ? settings.alertDiscord : false }).then((ok) => ok && notify(t.webhookSaved, "info"));
          }}
        >
          <input type="password" value={webhook} placeholder={t.webhookPlaceholder} onChange={(e) => setWebhook(e.target.value)} spellCheck={false} autoComplete="off" />
          <button className="pill-btn ghost small" type="button" disabled={!typed} onClick={() => api.testDiscord(typed).then(() => notify(t.testSent, "info")).catch(toast)}>
            {t.test}
          </button>
          <button className="pill-btn small" disabled={saving || typed === settings.discordWebhook}>
            {t.webhookSave}
          </button>
        </form>
        <div className="vigia-row">
          <label className="footer-toggle" title={t.loginCheckTitle}>
            <Toggle on={settings.loginCheck} disabled={saving} onChange={(v) => onSave({ loginCheck: v })} />
            {t.loginCheck}
          </label>
          <button className="pill-btn ghost small" disabled={checking} onClick={checkNow}>
            {checking ? t.checking2 : t.checkNow}
          </button>
        </div>
        <div className="vigia-row">
          <label className="footer-toggle" title={t.ramLimitTitle}>
            <Toggle on={settings.ramLimitMb > 0} disabled={saving} onChange={(v) => onSave({ ramLimitMb: v ? Math.max(500, Number(ram) || 3000) : 0 })} />
            {t.ramLimit}
          </label>
          <form
            className="ram-limit"
            onSubmit={(e) => {
              e.preventDefault();
              const mb = Math.round(Number(ram));
              if (!(mb >= 500 && mb <= 32768)) return toast(t.ramLimitInvalid);
              onSave({ ramLimitMb: mb });
            }}
          >
            <input value={ram} inputMode="numeric" aria-label="MB" onChange={(e) => setRam(e.target.value.replace(/\D/g, ""))} />
            <span className="muted small">MB</span>
            {settings.ramLimitMb > 0 && String(settings.ramLimitMb) !== ram && (
              <button className="pill-btn small" disabled={saving}>
                {t.save}
              </button>
            )}
          </form>
        </div>
        {settings.ramLimitMb > 0 && (
          <div className="vigia-row">
            <label className="footer-toggle">
              <Toggle on={settings.ramReopen} disabled={saving} onChange={(v) => onSave({ ramReopen: v })} />
              {t.ramReopen}
            </label>
          </div>
        )}
      </div>
    </section>
  );
}
