import { useState } from "react";
import { api } from "../../api";
import { useT } from "../../i18n";
import { notify, toast } from "../../toast";

/** The accounts carried to another PC in a file locked by a password (transfer.rs). */
export function TransferBlock() {
  const t = useT();
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [working, setWorking] = useState(false);
  const run = async (f: () => Promise<void>) => {
    setWorking(true);
    try {
      await f();
    } catch (e) {
      toast(e);
    } finally {
      setWorking(false);
    }
  };
  const save = () => {
    if (password.length < 8) return toast(t.transferShort);
    if (password !== again) return toast(t.transferMismatch);
    run(async () => {
      const path = await api.exportAccounts(password);
      if (path) {
        notify(t.transferSaved(path), "success");
        setPassword("");
        setAgain("");
      }
    });
  };
  const open = () => {
    if (!password) return toast(t.transferShort);
    run(async () => {
      const r = await api.importAccounts(password);
      if (r) {
        notify(t.transferDone(r.added, r.updated), "success");
        setPassword("");
        setAgain("");
      }
    });
  };
  return (
    <section className="block transfer">
      <div className="block-head">
        <h2>{t.transferTitle}</h2>
      </div>
      <span className="muted small">{t.transferHint}</span>
      <form className="job-paste webhook" onSubmit={(e) => e.preventDefault()}>
        <input type="password" value={password} placeholder={t.transferPassword} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
        <input type="password" value={again} placeholder={t.transferPassword2} onChange={(e) => setAgain(e.target.value)} autoComplete="new-password" />
      </form>
      <div className="vigia-row">
        <button className="pill-btn small" disabled={working || !password} onClick={save}>
          {working ? t.transferWorking : t.transferExport}
        </button>
        <button className="pill-btn ghost small" disabled={working || !password} onClick={open}>
          {t.transferImport}
        </button>
      </div>
      <span className="muted small warn">{t.transferWarn}</span>
    </section>
  );
}
