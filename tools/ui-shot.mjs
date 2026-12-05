#!/usr/bin/env node
// The app's screens with invented data, in a headless Edge: no Tauri, no real window, no focus
// taken, nothing of the real Quackblox started. It builds the app with VITE_FIXTURE (src/fixtures/
// plays the Rust side) into a temporary folder, serves it on 127.0.0.1, drives a headless Edge over
// its DevTools port and closes both by the PID it started.
//
//   node tools/ui-shot.mjs shot <scenario> <w> <h> <out.png> [steps]   one picture
//   node tools/ui-shot.mjs eval <scenario> <js> [steps]                 the value of <js> after the steps
//   node tools/ui-shot.mjs all <outdir> [--screens a,b,c] [steps]       every screen of the icon rail in every
//                                                                        scenario at 980x700, 720x520 and
//                                                                        1280x800 (<scenario>-<screen>-<w>x<h>.png),
//                                                                        and the installer's; --screens picks some
//                                                                        (play, groups, watch, hours, settings);
//                                                                        the steps run after each screen is picked
//
// One screen in one picture: shot busy 980 700 watch.png --screen watch
//   node tools/ui-shot.mjs list                                         the scenarios
//
// --variant dev (any command) draws Quackblox Dev: it sets window.__QUACKBLOX_VARIANT__ before the
// page loads, as the Rust side does (src/variant.ts), and the fixtures play a Dev that leaves the
// multi to the official app, with an official Quackblox running (multi on through it);
// --official closed draws the Dev with none running (multi off, "open the official one").
// --variant official sets "official". Without it the global is absent and the page is the official
// Quackblox, as before.
//
// Scenarios (src/fixtures/scenarios.ts): empty, busy, trouble; the installer page: setup, setup-over,
// setup-error, setup-update, setup-installing, setup-update-error.
//
// Steps run in order before the picture (or the eval), each one waiting for what it needs:
//   --click <css>        a mouse click (press and release) at the element's centre, inside the page
//   --click-text <text>  the same on the smallest button, menu item or label showing <text>
//   --hover <css>        the pointer over it
//   --type <text>        text into the element that has the focus
//   --key <keys>         a key, with modifiers: Escape, Enter, Control+k
//   --wait <css>         until the element exists (5 s)
//   --scroll <css>       scrolls it to the top of its scroller
//   --screen <name>      clicks [data-screen="<name>"] (the icon rail's buttons carry it)
//   --eval <js>          runs it in the page (awaited); a value it returns is printed
//   --pause <ms>         waits that long (named so, not --sleep, which a shell guard reads as seconds)
// Example: node tools/ui-shot.mjs shot busy 980 700 menu.png --click "[data-account] [aria-haspopup=menu]"
//
// In the page, window.__fixture holds the commands the app sent (calls), the ones no fixture
// answers (unknown), the data (world) and emit(event, payload) for an event from the Rust side.
//
// The foreground window is read before, during and after (GetForegroundWindow, every 100 ms); the
// tool fails if it changed to a process it started. Any request to a host other than 127.0.0.1,
// a console error or a command no fixture answers is printed, and fails the run.
import { spawn, execFile } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const EDGE = [
  process.env.UI_SHOT_EDGE,
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
].find((p) => p && existsSync(p));
const MAIN = ["empty", "busy", "trouble"];
/** The icon rail's screens (src/state.ts SCREENS), each one picked by its button's data-screen. */
const SCREENS = ["play", "groups", "watch", "hours", "settings"];
const SETUP = ["setup", "setup-over", "setup-error", "setup-update", "setup-installing", "setup-update-error"];
const SIZES = [
  [980, 700],
  [720, 520],
  [1280, 800],
];
/** setup.rs opens the installer at this size. */
const SETUP_SIZE = [560, 440];
/** The installer's pictures in `all`: file name, scenario, steps (an install that fails or ends shows only after Instalar). */
const SETUP_SHOTS = [
  ["setup", "setup", []],
  ["setup-over", "setup-over", []],
  ["setup-done", "setup", [["click", ".setup-actions .primary"], ["wait", ".setup-logo.done"]]],
  ["setup-error", "setup-error", [["click", ".setup-actions .primary"], ["wait", ".setup-line.error"]]],
  ["setup-update", "setup-update", []],
  ["setup-installing", "setup-installing", []],
  ["setup-update-error", "setup-update-error", []],
];
const STEP_FLAGS = new Set(["--click", "--click-text", "--hover", "--type", "--key", "--wait", "--scroll", "--screen", "--eval", "--pause"]);

const log = (...a) => console.log("[ui-shot]", ...a);
const fail = (msg) => {
  throw new Error(msg);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- arguments ----------------------------------------------------------------------------
const argv = process.argv.slice(2);
const cmd = argv[0];
function splitSteps(rest) {
  const pos = [];
  const steps = [];
  const opts = {};
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (STEP_FLAGS.has(a)) {
      if (i + 1 >= rest.length) fail(`${a} needs a value`);
      steps.push([a.slice(2), rest[++i]]);
    } else if (a === "--screens") opts.screens = rest[++i].split(",").filter(Boolean);
    else if (a === "--variant") {
      opts.variant = rest[++i];
      if (!["dev", "official"].includes(opts.variant)) fail("--variant is dev or official");
    } else if (a === "--official") {
      opts.official = rest[++i];
      if (!["open", "closed"].includes(opts.official)) fail("--official is open or closed");
    }
    else if (a.startsWith("--")) fail(`unknown option ${a}`);
    else pos.push(a);
  }
  return { pos, steps, opts };
}

// ---- things this run started, closed in `finally` -------------------------------------------
const started = { edge: null, watcher: null, preview: null, dirs: [], edgePids: new Set() };
let tag = "";
/** This run's Edge processes: Edge's own children (renderer, GPU, utility) carry this run's profile
 * folder in their command line. Ended by these PIDs only, never by image name: his Edge is live. */
const left = async () =>
  !tag.startsWith("qb-ui-shot-edge-")
    ? []
    : (await powershell(`Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" | Where-Object { $_.CommandLine -like '*${tag}*' } | ForEach-Object { $_.ProcessId }`))
    .split(/\s+/)
    .filter(Boolean)
    .map(Number);

/** A free port on 127.0.0.1 (each worker picks its own). */
function freePort() {
  return new Promise((res, rej) => {
    const s = createServer();
    s.once("error", rej);
    s.listen(0, "127.0.0.1", () => {
      const { port } = s.address();
      s.close(() => res(port));
    });
  });
}

function powershell(script) {
  return new Promise((res, rej) =>
    execFile("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script], { windowsHide: true, maxBuffer: 1 << 22 }, (e, out, err) =>
      e ? rej(new Error(err || e.message)) : res(out),
    ),
  );
}

// ---- the run's safety net -------------------------------------------------------------------
// A small node of its own, detached (node puts its other children in a job that Windows ends
// together with it), with no console and no output. While TAG_FILE exists it checks this node every
// half second; if this node is gone without its cleanup (killed from outside), it ends this run's
// Edge by the PIDs carrying its profile folder (named in TAG_FILE), removes the temporary folders
// and exits. The normal cleanup deletes TAG_FILE, and the reaper exits by itself.
const TAG_FILE = join(tmpdir(), `qb-ui-shot-${process.pid}.tag`);
function writeTagFile() {
  writeFileSync(TAG_FILE, [tag, ...started.dirs].join("\n"));
}
const REAPER = `
const { existsSync, readFileSync, rmSync } = require("node:fs");
const { execFileSync } = require("node:child_process");
const [parent, tagFile] = process.argv.slice(1);
const alive = () => { try { process.kill(Number(parent), 0); return true; } catch { return false; } };
const timer = setInterval(() => {
  if (!existsSync(tagFile)) return process.exit(0);
  if (alive()) return;
  clearInterval(timer);
  const [tag, ...dirs] = readFileSync(tagFile, "utf8").split("\\n");
  if (/^qb-ui-shot-edge-/.test(tag)) {
    const ps = "Get-CimInstance Win32_Process -Filter \\"Name='msedge.exe'\\" | Where-Object { $_.CommandLine -like '*" + tag + "*' } | ForEach-Object { $_.ProcessId }";
    const pids = execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", ps], { windowsHide: true, encoding: "utf8" }).split(/\\s+/).filter(Boolean);
    for (const pid of pids) try { execFileSync("taskkill", ["/PID", pid, "/T", "/F"], { windowsHide: true, stdio: "ignore" }); } catch {}
  }
  setTimeout(() => {
    for (const d of dirs) if (/qb-ui-shot-/.test(d)) try { rmSync(d, { recursive: true, force: true }); } catch {}
    rmSync(tagFile, { force: true });
    process.exit(0);
  }, 1500);
}, 500);`;
function startReaper() {
  writeTagFile();
  const child = spawn(process.execPath, ["-e", REAPER, String(process.pid), TAG_FILE], { windowsHide: true, detached: true, stdio: "ignore" });
  child.unref();
}

// ---- the foreground window, watched the whole run -----------------------------------------
const fg = { samples: [], first: null };
function watchForeground() {
  const ps = `
Add-Type -Name F -Namespace UiShot -MemberDefinition '[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow(); [DllImport("user32.dll")] public static extern int GetWindowThreadProcessId(IntPtr h, out int p);'
$last = ''
while ($true) {
  $h = [UiShot.F]::GetForegroundWindow(); $p = 0
  [UiShot.F]::GetWindowThreadProcessId($h, [ref]$p) | Out-Null
  $line = "$h $p"
  if ($line -ne $last) {
    $n = (Get-Process -Id $p -ErrorAction SilentlyContinue).ProcessName
    [Console]::Out.WriteLine("$line $n"); [Console]::Out.Flush(); $last = $line
  }
  Start-Sleep -Milliseconds 100
}`;
  const child = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", ps], {
    windowsHide: true,
    stdio: ["ignore", "pipe", "ignore"],
  });
  started.watcher = child;
  let buf = "";
  return new Promise((res, rej) => {
    const timer = setTimeout(() => rej(new Error("the foreground watcher never answered")), 15000);
    child.stdout.on("data", (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf("\n")) >= 0) {
        const [hwnd, pid, ...name] = buf.slice(0, i).trim().split(" ");
        buf = buf.slice(i + 1);
        const s = { at: Date.now(), hwnd, pid: Number(pid), name: name.join(" ") };
        fg.samples.push(s);
        if (!fg.first) {
          fg.first = s;
          clearTimeout(timer);
          res();
        }
      }
    });
  });
}

// ---- the app, built with the fixtures and served on 127.0.0.1 ----------------------------
async function serveApp() {
  const vite = await import("vite");
  const outDir = mkdtempSync(join(tmpdir(), "qb-ui-shot-dist-"));
  started.dirs.push(outDir);
  writeTagFile();
  process.env.VITE_FIXTURE = "1";
  const t0 = Date.now();
  await vite.build({ root: ROOT, logLevel: "warn", build: { outDir, emptyOutDir: true } });
  const port = await freePort();
  started.preview = await vite.preview({ root: ROOT, logLevel: "warn", build: { outDir }, preview: { host: "127.0.0.1", port, strictPort: true, open: false } });
  log(`app built with fixtures in ${Date.now() - t0} ms, served on 127.0.0.1:${port}`);
  return `http://127.0.0.1:${port}/`;
}

// ---- headless Edge ---------------------------------------------------------------------------
async function startEdge() {
  if (!EDGE) fail("msedge.exe not found (set UI_SHOT_EDGE)");
  const profile = mkdtempSync(join(tmpdir(), `qb-ui-shot-edge-`));
  started.dirs.push(profile);
  tag = profile.split(/[\\/]/).pop();
  writeTagFile();
  const args = [
    "--headless=new",
    `--user-data-dir=${profile}`,
    "--remote-debugging-port=0",
    "--remote-debugging-address=127.0.0.1",
    "--no-first-run",
    "--no-default-browser-check",
    "--mute-audio",
    "--disable-extensions",
    "--disable-sync",
    "--disable-background-networking",
    "--disable-component-update",
    "--disable-default-apps",
    "--hide-scrollbars",
    "--force-device-scale-factor=1",
    "about:blank",
  ];
  const child = spawn(EDGE, args, { windowsHide: true, stdio: "ignore" });
  started.edge = child;
  child.on("exit", (code) => (started.edge.exited = code ?? "signal"));
  // Edge writes the port it took (0 means any free one) into its profile.
  const file = join(profile, "DevToolsActivePort");
  for (let i = 0; i < 150 && !existsSync(file); i++) await sleep(100);
  if (!existsSync(file)) fail("Edge never opened its DevTools port");
  const port = Number(readFileSync(file, "utf8").split("\n")[0]);
  log(`headless Edge pid ${child.pid}, DevTools on 127.0.0.1:${port}`);
  return port;
}

class Cdp {
  static async open(port) {
    const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
    const page = targets.find((t) => t.type === "page");
    if (!page) fail("Edge has no page");
    const c = new Cdp();
    c.ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((r, j) => {
      c.ws.addEventListener("open", r, { once: true });
      c.ws.addEventListener("error", j, { once: true });
    });
    c.ws.addEventListener("message", (e) => c.onMessage(JSON.parse(e.data)));
    return c;
  }
  id = 0;
  pending = new Map();
  handlers = new Map();
  onMessage(m) {
    if (m.id && this.pending.has(m.id)) {
      const { res, rej, method } = this.pending.get(m.id);
      this.pending.delete(m.id);
      m.error ? rej(new Error(`${method}: ${m.error.message}`)) : res(m.result);
    } else if (m.method) (this.handlers.get(m.method) ?? []).forEach((f) => f(m.params));
  }
  on(method, f) {
    this.handlers.set(method, [...(this.handlers.get(method) ?? []), f]);
  }
  once(method) {
    return new Promise((r) => {
      const f = (p) => {
        this.handlers.set(method, this.handlers.get(method).filter((x) => x !== f));
        r(p);
      };
      this.on(method, f);
    });
  }
  send(method, params = {}) {
    return new Promise((res, rej) => {
      const n = ++this.id;
      this.pending.set(n, { res, rej, method });
      this.ws.send(JSON.stringify({ id: n, method, params }));
    });
  }
  /** The value of an expression in the page, promises awaited; a thrown error is thrown here. */
  async eval(expression) {
    const r = await this.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture: true });
    if (r.exceptionDetails) fail(`page: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
    return r.result.value;
  }
  close() {
    try {
      this.ws.close();
    } catch {}
  }
}

// ---- what went wrong in the page ----------------------------------------------------------
const problems = [];
function watchPage(cdp) {
  cdp.on("Runtime.consoleAPICalled", (p) => {
    if (p.type !== "error" && p.type !== "warning") return;
    const text = p.args.map((a) => a.value ?? a.description ?? "").join(" ");
    console.log(`[page ${p.type}] ${text}`);
    if (p.type === "error") problems.push(`console error: ${text}`);
  });
  cdp.on("Runtime.exceptionThrown", (p) => {
    const text = p.exceptionDetails.exception?.description ?? p.exceptionDetails.text;
    console.log(`[page exception] ${text}`);
    problems.push(`exception: ${text}`);
  });
  cdp.on("Network.requestWillBeSent", (p) => {
    const url = p.request.url;
    if (/^(data|blob|about):/.test(url)) return;
    const host = new URL(url).hostname;
    if (host !== "127.0.0.1") {
      console.log(`[page request] ${url}`);
      problems.push(`request outside 127.0.0.1: ${url}`);
    }
  });
  // confirm() (a new phone key) and any other dialog: accepted, so nothing waits on a hand.
  cdp.on("Page.javascriptDialogOpening", (p) => {
    log(`dialog "${p.message}" accepted`);
    cdp.send("Page.handleJavaScriptDialog", { accept: true }).catch(() => {});
  });
}

// ---- one page load and its steps ---------------------------------------------------------
async function load(cdp, base, scenario, w, h) {
  await cdp.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: false });
  const loaded = cdp.once("Page.loadEventFired");
  await cdp.send("Page.navigate", { url: `${base}?fixture=${encodeURIComponent(scenario)}` });
  await loaded;
  const t0 = Date.now();
  while (!(await cdp.eval("!!window.__fixture?.ready"))) {
    if (Date.now() - t0 > 15000) fail(`scenario "${scenario}" never got ready`);
    await sleep(50);
  }
  await cdp.eval("document.fonts.ready.then(() => true)");
  // The first polls and their answers (presence, hours) land in the next frames.
  await sleep(400);
}

/** The element's centre in the viewport, after scrolling it into view; fails when it is missing or hidden. */
async function centre(cdp, sel) {
  const r = await cdp.eval(`(() => {
    const el = ${typeof sel === "string" ? `document.querySelector(${JSON.stringify(sel)})` : sel.js};
    if (!el) return null;
    el.scrollIntoView({ block: "center", inline: "center" });
    const b = el.getBoundingClientRect();
    return b.width && b.height ? { x: b.left + b.width / 2, y: b.top + b.height / 2 } : { hidden: true };
  })()`);
  const what = typeof sel === "string" ? sel : sel.what;
  if (!r) fail(`no element ${what}`);
  if (r.hidden) fail(`element ${what} has no size (hidden)`);
  return r;
}

async function waitFor(cdp, sel, ms = 5000) {
  const t0 = Date.now();
  while (!(await cdp.eval(`!!document.querySelector(${JSON.stringify(sel)})`))) {
    if (Date.now() - t0 > ms) fail(`waited ${ms} ms for ${sel}`);
    await sleep(50);
  }
}

const KEYS = { Escape: 27, Enter: 13, Tab: 9, Backspace: 8, ArrowDown: 40, ArrowUp: 38, ArrowLeft: 37, ArrowRight: 39, " ": 32 };
async function key(cdp, combo) {
  const parts = combo.split("+");
  const k = parts.pop();
  const mods = { Alt: 1, Control: 2, Meta: 4, Shift: 8 };
  const modifiers = parts.reduce((n, m) => n | (mods[m] ?? fail(`unknown modifier ${m}`)), 0);
  const code = KEYS[k] ?? k.toUpperCase().charCodeAt(0);
  const text = k.length === 1 && !(modifiers & 2) ? k : undefined;
  const base = { key: k, code: k.length === 1 ? `Key${k.toUpperCase()}` : k, windowsVirtualKeyCode: code, modifiers };
  await cdp.send("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", ...base, text });
  await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", ...base });
}

async function runSteps(cdp, steps) {
  for (const [kind, value] of steps) {
    switch (kind) {
      case "click":
      case "click-text":
      case "screen": {
        const target =
          kind === "click"
            ? value
            : kind === "screen"
              ? `[data-screen=${JSON.stringify(value)}]`
              : {
                  what: `with text "${value}"`,
                  js: `[...document.querySelectorAll("button, [role=menuitem], [role=radio], label, a, summary")]
                        .filter((e) => e.textContent.trim().includes(${JSON.stringify(value)}) && e.getClientRects().length)
                        .sort((a, b) => a.textContent.length - b.textContent.length)[0]`,
                };
        const { x, y } = await centre(cdp, target);
        await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
        await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", buttons: 1, clickCount: 1 });
        await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", buttons: 0, clickCount: 1 });
        // A screen picked: the pointer leaves the rail, so its tooltip is not in the picture.
        if (kind === "screen") await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 0, y: 0 });
        await sleep(250);
        break;
      }
      case "hover": {
        const { x, y } = await centre(cdp, value);
        await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
        await sleep(200);
        break;
      }
      case "type":
        await cdp.send("Input.insertText", { text: value });
        await sleep(150);
        break;
      case "key":
        await key(cdp, value);
        await sleep(200);
        break;
      case "wait":
        await waitFor(cdp, value);
        break;
      case "scroll":
        await cdp.eval(`(() => { const el = document.querySelector(${JSON.stringify(value)}); if (!el) throw new Error("no element ${value.replace(/"/g, "'")}"); el.scrollIntoView({ block: "start" }); })()`);
        await sleep(200);
        break;
      case "eval": {
        const v = await cdp.eval(value);
        if (v !== undefined) console.log(typeof v === "string" ? v : JSON.stringify(v, null, 1));
        await sleep(150);
        break;
      }
      case "pause":
        await sleep(Number(value));
        break;
    }
  }
}

async function shot(cdp, out) {
  // Toasts and sheets animate in; the endless aura is caught wherever it is.
  await sleep(350);
  const r = await cdp.send("Page.captureScreenshot", { format: "png" });
  mkdirSync(dirname(resolve(out)), { recursive: true });
  writeFileSync(out, Buffer.from(r.data, "base64"));
  log("saved", out);
}

/** Nothing wider than the window: no page scrolling sideways, no piece of the frame reaching past
 * the window's right edge, and none (nor the screen, which hides its sideways overflow) holding
 * more than it shows. The page hides its own overflow, so the edges are read from the boxes. */
async function checkOverflow(cdp, label) {
  const over = await cdp.eval(`(() => {
    const out = [];
    const d = document.documentElement;
    if (d.scrollWidth > innerWidth) out.push("page " + d.scrollWidth + " > " + innerWidth);
    // The rail's own content is left out: its tooltips stick out of it on purpose.
    for (const sel of [".app", ".topbar", ".rail", ".screen", ".dock", ".dock-actions", ".palette-btn"]) {
      const el = document.querySelector(sel);
      if (!el) continue;
      const right = el.getBoundingClientRect().right;
      if (right > innerWidth + 0.5) out.push(sel + " ends at " + Math.round(right) + " > " + innerWidth);
      if (sel !== ".rail" && el.scrollWidth > el.clientWidth + 1) out.push(sel + " " + el.scrollWidth + " > " + el.clientWidth);
    }
    return out;
  })()`);
  if (over.length) problems.push(`${label}: wider than the window: ${over.join("; ")}`);
}

async function checkUnknown(cdp, scenario) {
  const unknown = await cdp.eval("window.__fixture.unknown");
  if (unknown.length) problems.push(`${scenario}: commands with no fixture answer: ${[...new Set(unknown)].join(", ")}`);
}

/** Every command the code can send has an answer in the fixtures (read from the sources). */
async function checkCoverage(cdp) {
  const answered = new Set(await cdp.eval("window.__fixture.commands"));
  const files = ["src/api.ts", "src/components/Setup.tsx", "src/update.ts"];
  const used = new Set(["plugin:app|version", "plugin:updater|check", "plugin:resources|close", "plugin:event|listen", "plugin:event|unlisten"]);
  for (const f of files) for (const m of readFileSync(join(ROOT, f), "utf8").matchAll(/invoke(?:<[^>]*>)?\(\s*"([^"]+)"/g)) used.add(m[1]);
  const missing = [...used].filter((c) => !answered.has(c));
  log(`coverage: ${used.size} commands used by the code, ${missing.length} without a fixture answer`);
  if (missing.length) problems.push(`commands with no fixture answer: ${missing.join(", ")}`);
}

// ---- closing what this run started ---------------------------------------------------------
/** One cleanup per run: a second caller (the deadline, Ctrl+C) waits for the one already going. */
let cleaning = null;
const cleanup = (cdp) => (cleaning ??= closeAll(cdp));
async function closeAll(cdp) {
  if (cdp) {
    await Promise.race([cdp.send("Browser.close").catch(() => {}), sleep(3000)]);
    cdp.close();
  }
  const edge = started.edge;
  if (edge) {
    for (let i = 0; i < 50 && edge.exited === undefined; i++) await sleep(100);
    if (edge.exited === undefined) {
      log(`Edge ${edge.pid} still up after Browser.close: ending it and its children by PID`);
      await new Promise((r) => execFile("taskkill", ["/PID", String(edge.pid), "/T", "/F"], { windowsHide: true }, r));
    }
    let pids = await left();
    // Its crash reporter can take a few seconds more to go on its own.
    for (let i = 0; i < 40 && pids.length; i++) {
      await sleep(250);
      pids = await left();
    }
    if (pids.length) {
      log(`ending ${pids.length} Edge process(es) of this run by PID: ${pids.join(" ")}`);
      for (const pid of pids) await new Promise((r) => execFile("taskkill", ["/PID", String(pid), "/T", "/F"], { windowsHide: true }, r));
      pids = await left();
    }
    started.edgeLeft = pids;
  }
  if (started.preview) await new Promise((r) => started.preview.httpServer.close(r));
  // The foreground after everything closed, then the watcher itself.
  await sleep(300);
  if (started.watcher) {
    started.watcher.kill();
    await new Promise((r) => (started.watcher.exitCode !== null ? r() : started.watcher.once("exit", r)));
  }
  for (const d of started.dirs)
    for (let i = 0; i < 10; i++) {
      try {
        rmSync(d, { recursive: true, force: true });
        break;
      } catch {
        await sleep(300);
      }
    }
  rmSync(TAG_FILE, { force: true });
}

function foregroundReport() {
  const mine = new Set([process.pid, started.edge?.pid, started.watcher?.pid, ...started.edgePids].filter(Boolean));
  const changes = fg.samples.slice(1);
  const first = fg.first;
  if (!first) return { ok: false, text: "no foreground sample" };
  const last = fg.samples[fg.samples.length - 1];
  const stole = changes.filter((s) => mine.has(s.pid));
  const text = changes.length
    ? `foreground changed ${changes.length} time(s): ${[first, ...changes].map((s) => `${s.hwnd} ${s.name}(${s.pid})`).join(" -> ")}${stole.length ? "  ** to a process of this run **" : " (none of them a process of this run)"}`
    : `foreground unchanged the whole run: hwnd ${first.hwnd}, ${first.name} (${first.pid})`;
  return { ok: !stole.length, same: !changes.length && last.hwnd === first.hwnd, text };
}

// ---- the commands -----------------------------------------------------------------------------
async function main() {
  if (cmd === "list" || !cmd) {
    console.log(`scenarios: ${[...MAIN, ...SETUP].join(", ")}\nusage: see the top of tools/ui-shot.mjs`);
    return 0;
  }
  const { pos, steps, opts } = splitSteps(argv.slice(1));
  if (cmd === "shot" && pos.length !== 4) fail("usage: shot <scenario> <w> <h> <out.png> [steps]");
  if (cmd === "eval" && pos.length !== 2) fail("usage: eval <scenario> <js> [steps]");
  if (cmd === "all" && pos.length !== 1) fail("usage: all <outdir> [--screens a,b,c] [steps]");
  if (!["shot", "eval", "all"].includes(cmd)) fail(`unknown command ${cmd}`);

  startReaper();
  await watchForeground();
  log(`foreground before: hwnd ${fg.first.hwnd}, ${fg.first.name} (${fg.first.pid})`);
  let cdp;
  try {
    const base = await serveApp();
    const port = await startEdge();
    cdp = await Cdp.open(port);
    (await left()).forEach((pid) => started.edgePids.add(pid));
    log(`Edge processes of this run: ${[...started.edgePids].join(" ")}`);
    watchPage(cdp);
    await cdp.send("Page.enable");
    if (opts.variant) {
      await cdp.send("Page.addScriptToEvaluateOnNewDocument", { source: `window.__QUACKBLOX_VARIANT__ = ${JSON.stringify(opts.variant)};` });
      log(`variant: ${opts.variant}`);
    }
    if (opts.official) {
      if (opts.variant !== "dev") fail("--official needs --variant dev");
      await cdp.send("Page.addScriptToEvaluateOnNewDocument", { source: `window.__QUACKBLOX_FIXTURE_OFFICIAL__ = ${JSON.stringify(opts.official)};` });
      log(`official Quackblox: ${opts.official}`);
    }
    await cdp.send("Runtime.enable");
    await cdp.send("Network.enable");
    // A headless page never has the focus: body.idle would pause the polls (main.tsx, App.tsx).
    await cdp.send("Emulation.setFocusEmulationEnabled", { enabled: true });

    if (cmd === "shot") {
      const [scenario, w, h, out] = pos;
      await load(cdp, base, scenario, Number(w), Number(h));
      await runSteps(cdp, steps);
      await shot(cdp, out);
      await checkUnknown(cdp, scenario);
    } else if (cmd === "eval") {
      const [scenario, js] = pos;
      const [w, h] = SETUP.includes(scenario) ? SETUP_SIZE : SIZES[0];
      await load(cdp, base, scenario, w, h);
      await runSteps(cdp, steps);
      const v = await cdp.eval(js);
      console.log(typeof v === "string" ? v : JSON.stringify(v, null, 1));
      await checkUnknown(cdp, scenario);
    } else {
      const outDir = resolve(pos[0]);
      let first = true;
      for (const scenario of MAIN)
        for (const [w, h] of SIZES) {
          await load(cdp, base, scenario, w, h);
          if (first) await checkCoverage(cdp);
          first = false;
          // One load per scenario and size; the screens are picked one after another on the rail.
          for (const screen of opts.screens ?? SCREENS) {
            if (!SCREENS.includes(screen)) fail(`no screen "${screen}"; there are: ${SCREENS.join(", ")}`);
            await runSteps(cdp, [["screen", screen], ...steps]);
            await shot(cdp, join(outDir, `${scenario}-${screen}-${w}x${h}.png`));
            await checkOverflow(cdp, `${scenario}-${screen}-${w}x${h}`);
          }
          await checkUnknown(cdp, scenario);
        }
      for (const [file, scenario, setupSteps] of SETUP_SHOTS) {
        await load(cdp, base, scenario, ...SETUP_SIZE);
        await runSteps(cdp, setupSteps);
        await shot(cdp, join(outDir, `${file}-${SETUP_SIZE.join("x")}.png`));
        await checkUnknown(cdp, scenario);
      }
    }
  } finally {
    await cleanup(cdp);
  }
  const f = foregroundReport();
  log(f.text);
  if (started.edgeLeft?.length) problems.push(`Edge processes of this run still up: ${started.edgeLeft.join(" ")}`);
  else log("closed: headless Edge and its children, the preview server, the foreground watcher; temp folders removed");
  if (!f.ok) problems.push("the foreground window went to a process of this run");
  for (const p of problems) console.log(`[ui-shot] PROBLEM ${p}`);
  return problems.length ? 1 : 0;
}

const deadline = setTimeout(() => {
  console.error(`[ui-shot] timed out; closing what it started`);
  cleanup().finally(() => process.exit(3));
  // Under the 2 minutes an agent's shell gives a command, so this cleanup runs before an outside kill.
}, Number(process.env.UI_SHOT_TIMEOUT_MS ?? 110000));
process.on("SIGINT", () => cleanup().finally(() => process.exit(130)));

main()
  .then((code) => {
    clearTimeout(deadline);
    process.exit(code);
  })
  .catch(async (e) => {
    console.error(`[ui-shot] ${e.message}`);
    await cleanup().catch(() => {});
    log(foregroundReport().text);
    if (started.edgeLeft?.length) console.error(`[ui-shot] Edge processes of this run still up: ${started.edgeLeft.join(" ")}`);
    process.exit(2);
  });
