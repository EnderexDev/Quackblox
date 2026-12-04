import { useEffect, useState } from "react";
import { api, type Account, type Stats, type User } from "../../api";
import { TrashIcon } from "../../components/icons";
import { ScreenTitle } from "../../components/ScreenTitle";
import { getLang, useT } from "../../i18n";
import { playedToday } from "../../lib/hours";
import { labelOf } from "../../lib/text";
import { toast } from "../../toast";
import { HoursChart, weekSecs } from "./HoursChart";

// The games' names, kept for the whole run: the Hours screen mounts again at each visit, and a
// name asked once (or failed 3 times) is not asked again until the app restarts.
const known: Record<string, string> = {};
const asked = new Set<string>();
const failed = new Map<string, number>();

/** A span of time as the Play screen's "played today" writes it: whole hours and minutes, cut
 * down (never rounded), the hours left out under one. */
function Span({ secs }: { secs: number }) {
  const hours = Math.floor(secs / 3600);
  const minutes = Math.floor((secs % 3600) / 60);
  return (
    <span className="kit-stat-value">
      {hours > 0 && (
        <>
          {hours}
          <small>h</small>{" "}
        </>
      )}
      {minutes}
      <small>min</small>
    </span>
  );
}

/** Hours inside a game per account and per game, the most played first. */
export function StatsBlock({ accounts, appUser, stats, setStats }: { accounts: Account[]; appUser: User | null; stats: Stats | null; setStats: (s: Stats) => void }) {
  const t = useT();
  const [names, setNames] = useState<Record<string, string>>(() => ({ ...known }));
  const [confirm, setConfirm] = useState(false);
  // The name of each game shown (the three most played of each account), asked once.
  useEffect(() => {
    if (!stats) return;
    const shown = Object.values(stats.users).flatMap((p) =>
      Object.entries(p)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([id]) => id),
    );
    const places = [...new Set(shown)].filter((id) => !asked.has(id));
    places.forEach((id) => {
      asked.add(id);
      api
        .game(id)
        .then((g) => {
          known[id] = g.name;
          setNames((n) => ({ ...n, [id]: g.name }));
        })
        // Asked again at the next reload (a minute), 3 times at most: a refusal at the start is
        // not for ever, and a game gone for good is not asked every minute.
        .catch(() => {
          const n = (failed.get(id) ?? 0) + 1;
          failed.set(id, n);
          if (n < 3) asked.delete(id);
        });
    });
  }, [stats]);
  useEffect(() => {
    if (!confirm) return;
    const timer = setTimeout(() => setConfirm(false), 4000);
    return () => clearTimeout(timer);
  }, [confirm]);
  // Before the hours load, the title alone (its hint needs the day they count from).
  if (!stats) return <ScreenTitle lead={t.hoursTitle} dim={t.hoursTitleDim} />;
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
  const lang = getLang() === "en" ? "en" : "pt-BR";
  const sinceDate = new Date(stats.since * 1000);
  const since = sinceDate.toLocaleDateString(lang);
  const reset = () => {
    if (!confirm) return setConfirm(true);
    setConfirm(false);
    api.resetStats().then(setStats).catch(toast);
  };
  return (
    <>
      <ScreenTitle lead={t.hoursTitle} dim={t.hoursTitleDim} hint={t.statsHint(since)} />
      <div className="hours-numbers">
        <div className="kit-card" data-number="today">
          <div className="kit-stat">
            <span className="kit-stat-label">{t.hoursToday}</span>
            <Span secs={playedToday(stats)} />
          </div>
        </div>
        <div className="kit-card" data-number="week">
          <div className="kit-stat">
            <span className="kit-stat-label">{t.hoursWeek}</span>
            <Span secs={weekSecs(stats)} />
          </div>
        </div>
        <div className="kit-card" data-number="since">
          <div className="kit-stat">
            <span className="kit-stat-label">{t.hoursSince}</span>
            <span className="kit-stat-value">
              {sinceDate.toLocaleDateString(lang, { day: "2-digit", month: "2-digit" })}
              <small>{sinceDate.getFullYear()}</small>
            </span>
          </div>
        </div>
      </div>
      <section className={`block stats ${rows.length > 0 ? "has-corner" : ""}`}>
        {rows.length > 0 && (
          <button
            className={`kit-corner-btn hours-reset ${confirm ? "confirming" : ""}`}
            aria-label={confirm ? t.statsResetConfirm : t.statsReset}
            title={confirm ? undefined : t.statsReset}
            onClick={reset}
          >
            <TrashIcon size={15} />
            {confirm && <span>{t.statsResetConfirm}</span>}
          </button>
        )}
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
    </>
  );
}
