import { useEffect, useState } from "react";
import { getVersion } from "@tauri-apps/api/app";
import { APP_NAME, IS_DEV } from "../../components/Logo";
import { useT } from "../../i18n";
import { checkForUpdate, installUpdate, useUpdate } from "../../update";

/** The About card: the version as a big thin number, and the update: ask for one, or install the
 *  one found (the main action then, in the accent). Quackblox Dev shows only its version: it never
 *  updates itself (update.ts), so the button would do nothing. */
export function UpdateLink() {
  const t = useT();
  const u = useUpdate();
  const [version, setVersion] = useState("");
  useEffect(() => {
    getVersion().then(setVersion);
  }, []);
  const found = u.kind === "available" || u.kind === "starting";
  return (
    <div className="kit-card settings-card block about">
      <div className="set-head">
        <h2>{t.aboutTitle}</h2>
      </div>
      <div className="about-row">
        <div className="kit-stat">
          <span className="kit-stat-label">{APP_NAME}</span>
          <span className="kit-stat-value">{version}</span>
        </div>
        {IS_DEV ? null : found ? (
          <button className="pill-btn small update-link available" disabled={u.kind === "starting"} onClick={installUpdate}>
            {u.kind === "starting" ? t.updateStarting : t.updateTo(u.version)}
          </button>
        ) : (
          <button className="pill-btn ghost small update-link" disabled={u.kind === "checking"} onClick={() => checkForUpdate()}>
            {u.kind === "checking" ? t.checking : t.checkUpdate}
          </button>
        )}
      </div>
    </div>
  );
}
