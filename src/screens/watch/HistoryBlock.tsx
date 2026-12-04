import { useEffect, useState } from "react";
import { api, on, type DropEntry } from "../../api";
import { TrashIcon } from "../../components/icons";
import { getLang, useT } from "../../i18n";
import { errorText } from "../../lib/text";
import { toast } from "../../toast";

/** Each drop the watch told, newest first, with what Roblox's code means. */
export function HistoryBlock({ people }: { people: { key: string; name: string }[] }) {
  const t = useT();
  const [list, setList] = useState<DropEntry[]>([]);
  const [who, setWho] = useState("");
  const [shown, setShown] = useState(10);
  const [confirm, setConfirm] = useState(false);
  useEffect(() => {
    const load = () => api.history().then(setList).catch(() => {});
    load();
    // A drop just told: read again a moment after (vigia.rs writes it before telling the window).
    const off = on.clientFell(() => setTimeout(load, 500));
    return () => {
      off.then((f) => f());
    };
  }, []);
  useEffect(() => {
    if (!confirm) return;
    const timer = setTimeout(() => setConfirm(false), 4000);
    return () => clearTimeout(timer);
  }, [confirm]);
  const rows = list.filter((d) => !who || d.account === who);
  const week = rows.filter((d) => Date.now() / 1000 - d.at < 7 * 86400).length;
  const what = (d: DropEntry) =>
    d.kind === "crashed" ? t.dropCrashed : d.kind === "joinFailed" ? t.dropJoinFailed : d.reason ? errorText(d.reason, t) : t.dropNoCode;
  const when = (at: number) =>
    new Date(at * 1000).toLocaleString(getLang() === "en" ? "en" : "pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  const whoIn = [...new Set(list.map((d) => d.account))];
  const nameOf = (k: string) => people.find((p) => p.key === k)?.name ?? list.find((d) => d.account === k)?.name ?? k;
  return (
    <section className={`block history ${list.length > 0 ? "has-corner" : ""}`}>
      <div className="block-head">
        <h2>{t.historyTitle}</h2>
        <span className="muted small">{t.historyHint}</span>
      </div>
      {list.length > 0 && (
        <button
          className={`kit-corner-btn history-clear ${confirm ? "confirming" : ""}`}
          aria-label={confirm ? t.historyClearConfirm : t.historyClear}
          title={confirm ? undefined : t.historyClear}
          onClick={() => {
            if (!confirm) return setConfirm(true);
            setConfirm(false);
            api.clearHistory().then(() => setList([])).catch(toast);
          }}
        >
          <TrashIcon size={15} />
          {confirm && <span>{t.historyClearConfirm}</span>}
        </button>
      )}
      {list.length === 0 ? (
        <span className="muted small">{t.historyEmpty}</span>
      ) : (
        <>
          <div className="history-filters" role="group" aria-label={t.historyAll}>
            <button className={`kit-pill ${who ? "" : "on"}`} aria-pressed={!who} onClick={() => setWho("")}>
              {t.historyAll}
            </button>
            {whoIn.map((k) => (
              <button key={k} className={`kit-pill ${who === k ? "on" : ""}`} aria-pressed={who === k} data-account={k} onClick={() => setWho(k)}>
                {nameOf(k)}
              </button>
            ))}
            <span className="muted small history-week">{t.historyWeek(week)}</span>
          </div>
          <div className="history-list">
            {rows.slice(0, shown).map((d, i) => (
              <div key={`${d.at}-${i}`} className="history-row">
                <span className="history-when">{when(d.at)}</span>
                <span className="history-name">{d.name}</span>
                <span className="history-what">{what(d)}</span>
                <span className="history-code">{d.kind === "dropped" && d.reason ? d.reason : ""}</span>
              </div>
            ))}
          </div>
          {rows.length > shown && (
            <button className="pill-btn ghost small history-more" onClick={() => setShown((n) => n + 20)}>
              {t.historyMore(Math.min(20, rows.length - shown))}
            </button>
          )}
        </>
      )}
    </section>
  );
}
