// The Watch screen: what to do when an account drops, the drops told so far, and Roblox's error codes.
import { ScreenTitle } from "../components/ScreenTitle";
import { useT } from "../i18n";
import { useApp } from "../state";
import { ErrorLookup } from "./watch/ErrorLookup";
import { HistoryBlock } from "./watch/HistoryBlock";
import { VigiaBlock } from "./watch/VigiaBlock";

export function Watch() {
  const t = useT();
  const app = useApp();
  return (
    <>
      <ScreenTitle lead={t.watchTitle} dim={t.watchTitleDim} hint={t.vigiaHint} />
      <VigiaBlock settings={app.vigia} saving={app.savingSettings} onSave={app.saveSettings} />
      <HistoryBlock people={app.people} />
      <ErrorLookup />
    </>
  );
}
