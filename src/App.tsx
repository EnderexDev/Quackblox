import { useCallback, useEffect, useRef, useState } from "react";
import { api, on, type Account, type Clients, type Game, type Group, type Lists, type Plan, type Presence, type Profile, type Settings, type Stats, type Summary, type User } from "./api";
import { ArrowUpIcon, CloseIcon, CommandIcon, FollowIcon, GlobeIcon, GridIcon, MinimizeIcon, PcIcon, PlusIcon, ScreenIcon, SlidersIcon, TrashIcon, UsersIcon } from "./components/icons";
import { Toggle } from "./components/Toggle";
import { APP_NAME, Logo } from "./components/Logo";
import { notify, toast, Toasts } from "./toast";
import { getLang, setLang, t as texts, useT, type Lang } from "./i18n";
import { Palette, type Command } from "./components/Palette";
import { print, ScreensSheet } from "./components/Screens";
import { AccountSheet } from "./components/AccountSheet";
import { FriendsSheet } from "./components/FriendsSheet";
import { MultiPill } from "./components/MultiPill";
import { AppContext, type Person } from "./state";
import { gameArg, sameRecent } from "./lib/games";
import { ago, fellText, labelOf } from "./lib/text";
import { extrasOf, NO_EXTRAS, NO_VIGIA, vigiaOf, type ExtrasSettings, type VigiaSettings } from "./lib/settings";
import { GamePicker } from "./screens/play/GamePicker";
import { AccountCard } from "./screens/play/AccountCard";
import { OrganizeBlock } from "./screens/groups/Organize";
import { VigiaBlock } from "./screens/watch/VigiaBlock";
import { HistoryBlock } from "./screens/watch/HistoryBlock";
import { ErrorLookup } from "./screens/watch/ErrorLookup";
import { StatsBlock } from "./screens/hours/StatsBlock";
import { ExtrasBlock } from "./screens/settings/ExtrasBlock";
import { TransferBlock } from "./screens/settings/TransferBlock";
import { UpdateLink } from "./screens/settings/UpdateLink";
import { LanguageSwitch } from "./screens/settings/LanguageSwitch";

const NO_CLIENTS: Clients = { clients: [], eco: [], rejoin: [], mute: [], restart: {}, places: [], others: 0 };
/** What the bar under the app's name says: no Roblox open, some open, all in a game, one dropped. */
export type Mood = "sleeping" | "playing" | "cheering" | "panic";
/** How long the bar says a client dropped, and that every client is in. */
const PANIC_MS = 8000;
const CHEER_MS = 4000;

const RECENTS_KEY = "quackblox.recents";
const GAME_KEY = "quackblox.game";
const SAME_SERVER_KEY = "quackblox.sameServer";
/** How often the accounts' presence is asked while the window has focus (15 in a row passed, 28/10/26). */
const PRESENCE_MS = 20000;
/** The window shows and has focus (body.idle comes from main.tsx); polls that only feed the screen wait otherwise. */
const looking = () => document.visibilityState === "visible" && !document.body.classList.contains("idle");

const readJson = <T,>(key: string, fallback: T): T => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "") as T;
  } catch {
    return fallback;
  }
};

/** The window state: the data, the effects and the actions, for App and every screen (useApp). */
function useAppState() {
  const t = useT();
  const [multi, setMulti] = useState<boolean | null>(null);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [appUser, setAppUser] = useState<User | null>(null);
  const [appError, setAppError] = useState<string | null>(null);
  const [avatars, setAvatars] = useState<Record<number, string>>({});
  const [game, setGame] = useState<Game | null>(() => readJson<Game | null>(GAME_KEY, null));
  // Lists saved before one recent per game kept every server picked: the newest of each stays.
  const [recents, setRecents] = useState<Game[]>(() =>
    readJson<Game[]>(RECENTS_KEY, []).filter((g, i, all) => all.findIndex((o) => sameRecent(o, g)) === i),
  );
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const [startup, setStartup] = useState(false);
  const [autoClose, setAutoClose] = useState(true);
  const [stuck, setStuck] = useState(false);
  const [hotkeys, setHotkeys] = useState(true);
  const [vigia, setVigia] = useState<VigiaSettings>(NO_VIGIA);
  const [extras, setExtras] = useState<ExtrasSettings>(NO_EXTRAS);
  const [screens, setScreens] = useState(false);
  /** The name of the account that just dropped, while the bar says so. */
  const [alarm, setAlarm] = useState<string | null>(null);
  const [cheer, setCheer] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [clients, setClients] = useState<Clients>(NO_CLIENTS);
  const [presence, setPresence] = useState<Record<string, Presence>>({});
  const [sameServer, setSameServer] = useState(() => localStorage.getItem(SAME_SERVER_KEY) === "1");
  /** The accounts waiting for room in a full server, with how full it was at the last look. */
  const [waiting, setWaiting] = useState<Record<string, { playing: number; max: number }>>({});
  const [friendsOf, setFriendsOf] = useState<{ key: string; name: string } | null>(null);
  const [lists, setLists] = useState<Lists>({ groups: [], profiles: [], schedule: [], favorites: [] });
  const [palette, setPalette] = useState(false);
  /** The account whose settings sheet is open ("app" or a saved id). */
  const [settingsOf, setSettingsOf] = useState<string | null>(null);
  const alarmTimer = useRef<number | undefined>(undefined);
  /** The saved account the Roblox app is logged in to, when it is one: its nickname and color follow the app's card. */
  const appSaved = appUser ? accounts.find((a) => a.id === appUser.id) : undefined;
  // Read by the listeners set up once: the names as they are now.
  const nameOf = useRef((key: string) => key);
  nameOf.current = (key) => {
    if (key === "app") return appSaved ? labelOf(appSaved) : (appUser?.displayName ?? "Roblox");
    const a = accounts.find((a) => String(a.id) === key);
    return a ? labelOf(a) : "Roblox";
  };

  const loadAccounts = useCallback(() => api.accounts().then(setAccounts).catch(toast), []);
  const loadAppAccount = useCallback(
    () =>
      api
        .appAccount()
        .then((u) => {
          setAppUser(u);
          setAppError(null);
        })
        .catch((e) => {
          setAppUser(null);
          setAppError(String(e));
        }),
    [],
  );

  useEffect(() => {
    api.startup().then(setStartup);
    api.settings().then((s) => {
      setAutoClose(s.autoClose);
      setHotkeys(s.hotkeys);
      setVigia(vigiaOf(s));
      setExtras(extrasOf(s));
    });
    api.clients().then(setClients);
    loadAccounts();
    loadAppAccount();
    // An event after the status was read wins over it.
    let heard = false;
    const offs = [
      on.multi((m) => {
        heard = true;
        setMulti(m);
        if (m) setStuck(false);
      }),
      on.multiStuck(() => setStuck(true)),
      on.startup(setStartup),
      on.robloxClosed(() => notify(texts().closedRoblox, "info")),
      on.accountAdded((u) => {
        notify(texts().accountAdded(u.displayName));
        loadAccounts();
      }),
      on.accountError(toast),
      on.clients(setClients),
      // A drop, a crash or a join that never happened (vigia.rs). Leaving on purpose is none.
      on.clientFell((e) => {
        toast(fellText(e, texts()));
        setAlarm(e.name);
        clearTimeout(alarmTimer.current);
        alarmTimer.current = window.setTimeout(() => setAlarm(null), PANIC_MS);
      }),
      on.clientRejoin((e) => (e.error ? toast(texts().rejoinFailed(e.name, e.error)) : notify(texts().rejoined(e.name), "info"))),
      on.clientRestart((e) => (e.error ? toast(texts().restartFailed(e.name, e.error)) : notify(texts().restarted(e.name), "info"))),
      on.clientRam((e) => toast(texts().ramHigh(e.name, e.mb, e.reopen))),
      on.accountsChanged(loadAccounts),
      on.hotkeysFailed((keys) => toast(texts().hotkeysFailed(keys))),
    ];
    // Read only once every listener is in, so nothing that happens in between is missed. A
    // Roblox closed before the window loaded still gets its notice.
    Promise.all(offs).then(() =>
      api.multiStatus().then((s) => {
        if (!heard) setMulti(s.active);
        // Only ever raises it: a "multi-stuck" heard meanwhile is never undone by an older read.
        setStuck((was) => was || s.stuck);
        if (s.closed > 0) notify(texts().closedRoblox, "info");
      }),
    );
    // The app's login, and the tray's "start with Windows", can change while the window is hidden.
    const refresh = () => {
      if (document.visibilityState !== "visible") return;
      loadAppAccount();
      api.startup().then(setStartup);
    };
    document.addEventListener("visibilitychange", refresh);
    return () => {
      offs.forEach((p) => p.then((off) => off()));
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [loadAccounts, loadAppAccount]);

  // Groups, profiles and the schedule; read again when a slot ran (its last day changed).
  useEffect(() => {
    const load = () => api.lists().then(setLists).catch(toast);
    load();
    const off = on.scheduleRan(load);
    return () => {
      off.then((f) => f());
    };
  }, []);
  const saveLists = (next: Lists) =>
    api
      .setLists(next)
      .then((l) => {
        setLists(l);
        return true;
      })
      .catch((e) => {
        toast(e);
        return false;
      });

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPalette((o) => !o);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);

  // Avatars for every account shown, asked once each: an id with no image (or a failed
  // request) is not asked again until the app restarts.
  const asked = useRef(new Set<number>());
  useEffect(() => {
    const ids = [...accounts.map((a) => a.id), ...(appUser ? [appUser.id] : [])].filter((id) => !asked.current.has(id));
    if (!ids.length) return;
    ids.forEach((id) => asked.current.add(id));
    api.avatars(ids).then((pairs) => pairs.length && setAvatars((m) => ({ ...m, ...Object.fromEntries(pairs) })));
  }, [accounts, appUser]);

  // Where each account is, asked again while the window has focus; asked at once when it gets
  // it back. Only the cards show it, so nothing is lost while nobody looks.
  useEffect(() => {
    const load = () => {
      if (!looking()) return;
      api.presence().then(setPresence).catch(() => {});
      // The Roblox app's login turns into the last account that played: its card follows.
      loadAppAccount();
    };
    load();
    const timer = setInterval(load, PRESENCE_MS);
    window.addEventListener("app-focus", load);
    return () => {
      clearInterval(timer);
      window.removeEventListener("app-focus", load);
    };
  }, [accounts.length, appUser?.id]);

  const pickGame = (g: Game | null) => {
    setGame(g);
    localStorage.setItem(GAME_KEY, JSON.stringify(g));
    if (!g) return;
    setRecents((rs) => {
      const next = [g, ...rs.filter((r) => !sameRecent(r, g))].slice(0, 8);
      localStorage.setItem(RECENTS_KEY, JSON.stringify(next));
      return next;
    });
  };

  // The phone page offers the same recent games.
  useEffect(() => {
    api.phoneGames(recents.map((r) => ({ game: gameArg(r), name: r.name }))).catch(() => {});
  }, [recents]);

  const forgetRecent = (g: Game) =>
    setRecents((rs) => {
      const next = rs.filter((r) => !sameRecent(r, g));
      localStorage.setItem(RECENTS_KEY, JSON.stringify(next));
      return next;
    });

  // Read synchronously by play(), so a second click on a busy account does nothing.
  const busyNow = useRef(new Set<string>());
  const [playingAll, setPlayingAll] = useState(false);

  // Stopping a wait for room: the card lets go at once, the run hears it at its next look (launch.rs).
  const stopWaiting = (key: string) => {
    setWaiting(({ [key]: _, ...rest }) => rest);
    api.stopWait(key).catch(toast);
  };

  const markBusy = (key: string, on: boolean) => {
    if (on) busyNow.current.add(key);
    else busyNow.current.delete(key);
    setBusy((b) => {
      const n = new Set(b);
      if (on) n.add(key);
      else n.delete(key);
      return n;
    });
  };

  // Each step of a run (launch.rs), wherever it came from: a card, a group, a profile, the schedule.
  useEffect(() => {
    const off = on.launch((s) => {
      const tx = texts();
      const clearWait = () => setWaiting(({ [s.account]: _, ...rest }) => rest);
      switch (s.kind) {
        case "seat":
          markBusy(s.account, true);
          setWaiting((w) => ({ ...w, [s.account]: { playing: s.playing, max: s.max } }));
          break;
        case "opening":
          markBusy(s.account, true);
          clearWait();
          break;
        case "opened":
          notify(s.multi ? tx.openingGame(s.game, s.name) : tx.openingWithoutMulti(s.name), s.multi ? "success" : "info");
          if (s.account !== "app") loadAccounts();
          // The client takes a few seconds to show; the button stays busy meanwhile.
          setTimeout(() => markBusy(s.account, false), 4000);
          break;
        case "failed":
          toast(`${s.name}: ${s.error ?? ""}`);
          markBusy(s.account, false);
          clearWait();
          if (s.account !== "app") loadAccounts();
          break;
        case "stopped":
          notify(tx.waitStopped(s.name), "info");
          markBusy(s.account, false);
          clearWait();
          break;
        case "seatOpened":
          notify(tx.seatOpened(s.name));
          break;
        case "firstServer":
          notify(tx.waitingFirstServer(s.name), "info");
          break;
        case "sameServer":
          notify(tx.sameServerFound);
          break;
        case "sameServerTimeout":
          notify(tx.sameServerTimeout, "info");
          break;
        case "grid":
          notify(tx.gridDone(s.count), "info");
          break;
      }
    });
    // A window opened in the middle of a run (the schedule's, from the tray) shows who is busy.
    api.launchBusy().then((keys) => keys.forEach((k) => markBusy(k, true)));
    return () => {
      off.then((f) => f());
    };
  }, [loadAccounts]);

  /** Opens a client of the account in the game picked, or in `target`. */
  const play = async (key: string, target: Game | null = game) => {
    if (!target) {
      toast(t.pickGameFirst);
      return;
    }
    if (busyNow.current.has(key)) return;
    markBusy(key, true);
    let opened = 0;
    try {
      opened = (await api.launch({ accounts: [key], game: gameArg(target), gameName: target.name })).opened;
    } catch (e) {
      toast(e);
    } finally {
      // An open lets go 4 s after (the "opened" step); a failure or a stopped wait, at once.
      if (!opened) markBusy(key, false);
    }
  };

  /** Several accounts one after another: "Jogar com todas", a group, a profile. */
  const runMany = async (run: () => Promise<Summary>) => {
    if (playingAll) return;
    setPlayingAll(true);
    try {
      const s = await run();
      if (s.failed.length || s.opened > 1) notify(t.runDone(s.opened, s.failed.length), s.failed.length ? "info" : "success");
    } catch (e) {
      toast(e);
    } finally {
      setPlayingAll(false);
    }
  };
  const planFor = (keys: string[], g: Game): Plan => ({ accounts: keys, game: gameArg(g), gameName: g.name, sameServer });
  // The Roblox app's card first, as before; one saved account equal to it opens once (launch.rs).
  const playAll = () => game && runMany(() => api.launch(planFor(["app", ...accounts.filter((a) => !a.expired).map((a) => String(a.id))], game)));
  const playGroup = (g: Group) => {
    if (!game) return toast(t.pickGameFirst);
    runMany(() => api.launch(planFor(g.accounts, game)));
  };
  const runProfile = (p: Profile) => runMany(() => api.runProfile(p.id));

  const toggleSameServer = (on: boolean) => {
    setSameServer(on);
    localStorage.setItem(SAME_SERVER_KEY, on ? "1" : "0");
  };

  const remove = async (a: Account) => {
    try {
      await api.removeAccount(a.id);
      notify(t.accountRemoved(a.displayName), "info");
    } catch (e) {
      toast(e);
    }
    loadAccounts();
  };

  const moveUp = async (a: Account, index: number) => {
    await api.moveAccount(a.id, Math.max(0, index - 1)).catch(toast);
    loadAccounts();
  };

  // Shown at once; saved with the other settings, and put back if saving fails.
  const changeLanguage = (l: Lang) => {
    const before = getLang();
    if (l === before) return;
    setLang(l);
    api
      .setSettings({ autoClose, hotkeys, ...vigia, ...extras, language: l })
      .then((s) => setLang(s.language))
      .catch((e) => {
        setLang(before);
        toast(e);
      });
  };

  // The window sends every setting each time (settings.rs): the ones not changing go as they are.
  const saveSettings = (change: Partial<Omit<Settings, "language">>) => {
    setSavingSettings(true);
    return api
      .setSettings({ autoClose, hotkeys, ...vigia, ...extras, language: getLang(), ...change })
      .then((s) => {
        setAutoClose(s.autoClose);
        setHotkeys(s.hotkeys);
        setVigia(vigiaOf(s));
        setExtras(extrasOf(s));
        return true;
      })
      .catch((e) => {
        toast(e);
        return false;
      })
      .finally(() => setSavingSettings(false));
  };

  const clientsOf = (key: string) => clients.clients.filter((c) => c.account === key);
  const windowsOpen = clients.clients.filter((c) => c.window).length + clients.others;
  // Shown at once; the answer (and the watcher's next snapshot) confirms it.
  const toggleEco = (key: string) => {
    const on = !clients.eco.includes(key);
    setClients((c) => ({ ...c, eco: on ? [...c.eco, key] : c.eco.filter((k) => k !== key) }));
    api.setEco(key, on).then(setClients).catch(toast);
  };
  const toggleRejoin = (key: string) => {
    const on = !clients.rejoin.includes(key);
    setClients((c) => ({ ...c, rejoin: on ? [...c.rejoin, key] : c.rejoin.filter((k) => k !== key) }));
    api.setRejoin(key, on).then(setClients).catch(toast);
  };
  const toggleMute = (key: string) => {
    const on = !clients.mute.includes(key);
    setClients((c) => ({ ...c, mute: on ? [...c.mute, key] : c.mute.filter((k) => k !== key) }));
    api.setMute(key, on).then(setClients).catch(toast);
  };
  /** Closes the Roblox of these accounts (a group, a profile, all). */
  const closeMany = (keys: string[]) =>
    api
      .closeClients(keys)
      .then((n) => notify(t.closedCount(n), "info"))
      .catch(toast);
  const openKeys = [...new Set(clients.clients.map((c) => c.account))];
  const [confirmCloseAll, setConfirmCloseAll] = useState(false);
  useEffect(() => {
    if (!confirmCloseAll) return;
    const timer = setTimeout(() => setConfirmCloseAll(false), 4000);
    return () => clearTimeout(timer);
  }, [confirmCloseAll]);
  const applyPlaces = () =>
    api
      .applyPlaces()
      .then((n) => notify(t.placesApplied(n), "info"))
      .catch(toast);
  /** `place`: the saved account's place, from 0, for its Ctrl+Shift number; none for the app's. */
  const live = (key: string, place?: number) => ({
    presence: presence[key],
    waiting: waiting[key],
    onStopWait: () => stopWaiting(key),
    clients: clientsOf(key),
    eco: clients.eco.includes(key),
    onEco: () => toggleEco(key),
    rejoin: clients.rejoin.includes(key),
    onRejoin: () => toggleRejoin(key),
    mute: clients.mute.includes(key),
    onMute: () => toggleMute(key),
    restartHours: clients.restart[key],
    placeSaved: clients.places.includes(key),
    onFocus: () => api.focusClient(key).catch(toast),
    hotkey: hotkeys && place !== undefined && place < 9 ? place + 1 : undefined,
  });

  // Hold and drag a saved account's card to give it another place. The list moves under the
  // pointer while it is held, and the new place is saved when it is let go.
  // `order` is the list of ids as it stands under the pointer, kept here so the drop reads the
  // place moved to even before React has drawn it; `pointer` ignores a second finger.
  const drag = useRef<{ id: number; pointer: number; x: number; y: number; moved: boolean; order: number[] } | null>(null);
  const [dragId, setDragId] = useState<number | null>(null);
  const dragHandlers = (a: Account) => ({
    onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => {
      // The card's own buttons keep their clicks.
      if (drag.current || e.button !== 0 || (e.target as HTMLElement).closest("button, .menu")) return;
      drag.current = { id: a.id, pointer: e.pointerId, x: e.clientX, y: e.clientY, moved: false, order: accounts.map((x) => x.id) };
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => {
      const d = drag.current;
      if (!d || e.pointerId !== d.pointer) return;
      if (!d.moved) {
        if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6) return;
        d.moved = true;
        setDragId(d.id);
      }
      const over = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("[data-account]");
      const overId = over ? Number(over.dataset.account) : null;
      if (overId === null || overId === d.id) return;
      const from = d.order.indexOf(d.id);
      const to = d.order.indexOf(overId);
      if (from < 0 || to < 0) return;
      d.order.splice(to, 0, ...d.order.splice(from, 1));
      const order = [...d.order];
      setAccounts((list) => order.map((id) => list.find((x) => x.id === id)).filter((x): x is Account => !!x));
    },
    onPointerUp: (e: React.PointerEvent<HTMLDivElement>) => {
      const d = drag.current;
      if (!d || e.pointerId !== d.pointer) return;
      drag.current = null;
      setDragId(null);
      if (!d.moved) return;
      api.moveAccount(d.id, Math.max(0, d.order.indexOf(d.id))).catch(toast).finally(loadAccounts);
    },
    onPointerCancel: (e: React.PointerEvent<HTMLDivElement>) => {
      if (drag.current?.pointer !== e.pointerId) return;
      drag.current = null;
      setDragId(null);
      loadAccounts();
    },
  });

  const playable = (appUser ? 1 : 0) + accounts.filter((a) => !a.expired && a.id !== appUser?.id).length;

  // The bar cheers once every client open is inside a game (from one that was not), and panics
  // after a drop or while a client sits on Roblox's error dialog.
  const inGame = clients.clients.filter((c) => c.state === "inGame").length;
  // "Todas": two or more. One account joining alone is no cheer, nor the first of a "Jogar com todas".
  const allIn = inGame > 1 && inGame === clients.clients.length;
  const wasAllIn = useRef(allIn);
  const cheerTimer = useRef<number | undefined>(undefined);
  useEffect(() => {
    // The timer is not cleared when a client leaves meanwhile: the cheer always ends.
    if (allIn && !wasAllIn.current) {
      setCheer(true);
      clearTimeout(cheerTimer.current);
      cheerTimer.current = window.setTimeout(() => setCheer(false), CHEER_MS);
    }
    wasAllIn.current = allIn;
  }, [allIn]);
  useEffect(() => () => clearTimeout(cheerTimer.current), []);
  const downName = clients.clients.find((c) => c.state === "dropped" || c.state === "joinFailed");
  const panicName = alarm ?? (downName ? nameOf.current(downName.account) : null);
  const mood: Mood = panicName ? "panic" : cheer ? "cheering" : windowsOpen ? "playing" : "sleeping";
  const moodText = panicName ? t.mascotPanic(panicName) : cheer ? t.mascotCheering : windowsOpen ? t.mascotPlaying(windowsOpen) : t.mascotSleeping;

  // The accounts the pickers and the palette name: the saved ones in card order, the Roblox app's last.
  const people: Person[] = [
    // The @name too when the display name differs: two accounts often share one (Enderex and EnderexDev).
    ...accounts.map((a) => ({ key: String(a.id), name: labelOf(a) === a.name ? a.name : `${labelOf(a)} @${a.name}`, avatar: avatars[a.id] })),
    { key: "app", name: appUser ? `${t.robloxApp} (${nameOf.current("app")})` : t.robloxApp, avatar: appUser ? avatars[appUser.id] : undefined },
  ];
  // The camera wall: each account with a client window, in card order.
  const screenList = [...accounts.map((a) => ({ key: String(a.id), name: labelOf(a) })), { key: "app", name: appUser ? nameOf.current("app") : t.robloxApp }].filter((s) =>
    clientsOf(s.key).some((c) => c.window),
  );
  const closeScreens = useCallback(() => setScreens(false), []);
  const commands = (): Command[] => {
    // Two accounts may share a display name (the Roblox app's is often a saved one): the hint says which.
    const playable = [
      ...(appUser ? [{ key: "app", name: nameOf.current("app"), who: t.robloxApp, expired: false }] : []),
      ...accounts.map((a) => ({ key: String(a.id), name: labelOf(a), who: `@${a.name}`, expired: a.expired })),
    ];
    // More than one account opens only with the multi on (launch.rs).
    const canRun = (n: number) => !playingAll && (n < 2 || multi === true);
    const out: Command[] = [];
    if (game) for (const a of playable.filter((a) => !a.expired)) out.push({ id: `play-${a.key}`, label: t.cmdPlay(a.name), hint: `${a.who} · ${game.name}`, run: () => play(a.key) });
    if (game && multi === true && !playingAll) out.push({ id: "play-all", label: t.playAll, hint: game.name, run: playAll });
    if (game) for (const g of lists.groups.filter((g) => canRun(g.accounts.length))) out.push({ id: `group-${g.id}`, label: t.cmdPlayGroup(g.name), hint: game.name, run: () => playGroup(g) });
    for (const pr of lists.profiles.filter((p) => canRun(p.accounts.length))) out.push({ id: `profile-${pr.id}`, label: t.cmdRunProfile(pr.name), hint: pr.game.name, run: () => runProfile(pr) });
    for (const r of recents) out.push({ id: `game-${r.placeId}-${r.linkCode}`, label: t.cmdGame(r.name), run: () => pickGame(r) });
    if (windowsOpen) out.push({ id: "grid", label: t.grid, run: () => api.grid().then((n) => notify(t.gridDone(n), "info")).catch(toast) });
    if (screenList.length) out.push({ id: "screens", label: t.wallTitle, run: () => setScreens(true) });
    if (screenList.length) out.push({ id: "print-all", label: t.printAll, run: () => print(null, t) });
    if (windowsOpen > 1) out.push({ id: "minimize", label: t.minimizeOthers, hint: "Ctrl+Shift+0", run: () => api.minimizeOthers().catch(toast) });
    if (openKeys.length) out.push({ id: "close-all", label: t.cmdCloseAll, run: () => closeMany(openKeys) });
    for (const g of lists.groups.filter((g) => g.accounts.some((k) => openKeys.includes(k))))
      out.push({ id: `close-group-${g.id}`, label: t.cmdCloseGroup(g.name), run: () => closeMany(g.accounts) });
    for (const pr of lists.profiles.filter((p) => p.accounts.some((k) => openKeys.includes(k))))
      out.push({ id: `close-profile-${pr.id}`, label: t.cmdCloseProfile(pr.name), run: () => closeMany(pr.accounts) });
    if (clients.places.length && windowsOpen) out.push({ id: "places", label: t.applyPlaces, run: applyPlaces });
    for (const a of playable) {
      if (clientsOf(a.key).some((c) => c.window)) out.push({ id: `focus-${a.key}`, label: t.cmdFocus(a.name), hint: a.who, run: () => api.focusClient(a.key).catch(toast) });
      out.push({ id: `mute-${a.key}`, label: t.cmdMute(a.name, !clients.mute.includes(a.key)), hint: a.who, run: () => toggleMute(a.key) });
      out.push({ id: `eco-${a.key}`, label: t.cmdEco(a.name, !clients.eco.includes(a.key)), hint: a.who, run: () => toggleEco(a.key) });
      out.push({ id: `rejoin-${a.key}`, label: t.cmdRejoin(a.name, !clients.rejoin.includes(a.key)), hint: a.who, run: () => toggleRejoin(a.key) });
      if (a.key !== "app" && !a.expired) out.push({ id: `site-${a.key}`, label: t.cmdSite(a.name), hint: a.who, run: () => api.openSite(a.key).catch(toast) });
    }
    out.push({ id: "add", label: t.addAccount, run: () => api.addAccount().catch(toast) });
    out.push({ id: "lang", label: t.cmdLanguage, run: () => changeLanguage(getLang() === "en" ? "pt" : "en") });
    return out;
  };

  // Hours played: the Hours screen shows them, the Play screen sums today. Read every minute while
  // the window has focus, and at once when it gets it back.
  const [stats, setStats] = useState<Stats | null>(null);
  useEffect(() => {
    const load = () => looking() && api.stats().then(setStats).catch(() => {});
    load();
    const timer = setInterval(load, 60000);
    window.addEventListener("app-focus", load);
    return () => {
      clearInterval(timer);
      window.removeEventListener("app-focus", load);
    };
  }, []);
  const changeStartup = (v: boolean) => api.setStartup(v).then(setStartup).catch(toast);
  const openPalette = () => setPalette(true);

  return {
    // The multi and the settings
    multi, stuck, startup, changeStartup, autoClose, hotkeys, vigia, extras, savingSettings, saveSettings, changeLanguage,
    // Accounts
    accounts, appUser, appError, appSaved, avatars, nameOf: (key: string) => nameOf.current(key), loadAccounts, remove, moveUp, dragHandlers, dragId, people,
    // The game and the lists
    game, recents, pickGame, forgetRecent, lists, saveLists,
    // Opening accounts
    busy, playingAll, playable, play, playAll, playGroup, runProfile, sameServer, toggleSameServer,
    // The open clients
    clients, setClients, clientsOf, windowsOpen, openKeys, live, closeMany, applyPlaces, confirmCloseAll, setConfirmCloseAll, screenList,
    // Hours
    stats, setStats,
    // The top bar
    mood, moodText, openPalette,
    // Overlays (sheets the cards and the dock open)
    friendsOf, setFriendsOf, settingsOf, setSettingsOf, screens, setScreens, closeScreens, palette, setPalette, commands,
  };
}

/** Everything a screen or the frame can read or call: see useAppState. */
export type AppState = ReturnType<typeof useAppState>;

export default function App() {
  const t = useT();
  const app = useAppState();
  const {
    multi, stuck, startup, changeStartup, autoClose, hotkeys, vigia, extras, savingSettings, saveSettings, changeLanguage,
    accounts, appUser, appError, appSaved, avatars, loadAccounts, remove, moveUp, dragHandlers, dragId, people,
    game, recents, pickGame, forgetRecent, lists, saveLists,
    busy, playingAll, playable, play, playAll, playGroup, runProfile, sameServer, toggleSameServer,
    clients, setClients, clientsOf, windowsOpen, openKeys, live, closeMany, applyPlaces, confirmCloseAll, setConfirmCloseAll, screenList,
    stats, setStats, mood, moodText, openPalette,
    friendsOf, setFriendsOf, settingsOf, setSettingsOf, screens, setScreens, closeScreens, palette, setPalette, commands,
  } = app;
  const nameOf = app.nameOf;
  return (
    <AppContext.Provider value={app}>
  <>
    <div className="aura" aria-hidden>
      <div className="aura-blob a" />
      <div className="aura-blob b" />
      <div className="aura-blob c" />
    </div>
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <Logo size={46} />
          <div className="brand-text">
            <span className="brand-name">{APP_NAME}</span>
            <span className={`brand-mood ${mood}`}>{moodText}</span>
          </div>
        </div>
        <MultiPill active={multi} autoClose={autoClose} stuck={stuck} />
        <button className="round-btn palette-btn" onClick={openPalette} title={t.paletteButton} aria-label={t.paletteButton}>
          <CommandIcon size={16} />
        </button>
        <LanguageSwitch onChange={changeLanguage} />
      </header>

      <main className="panel page">
        <section className="block">
          <div className="block-head">
            <h2>{t.gameTitle}</h2>
            <span className="muted small">{t.gameHint}</span>
          </div>
          <GamePicker
            game={game}
            recents={recents}
            onPick={pickGame}
            onForget={forgetRecent}
            favorites={lists.favorites}
            onFavorite={(name) =>
              game &&
              saveLists({ ...lists, favorites: [...lists.favorites, { id: crypto.randomUUID(), name, game: { ...game, jobId: null } }] }).then(
                (ok) => ok && notify(t.favoriteSaved(name), "info"),
              )
            }
            onUnfavorite={(f) => saveLists({ ...lists, favorites: lists.favorites.filter((x) => x.id !== f.id) })}
          />
        </section>

        <section className="block">
          <div className="block-head">
            <h2>{t.accountsTitle}</h2>
            <span className="muted small">{t.accountsHint}</span>
            <label className="same-server" title={t.sameServerTitle}>
              <Toggle on={sameServer} onChange={toggleSameServer} />
              {t.sameServer}
            </label>
            <button className="pill-btn ghost" disabled={!game || playable < 2 || playingAll || multi !== true} onClick={playAll} title={t.playAllTitle}>
              <UsersIcon size={16} /> {t.playAll}
            </button>
          </div>

          {windowsOpen > 0 && (
            <div className="windows-bar">
              <span className="live-dot" />
              <span className="windows-count">{t.windowsOpen(windowsOpen)}</span>
              <button className="pill-btn ghost small" onClick={() => api.grid().then((n) => notify(t.gridDone(n), "info")).catch(toast)} title={t.gridTitle}>
                <GridIcon size={15} /> {t.grid}
              </button>
              <button className="pill-btn ghost small" disabled={windowsOpen < 2} onClick={() => api.minimizeOthers().catch(toast)} title={t.minimizeOthersTitle}>
                <MinimizeIcon size={15} /> {t.minimizeOthers}
              </button>
              <button className="pill-btn ghost small" onClick={() => setScreens(true)} title={t.screensTitle}>
                <ScreenIcon size={15} /> {t.screens}
              </button>
              {clients.places.length > 0 && (
                <button className="pill-btn ghost small" onClick={applyPlaces} title={t.applyPlacesTitle}>
                  {t.applyPlaces}
                </button>
              )}
              {openKeys.length > 0 && (
                <button
                  className={`pill-btn ghost small ${confirmCloseAll ? "danger" : ""}`}
                  title={t.closeAllTitle}
                  onClick={() => {
                    if (!confirmCloseAll) return setConfirmCloseAll(true);
                    setConfirmCloseAll(false);
                    closeMany(openKeys);
                  }}
                >
                  <CloseIcon size={15} /> {confirmCloseAll ? t.closeConfirm : t.closeAll}
                </button>
              )}
            </div>
          )}

          <div className="cards">
            <AccountCard
              tag={
                <>
                  <PcIcon size={13} /> {t.robloxApp}
                </>
              }
              user={appUser}
              nickname={appSaved?.nickname}
              color={appSaved?.color}
              avatar={appUser ? avatars[appUser.id] : undefined}
              sub={appError ?? (appUser ? t.appAccountSub : t.readingAppLogin)}
              missing={!!appError}
              busy={busy.has("app")}
              canPlay={!!game && !!appUser}
              onPlay={() => play("app")}
              {...live("app")}
              menu={
                appUser
                  ? [
                      { icon: <FollowIcon size={16} />, label: t.followFriend, run: () => setFriendsOf({ key: "app", name: nameOf("app") }) },
                      { icon: <SlidersIcon size={16} />, label: t.accountSettings, run: () => setSettingsOf("app") },
                    ]
                  : undefined
              }
            />
            {accounts.map((a, i) => (
              <AccountCard
                key={a.id}
                user={a}
                nickname={a.nickname}
                color={a.color}
                avatar={avatars[a.id]}
                sub={a.expired ? t.loginExpired : ago(a.lastPlayed, t)}
                missing={a.expired}
                busy={busy.has(String(a.id))}
                canPlay={!!game && !a.expired}
                onPlay={() => play(String(a.id))}
                onRelogin={a.expired ? () => api.addAccount().catch(toast) : undefined}
                {...live(String(a.id), i)}
                dragId={a.id}
                dragging={dragId === a.id}
                dragHandlers={dragHandlers(a)}
                menu={[
                  { icon: <SlidersIcon size={16} />, label: t.accountSettings, run: () => setSettingsOf(String(a.id)) },
                  ...(a.expired ? [] : [{ icon: <FollowIcon size={16} />, label: t.followFriend, run: () => setFriendsOf({ key: String(a.id), name: labelOf(a) }) }]),
                  ...(a.expired ? [] : [{ icon: <GlobeIcon size={16} />, label: t.openSite, run: () => api.openSite(String(a.id)).catch(toast) }]),
                  ...(i > 0 ? [{ icon: <ArrowUpIcon size={16} />, label: t.moveUp, run: () => moveUp(a, i) }] : []),
                  { icon: <TrashIcon size={16} />, label: t.removeAccount, run: () => remove(a), danger: true },
                ]}
              />
            ))}
            <button className="card add-card" onClick={() => api.addAccount().catch(toast)}>
              <span className="add-icon">
                <PlusIcon size={22} />
              </span>
              <span className="add-title">{t.addAccount}</span>
              <span className="muted small">{t.addAccountHint}</span>
            </button>
          </div>
        </section>

        <OrganizeBlock
          lists={lists}
          onSave={saveLists}
          people={people}
          game={game}
          eco={clients.eco}
          sameServer={sameServer}
          running={playingAll}
          multi={multi}
          onPlayGroup={playGroup}
          onRunProfile={runProfile}
          open={openKeys}
          onClose={closeMany}
        />
        <VigiaBlock settings={vigia} saving={savingSettings} onSave={saveSettings} />
        <HistoryBlock people={people} />
        <ExtrasBlock phone={extras.phone} richPresence={extras.richPresence} saving={savingSettings} onSave={saveSettings} />
        <StatsBlock accounts={accounts} appUser={appUser} stats={stats} setStats={setStats} />
        <TransferBlock />
        <ErrorLookup />
      </main>

      <footer className="footer">
        <label className="footer-toggle">
          <Toggle on={startup} onChange={changeStartup} />
          {t.startWithWindows}
        </label>
        <label className="footer-toggle" title={t.autoCloseTitle}>
          <Toggle
            on={autoClose}
            disabled={savingSettings}
            onChange={(v) => saveSettings({ autoClose: v })}
          />
          {t.autoClose}
        </label>
        <label className="footer-toggle" title={t.hotkeysTitle}>
          <Toggle on={hotkeys} disabled={savingSettings} onChange={(v) => saveSettings({ hotkeys: v })} />
          {t.hotkeys}
        </label>
        <UpdateLink />
      </footer>
    </div>
    {friendsOf && (
      <FriendsSheet
        account={friendsOf.key}
        name={friendsOf.name}
        onClose={() => setFriendsOf(null)}
        onPick={(g, friend) => {
          pickGame(g);
          setFriendsOf(null);
          notify(t.friendPicked(friend));
        }}
      />
    )}
    {settingsOf && (
      <AccountSheet
        key={settingsOf}
        account={settingsOf === "app" ? appSaved : accounts.find((a) => String(a.id) === settingsOf)}
        isApp={settingsOf === "app"}
        name={nameOf(settingsOf)}
        restart={clients.restart[settingsOf] ?? 0}
        placeSaved={clients.places.includes(settingsOf)}
        hasWindow={clientsOf(settingsOf).some((c) => c.window)}
        onRestart={(h) => api.setRestart(settingsOf, h).then(setClients).catch(toast)}
        onSavePlace={() =>
          api
            .savePlace(settingsOf)
            .then((c) => {
              setClients(c);
              notify(t.placeSaved, "info");
            })
            .catch(toast)
        }
        onForgetPlace={() => api.forgetPlace(settingsOf).then(setClients).catch(toast)}
        onLabel={(a, nickname, color) =>
          api
            .setLabel(a.id, nickname, color)
            .then(() => loadAccounts())
            .then(() => true)
            .catch((e) => {
              toast(e);
              return false;
            })
        }
        onClose={() => setSettingsOf(null)}
      />
    )}
    {screens && <ScreensSheet screens={screenList} onClose={closeScreens} />}
    {palette && <Palette commands={commands()} onClose={() => setPalette(false)} />}
    <Toasts />
  </>
    </AppContext.Provider>
  );
}
