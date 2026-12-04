import { useEffect, useRef, useState } from "react";
import { api, type Account, type Stats, type User } from "../../api";
import { getLang, useT } from "../../i18n";
import { labelOf } from "../../lib/text";
import { toast } from "../../toast";
import { HoursChart } from "./HoursChart";

/** Hours inside a game per account and per game, the most played first. */
export function StatsBlock({ accounts, appUser, stats, setStats }: { accounts: Account[]; appUser: User | null; stats: Stats | null; setStats: (s: Stats) => void }) {
  const t = useT();
  const [names, setNames] = useState<Record<string, string>>({});
  const [confirm, setConfirm] = useState(false);
  const asked = useRef(new Set<string>());
  const failed = useRef(new Map<string, number>());
  // The name of each game shown (the three most played of each account), asked once.
  useEffect(() => {
    if (!stats) return;
    const shown = Object.values(stats.users).flatMap((p) =>
      Object.entries(p)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([id]) => id),
    );
    const places = [...new Set(shown)].filter((id) => !asked.current.has(id));
    places.forEach((id) => {
      asked.current.add(id);
      api
        .game(id)
        .then((g) => setNames((n) => ({ ...n, [id]: g.name })))
        // Asked again at the next reload (a minute), 3 times at most: a refusal at the start is
        // not for ever, and a game gone for good is not asked every minute.
        .catch(() => {
          const n = (failed.current.get(id) ?? 0) + 1;
          failed.current.set(id, n);
          if (n < 3) asked.current.delete(id);
        });
    });
  }, [stats]);
  useEffect(() => {
    if (!confirm) return;
    const timer = setTimeout(() => setConfirm(false), 4000);
    return () => clearTimeout(timer);
  }, [confirm]);
  if (!stats) return null;
  const who = (id: string) => {
    const a = accounts.find((a) => String(a.id) === id);
    return a ? labelOf(a) : appUser && String(appUser.id) === id ? appUser.displayName : `#${id}`;
  };
  const rows = Object.entries(stats.users)
    .map(([id, places]) => {
      const games = Object.entries(places).sort((a, b) => b[1] - a[1]);
      return { id, games, total: games.reduce((n, [, secs]) => n + secs, 0) };
    })
    .filter((r) => r.total > 0)
    .sort((a, b) => b.total - a.total);
  const since = new Date(stats.since * 1000).toLocaleDateString(getLang() === "en" ? "en" : "pt-BR");
  return (
    <section className="block stats">
      <div className="block-head">
        <h2>{t.statsTitle}</h2>
        <span className="muted small">{t.statsHint(since)}</span>
        {rows.length > 0 && (
          <button
            className="pill-btn ghost small"
            onClick={() => {
              if (!confirm) return setConfirm(true);
              setConfirm(false);
              api.resetStats().then(setStats).catch(toast);
            }}
          >
            {confirm ? t.statsResetConfirm : t.statsReset}
          </button>
        )}
      </div>
      {rows.length > 0 && <HoursChart stats={stats} who={who} />}
      {rows.length === 0 ? (
        <span className="muted small">{t.statsEmpty}</span>
      ) : (
        <div className="stats-list">
          {rows.map((r) => (
            <div key={r.id} className="stats-row">
              <span className="stats-name">{who(r.id)}</span>
              <span className="stats-total">{t.hours(r.total)}</span>
              <span className="stats-games muted small">
                {r.games
                  .slice(0, 3)
                  .map(([place, secs]) => `${names[place] ?? place} ${t.hours(secs)}`)
                  .join(" · ")}
                {r.games.length > 3 && ` · ${t.statsOthers(r.games.length - 3)}`}
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
