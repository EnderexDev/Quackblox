// The Settings screen: the phone page and Discord, carrying the accounts to another PC, and the
// app's own switches (start with Windows, close the Roblox holding the multi, hotkeys), the
// language, the version and the update. The three switches and the update link were the footer.
//
// Four cards by subject (.kit-card on a div: a <section> would take shared.css's block look), each
// row a label, a small explanation and its control. One column in a narrow window, in the order
// General, Phone and Discord, Carry, About (settings.css); two in a wide one, each card pinned to
// its column (General and Carry on the left, About above Phone on the right), so turning the phone
// page on or off never moves a card, nor the switch under the pointer.
import { ScreenTitle } from "../components/ScreenTitle";
import { useT } from "../i18n";
import { useApp } from "../state";
import { ExtrasBlock } from "./settings/ExtrasBlock";
import { LanguageSwitch } from "./settings/LanguageSwitch";
import { SwitchRow } from "./settings/SwitchRow";
import { TransferBlock } from "./settings/TransferBlock";
import { UpdateLink } from "./settings/UpdateLink";

export function Settings() {
  const t = useT();
  const app = useApp();
  return (
    <>
      <ScreenTitle lead={t.settingsTitle} dim={t.settingsTitleDim} />
      <div className="settings-cols">
        <div className="settings-col">
          <div className="kit-card settings-card block general">
            <div className="set-head">
              <h2>{t.settingsGeneral}</h2>
            </div>
            <div className="set-rows">
              <SwitchRow label={t.startWithWindows} hint={t.startWithWindowsHint} on={app.startup} onChange={app.changeStartup} />
              {/* A Dev that leaves the multi to the official app never closes a Roblox: no switch for it. */}
              {!app.byOfficial && (
                <SwitchRow label={t.autoClose} hint={t.autoCloseTitle} on={app.autoClose} disabled={app.savingSettings} onChange={(v) => app.saveSettings({ autoClose: v })} />
              )}
              <SwitchRow label={t.hotkeys} hint={t.hotkeysTitle} on={app.hotkeys} disabled={app.savingSettings} onChange={(v) => app.saveSettings({ hotkeys: v })} />
              <div className="set-row">
                <span className="set-text">
                  <span className="set-label">{t.languageLabel}</span>
                </span>
                <LanguageSwitch onChange={app.changeLanguage} />
              </div>
            </div>
            <p className="set-note">{app.byOfficial ? t.trayTitleDev : t.trayTitle}</p>
          </div>
          <TransferBlock />
        </div>
        <div className="settings-col">
          <UpdateLink />
          <ExtrasBlock phone={app.extras.phone} richPresence={app.extras.richPresence} saving={app.savingSettings} onSave={app.saveSettings} />
        </div>
      </div>
    </>
  );
}
