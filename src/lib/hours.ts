// Hours played, as stats.rs keeps them: seconds by local day and account. The Hours screen's chart
// and the Play screen's "played today" both read them through these, so the two never disagree.
import type { Stats } from "../api";

/** The PC's local day as stats.rs keys it (YYYY-MM-DD). */
export const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** Seconds played on one day (a dayKey), by every account or by one (its user id). */
export const secsOnDay = (stats: Stats, day: string, user = "") =>
  Object.entries(stats.days?.[day] ?? {}).reduce((n, [u, s]) => (!user || u === user ? n + s : n), 0);

/** Whole hours and the minutes left over (4h 0min, 0h 12min): how the big numbers read seconds. */
export const splitHours = (secs: number) => ({ hours: Math.floor(secs / 3600), minutes: Math.floor((secs % 3600) / 60) });

/** Seconds played today, by every account or by one. */
export const playedToday = (stats: Stats, user = "") => secsOnDay(stats, dayKey(new Date()), user);
