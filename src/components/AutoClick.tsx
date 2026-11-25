// The auto clicker (autoclick.rs): the switch, the mode, the interval, the two hotkeys and the sets
// of points. The config is saved whole at each change; a point recorded by its hotkey comes back
// as an event. Clicking itself is the Rust side's: nothing here clicks.
import { useEffect, useRef, useState } from "react";
import { api, on, type AutoClickConfig, type AutoClickStatus, type ClickPoint, type ClickSet, type Game } from "../api";
import { t as texts, useT } from "../i18n";
import { toast } from "../toast";
import { ArrowUpIcon, PlusIcon, TrashIcon } from "./icons";

const OFF: AutoClickStatus = { on: false, clicking: false, reason: null };

/** A key as autoclick.rs reads it, from a keydown: null for a key it does not take (a modifier alone). */
const keyName = (e: KeyboardEvent) => {
  const key = /^F\d{1,2}$/.test(e.code) ? e.code : /^Key[A-Z]$/.test(e.code) ? e.code.slice(3) : /^Digit\d$/.test(e.code) ? e.code.slice(5) : null;
  if (!key) return null;
  return [e.ctrlKey && "Ctrl", e.shiftKey && "Shift", e.altKey && "Alt", key].filter(Boolean).join("+");
};

/** A hotkey shown as a button: a click, then the new key. */
function KeyField({ value, onPick }: { value: string; onPick: (key: string) => void }) {
  const t = useT();
  const [listening, setListening] = useState(false);
  // The key in use is a global hotkey: it would never reach the page while held.
  useEffect(() => {
    if (!listening) return;
    api.captureAutoClick(true).catch(() => {});
    return () => {
      api.captureAutoClick(false).catch(() => {});
    };
  }, [listening]);
  useEffect(() => {
    if (!listening) return;
    const down = (e: KeyboardEvent) => {
      e.preventDefault();
      if (e.key === "Escape") return setListening(false);
      const name = keyName(e);
      if (!name) return;
      setListening(false);
      if (name !== value) onPick(name);
    };
    window.addEventListener("keydown", down, true);
    return () => window.removeEventListener("keydown", down, true);
  }, [listening, value, onPick]);
  return (
    <button className={`pill-btn ghost small key-field ${listening ? "on" : ""}`} title={t.acKeyTitle} onClick={() => setListening((l) => !l)} onBlur={() => setListening(false)}>
      {listening ? t.acPressKey : value}
    </button>
  );
}

export function AutoClickBlock(p: { game: Game | null; recents: Game[] }) {
  const t = useT();
  const [config, setConfig] = useState<AutoClickConfig | null>(null);
  const [status, setStatus] = useState<AutoClickStatus>(OFF);
  const [interval, setIntervalText] = useState("");
  /** The set whose delete waits for a second click. */
  const [confirm, setConfirm] = useState<string | null>(null);
  // The newest config, from a save's answer or a recorded point. Saves run one at a time, each
  // applied to it, so two quick changes never send the same old copy twice.
  const latest = useRef<AutoClickConfig | null>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  // Read by the listener set up once.
  const recordKey = useRef("F7");
  recordKey.current = config?.recordKey ?? "F7";

  useEffect(() => {
    api.autoClick().then((a) => {
      take(a.config);
      setStatus(a.status);
    });
    const offs = [
      on.autoClick(setStatus),
      on.autoClickConfig(take),
      on.autoClickRecordFailed(() => toast(texts().acRecordFailed(recordKey.current))),
    ];
    return () => offs.forEach((o) => o.then((off) => off()));
  }, []);
  useEffect(() => {
    if (!confirm) return;
    const timer = setTimeout(() => setConfirm(null), 4000);
    return () => clearTimeout(timer);
  }, [confirm]);

  function take(c: AutoClickConfig) {
    // A late answer never hides a point recorded after it.
    if (latest.current && c.rev < latest.current.rev) return;
    latest.current = c;
    setConfig(c);
    setIntervalText(String(c.intervalMs));
  }

  if (!config) return null;
  type Change = (c: AutoClickConfig) => Partial<AutoClickConfig>;
  /** A change made on the newest config. When a point was recorded meanwhile ("stale"), it is made
   * again once on the config read back, so the point stays. */
  const save = (change: Change | Partial<AutoClickConfig>) => {
    const apply = (c: AutoClickConfig) => api.setAutoClick({ ...c, ...(typeof change === "function" ? change(c) : change) });
    queue.current = queue.current.then(() =>
      apply(latest.current!)
        .catch((e) => {
          if (String(e) !== "stale") throw e;
          return api.autoClick().then((a) => apply(a.config));
        })
        .then(take)
        .catch((e) => {
          toast(String(e) === "stale" ? texts().acStale : e);
          if (latest.current) take(latest.current);
        }),
    );
  };
  const saveInterval = () => {
    const ms = Math.round(Number(interval));
    if (!Number.isFinite(ms) || ms <= 0) return setIntervalText(String(config.intervalMs));
    if (ms !== config.intervalMs) save({ intervalMs: ms });
  };

  const set = config.sets.find((s) => s.id === config.active) ?? null;
  const saveSet = (id: string, f: (s: ClickSet) => ClickSet) => save((c) => ({ sets: c.sets.map((s) => (s.id === id ? f(s) : s)) }));
  const addSet = () => {
    const id = crypto.randomUUID();
    const placeId = p.game?.placeId ?? null;
    save((c) => ({ sets: [...c.sets, { id, name: t.acNewSetName(c.sets.length + 1), placeId, points: [] }], active: id }));
  };
  const removeSet = () => {
    if (!set) return;
    if (confirm !== set.id) return setConfirm(set.id);
    setConfirm(null);
    const id = set.id;
    save((c) => {
      const rest = c.sets.filter((s) => s.id !== id);
      return { sets: rest, active: rest[0]?.id ?? null };
    });
  };
  // A point is found by its place, not its index: two quick clicks run on lists already changed.
  const same = (a: ClickPoint) => (b: ClickPoint) => a.x === b.x && a.y === b.y;
  const movePoint = (pt: ClickPoint, by: number) =>
    set &&
    saveSet(set.id, (s) => {
      const i = s.points.findIndex(same(pt));
      const to = i + by;
      if (i < 0 || to < 0 || to >= s.points.length) return s;
      const points = [...s.points];
      [points[i], points[to]] = [points[to], points[i]];
      return { ...s, points };
    });
  const removePoint = (pt: ClickPoint) =>
    set &&
    saveSet(set.id, (s) => {
      const i = s.points.findIndex(same(pt));
      return i < 0 ? s : { ...s, points: s.points.filter((_, j) => j !== i) };
    });
  const gameName = (id: number) => (p.game?.placeId === id ? p.game.name : p.recents.find((r) => r.placeId === id)?.name) ?? t.acGameId(id);

  const state = !status.on ? "off" : status.clicking ? "clicking" : "paused";
  const stateText = !status.on ? t.acOff : status.clicking ? t.acClicking : `${t.acPaused}: ${t.acReasons[status.reason ?? ""] ?? status.reason}`;

  return (
    <section className="block autoclick">
      <div className="block-head">
        <h2>{t.acTitle}</h2>
        <span className="muted small">{t.acHint}</span>
      </div>
      <div className="vigia-rows">
        <div className="vigia-row">
          <span className={`ac-state ${state}`}>
            <span className="dot" />
            {stateText}
          </span>
          <button className={`pill-btn small ${status.on ? "ghost" : ""}`} onClick={() => api.toggleAutoClick(!status.on).catch(toast)}>
            {status.on ? t.acTurnOff : t.acTurnOn} ({config.toggleKey})
          </button>
        </div>
        <div className="vigia-row">
          <div className="ac-modes" role="group">
            <button className={config.mode === "single" ? "on" : ""} title={t.acModeSingleTitle} onClick={() => config.mode !== "single" && save({ mode: "single" })}>
              {t.acModeSingle}
            </button>
            <button className={config.mode === "points" ? "on" : ""} title={t.acModePointsTitle} onClick={() => config.mode !== "points" && save({ mode: "points" })}>
              {t.acModePoints}
            </button>
          </div>
          <label className="ac-field" title={t.acIntervalTitle}>
            {t.acInterval}
            <input
              className="slot-time ac-interval"
              type="number"
              min={20}
              max={60000}
              step={10}
              value={interval}
              onChange={(e) => setIntervalText(e.target.value)}
              onBlur={saveInterval}
              onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
            />
            ms
          </label>
        </div>
        <div className="vigia-row">
          <span className="ac-field">
            {t.acToggleKey}
            <KeyField value={config.toggleKey} onPick={(k) => save({ toggleKey: k })} />
          </span>
          {config.mode === "points" && (
            <span className="ac-field">
              {t.acRecordKey}
              <KeyField value={config.recordKey} onPick={(k) => save({ recordKey: k })} />
            </span>
          )}
        </div>

        {config.mode === "points" && (
          <div className="org-part">
            <div className="vigia-row">
              <span className="ac-field">
                {t.acSet}
                {config.sets.length ? (
                  <select className="slot-profile" value={config.active ?? ""} onChange={(e) => save({ active: e.target.value || null })}>
                    {!set && <option value="">-</option>}
                    {config.sets.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="muted small">{t.acNoSets}</span>
                )}
              </span>
              <button className="pill-btn ghost small" onClick={addSet}>
                <PlusIcon size={15} /> {t.acNewSet}
              </button>
            </div>
            {set && (
              <>
                <div className="vigia-row">
                  <input
                    key={set.id}
                    className="slot-profile ac-name"
                    defaultValue={set.name}
                    placeholder={t.acSetName}
                    aria-label={t.acSetName}
                    onBlur={(e) => {
                      const name = e.target.value;
                      if (name.trim() !== set.name) saveSet(set.id, (s) => ({ ...s, name }));
                    }}
                    onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
                  />
                  <button className="round-btn small-btn" title={confirm === set.id ? t.removeConfirm : t.acRemoveSet} aria-label={t.acRemoveSet} onClick={removeSet}>
                    <TrashIcon size={15} />
                  </button>
                </div>
                <div className="vigia-row">
                  <span className="muted small">{t.acGameOf(set.placeId ? gameName(set.placeId) : t.acAnyGame)}</span>
                  {p.game && p.game.placeId !== set.placeId && (
                    <button className="pill-btn ghost small" title={t.acUseGameTitle} onClick={() => {
                        const placeId = p.game!.placeId;
                        saveSet(set.id, (s) => ({ ...s, placeId }));
                      }}>
                      {t.acUseGame}
                    </button>
                  )}
                  {set.placeId && (
                    <button className="pill-btn ghost small" onClick={() => saveSet(set.id, (s) => ({ ...s, placeId: null }))}>
                      {t.acAnyGameButton}
                    </button>
                  )}
                </div>
                <span className="muted small">{t.acRecordHint(config.recordKey)}</span>
                {set.points.length === 0 && <span className="muted small">{t.acNoPoints}</span>}
                {set.points.map((pt, i) => (
                  <div key={`${i}-${pt.x}-${pt.y}`} className="org-row">
                    <span className="org-name">{t.acPoint(i + 1)}</span>
                    <span className="muted small org-sub">
                      {Math.round(pt.x * 100)}% × {Math.round(pt.y * 100)}%
                    </span>
                    <button className="round-btn small-btn" disabled={i === 0} title={t.acMoveUp} aria-label={t.acMoveUp} onClick={() => movePoint(pt, -1)}>
                      <ArrowUpIcon size={15} />
                    </button>
                    <button className="round-btn small-btn ac-down" disabled={i === set.points.length - 1} title={t.acMoveDown} aria-label={t.acMoveDown} onClick={() => movePoint(pt, 1)}>
                      <ArrowUpIcon size={15} />
                    </button>
                    <button className="round-btn small-btn" title={t.acRemovePoint} aria-label={t.acRemovePoint} onClick={() => removePoint(pt)}>
                      <TrashIcon size={15} />
                    </button>
                  </div>
                ))}
              </>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
