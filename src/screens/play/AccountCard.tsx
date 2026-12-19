// One account's card on the Play screen (a loose card, its menu on the corner button), and the
// line of its open clients.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Client, Presence, User } from "../../api";
import { LeafIcon, LoginIcon, MoreIcon, MutedIcon, PlayIcon, RejoinIcon, SoundIcon } from "../../components/icons";
import { onPressAnywhere } from "../../components/WindowControls";
import { useT } from "../../i18n";
import { memory, presenceText } from "../../lib/text";
export type MenuItem = { icon: React.ReactNode; label: string; run: () => void; danger?: boolean };

export function AccountCard(p: {
  user: User | null;
  selected?: boolean;
  toggle?: () => void;
  /** His name for it, shown in place of the display name. */
  nickname?: string;
  color?: string;
  avatar?: string;
  sub: string;
  tag?: React.ReactNode;
  missing: boolean;
  busy: boolean;
  canPlay: boolean;
  onPlay: () => void;
  onExit: () => void;
  onRelogin?: () => void;
  menu?: MenuItem[];
  presence?: Presence;
  /** Set while it waits for room in a full server. */
  waiting?: { playing: number; max: number };
  onStopWait: () => void;
  /** This account's open clients. */
  clients: Client[];
  eco: boolean;
  onEco: () => void;
  /** Goes back in by itself when it drops. */
  rejoin: boolean;
  onRejoin: () => void;
  mute: boolean;
  onMute: () => void;
  /** Hours between its restarts, when set. */
  restartHours?: number;
  placeSaved: boolean;
  onFocus: () => void;
  /** N of its Ctrl+Shift+N, when the hotkeys are on. */
  hotkey?: number;
  /** A saved account's card can be dragged to another place. */
  dragId?: number;
  dragging?: boolean;
  dragHandlers?: React.HTMLAttributes<HTMLDivElement>;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [confirmExit, setConfirmExit] = useState(false);
  const live = p.clients.length > 0;
  useEffect(() => {
    if (!confirmExit) return;
    const timeout = setTimeout(() => setConfirmExit(false), 4000);
    return () => clearTimeout(timeout);
  }, [confirmExit]);
  useEffect(() => setConfirmExit(false), [live, p.user?.id]);
  const ref = useRef<HTMLDivElement>(null);
  // Closes on a press anywhere else (the top bar's drag region included: the kit's onPressAnywhere)
  // and on Esc.
  useEffect(() => {
    if (!open) return;
    const off = onPressAnywhere((e) => !ref.current?.contains(e.target as Node) && setOpen(false));
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", esc);
    return () => {
      off();
      window.removeEventListener("keydown", esc);
    };
  }, [open]);
  // The menu opens upward when the screen's scroll area has no room for it below the button (a
  // card in the last row), and more room above.
  const [up, setUp] = useState(false);
  useLayoutEffect(() => {
    if (!open) return setUp(false);
    const btn = ref.current;
    const menu = btn?.querySelector<HTMLElement>(".menu");
    const area = btn?.closest(".screen") ?? document.documentElement;
    if (!btn || !menu) return;
    const b = btn.getBoundingClientRect();
    const a = area.getBoundingClientRect();
    const below = a.bottom - b.bottom;
    const above = b.top - a.top;
    const need = menu.offsetHeight + 8;
    // Below when it fits; else above when it fits there; else the side with more room (the
    // screen scrolls to show the rest).
    setUp(need > below && (need <= above || above > below));
  }, [open]);

  return (
    <div
      className={`kit-card account ${p.missing ? "missing" : ""} ${p.dragHandlers ? "movable" : ""} ${p.dragging ? "dragging" : ""} ${p.color ? "colored" : ""} ${open ? "menu-open" : ""}`}
      style={p.color ? ({ "--acc": p.color } as React.CSSProperties) : undefined}
      data-account={p.dragId}
      {...p.dragHandlers}
    >
      <input type="checkbox" className="account-select"
        aria-label={t.selectAccount(p.nickname || p.user?.displayName || t.robloxApp)}
        checked={!!p.selected && !p.missing} disabled={!p.toggle || p.missing} onChange={p.toggle}
        onPointerDown={(e) => e.stopPropagation()} />
      <div className="account-top">
        <span className="avatar-wrap">
          {p.avatar ? <img className="avatar" src={p.avatar} alt="" draggable={false} /> : <span className="avatar empty" />}
          {p.presence && <span className={`presence-dot ${p.presence.kind}`} title={presenceText(p.presence, t)} />}
          {p.hotkey && (
            <span className="hotkey-chip" title={t.hotkeyChip(p.hotkey)}>
              {p.hotkey}
            </span>
          )}
        </span>
        <div className="account-id">
          <span className="account-name">
            {p.color && <span className="color-dot" />}
            {p.nickname || p.user?.displayName || t.robloxAccount}
          </span>
          {p.user && <span className="muted small account-handle">{p.nickname ? `${p.user.displayName} @${p.user.name}` : `@${p.user.name}`}</span>}
        </div>
      </div>
      {/* The card's corner button: the account's menu. */}
      {p.menu && (
        <div className="menu-wrap" ref={ref}>
          <button className="kit-corner-btn" onClick={() => setOpen((o) => !o)} aria-label={t.moreOptions} aria-haspopup="menu" aria-expanded={open}>
            <MoreIcon size={16} />
          </button>
          {open && (
            <div className={`menu ${up ? "up" : ""}`} role="menu">
              {live && p.canPlay && (
                <button role="menuitem" disabled={p.busy} onClick={() => { setOpen(false); p.onPlay(); }}>
                  <PlayIcon size={16} /> {t.play}
                </button>
              )}
              {p.menu.map((m) => (
                <button key={m.label} role="menuitem" className={m.danger ? "danger" : ""} onClick={() => { setOpen(false); m.run(); }}>
                  {m.icon}
                  {m.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      <div className="account-text">
        {p.tag && <span className="tag">{p.tag}</span>}
        <span className={`small ${p.missing ? "warn" : "muted"}`}>{p.sub}</span>
        {p.presence && p.presence.kind !== "offline" && <span className={`small presence-text ${p.presence.kind}`}>{presenceText(p.presence, t)}</span>}
        {(p.restartHours || p.placeSaved) && (
          <span className="chips">
            {p.restartHours ? <span className="chip">{t.restartChip(p.restartHours)}</span> : null}
            {p.placeSaved && <span className="chip">{t.placeChip}</span>}
          </span>
        )}
      </div>
      {p.clients.length > 0 && <LiveLine clients={p.clients} onFocus={p.onFocus} />}
      <div className="card-actions">
        {p.onRelogin ? (
          <button className="pill-btn ghost wide" onClick={p.onRelogin}>
            <LoginIcon size={16} /> {t.signInAgain}
          </button>
        ) : p.waiting ? (
          <button className="pill-btn ghost wide waiting" onClick={p.onStopWait} title={t.waitingSeatTitle}>
            {t.waitingSeat(p.waiting.playing, p.waiting.max)}
          </button>
        ) : live ? (
          <button className="pill-btn wide exit" title={confirmExit ? t.closeConfirm : t.exitGame}
            onClick={() => {
              if (!confirmExit) return setConfirmExit(true);
              setConfirmExit(false);
              p.onExit();
            }}>
            <span aria-hidden>■</span> {confirmExit ? t.close : t.exitGame}
          </button>
        ) : (
          <button className="pill-btn wide" disabled={!p.canPlay || p.busy} onClick={p.onPlay}>
            <PlayIcon size={16} /> {p.busy ? t.opening : t.play}
          </button>
        )}
        <button className={`round-btn rejoin-btn ${p.rejoin ? "on" : ""}`} onClick={p.onRejoin} title={p.rejoin ? t.rejoinOn : t.rejoinOff} aria-label={t.rejoinLabel} aria-pressed={p.rejoin}>
          <RejoinIcon size={16} />
        </button>
        <button className={`round-btn eco-btn ${p.eco ? "on" : ""}`} onClick={p.onEco} title={p.eco ? t.ecoOn : t.ecoOff} aria-label={t.ecoLabel} aria-pressed={p.eco}>
          <LeafIcon size={16} />
        </button>
        <button className={`round-btn mute-btn ${p.mute ? "on" : ""}`} onClick={p.onMute} title={p.mute ? t.muteOn : t.muteOff} aria-label={t.muteLabel} aria-pressed={p.mute}>
          {p.mute ? <MutedIcon size={16} /> : <SoundIcon size={16} />}
        </button>
      </div>
    </div>
  );
}

/** The open clients of an account: how many, their CPU and RAM summed, a click to bring one forward. */
export function LiveLine({ clients, onFocus }: { clients: Client[]; onFocus: () => void }) {
  const t = useT();
  const cpu = clients.reduce((n, c) => n + c.cpu, 0);
  const ram = clients.reduce((n, c) => n + c.ram, 0);
  const shown = clients.some((c) => c.window);
  // The worst state among its clients names the line: one dropped is what he needs to see.
  const down = clients.find((c) => c.state === "dropped") ?? clients.find((c) => c.state === "joinFailed");
  const starting = !down && clients.some((c) => c.state === "starting");
  const label = down
    ? down.state === "dropped"
      ? t.stateDropped(down.reason)
      : t.stateJoinFailed
    : starting
      ? t.stateStarting
      : clients.length > 1
        ? t.openMany(clients.length)
        : t.stateInGame;
  return (
    <button className={`live-line ${down ? "down" : starting || !shown ? "starting" : ""}`} onClick={onFocus} disabled={!shown} title={t.focusWindow}>
      <span className="live-dot" />
      <span className="live-label">{label}</span>
      <span className="live-stats">
        <span className="live-stat">
          CPU <b>{cpu < 10 ? cpu.toFixed(1) : Math.round(cpu)}%</b>
        </span>
        <span className="live-stat">
          RAM <b>{memory(ram)}</b>
        </span>
      </span>
    </button>
  );
}
