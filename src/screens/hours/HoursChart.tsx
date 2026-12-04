import { useState } from "react";
import type { Stats } from "../../api";
import { getLang, useT } from "../../i18n";
import { dayKey, secsOnDay } from "../../lib/hours";

const CHART_DAYS = 14;
const CHART_WEEKS = 8;

/** Hours per day (the last 14) or per week (the last 8, Sunday first as the schedule's days), of
 * every account or one. One series, one color: the bars are the amount, the hover says it. */
export function HoursChart({ stats, who }: { stats: Stats; who: (id: string) => string }) {
  const t = useT();
  const [weeks, setWeeks] = useState(false);
  const [user, setUser] = useState("");
  const [hover, setHover] = useState<number | null>(null);
  const days = stats.days ?? {};
  const secsOf = (day: string) => secsOnDay(stats, day, user);
  const lang = getLang() === "en" ? "en" : "pt-BR";
  const today = new Date();
  today.setHours(12, 0, 0, 0);
  const shift = (d: Date, n: number) => {
    const x = new Date(d);
    x.setDate(x.getDate() + n);
    return x;
  };
  type Bar = { label: string; full: string; secs: number };
  const bars: Bar[] = weeks
    ? Array.from({ length: CHART_WEEKS }, (_, i) => {
        const start = shift(today, -today.getDay() - 7 * (CHART_WEEKS - 1 - i));
        const secs = Array.from({ length: 7 }, (_, d) => secsOf(dayKey(shift(start, d)))).reduce((a, b) => a + b, 0);
        const label = start.toLocaleDateString(lang, { day: "2-digit", month: "2-digit" });
        return { label, full: t.chartWeekOf(label), secs };
      })
    : Array.from({ length: CHART_DAYS }, (_, i) => {
        const d = shift(today, -(CHART_DAYS - 1 - i));
        return {
          label: d.toLocaleDateString(lang, { day: "2-digit" }),
          full: d.toLocaleDateString(lang, { weekday: "short", day: "2-digit", month: "2-digit" }),
          secs: secsOf(dayKey(d)),
        };
      });
  const users = [...new Set(Object.values(days).flatMap((u) => Object.keys(u)))];
  const any = Object.keys(days).length > 0;
  // The scale's top: a whole number of hours, at least one.
  const top = Math.max(1, Math.ceil(Math.max(...bars.map((b) => b.secs)) / 3600));
  const W = 560;
  const H = 150;
  const left = 30;
  const bottom = 20;
  const plotH = H - bottom - 8;
  const slot = (W - left) / bars.length;
  const barW = Math.min(28, slot - 6);
  const y = (secs: number) => 8 + plotH - (secs / (top * 3600)) * plotH;
  const shown = hover !== null ? bars[hover] : null;
  return (
    <div className="hours-chart">
      <div className="vigia-row">
        <div className="lang-switch" role="group">
          <button className={weeks ? "" : "on"} aria-pressed={!weeks} onClick={() => setWeeks(false)}>
            {t.chartDays}
          </button>
          <button className={weeks ? "on" : ""} aria-pressed={weeks} onClick={() => setWeeks(true)}>
            {t.chartWeeks}
          </button>
        </div>
        {users.length > 1 && (
          <select className="slot-profile" value={user} onChange={(e) => setUser(e.target.value)} aria-label={t.chartAll}>
            <option value="">{t.chartAll}</option>
            {users.map((u) => (
              <option key={u} value={u}>
                {who(u)}
              </option>
            ))}
          </select>
        )}
        <span className="muted small chart-readout">{shown ? `${shown.full}: ${shown.secs ? t.hours(shown.secs) : "0"}` : ""}</span>
      </div>
      {!any ? (
        <span className="muted small">{t.chartEmpty}</span>
      ) : (
        <svg className="chart" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMinYMid meet" role="img" aria-label={t.chartLabel(weeks ? t.chartWeeks : t.chartDays)} onMouseLeave={() => setHover(null)}>
          {[0, top / 2, top].map((h) => (
            <g key={h}>
              <line className="chart-grid" x1={left} x2={W} y1={y(h * 3600)} y2={y(h * 3600)} />
              <text className="chart-axis" x={left - 6} y={y(h * 3600) + 4} textAnchor="end">
                {Number.isInteger(h) ? `${h}h` : ""}
              </text>
            </g>
          ))}
          {bars.map((b, i) => {
            const x = left + slot * i + (slot - barW) / 2;
            const h = Math.max(0, y(0) - y(b.secs));
            return (
              <g key={i} onMouseEnter={() => setHover(i)}>
                {/* The whole column answers the hover, not only the bar. */}
                <rect x={left + slot * i} y={0} width={slot} height={H} fill="transparent" />
                {b.secs > 0 && (
                  <path
                    className={`chart-bar ${hover === i ? "on" : ""}`}
                    d={`M${x},${y(0)} V${y(0) - h + Math.min(4, h)} Q${x},${y(0) - h} ${x + Math.min(4, h)},${y(0) - h} H${x + barW - Math.min(4, h)} Q${x + barW},${y(0) - h} ${x + barW},${y(0) - h + Math.min(4, h)} V${y(0)} Z`}
                  />
                )}
                {(weeks || i % 2 === bars.length % 2 || i === bars.length - 1) && (
                  <text className="chart-axis" x={left + slot * i + slot / 2} y={H - 5} textAnchor="middle">
                    {b.label}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      )}
    </div>
  );
}
