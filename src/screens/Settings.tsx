// The Settings screen: the phone page and Discord, carrying the accounts to another PC, and the
// app's own switches (start with Windows, close the Roblox holding the multi, hotkeys), the
// language, the version and the update. The three switches and the update link were the footer.
import { Toggle } from "../components/Toggle";
import { useT } from "../i18n";
import { useApp } from "../state";
import { ExtrasBlock } from "./settings/ExtrasBlock";
import { LanguageSwitch } from "./settings/LanguageSwitch";
import { TransferBlock } from "./settings/TransferBlock";
import { UpdateLink } from "./settings/UpdateLink";

export function Settings() {
  const t = useT();
  const app = useApp();
  return (
    <>
      <ExtrasBlock phone={app.extras.phone} richPresence={app.extras.richPresence} saving={app.savingSettings} onSave={app.saveSettings} />
      <TransferBlock />
      <section className="block general">
        <div className="block-head">
          <h2>{t.settingsGeneral}</h2>
        </div>
        <div className="vigia-rows">
          <div className="vigia-row">
            <label className="footer-toggle">
              <Toggle on={app.startup} onChange={app.changeStartup} />
              {t.startWithWindows}
            </label>
          </div>
          <div className="vigia-row">
            <label className="footer-toggle" title={t.autoCloseTitle}>
              <Toggle on={app.autoClose} disabled={app.savingSettings} onChange={(v) => app.saveSettings({ autoClose: v })} />
              {t.autoClose}
            </label>
          </div>
          <div className="vigia-row">
            <label className="footer-toggle" title={t.hotkeysTitle}>
              <Toggle on={app.hotkeys} disabled={app.savingSettings} onChange={(v) => app.saveSettings({ hotkeys: v })} />
              {t.hotkeys}
            </label>
          </div>
          <div className="vigia-row">
            <span className="footer-toggle">{t.languageLabel}</span>
            <LanguageSwitch onChange={app.changeLanguage} />
          </div>
          <div className="vigia-row">
            <UpdateLink />
          </div>
        </div>
      </section>
    </>
  );
}
