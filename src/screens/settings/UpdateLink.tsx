import { useEffect, useState } from "react";
import { getVersion } from "@tauri-apps/api/app";
import { APP_NAME } from "../../components/Logo";
import { useT } from "../../i18n";
import { checkForUpdate, installUpdate, useUpdate } from "../../update";

/** The version, and the update: ask for one, or install the one found. */
export function UpdateLink() {
  const t = useT();
  const u = useUpdate();
  const [version, setVersion] = useState("");
  useEffect(() => {
    getVersion().then(setVersion);
  }, []);
  return (
    <span className="muted small" title={t.trayTitle}>
      {APP_NAME} {version} ·{" "}
      {u.kind === "available" || u.kind === "starting" ? (
        <button className="update-link available" disabled={u.kind === "starting"} onClick={installUpdate}>
          {u.kind === "starting" ? t.updateStarting : t.updateTo(u.version)}
        </button>
      ) : (
        <button className="update-link" disabled={u.kind === "checking"} onClick={() => checkForUpdate()}>
          {u.kind === "checking" ? t.checking : t.checkUpdate}
        </button>
      )}
    </span>
  );
}
