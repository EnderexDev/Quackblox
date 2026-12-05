// The Rust side, played by invented data, for tools/ui-shot.mjs: the app runs in a plain headless
// browser with no Tauri at all. main.tsx loads this only in a build made with VITE_FIXTURE set,
// so the real app carries none of it.
//
// The scenario comes from the address (?fixture=busy; see scenarios.ts). In the page:
//   window.__fixture.calls     every command the app sent, with its arguments, in order
//   window.__fixture.unknown   commands no fixture answers (each one also fails its call)
//   window.__fixture.emit(event, payload)   an event from the "Rust side" (a drop, a launch step)
//   window.__fixture.world     the scenario's data as it stands now
//   window.__fixture.win       what the window's own buttons asked (maximized, minimized, close, drags)
//   window.__fixture.ready     true once the app drew its first frame
//
// Quackblox Dev: tools/ui-shot.mjs --variant dev sets window.__QUACKBLOX_VARIANT__ before the page
// loads, as Rust does (variant.ts). The fixtures then play a Dev without QUACKBLOX_LOCK: the multi
// is the official app's (multi_status byOfficial) and nothing closes a Roblox. Its multi is on while
// an official Quackblox runs: ui-shot --official closed sets window.__QUACKBLOX_FIXTURE_OFFICIAL__
// to "closed" for the other state, and window.__fixture.official(open) flips it as Rust's watcher
// would, with the "multi" event.
import { mockIPC, mockWindows } from "@tauri-apps/api/mocks";
import type { InvokeArgs } from "@tauri-apps/api/core";
import type { Account, Clients, Game, Lists, Plan, Settings } from "../api";
import { checkForUpdate } from "../update";
import { IS_DEV } from "../variant";
import pkg from "../../package.json";
import { frame } from "./art";
import { SCENARIOS, type World } from "./scenarios";

type Args = Record<string, any>;
type Internals = { runCallback: (id: number, data: unknown) => void; callbacks: Map<number, unknown> };

const name = new URLSearchParams(location.search).get("fixture") ?? "busy";
const make = SCENARIOS[name];
if (!make) throw new Error(`no fixture scenario "${name}"; there are: ${Object.keys(SCENARIOS).join(", ")}`);
const world: World = make();
/** A Dev leaves the lock to the official app: its multi is on only while an official Quackblox runs.
 *  Only when the page was told it is a Dev (ui-shot --variant dev): on Vite's dev server with no
 *  global, IS_DEV is true but the fixtures keep each scenario's own multi, as before. */
const byOfficial = IS_DEV && window.__QUACKBLOX_VARIANT__ !== undefined;
const officialOpen = (window as unknown as { __QUACKBLOX_FIXTURE_OFFICIAL__?: string }).__QUACKBLOX_FIXTURE_OFFICIAL__ !== "closed";
if (byOfficial) world.multi = { active: officialOpen, stuck: false, closed: 0 };
/** The official Quackblox opened or closed, in a Dev: Rust's watcher tells the page by the "multi" event. */
function official(open: boolean) {
  if (!byOfficial) throw new Error("__fixture.official: not a Dev (ui-shot --variant dev)");
  world.multi = { active: open, stuck: false, closed: 0 };
  emit("multi", open);
}

// What the app keeps in localStorage, set on every load: one origin serves every scenario.
localStorage.clear();
if (world.local.game) localStorage.setItem("quackblox.game", JSON.stringify(world.local.game));
localStorage.setItem("quackblox.recents", JSON.stringify(world.local.recents));
localStorage.setItem("quackblox.sameServer", world.local.sameServer ? "1" : "0");

const calls: { cmd: string; args: unknown }[] = [];
const unknown: string[] = [];
const internals = () => (window as unknown as { __TAURI_INTERNALS__: Internals }).__TAURI_INTERNALS__;

// Events: a listener is the callback id transformCallback gave its handler, as in Tauri's own mock.
const listeners = new Map<string, number[]>();
function emit(event: string, payload: unknown) {
  for (const id of listeners.get(event) ?? []) if (internals().callbacks.has(id)) internals().runCallback(id, { event, id, payload });
}

const nameOf = (key: string) => {
  if (key === "app") return "error" in world.appUser ? "Roblox" : world.appUser.displayName;
  const a = world.accounts.find((a) => String(a.id) === key);
  return a ? a.nickname || a.displayName : "Roblox";
};
const clientsNow = (): Clients => structuredClone(world.clients);
const toggle = (list: string[], key: string, on: boolean) => (on ? [...new Set([...list, key])] : list.filter((k) => k !== key));
/** A game the box resolves: one of the scenario's, or an invented one for any other id or link. */
function gameFor(input: string): Game {
  const known = [world.local.game, ...world.local.recents, ...world.lists.profiles.map((p) => p.game), ...world.lists.favorites.map((f) => f.game)].filter(
    (g): g is Game => !!g,
  );
  const id = Number(/(\d{5,})/.exec(input)?.[1] ?? NaN);
  if (!Number.isFinite(id)) throw "não achei esse jogo (fixture)";
  const job = /gameInstanceId=([0-9a-f-]{36})/i.exec(input)?.[1] ?? null;
  const g = known.find((g) => g.placeId === id) ?? { placeId: id, jobId: null, linkCode: null, name: `Jogo ${id}`, icon: null };
  return { ...g, jobId: job, linkCode: null };
}
/** Sends a Channel's messages the way the Rust side does, in order. */
function channelSend(channel: { id: number }, messages: unknown[]) {
  messages.forEach((message, index) => internals().runCallback(channel.id, { index, message }));
}
const never = () => new Promise<never>(() => {});
const win = { max: false, minimized: false, closeAsked: 0, drags: 0, resizes: [] as string[] };

const COMMANDS: Record<string, (a: Args) => unknown> = {
  // Tauri itself and its plugins.
  "plugin:event|listen": (a) => {
    listeners.set(a.event, [...(listeners.get(a.event) ?? []), a.handler]);
    return a.handler;
  },
  "plugin:event|unlisten": (a) => {
    listeners.set(a.event, (listeners.get(a.event) ?? []).filter((id) => id !== a.eventId));
  },
  "plugin:event|emit": (a) => emit(a.event, a.payload),
  "plugin:app|version": () => pkg.version,
  "plugin:updater|check": () =>
    world.update ? { rid: 1, currentVersion: pkg.version, version: world.update, date: null, body: "Fixture", rawJson: {} } : null,
  "plugin:resources|close": () => null,
  // Rust refuses it in a Dev.
  update_in_window: () => {
    if (IS_DEV) throw "update_in_window in a Dev (fixture)";
    return never();
  },

  // The window's own buttons and drag area (WindowControls.tsx): the state they leave, in
  // window.__fixture.win; a maximize tells the page as Tauri does, by a resize.
  "plugin:window|is_maximized": () => win.max,
  "plugin:window|is_fullscreen": () => false,
  "plugin:window|toggle_maximize": () => {
    win.max = !win.max;
    setTimeout(() => emit("tauri://resize", { width: innerWidth, height: innerHeight }));
  },
  "plugin:window|internal_toggle_maximize": () => COMMANDS["plugin:window|toggle_maximize"]({}),
  "plugin:window|minimize": () => {
    win.minimized = true;
  },
  "plugin:window|close": () => {
    win.closeAsked++;
  },
  "plugin:window|start_dragging": () => {
    win.drags++;
  },
  "plugin:window|start_resize_dragging": (a) => {
    win.resizes.push(String(a.value));
  },

  // The multi and the settings.
  multi_status: () => ({ ...world.multi, byOfficial }),
  multi_close_now: () => {
    // The Dev's Rust side never closes a Roblox; its window offers no button for it.
    if (byOfficial) throw "multi_close_now in a Dev (fixture)";
    world.multi = { active: true, stuck: false, closed: 1 };
    world.clients.others = 0;
    setTimeout(() => {
      emit("multi", true);
      emit("roblox-closed", 1);
      emit("clients", clientsNow());
    });
  },
  settings_get: () => ({ ...world.settings }),
  settings_set: (a) => {
    world.settings = { ...(a.settings as Settings) };
    world.phone = world.settings.phone ? { ...world.phone, on: true, listening: true } : { ...world.phone, on: false, listening: false };
    return { ...world.settings };
  },
  startup_get: () => world.startup,
  startup_set: (a) => (world.startup = !!a.on),

  // Accounts.
  accounts_list: () => structuredClone(world.accounts),
  accounts_add: () => null,
  accounts_remove: (a) => {
    world.accounts = world.accounts.filter((x) => x.id !== a.id);
  },
  accounts_move: (a) => {
    const i = world.accounts.findIndex((x) => x.id === a.id);
    if (i < 0) return;
    const [moved] = world.accounts.splice(i, 1);
    world.accounts.splice(Math.min(a.to, world.accounts.length), 0, moved);
  },
  accounts_set_label: (a) => {
    world.accounts = world.accounts.map((x): Account => (x.id === a.id ? { ...x, nickname: a.nickname, color: a.color } : x));
  },
  app_account: () => {
    if ("error" in world.appUser) throw world.appUser.error;
    return { ...world.appUser };
  },
  avatars: (a) => (a.ids as number[]).filter((id) => world.avatars[id]).map((id) => [id, world.avatars[id]]),
  presence: () => structuredClone(world.presence),
  friends_in_game: () => [
    { id: 9300001, name: "AmigoPato", displayName: "Amigo Pato", location: "Ilha dos Patos", placeId: 7310000001, jobId: "11111111-2222-4333-8444-555555555555" },
    { id: 9300002, name: "VizinhoGanso", displayName: "Vizinho Ganso", location: "Torre do Lago Simulator", placeId: 7310000002, jobId: null },
  ],

  // Games and servers.
  game_info: (a) => gameFor(String(a.input)),
  servers: (a) => {
    const base = Array.from({ length: 8 }, (_, i) => ({
      id: `0000000${i}-aaaa-4bbb-8ccc-${String(i).padStart(12, "0")}`,
      playing: [30, 28, 22, 17, 12, 9, 4, 1][i],
      maxPlayers: 30,
      fps: 59.8 - i,
      ping: 60 + i * 12,
    }));
    const list = a.skipFull ? base.filter((s) => s.playing < s.maxPlayers) : base;
    return { servers: a.fullestFirst ? list : [...list].reverse(), next: a.cursor ? null : "fixture-page-2" };
  },
  server_seat: () => ({ found: true, playing: 30, maxPlayers: 30 }),
  client_server: () => null,

  // Opening accounts.
  play: () => ({ multi: world.multi.active }),
  launch_run: (a) => {
    const plan = a.plan as Plan;
    setTimeout(() => {
      plan.accounts.forEach((key) =>
        emit("launch", { account: key, name: nameOf(key), kind: "opened", game: plan.gameName, playing: 0, max: 0, multi: world.multi.active, error: null, count: 0 }),
      );
      // Without the multi, Roblox's own lock closes the clients that were already open (a Dev with
      // no official Quackblox, or the official with the multi waiting).
      if (!world.multi.active && world.clients.clients.some((c) => !plan.accounts.includes(c.account))) {
        world.clients.clients = world.clients.clients.filter((c) => plan.accounts.includes(c.account));
        emit("clients", clientsNow());
      }
    });
    return { opened: plan.accounts.length, failed: [] };
  },
  launch_stop: (a) => {
    delete world.waiting[a.account];
    setTimeout(() => emit("launch", { account: a.account, name: nameOf(a.account), kind: "stopped", game: "", playing: 0, max: 0, multi: true, error: null, count: 0 }));
  },
  launch_busy: () => Object.keys(world.waiting),
  profile_run: (a) => ({ opened: world.lists.profiles.find((p) => p.id === a.id)?.accounts.length ?? 0, failed: [] }),

  // The open clients.
  clients_get: clientsNow,
  clients_set_eco: (a) => ((world.clients.eco = toggle(world.clients.eco, a.account, a.on)), clientsNow()),
  clients_set_rejoin: (a) => ((world.clients.rejoin = toggle(world.clients.rejoin, a.account, a.on)), clientsNow()),
  clients_set_mute: (a) => ((world.clients.mute = toggle(world.clients.mute, a.account, a.on)), clientsNow()),
  clients_set_restart: (a) => {
    const { [a.account]: _, ...rest } = world.clients.restart;
    world.clients.restart = a.hours ? { ...rest, [a.account]: a.hours } : rest;
    return clientsNow();
  },
  clients_save_place: (a) => ((world.clients.places = toggle(world.clients.places, a.account, true)), clientsNow()),
  clients_forget_place: (a) => ((world.clients.places = toggle(world.clients.places, a.account, false)), clientsNow()),
  clients_apply_places: () => world.clients.places.length,
  clients_close: (a) => {
    const before = world.clients.clients.length;
    world.clients.clients = world.clients.clients.filter((c) => !(a.accounts as string[]).includes(c.account));
    setTimeout(() => emit("clients", clientsNow()));
    return before - world.clients.clients.length;
  },
  clients_focus: () => null,
  clients_grid: () => world.clients.clients.filter((c) => c.window).length,
  clients_minimize_others: () => Math.max(0, world.clients.clients.filter((c) => c.window).length - 1),

  // Groups, profiles, the schedule.
  organize_get: () => structuredClone(world.lists),
  organize_set: (a) => ((world.lists = structuredClone(a.lists as Lists)), structuredClone(world.lists)),

  // The watch, its history, the hours.
  history_get: () => structuredClone(world.history),
  history_clear: () => {
    world.history = [];
  },
  vigia_test_discord: () => null,
  vigia_test_windows: () => null,
  vigia_check_logins: () => [...world.expiredOnCheck],
  stats_get: () => structuredClone(world.stats),
  stats_reset: () => (world.stats = { since: Math.floor(Date.now() / 1000), users: {}, days: {} }),

  // Carrying the accounts to another PC.
  transfer_export: () => "C:\\Users\\Pato\\Documents\\quackblox-contas.qbx",
  transfer_import: () => ({ added: 2, updated: 1, groups: 1, profiles: 0, favorites: 1, slots: 0 }),

  // The site, the phone, Discord, the camera wall.
  site_open: () => null,
  phone_info: () => structuredClone(world.phone),
  phone_new_key: () => structuredClone(world.phone),
  phone_games: () => null,
  rich_presence_available: () => world.richPresence,
  capture_frame: (a) => {
    const i = world.clients.clients.findIndex((c) => c.account === a.account);
    return frame(nameOf(a.account), 30 + i * 70, a.width);
  },
  capture_print: () => "C:\\Users\\Pato\\Pictures\\Quackblox\\print-fixture.png",
  capture_reveal: () => null,

  // The installer and update window (Setup.tsx).
  setup_info: () => {
    const { update: _u, installError: _e, ...info } = world.setup!;
    return info;
  },
  setup_update: (a) => {
    const how = world.setup?.update;
    if (how && typeof how === "object" && "error" in how) throw how.error;
    channelSend(a.progress, [
      { stage: "found", version: "0.9.0" },
      how === "installing" ? { stage: "installing" } : { stage: "downloading", percent: how && "percent" in how ? how.percent : null },
    ]);
    return never();
  },
  setup_install: () => {
    if (world.setup?.installError) throw world.setup.installError;
    return null;
  },
  setup_pick_folder: () => "D:\\Jogos\\Quackblox",
  setup_installed: () => false,
  setup_launch: () => null,
  setup_close: () => null,
};

mockWindows(world.window);
mockIPC((cmd, payload?: InvokeArgs) => {
  calls.push({ cmd, args: payload });
  const run = COMMANDS[cmd];
  if (!run) {
    unknown.push(cmd);
    console.error(`[fixture] no answer for command "${cmd}"`);
    return Promise.reject(`fixture: no answer for "${cmd}"`);
  }
  try {
    return Promise.resolve(run((payload ?? {}) as Args));
  } catch (e) {
    return Promise.reject(e);
  }
});

const fixture = { scenario: name, calls, unknown, emit, official, world, win, commands: Object.keys(COMMANDS), ready: false };
(window as unknown as { __fixture: typeof fixture }).__fixture = fixture;

// Once the app drew: the steps a real Rust side would send by itself at start.
const started = setInterval(() => {
  if (!document.querySelector("#root > *")) return;
  // The main window also waits for its "launch" listener (set up in an effect, after the first frame).
  const live = (event: string) => (listeners.get(event) ?? []).some((id) => internals().callbacks.has(id));
  if (world.window === "main" && !live("launch")) return;
  clearInterval(started);
  // Accounts waiting for room, as launch.rs tells it.
  for (const [account, seat] of Object.entries(world.waiting))
    emit("launch", { account, name: nameOf(account), kind: "seat", game: world.local.game?.name ?? "", playing: seat.playing, max: seat.max, multi: true, error: null, count: 0 });
  // The update check runs 10 s after start in the app; here at once.
  if (world.window === "main" && world.update) checkForUpdate(true);
  setTimeout(() => (fixture.ready = true), 50);
}, 20);
