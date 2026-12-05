// Groups of accounts, one-click profiles and the schedule (organize.rs). The lists are saved whole
// at each change; a slot's last run is the Rust side's to keep.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Game, Group, Lists, Profile, Slot } from "../../api";
import { Toggle } from "../../components/Toggle";
import { ClockIcon, CloseIcon, LeafIcon, MoreIcon, PlayIcon, PlusIcon, SlidersIcon, TrashIcon, UsersIcon } from "../../components/icons";
import { useT } from "../../i18n";
import type { Person } from "../../state";
import { toast } from "../../toast";
import { ScreenTitle } from "../../components/ScreenTitle";
import { onPressAnywhere, useWindowModal } from "../../components/WindowControls";

const newId = () => crypto.randomUUID();
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
/** False once the sheet closed: a save that answers after he closed it does not close the next one. */
function useOpen() {
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);
  return open;
}

const minuteOf = (v: string) => {
  const [h, m] = v.split(":").map(Number);
  return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : null;
};

export function OrganizeBlock(p: {
  lists: Lists;
  onSave: (lists: Lists) => Promise<boolean>;
  people: Person[];
  game: Game | null;
  /** The accounts in economy mode now, a new profile's start. */
  eco: string[];
  sameServer: boolean;
  /** A run of several accounts is going (one at a time). */
  running: boolean;
  multi: boolean | null;
  /** Quackblox Dev leaving the multi to the official app: a run greyed by the multi says why. */
  byOfficial: boolean;
  onPlayGroup: (g: Group) => void;
  onRunProfile: (p: Profile) => void;
  /** The accounts with a Roblox open now. */
  open: string[];
  /** Closes the Roblox of these accounts. */
  onClose: (keys: string[]) => void;
}) {
  const t = useT();
  const [group, setGroup] = useState<Group | "new" | null>(null);
  const [profile, setProfile] = useState<Profile | "new" | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  useEffect(() => {
    if (!confirm) return;
    const timer = setTimeout(() => setConfirm(null), 4000);
    return () => clearTimeout(timer);
  }, [confirm]);
  const { groups, profiles, schedule } = p.lists;
  const nameOf = (key: string) => p.people.find((x) => x.key === key)?.name;
  /** Deleted on the second click. */
  const removing = (id: string, run: () => void) => () => {
    if (confirm !== id) return setConfirm(id);
    setConfirm(null);
    run();
  };
  // Saves go one after another, each made on the lists as the one before left them: two quick
  // clicks (two days of a slot) both count, instead of the second writing over the first.
  const latest = useRef(p.lists);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  useEffect(() => {
    latest.current = p.lists;
  }, [p.lists]);
  const save = (change: (l: Lists) => Partial<Lists>) => {
    const run = queue.current.then(async () => {
      const next = { ...latest.current, ...change(latest.current) };
      const ok = await p.onSave(next);
      if (ok) latest.current = next;
      return ok;
    });
    queue.current = run.catch(() => {});
    return run;
  };
  const saveSlot = (id: string, f: (s: Slot) => Slot) => save((l) => ({ schedule: l.schedule.map((s) => (s.id === id ? f(s) : s)) }));
  // More than one account needs the multi on (launch.rs).
  const canRun = (keys: string[]) => !p.running && (keys.length < 2 || p.multi === true);
  /** In a Dev with no official Quackblox, a run of 2+ accounts is greyed by the multi: its title says so. */
  const devWhy = (keys: string[]) => (p.byOfficial && p.multi === false && keys.length >= 2 ? t.multiOfficialOffTitle : null);
  /** How many of these accounts have a Roblox open now, for a card's live line. */
  const openOf = (keys: string[]) => keys.filter((k) => p.open.includes(k)).length;
  /** The times the schedule opens or closes a profile (its slots that are on). */
  const timesOf = (id: string) =>
    schedule
      .filter((s) => s.profile === id && s.on)
      .map((s) => `${s.action === "close" ? t.slotClose : t.slotOpen} ${hhmm(s.minute)}`)
      .join(" · ");

  return (
    <>
      <ScreenTitle lead={t.orgTitleLead} dim={t.orgTitleDim} hint={t.orgHint} />

      <h2 className="org-head">{t.groups}</h2>
      <div className="org-grid" data-org="groups">
        {groups.map((g) => (
          <OrgCard
            key={g.id}
            id={g.id}
            kind="group"
            lead={
              <span className="org-lead-icon">
                <UsersIcon size={18} />
              </span>
            }
            name={g.name}
            keys={g.accounts}
            people={p.people}
            open={openOf(g.accounts)}
            confirming={confirm === g.id}
            onEdit={() => setGroup(g)}
            onRemove={removing(g.id, () => save((l) => ({ groups: l.groups.filter((x) => x.id !== g.id) })))}
            lines={<span className="muted small org-names">{g.accounts.map((k) => nameOf(k) ?? "?").join(", ")}</span>}
          >
            <button
              className="pill-btn small org-main"
              disabled={!p.game || !canRun(g.accounts)}
              onClick={() => p.onPlayGroup(g)}
              title={devWhy(g.accounts) ?? (p.game ? t.playGroupTitle(p.game.name) : t.pickGameFirst)}
            >
              <PlayIcon size={14} /> <span className="org-btn-text">{t.playGroup}</span>
            </button>
            <button className="pill-btn ghost small" disabled={!g.accounts.some((k) => p.open.includes(k))} onClick={() => p.onClose(g.accounts)} title={t.closeGroupTitle}>
              {t.closeGroup}
            </button>
          </OrgCard>
        ))}
        <button className="kit-card org-add" onClick={() => setGroup("new")}>
          <span className="org-add-icon">
            <PlusIcon size={20} />
          </span>
          <span className="org-add-title">{t.newGroup}</span>
          {groups.length === 0 && <span className="muted small">{t.noGroups}</span>}
        </button>
      </div>

      <h2 className="org-head">{t.profiles}</h2>
      <div className="org-grid" data-org="profiles">
        {profiles.map((pr) => {
          const times = timesOf(pr.id);
          return (
            <OrgCard
              key={pr.id}
              id={pr.id}
              kind="profile"
              lead={pr.game.icon ? <img className="game-icon org-lead-game" src={pr.game.icon} width={40} height={40} alt="" /> : <span className="game-icon empty org-lead-game" />}
              name={pr.name}
              sub={pr.game.name}
              keys={pr.accounts}
              people={p.people}
              open={openOf(pr.accounts)}
              confirming={confirm === pr.id}
              onEdit={() => setProfile(pr)}
              // A slot of a deleted profile goes with it: the schedule has nothing to open.
              onRemove={removing(pr.id, () => save((l) => ({ profiles: l.profiles.filter((x) => x.id !== pr.id), schedule: l.schedule.filter((s) => s.profile !== pr.id) })))}
              lines={
                <>
                  <span className="muted small org-sub">
                    {t.accountsCount(pr.accounts.length)}
                    {pr.eco.length > 0 && ` · ${t.ecoLabel} ${pr.eco.length}`}
                    {pr.grid && ` · ${t.grid}`}
                  </span>
                  {times && (
                    <span className="muted small org-sub org-times">
                      <ClockIcon size={13} /> {times}
                    </span>
                  )}
                </>
              }
            >
              <button className="pill-btn small org-main" disabled={!canRun(pr.accounts)} onClick={() => p.onRunProfile(pr)} title={devWhy(pr.accounts) ?? t.runProfileTitle}>
                <PlayIcon size={14} /> <span className="org-btn-text">{t.runProfile}</span>
              </button>
              <button className="pill-btn ghost small" disabled={!pr.accounts.some((k) => p.open.includes(k))} onClick={() => p.onClose(pr.accounts)} title={t.closeProfileTitle}>
                {t.closeGroup}
              </button>
            </OrgCard>
          );
        })}
        <button className="kit-card org-add" onClick={() => setProfile("new")}>
          <span className="org-add-icon">
            <PlusIcon size={20} />
          </span>
          <span className="org-add-title">{t.newProfile}</span>
          {profiles.length === 0 && <span className="muted small">{t.noProfiles}</span>}
        </button>
      </div>

      <div className="kit-card org-schedule">
        <div className="org-schedule-head">
          <h2>{t.schedule}</h2>
          <button
            className="pill-btn ghost small"
            disabled={profiles.length === 0}
            title={profiles.length ? undefined : t.slotNeedsProfile}
            // A delete of the last profile may still be in the queue: then no time is added.
            onClick={() =>
              save((l) => (l.profiles.length ? { schedule: [...l.schedule, { id: newId(), profile: l.profiles[0].id, minute: 9 * 60, days: [], on: false, last: "", action: "open" }] } : {}))
            }
          >
            <PlusIcon size={14} /> {t.newSlot}
          </button>
        </div>
        <span className="muted small">{profiles.length ? t.scheduleHint : t.slotNeedsProfile}</span>
        {schedule.length === 0 && profiles.length > 0 && <span className="muted small">{t.noSlots}</span>}
        {schedule.map((slot) => (
          <div key={slot.id} className="slot-row" data-slot={slot.id}>
            <ClockIcon size={16} />
            <SlotTime minute={slot.minute} label={t.slotTime} onSave={(m) => saveSlot(slot.id, (s) => ({ ...s, minute: m }))} />
            <div className="slot-days" role="group">
              {t.days.map((d, i) => {
                const onDay = slot.days.includes(i);
                return (
                  <button
                    key={d}
                    className={`day ${onDay || slot.days.length === 0 ? "on" : ""}`}
                    aria-pressed={onDay || slot.days.length === 0}
                    onClick={() =>
                      saveSlot(slot.id, (s) => {
                        // From "every day", a click keeps only that day; the last one off is every day again.
                        const was = s.days.includes(i);
                        const days = s.days.length === 0 ? [i] : was ? s.days.filter((x) => x !== i) : [...s.days, i].sort();
                        return { ...s, days: days.length === 7 ? [] : days };
                      })
                    }
                  >
                    {d}
                  </button>
                );
              })}
            </div>
            <select
              className="slot-profile"
              aria-label={t.slotAction}
              value={slot.action ?? "open"}
              onChange={(e) => {
                const action = e.target.value as Slot["action"];
                saveSlot(slot.id, (s) => ({ ...s, action }));
              }}
            >
              <option value="open">{t.slotOpen}</option>
              <option value="close">{t.slotClose}</option>
            </select>
            <select
              className="slot-profile"
              aria-label={t.slotProfile}
              value={slot.profile}
              onChange={(e) => {
                const id = e.target.value;
                saveSlot(slot.id, (s) => ({ ...s, profile: id }));
              }}
            >
              {profiles.map((pr) => (
                <option key={pr.id} value={pr.id}>
                  {pr.name}
                </option>
              ))}
            </select>
            <span className="muted small org-sub slot-last">{slot.last ? t.slotLast(slot.last.split("-").reverse().join("/")) : slot.days.length === 0 ? t.everyDay : ""}</span>
            <label className="footer-toggle" title={t.slotOn}>
              <Toggle on={slot.on} onChange={(v) => saveSlot(slot.id, (s) => ({ ...s, on: v }))} />
            </label>
            <button className="round-btn small-btn" title={confirm === slot.id ? t.removeConfirm : t.remove} aria-label={t.remove} onClick={removing(slot.id, () => save((l) => ({ schedule: l.schedule.filter((s) => s.id !== slot.id) })))}>
              {confirm === slot.id ? "?" : <TrashIcon size={14} />}
            </button>
          </div>
        ))}
      </div>

      {group && (
        <GroupSheet
          // A new key when another group is edited: the sheet starts from that group, not the last.
          key={group === "new" ? "new" : group.id}
          group={group === "new" ? null : group}
          people={p.people}
          onClose={() => setGroup(null)}
          onSave={(g) => save((l) => ({ groups: l.groups.some((x) => x.id === g.id) ? l.groups.map((x) => (x.id === g.id ? g : x)) : [...l.groups, g] }))}
        />
      )}
      {profile && (
        <ProfileSheet
          key={profile === "new" ? "new" : profile.id}
          profile={profile === "new" ? null : profile}
          people={p.people}
          game={p.game}
          eco={p.eco}
          sameServer={p.sameServer}
          onClose={() => setProfile(null)}
          onSave={(pr) => save((l) => ({ profiles: l.profiles.some((x) => x.id === pr.id) ? l.profiles.map((x) => (x.id === pr.id ? pr : x)) : [...l.profiles, pr] }))}
        />
      )}
    </>
  );
}

/** A slot's time. The field keeps what he types: tied to the saved lists, it went back to the old
 *  time until the save answered, which broke typing the hour's two digits. It saves 700 ms after
 *  the last change, or at once when it loses the focus; a failed save shows the saved time again. */
function SlotTime(p: { minute: number; label: string; onSave: (minute: number) => Promise<boolean> }) {
  const [text, setText] = useState(hhmm(p.minute));
  const editing = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const pending = useRef<string | null>(null);
  const saved = useRef(p.minute);
  const saving = useRef(0);
  const onSave = useRef(p.onSave);
  onSave.current = p.onSave;
  /** Back to the saved time, unless he is typing or a change is still on its way. */
  const settle = () => {
    if (!editing.current && pending.current === null && saving.current === 0) setText(hhmm(saved.current));
  };
  useEffect(() => {
    saved.current = p.minute;
    settle();
  }, [p.minute]);
  const flush = () => {
    clearTimeout(timer.current);
    const v = pending.current;
    pending.current = null;
    const m = v === null ? null : minuteOf(v);
    if (m === null || m === saved.current) return settle();
    saving.current++;
    onSave
      .current(m)
      .then((ok) => {
        // Saved: the lists bring this minute on the next render; no flash of the old time first.
        if (ok) saved.current = m;
      })
      .finally(() => {
        saving.current--;
        settle();
      });
  };
  // A change still waiting when the screen closes is saved, not dropped.
  useEffect(() => () => flush(), []);
  return (
    <input
      type="time"
      className="slot-time"
      aria-label={p.label}
      value={text}
      onFocus={() => (editing.current = true)}
      onBlur={() => {
        editing.current = false;
        flush();
      }}
      onChange={(e) => {
        setText(e.target.value);
        pending.current = e.target.value;
        clearTimeout(timer.current);
        timer.current = setTimeout(flush, 700);
      }}
    />
  );
}

/** How many faces a card shows before "+N". */
const FACES = 5;

/** One group or profile as a card: its name, its accounts as faces, the main action and close
 *  below, edit and delete in the corner button's menu (delete asks a second click, as before). */
function OrgCard(p: {
  id: string;
  kind: "group" | "profile";
  lead: React.ReactNode;
  name: string;
  sub?: string;
  keys: string[];
  people: Person[];
  /** How many of its accounts have a Roblox open now. */
  open: number;
  confirming: boolean;
  onEdit: () => void;
  onRemove: () => void;
  lines: React.ReactNode;
  children: React.ReactNode;
}) {
  const t = useT();
  const [menu, setMenu] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  // Closes on a press anywhere else (the top bar's drag region included: the kit's onPressAnywhere)
  // and on Esc.
  useEffect(() => {
    if (!menu) return;
    const off = onPressAnywhere((e) => !ref.current?.contains(e.target as Node) && setMenu(false));
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setMenu(false);
    window.addEventListener("keydown", esc);
    return () => {
      off();
      window.removeEventListener("keydown", esc);
    };
  }, [menu]);
  const shown = p.keys.slice(0, FACES);
  return (
    <div ref={ref} className={`kit-card org-card ${menu ? "menu-open" : ""}`} data-org-card={p.id} data-kind={p.kind}>
      <div className="org-card-head">
        {p.lead}
        <div className="org-card-titles">
          <span className="org-name" title={p.name}>
            {p.name}
          </span>
          {p.sub && <span className="muted small org-sub">{p.sub}</span>}
        </div>
      </div>
      <button className="kit-corner-btn" aria-label={t.moreOptions} title={t.moreOptions} aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu((m) => !m)}>
        <MoreIcon size={16} />
      </button>
      {menu && (
        <div className="org-menu" role="menu">
          <button
            role="menuitem"
            onClick={() => {
              setMenu(false);
              p.onEdit();
            }}
          >
            <SlidersIcon size={16} />
            {t.edit}
          </button>
          {/* The first click asks (its label changes for 4 s), the second deletes and closes the menu. */}
          <button
            role="menuitem"
            className="danger"
            onClick={() => {
              if (p.confirming) setMenu(false);
              p.onRemove();
            }}
          >
            <TrashIcon size={16} />
            {p.confirming ? t.removeConfirm : t.remove}
          </button>
        </div>
      )}
      <div className="org-faces">
        {shown.map((k, i) => {
          const x = p.people.find((y) => y.key === k);
          const name = x?.name ?? "?";
          return x?.avatar ? (
            <img key={k + i} className="org-face" src={x.avatar} alt={name} title={name} draggable={false} />
          ) : (
            <span key={k + i} className="org-face empty" title={name}>
              {x ? name.slice(0, 1).toUpperCase() : "?"}
            </span>
          );
        })}
        {p.keys.length > FACES && <span className="org-face more">+{p.keys.length - FACES}</span>}
      </div>
      <div className="org-lines">
        {p.lines}
        {p.open > 0 && (
          <span className="small org-live">
            <span className="live-dot" /> {t.openNow(p.open, p.keys.length)}
          </span>
        )}
      </div>
      <div className="org-actions">{p.children}</div>
    </div>
  );
}

function Sheet(p: { title: string; onClose: () => void; children: React.ReactNode }) {
  const t = useT();
  // Over the whole window: the window's buttons and drag area stay above it (kit).
  useWindowModal();
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && p.onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [p.onClose]);
  // Over the whole window, out of the screen and its panels (a panel can trap a fixed box).
  return createPortal(
    <div className="sheet-backdrop" onMouseDown={(e) => e.target === e.currentTarget && p.onClose()}>
      <div className="sheet org-sheet" role="dialog" aria-label={p.title}>
        <div className="sheet-head">
          <h3>{p.title}</h3>
          <button className="kit-icon-btn" onClick={p.onClose} aria-label={t.close} title={t.close}>
            <CloseIcon size={14} />
          </button>
        </div>
        <div className="sheet-body">{p.children}</div>
      </div>
    </div>,
    document.body,
  );
}

/** The accounts to tick, in card order, as chips; with `eco`, a leaf inside each one ticked. */
function PeoplePicker(p: { people: Person[]; picked: string[]; onPick: (keys: string[]) => void; eco?: string[]; onEco?: (keys: string[]) => void }) {
  const t = useT();
  return (
    <div className="people">
      {p.people.map((x) => {
        const on = p.picked.includes(x.key);
        const eco = p.eco?.includes(x.key) ?? false;
        return (
          <div key={x.key} className={`person ${on ? "on" : ""}`}>
            <button className="person-pick" aria-pressed={on} onClick={() => p.onPick(on ? p.picked.filter((k) => k !== x.key) : [...p.picked, x.key])}>
              {x.avatar ? <img className="friend-face small-face" src={x.avatar} alt="" /> : <span className="friend-face small-face" />}
              <span>{x.name}</span>
            </button>
            {p.onEco && on && (
              <button
                className={`round-btn small-btn eco-btn ${eco ? "on" : ""}`}
                aria-pressed={eco}
                aria-label={t.ecoLabel}
                title={t.profileEcoTitle}
                onClick={() => p.onEco!(eco ? p.eco!.filter((k) => k !== x.key) : [...p.eco!, x.key])}
              >
                <LeafIcon size={14} />
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}

function GroupSheet(p: { group: Group | null; people: Person[]; onClose: () => void; onSave: (g: Group) => Promise<boolean> }) {
  const t = useT();
  const [name, setName] = useState(p.group?.name ?? "");
  const [picked, setPicked] = useState<string[]>(p.group?.accounts ?? []);
  const open = useOpen();
  const submit = async () => {
    if (!name.trim()) return toast(t.needName);
    // Card order, so the group opens in the order he sees. An account removed since is not kept.
    const accounts = p.people.map((x) => x.key).filter((k) => picked.includes(k));
    if (!accounts.length) return toast(t.pickOneAccount);
    if ((await p.onSave({ id: p.group?.id ?? newId(), name: name.trim(), accounts })) && open.current) p.onClose();
  };
  return (
    <Sheet title={p.group ? p.group.name : t.newGroup} onClose={p.onClose}>
      <input className="sheet-input" value={name} placeholder={t.groupName} onChange={(e) => setName(e.target.value)} autoFocus />
      <span className="muted small org-sheet-label">{t.pickAccounts}</span>
      <PeoplePicker people={p.people} picked={picked} onPick={setPicked} />
      <div className="sheet-foot">
        <button className="pill-btn ghost small" onClick={p.onClose}>
          {t.cancel}
        </button>
        <button className="pill-btn small" onClick={submit}>
          {t.save}
        </button>
      </div>
    </Sheet>
  );
}

function ProfileSheet(p: {
  profile: Profile | null;
  people: Person[];
  game: Game | null;
  eco: string[];
  sameServer: boolean;
  onClose: () => void;
  onSave: (pr: Profile) => Promise<boolean>;
}) {
  const t = useT();
  const [name, setName] = useState(p.profile?.name ?? "");
  const [game, setGame] = useState<Game | null>(p.profile?.game ?? p.game);
  const [picked, setPicked] = useState<string[]>(p.profile?.accounts ?? []);
  const [eco, setEco] = useState<string[]>(p.profile?.eco ?? p.eco);
  const [grid, setGrid] = useState(p.profile?.grid ?? true);
  const [same, setSame] = useState(p.profile?.sameServer ?? p.sameServer);
  const open = useOpen();
  const submit = async () => {
    if (!name.trim()) return toast(t.needName);
    if (!game) return toast(t.profileNeedsGame);
    const accounts = p.people.map((x) => x.key).filter((k) => picked.includes(k));
    if (!accounts.length) return toast(t.pickOneAccount);
    const saved = await p.onSave({ id: p.profile?.id ?? newId(), name: name.trim(), game, accounts, eco: eco.filter((k) => accounts.includes(k)), grid, sameServer: same });
    if (saved && open.current) p.onClose();
  };
  return (
    <Sheet title={p.profile ? p.profile.name : t.newProfile} onClose={p.onClose}>
      <input className="sheet-input" value={name} placeholder={t.profileName} onChange={(e) => setName(e.target.value)} autoFocus />
      <span className="muted small org-sheet-label">{t.profileGame}</span>
      <div className="org-sheet-game">
        {game?.icon ? <img className="game-icon" src={game.icon} width={32} height={32} alt="" /> : <span className="game-icon empty" style={{ width: 32, height: 32 }} />}
        <span className="org-name">{game?.name ?? t.profileNeedsGame}</span>
        {p.game && (!game || game.placeId !== p.game.placeId || game.jobId !== p.game.jobId || game.linkCode !== p.game.linkCode) && (
          <button className="pill-btn ghost small" onClick={() => setGame(p.game)}>
            {t.profileUseGame}
          </button>
        )}
      </div>
      <span className="muted small org-sheet-label">{t.pickAccounts}</span>
      <PeoplePicker people={p.people} picked={picked} onPick={setPicked} eco={eco} onEco={setEco} />
      <div className="org-sheet-opts">
        <label className="footer-toggle">
          <Toggle on={grid} onChange={setGrid} />
          {t.profileGrid}
        </label>
        <label className="footer-toggle" title={t.sameServerTitle}>
          <Toggle on={same} onChange={setSame} />
          {t.profileSameServer}
        </label>
      </div>
      <div className="sheet-foot">
        <button className="pill-btn ghost small" onClick={p.onClose}>
          {t.cancel}
        </button>
        <button className="pill-btn small" onClick={submit}>
          {t.save}
        </button>
      </div>
    </Sheet>
  );
}
