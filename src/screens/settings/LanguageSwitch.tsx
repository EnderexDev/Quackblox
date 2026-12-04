import { getLang, useT, type Lang } from "../../i18n";

/** PT | EN, in the Settings screen's General card: the kit's segmented control (a switch the app
 *  already had), the language picked in the light glass pill, never the accent. */
export function LanguageSwitch({ onChange }: { onChange: (l: Lang) => void }) {
  const t = useT();
  const lang = getLang();
  return (
    <div className="kit-seg lang-seg" role="group" aria-label={t.languageLabel}>
      {(["pt", "en"] as const).map((l) => (
        <button key={l} className={`kit-seg-btn ${lang === l ? "on" : ""}`} aria-pressed={lang === l} onClick={() => onChange(l)}>
          {l.toUpperCase()}
        </button>
      ))}
    </div>
  );
}
