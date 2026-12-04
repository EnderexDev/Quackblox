import { useEffect, useState } from "react";
import { api, on, type DropEntry } from "../../api";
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
    d.kind === "crashed" ? t.dropCrashed : d.kind === "joinFailed" ? t.dropJoinFailed : d.reason ? `${d.reason}: ${errorText(d.reason, t)}` : t.dropNoCode;
  const when = (at: number) =>
    new Date(at * 1000).toLocaleString(getLang() === "en" ? "en" : "pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  const whoIn = [...new Set(list.map((d) => d.account))];
  return (
    <section className="block history">
      <div className="block-head">
        <h2>{t.historyTitle}</h2>
        <span className="muted small">{t.historyHint}</span>
        {list.length > 0 && (
          <button
            className="pill-btn ghost small"
            onClick={() => {
              if (!confirm) return setConfirm(true);
              setConfirm(false);
              api.clearHistory().then(() => setList([])).catch(toast);
            }}
          >
            {confirm ? t.historyClearConfirm : t.historyClear}
          </button>
        )}
      </div>
      {list.length === 0 ? (
        <span className="muted small">{t.historyEmpty}</span>
      ) : (
        <>
          <div className="vigia-row">
            <select className="slot-profile" value={who} onChange={(e) => setWho(e.target.value)} aria-label={t.historyAll}>
              <option value="">{t.historyAll}</option>
              {whoIn.map((k) => (
                <option key={k} value={k}>
                  {people.find((p) => p.key === k)?.name ?? list.find((d) => d.account === k)?.name ?? k}
                </option>
              ))}
            </select>
            <span className="muted small">{t.historyWeek(week)}</span>
          </div>
          <div className="stats-list">
            {rows.slice(0, shown).map((d, i) => (
              <div key={`${d.at}-${i}`} className="stats-row history-row">
                <span className="history-when muted small">{when(d.at)}</span>
                <span className="stats-name">{d.name}</span>
                <span className="stats-games muted small">{what(d)}</span>
              </div>
            ))}
          </div>
          {rows.length > shown && (
            <button className="pill-btn ghost small" onClick={() => setShown((n) => n + 20)}>
              {t.historyMore(Math.min(20, rows.length - shown))}
            </button>
          )}
        </>
      )}
    </section>
  );
}
