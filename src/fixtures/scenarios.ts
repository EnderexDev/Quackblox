// The invented worlds tools/ui-shot.mjs shows. Every name, id, link and key here is made up; none
// comes from a real account or from the app's data folder. Typed with api.ts, so a change to a
// type there that a fixture no longer matches fails `npm run build`.
import type { Account, Clients, DropEntry, Favorite, Game, Lists, PhoneInfo, Presence, Settings, Stats, User } from "../api";
import { avatar, fakeQr, gameIcon } from "./art";

export type SetupInfo = { mode: "install" | "update"; version: string; dir: string; installed: boolean };

/** What the Rust side would answer, for one scenario. Commands that change it change this copy. */
export type World = {
  /** The window label (main.tsx opens the installer page for "setup"). */
  window: "main" | "setup";
  multi: { active: boolean; stuck: boolean; closed: number };
  settings: Settings;
  startup: boolean;
  accounts: Account[];
  /** The Roblox app's login, or why there is none. */
  appUser: User | { error: string };
  avatars: Record<number, string>;
  clients: Clients;
  presence: Record<string, Presence>;
  /** Accounts already in a run (launch_busy), and the seat each one waits for. */
  waiting: Record<string, { playing: number; max: number }>;
  lists: Lists;
  history: DropEntry[];
  stats: Stats;
  phone: PhoneInfo;
  richPresence: boolean;
  /** A newer version for the updater's check, or null. */
  update: string | null;
  /** What the app keeps in localStorage: the game picked, its recents, "same server". */
  local: { game: Game | null; recents: Game[]; sameServer: boolean };
  /** Logins vigia_check_logins finds expired. */
  expiredOnCheck: string[];
  setup?: SetupInfo & {
    /** How setup_update goes: hold on a percent, hold while installing, or fail. */
    update?: { percent: number } | "installing" | { error: string };
    /** setup_install fails with this. */
    installError?: string;
  };
};

const now = () => Math.floor(Date.now() / 1000);
const HOUR = 3600;
const DAY = 86400;
const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const SETTINGS: Settings = {
  autoClose: true,
  language: "pt",
  hotkeys: true,
  alertWindows: true,
  alertDiscord: false,
  discordWebhook: "",
  loginCheck: false,
  phone: false,
  richPresence: false,
  ramLimitMb: 0,
  ramReopen: false,
};
const NO_CLIENTS: Clients = { clients: [], eco: [], rejoin: [], mute: [], restart: {}, places: [], others: 0 };
const NO_LISTS: Lists = { groups: [], profiles: [], schedule: [], favorites: [] };
const PHONE_OFF: PhoneInfo = { on: false, listening: false, port: 38250, error: null, links: [] };
const MB = 1024 * 1024;

// The games, all invented.
const G = {
  ilha: { placeId: 7310000001, jobId: null, linkCode: null, name: "Ilha dos Patos", icon: gameIcon("IP", "#f59e0b", "#b45309", "wave") },
  torre: { placeId: 7310000002, jobId: null, linkCode: null, name: "Torre do Lago Simulator", icon: gameIcon("TL", "#38bdf8", "#1d4ed8", "diamond") },
  corrida: { placeId: 7310000003, jobId: null, linkCode: null, name: "Corrida de Marrecos", icon: gameIcon("CM", "#4ade80", "#15803d") },
  pesca: { placeId: 7310000004, jobId: null, linkCode: null, name: "Pescaria Noturna 2", icon: gameIcon("PN", "#a78bfa", "#6d28d9", "wave") },
  fazenda: { placeId: 7310000005, jobId: null, linkCode: null, name: "Fazendinha Tycoon", icon: gameIcon("FT", "#f472b6", "#be185d", "diamond") },
} satisfies Record<string, Game>;

function account(id: number, name: string, displayName: string, extra: Partial<Account> = {}): Account {
  return { id, name, displayName, lastPlayed: null, expired: false, nickname: "", color: "", ...extra };
}

/** Seconds of play by account and game for the stats block, and the last 14 days by local day. */
function stats(users: Record<string, Record<string, number>>, perDay: Record<string, number[]>): Stats {
  const days: Stats["days"] = {};
  const today = new Date();
  today.setHours(12, 0, 0, 0);
  for (const [user, hours] of Object.entries(perDay))
    hours.forEach((h, i) => {
      if (!h) return;
      const d = new Date(today);
      d.setDate(d.getDate() - (hours.length - 1 - i));
      (days[dayKey(d)] ??= {})[user] = Math.round(h * HOUR);
    });
  return { since: now() - 40 * DAY, users, days };
}

function empty(): World {
  return {
    window: "main",
    multi: { active: true, stuck: false, closed: 0 },
    settings: { ...SETTINGS },
    startup: false,
    accounts: [],
    appUser: { id: 8800001, name: "NovoPatinho", displayName: "Novo Patinho" },
    avatars: { 8800001: avatar("Novo Patinho", "#fde68a", "#f59e0b") },
    clients: { ...NO_CLIENTS },
    presence: { app: { userId: 8800001, kind: "offline", location: "", placeId: null, jobId: null } },
    waiting: {},
    lists: { ...NO_LISTS },
    history: [],
    stats: { since: now() - 2 * DAY, users: {}, days: {} },
    phone: { ...PHONE_OFF },
    richPresence: true,
    update: null,
    local: { game: null, recents: [], sameServer: false },
    expiredOnCheck: [],
  };
}

function busy(): World {
  const t = now();
  const A = account(9100001, "PatoVoador", "Pato Voador", { nickname: "Principal", color: "#ffcc33", lastPlayed: t - 20 * 60 });
  const B = account(9100002, "LagoaAzul_77", "Lagoa Azul", { nickname: "Farm 1", color: "#38bdf8", lastPlayed: t - 3 * HOUR });
  const C = account(9100003, "MarrecoDoSul", "Marreco do Sul", { color: "#4ade80", lastPlayed: t - 26 * HOUR });
  const D = account(9100004, "PenaDourada", "Pena Dourada", { nickname: "Alt Loja", color: "#f472b6", lastPlayed: t - 4 * DAY });
  const E = account(9100005, "QuackZero", "Quack Zero", { lastPlayed: null });
  const accounts = [A, B, C, D, E];
  const key = (a: Account) => String(a.id);
  const favorites: Favorite[] = [
    { id: "fav-1", name: "Servidor do clã", game: { ...G.ilha, linkCode: "fixture-link-0001" } },
    { id: "fav-2", name: "Torre VIP", game: { ...G.torre, linkCode: "fixture-link-0002" } },
  ];
  const lists: Lists = {
    groups: [
      { id: "grp-1", name: "Farm", accounts: [key(B), key(C), key(E)] },
      { id: "grp-2", name: "Loja", accounts: [key(A), key(D)] },
    ],
    profiles: [
      { id: "pro-1", name: "Farm da noite", game: G.ilha, accounts: [key(B), key(C), key(E)], eco: [key(B), key(C)], grid: true, sameServer: true },
      { id: "pro-2", name: "Evento da torre", game: G.torre, accounts: [key(A), key(D)], eco: [], grid: false, sameServer: false },
    ],
    schedule: [
      { id: "slot-1", profile: "pro-1", minute: 22 * 60 + 30, days: [], on: true, last: dayKey(new Date(Date.now() - DAY * 1000)), action: "open" },
      { id: "slot-2", profile: "pro-1", minute: 7 * 60, days: [1, 2, 3, 4, 5], on: true, last: "", action: "close" },
      { id: "slot-3", profile: "pro-2", minute: 18 * 60, days: [6], on: false, last: "", action: "open" },
    ],
    favorites,
  };
  const names = [A, B, C, D, E];
  const reasons: [Account, DropEntry["kind"], number | null, Game][] = [
    [B, "dropped", 277, G.ilha],
    [C, "dropped", 279, G.ilha],
    [A, "crashed", null, G.torre],
    [B, "dropped", 273, G.ilha],
    [E, "joinFailed", null, G.corrida],
    [C, "dropped", 268, G.ilha],
    [D, "dropped", 277, G.torre],
    [B, "dropped", null, G.pesca],
    [A, "dropped", 529, G.torre],
    [C, "crashed", null, G.ilha],
    [E, "dropped", 277, G.corrida],
    [B, "joinFailed", null, G.ilha],
  ];
  const history: DropEntry[] = reasons.map(([a, kind, reason, g], i) => ({
    at: t - (i * 9 + 2) * HOUR - i * 731,
    account: key(a),
    user: a.id,
    name: a.nickname || a.displayName,
    kind,
    reason,
    game: g.name,
  }));
  return {
    window: "main",
    multi: { active: true, stuck: false, closed: 0 },
    settings: {
      ...SETTINGS,
      alertDiscord: true,
      discordWebhook: "https://discord.com/api/webhooks/000000000000000000/fixture-not-a-real-key",
      loginCheck: true,
      phone: true,
      richPresence: true,
      ramLimitMb: 3000,
      ramReopen: true,
    },
    startup: true,
    accounts,
    appUser: { id: A.id, name: A.name, displayName: A.displayName },
    avatars: Object.fromEntries(
      names.map((a, i) => [a.id, avatar(a.displayName, ["#fde68a", "#7dd3fc", "#86efac", "#f9a8d4", "#cbd5e1"][i], ["#f59e0b", "#0284c7", "#16a34a", "#db2777", "#475569"][i])]),
    ),
    clients: {
      clients: [
        { pid: 41001, account: key(A), cpu: 7.4, ram: 1480 * MB, window: true, state: "inGame", reason: null },
        { pid: 41002, account: key(B), cpu: 1.2, ram: 820 * MB, window: true, state: "inGame", reason: null },
        { pid: 41003, account: key(C), cpu: 14.6, ram: 610 * MB, window: true, state: "starting", reason: null },
      ],
      eco: [key(B)],
      rejoin: [key(A), key(B)],
      mute: [key(B)],
      restart: { [key(B)]: 6 },
      places: [key(A)],
      others: 0,
    },
    presence: {
      app: { userId: A.id, kind: "game", location: G.ilha.name, placeId: G.ilha.placeId, jobId: null },
      [key(A)]: { userId: A.id, kind: "game", location: G.ilha.name, placeId: G.ilha.placeId, jobId: null },
      [key(B)]: { userId: B.id, kind: "game", location: G.ilha.name, placeId: G.ilha.placeId, jobId: null },
      [key(C)]: { userId: C.id, kind: "site", location: "Website", placeId: null, jobId: null },
      [key(D)]: { userId: D.id, kind: "offline", location: "", placeId: null, jobId: null },
      [key(E)]: { userId: E.id, kind: "offline", location: "", placeId: null, jobId: null },
    },
    // The fourth account waits for room in the full server picked (launch.rs's "seat" step).
    waiting: { [key(D)]: { playing: 30, max: 30 } },
    lists,
    history,
    stats: stats(
      {
        [A.id]: { [G.ilha.placeId]: 31 * HOUR, [G.torre.placeId]: 12 * HOUR, [G.pesca.placeId]: 3 * HOUR, [G.fazenda.placeId]: 1 * HOUR },
        [B.id]: { [G.ilha.placeId]: 44 * HOUR, [G.corrida.placeId]: 6 * HOUR },
        [C.id]: { [G.ilha.placeId]: 19 * HOUR },
        [D.id]: { [G.torre.placeId]: 8 * HOUR },
      },
      {
        [A.id]: [2, 1.5, 0, 3, 2.5, 4, 1, 0, 2, 3.5, 1, 2, 4.5, 1.2],
        [B.id]: [5, 6, 4, 0, 5.5, 6, 7, 5, 0, 6, 5, 4, 6, 2],
        [C.id]: [0, 0, 2, 2, 1, 0, 3, 2, 1, 2, 0, 3, 2, 0.8],
      },
    ),
    phone: {
      on: true,
      listening: true,
      port: 38250,
      error: null,
      links: [
        { kind: "lan", url: "http://192.168.0.50:38250/#fixture-pairing-key", qr: fakeQr(7) },
        { kind: "tailscale", url: "http://100.64.0.50:38250/#fixture-pairing-key", qr: fakeQr(11) },
      ],
    },
    richPresence: true,
    update: null,
    local: { game: G.ilha, recents: [G.ilha, G.torre, G.corrida, G.pesca, G.fazenda], sameServer: true },
    expiredOnCheck: [],
  };
}

function trouble(): World {
  const t = now();
  const A = account(9200001, "GansoBravo", "Ganso Bravo", { nickname: "Main", color: "#fb923c", lastPlayed: t - 2 * HOUR });
  const B = account(9200002, "PatinhoFeio_09", "Patinho Feio", { expired: true, lastPlayed: t - 12 * DAY });
  const C = account(9200003, "CisneNegro", "Cisne Negro", { color: "#a78bfa", lastPlayed: t - 5 * HOUR });
  return {
    ...empty(),
    multi: { active: false, stuck: false, closed: 0 },
    // Closing on its own is off, so the pill offers "Fechar agora".
    settings: { ...SETTINGS, autoClose: false, loginCheck: true },
    accounts: [A, B, C],
    appUser: { error: "o app do Roblox está sem conta logada" },
    avatars: {
      [A.id]: avatar(A.displayName, "#fed7aa", "#ea580c"),
      [B.id]: avatar(B.displayName, "#e2e8f0", "#64748b"),
      [C.id]: avatar(C.displayName, "#ddd6fe", "#7c3aed"),
    },
    clients: {
      ...NO_CLIENTS,
      clients: [{ pid: 42001, account: String(C.id), cpu: 0.4, ram: 540 * MB, window: true, state: "dropped", reason: 277 }],
      rejoin: [],
      // The Roblox he opened before Quackblox, which holds the multi.
      others: 1,
    },
    presence: {
      [A.id]: { userId: A.id, kind: "offline", location: "", placeId: null, jobId: null },
      [C.id]: { userId: C.id, kind: "game", location: G.corrida.name, placeId: G.corrida.placeId, jobId: null },
    },
    history: [
      { at: t - 40, account: String(C.id), user: C.id, name: C.displayName, kind: "dropped", reason: 277, game: G.corrida.name },
      { at: t - 3 * HOUR, account: String(A.id), user: A.id, name: "Main", kind: "crashed", reason: null, game: G.corrida.name },
    ],
    stats: stats({ [A.id]: { [G.corrida.placeId]: 5 * HOUR } }, { [A.id]: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 2] }),
    update: "0.9.0",
    local: { game: G.corrida, recents: [G.corrida, G.ilha], sameServer: false },
    expiredOnCheck: [B.displayName],
  };
}

/** Twelve saved accounts on top of busy's: the Play screen's list long enough to scroll. */
function crowd(): World {
  const w = busy();
  const t = now();
  const extra = [
    ["Plumagem", "Plumagem Prata", "#cbd5e1"],
    ["BicoLaranja", "Bico Laranja", "#fb923c"],
    ["NadaRapido", "Nada Rápido", "#22d3ee"],
    ["PenugemX", "Penugem X", ""],
    ["GrasnaAlto", "Grasna Alto", "#facc15"],
    ["AsaQuebrada_3", "Asa Quebrada", ""],
    ["LagoNorte", "Lago do Norte", "#818cf8"],
  ] as const;
  extra.forEach(([name, display, color], i) => {
    const a = account(9300001 + i, name, display, { color, lastPlayed: t - (i + 1) * 7 * HOUR });
    w.accounts.push(a);
    w.avatars[a.id] = avatar(display, "#e2e8f0", color || "#64748b");
  });
  return w;
}

function setup(info: Partial<SetupInfo>, extra: Partial<NonNullable<World["setup"]>> = {}): World {
  return {
    ...empty(),
    window: "setup",
    setup: { mode: "install", version: "0.8.12", dir: "C:\\Users\\Pato\\AppData\\Local\\Quackblox", installed: false, ...info, ...extra },
  };
}

/** Each scenario, by the name the URL gives (?fixture=busy). */
export const SCENARIOS: Record<string, () => World> = {
  empty,
  busy,
  trouble,
  /** busy with twelve saved accounts (the Play screen's long list). */
  crowd,
  /** The installer, first install. Instalar leads to "done", Alterar picks a folder. */
  setup: () => setup({}),
  /** The installer over a Quackblox already there. */
  "setup-over": () => setup({ installed: true }),
  /** The installer whose install fails (a folder it cannot write to). */
  "setup-error": () => setup({}, { installError: "Acesso negado à pasta escolhida" }),
  /** The update window, downloading. */
  "setup-update": () => setup({ mode: "update", installed: true }, { update: { percent: 42 } }),
  /** The update window, running the installer. */
  "setup-installing": () => setup({ mode: "update", installed: true }, { update: "installing" }),
  /** The update window after a failed download. */
  "setup-update-error": () => setup({ mode: "update", installed: true }, { update: { error: "a assinatura da versão não confere" } }),
};
