#!/usr/bin/env node
// Test only: the real Quackblox window, inert and off screen, for what a browser cannot show (the
// frame, the window buttons, the hit test at the edges, close to tray). The owner's own Quackblox
// and Roblox clients keep running on this PC: this rig never touches them.
//
// The exe runs with QUACKBLOX_RIG=<run id> (src-tauri/src/rig.rs): identifier
// dev.enderex.quackblox.rig.<id> (its own empty data folders, no single-instance lock), none of
// the services (no multi, no Roblox ended, no hotkeys, no phone port, no Discord, no tray, no
// autostart), the commands that could touch a Roblox window or open anything refused, and every
// Roblox process invisible to it. The main window is cloaked in DWM (composed, so PrintWindow and
// the page work, never drawn on a monitor nor given the mouse), kept off screen at a spot nearest
// the primary monitor (its scale), never activated, WS_EX_NOACTIVATE; any other window the process
// shows is cloaked and sent off screen too. Coordinates of hit and size are physical pixels of the
// window at the primary monitor's scale (state prints it).
//
//   node tools/win-rig.mjs start [--desktop] [--dev]   builds this worktree once (shared target dir), launches, prints pid, hwnd, port
//                                             --desktop: on a separate Windows desktop instead of cloaked (below)
//                                             --dev: built with src-tauri/tauri.dev.conf.json and a development-mode
//                                             page (import.meta.env.DEV true: the green accent, "Quackblox Dev")
//   node tools/win-rig.mjs eval "<js>"        evaluates in the page through DevTools (promises awaited), prints the value
//   node tools/win-rig.mjs click "<selector>" a real mouse press and release at the element's center (CDP, no OS mouse);
//                                             refuses <select> and date, time, color, file and list inputs (native popups)
//   node tools/win-rig.mjs shot <out.png> [client]   the window: frame by PrintWindow flag 2, page by DevTools ('client' crops)
//   node tools/win-rig.mjs state              visible, minimized, maximized, style bits, rects, dpi, foreground
//   node tools/win-rig.mjs hit <x> <y> [css]  WM_NCHITTEST at a point from the window's top left (physical px >= 0, or css px)
//   node tools/win-rig.mjs size <w> <h>       client area in logical px (980 700, 720 520, 1280 800), no activation
//   node tools/win-rig.mjs sys <min|max|restore|close>   WM_SYSCOMMAND posted to the window (close: WM_CLOSE, close to
//                                             tray; the window is then hidden for good: stop and start again)
//   node tools/win-rig.mjs watch [ms]         the foreground every 100 ms (default 60 s); ends the rig if it is ever in front
//   node tools/win-rig.mjs stop               ends only the processes this run started, deletes its data folders
//
// The desktop mode (--desktop): a keeper (win-rig.ps1 keep) creates a Windows desktop of its own,
// "QuackbloxRig-<run id>", and starts the exe there (STARTUPINFO.lpDesktop). That desktop is never
// the input desktop (SwitchDesktop is never called), so a window on it is never drawn on a monitor
// nor given the focus or the mouse: a real maximize, restore and minimize can run there. The exe
// checks it runs on that desktop before it makes a window (rig.rs), and the start watch still
// looks at the owner's desktop the whole time. Every call that reads or drives the window runs on
// a thread attached to that desktop. stop ends the exe and its WebView2 processes, then waits for
// the keeper to close the desktop handle and exit. PrintWindow there gives a black frame (Quackify
// measured it 04/12/26); shot lays the page's DevTools capture over the client area as usual.
//
// Each worktree has its own run (state in <root>/state). Root: QUACKBLOX_RIG_ROOT or
// D:/dev-cache/quackblox-rig, holding the shared cargo target dir, one folder per run (the exe
// copy and its log), and the build lock (build and copy-out under it, so a parallel worker's build
// never lands between them). Cargo runs with --jobs at half the logical cores.
//
// Never run the app any other way during the redesign (npm run app:dev, tauri dev, an exe): a
// normal start takes the multi's mutex, sweeps Roblox processes, registers hotkeys and comes to
// the front.
import { spawn, spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { availableParallelism } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const root = resolve(process.env.QUACKBLOX_RIG_ROOT ?? "D:/dev-cache/quackblox-rig");
const target = join(root, "target");
const statePath = join(root, "state", createHash("sha1").update(repo.toLowerCase()).digest("hex").slice(0, 16) + ".json");
const lockDir = join(root, "build.lock");
const ps1 = join(repo, "tools", "win-rig.ps1");
const IDENT = "dev.enderex.quackblox.rig";

/** RIG_DESKTOP for the PowerShell half when the run uses the desktop mode (set from the state). */
let deskEnv = {};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const die = (msg) => {
  console.error(`win-rig: ${msg}`);
  process.exit(1);
};

function ps(...args) {
  const r = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", ps1, ...args.map(String)], {
    encoding: "utf8",
    windowsHide: true,
    env: { ...process.env, ...deskEnv },
  });
  if (r.status !== 0) throw new Error(`win-rig.ps1 ${args[0]}: ${(r.stderr || r.stdout).trim()}`);
  return JSON.parse(r.stdout.trim().split("\n").pop());
}

function psAsync(...args) {
  return new Promise((ok, fail) => {
    const p = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", ps1, ...args.map(String)], { windowsHide: true, env: { ...process.env, ...deskEnv } });
    let out = "";
    let err = "";
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (err += d));
    p.on("close", (code) => (code === 0 ? ok(JSON.parse(out.trim().split("\n").pop())) : fail(new Error(err || out))));
  });
}

const readState = () => (existsSync(statePath) ? JSON.parse(readFileSync(statePath, "utf8")) : null);
/**
 * The run of this worktree, checked before anything touches its pid or window: the pid must still
 * be the exe this run launched and the hwnd still a window of it. A run that died (a crash, a
 * reboot, the watch ending it) has its state and folders cleared instead, so no command ever
 * reaches a process or window that took its pid or handle over.
 */
async function needState() {
  const s = readState() ?? die("no rig running for this worktree (node tools/win-rig.mjs start)");
  if (s.desktop) deskEnv = { RIG_DESKTOP: s.desktop };
  const c = ps("check", s.pid, s.exe, s.hwnd || 0);
  if (!c.alive) {
    await stopRun(s);
    die(`the rig of this worktree (pid ${s.pid}) is not running any more; its state and folders were cleared`);
  }
  if (!c.hwndOk) die(`the saved window ${s.hwnd} is not the rig's any more; stop and start again`);
  return s;
}

/** The process by pid, only while it is still the exe this run launched (a pid can be reused). */
function ours(pid, exe) {
  return ps("check", pid, exe, 0).alive;
}

/** WebView2 processes whose command line names this run's identifier (its data folder). */
function runProcesses(ident) {
  const r = spawnSync(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-Command", `@(Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'msedgewebview2.exe' -and $_.ProcessId -ne $PID -and $_.CommandLine -like '*${ident}*' } | ForEach-Object { $_.ProcessId }) -join ','`],
    { encoding: "utf8", windowsHide: true },
  );
  return r.stdout.trim().split(",").filter(Boolean).map(Number).filter((p) => p !== process.pid);
}

function freePort() {
  return new Promise((ok) => {
    const s = createServer();
    s.listen(0, "127.0.0.1", () => {
      const { port } = s.address();
      s.close(() => ok(port));
    });
  });
}

// ---- DevTools ---------------------------------------------------------------------------------

async function page(port) {
  const targets = await (await fetch(`http://127.0.0.1:${port}/json`, { signal: AbortSignal.timeout(3000) })).json();
  const p = targets.find((t) => t.type === "page" && t.url.includes("tauri.localhost"));
  if (!p) throw new Error("no Quackblox page on the DevTools port yet");
  return p;
}

async function cdp(port) {
  const ws = new WebSocket((await page(port)).webSocketDebuggerUrl);
  await new Promise((ok, fail) => {
    const timer = setTimeout(() => fail(new Error("DevTools socket did not open in 5 s")), 5000);
    ws.addEventListener("open", () => (clearTimeout(timer), ok()), { once: true });
    ws.addEventListener("error", () => fail(new Error("DevTools socket did not open")), { once: true });
  });
  let id = 0;
  const pending = new Map();
  ws.addEventListener("message", (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) {
      pending.get(m.id)(m);
      pending.delete(m.id);
    }
  });
  const send = (method, params = {}) =>
    new Promise((ok, fail) => {
      const n = ++id;
      // 60 s: an eval may await a slow promise, but nothing waits forever.
      const timer = setTimeout(() => {
        pending.delete(n);
        fail(new Error(`${method}: no answer in 60 s`));
      }, 60000);
      pending.set(n, (m) => {
        clearTimeout(timer);
        m.error ? fail(new Error(`${method}: ${m.error.message}`)) : ok(m.result);
      });
      ws.send(JSON.stringify({ id: n, method, params }));
    });
  return { send, close: () => ws.close() };
}

/**
 * The app as when someone looks at it: main.tsx puts body.idle while the window has no focus (the
 * rig's never has), which pauses the endless animations and the presence and hours polls
 * (App.tsx looking()). Undone here, as a focus would, so captures show the loaded app.
 */
const LOOK = "document.body.classList.remove('idle'); window.dispatchEvent(new Event('app-focus')); new Promise((r) => setTimeout(r, 400)).then(() => true)";

async function evaluate(port, expression) {
  const c = await cdp(port);
  try {
    const r = await c.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  } finally {
    c.close();
  }
}

// ---- build ------------------------------------------------------------------------------------

async function lock() {
  mkdirSync(root, { recursive: true });
  for (let waited = 0; ; waited += 2000) {
    try {
      mkdirSync(lockDir);
      writeFileSync(join(lockDir, "pid"), String(process.pid));
      return;
    } catch {
      let holder = 0;
      try {
        holder = Number(readFileSync(join(lockDir, "pid"), "utf8")) || 0;
      } catch {}
      let alive = false;
      try {
        process.kill(holder, 0);
        alive = holder > 0;
      } catch {}
      if (!alive && waited >= 4000) {
        // Taken over by a rename, which only one waiter can win: two waiters removing it in turn
        // could both build, and one copy out the other's exe.
        const aside = `${lockDir}.stale-${process.pid}-${Date.now()}`;
        try {
          renameSync(lockDir, aside);
          rmSync(aside, { recursive: true, force: true });
        } catch {}
        continue;
      }
      if (waited % 30000 === 0) console.error(`win-rig: waiting for another worker's build (pid ${holder})`);
      if (waited > 30 * 60 * 1000) die("the build lock was held for 30 minutes");
      await sleep(2000);
    }
  }
}

async function build(runDir, dev) {
  // QUACKBLOX_RIG_JOBS overrides half the cores (a quarter when the PC is short of memory).
  const jobs = Number(process.env.QUACKBLOX_RIG_JOBS) || Math.max(1, Math.floor(availableParallelism() / 2));
  const conf = join(runDir, "rig.conf.json");
  // The Dev flavour: the page built in development mode (import.meta.env.DEV, as tauri dev serves
  // it), without tsc; NODE_ENV below makes Vite keep DEV true (measured 05/12/26: --mode alone
  // leaves it false).
  const devBuild = dev ? { build: { beforeBuildCommand: "npx vite build --mode development" } } : {};
  writeFileSync(conf, JSON.stringify({ identifier: IDENT, productName: dev ? "Quackblox Dev Rig" : "Quackblox Rig", ...devBuild }));
  const configs = dev ? ["--config", join(repo, "src-tauri", "tauri.dev.conf.json"), "--config", conf] : ["--config", conf];
  await lock();
  try {
    console.error(`win-rig: building ${repo} into ${target} (--jobs ${jobs})`);
    const t0 = Date.now();
    const cli = join(repo, "node_modules", "@tauri-apps", "cli", "tauri.js");
    if (!existsSync(cli)) throw new Error("node_modules missing in this worktree: run npm ci first");
    const r = spawnSync(process.execPath, [cli, "build", "--debug", "--no-bundle", ...configs], {
      cwd: repo,
      // The build talks on stderr: stdout carries only the JSON answer.
      stdio: ["ignore", process.stderr, process.stderr],
      env: { ...process.env, CARGO_TARGET_DIR: target, CARGO_BUILD_JOBS: String(jobs), QUACKBLOX_RIG: "", ...(dev ? { NODE_ENV: "development" } : {}) },
      windowsHide: true,
    });
    if (r.status !== 0) throw new Error(`build failed (exit ${r.status})`);
    const exe = join(runDir, "quackblox-rig.exe");
    copyFileSync(join(target, "debug", "quackblox.exe"), exe);
    console.error(`win-rig: built in ${Math.round((Date.now() - t0) / 1000)} s`);
    return exe;
  } finally {
    rmSync(lockDir, { recursive: true, force: true });
  }
}

// ---- commands ---------------------------------------------------------------------------------

async function start(flags) {
  const desktopMode = flags.includes("--desktop");
  const dev = flags.includes("--dev");
  const old = readState();
  if (old?.desktop) deskEnv = { RIG_DESKTOP: old.desktop };
  if (old && ours(old.pid, old.exe)) die(`a rig already runs for this worktree (pid ${old.pid}); stop it first`);
  // A run that died without stop: its folders go now, before its state is overwritten.
  if (old) await stopRun(old);
  const id = "r" + Date.now().toString(36) + randomBytes(3).toString("hex");
  const ident = `${IDENT}.${id}`;
  const runDir = join(root, "runs", id);
  mkdirSync(runDir, { recursive: true });
  mkdirSync(dirname(statePath), { recursive: true });
  let exe;
  try {
    exe = await build(runDir, dev);
  } catch (e) {
    rmSync(runDir, { recursive: true, force: true });
    die(e.message);
  }
  const port = await freePort();
  const fgBefore = ps("fg");
  const robloxBefore = ps("roblox").pids;
  const log = join(runDir, "app.log");
  const appEnv = {
    ...process.env,
    QUACKBLOX_RIG: id,
    // Occlusion off: a window far from every monitor (or on a desktop nobody looks at) still paints.
    WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port} --disable-features=CalculateNativeWinOcclusion --disable-backgrounding-occluded-windows`,
  };
  let child;
  let desk = null;
  if (desktopMode) {
    // The keeper creates the desktop and starts the exe there; it stays until the run is gone.
    desk = { name: `QuackbloxRig-${id}`, info: join(runDir, "keeper.json") };
    const keeperExe = join(runDir, "rig-keeper.exe");
    try {
      ps("mkkeeper", keeperExe);
    } catch (e) {
      rmSync(runDir, { recursive: true, force: true });
      die(`the desktop keeper did not compile: ${e.message}`);
    }
    // A Windows-subsystem program: no console, so detached is safe and nothing ends it with the
    // shell command that started it.
    const keeper = spawn(keeperExe, [desk.name, exe, log, desk.info, ident], {
      cwd: runDir,
      detached: true,
      stdio: "ignore",
      env: { ...appEnv, QUACKBLOX_RIG_DESKTOP: desk.name },
    });
    keeper.unref();
    desk.keeper = keeper.pid;
    let info = null;
    for (let i = 0; i < 120 && !info; i++) {
      await sleep(250);
      try {
        info = JSON.parse(readFileSync(desk.info, "utf8"));
      } catch {}
    }
    if (!info?.pid) {
      // Nothing was started (a failed CreateDesktop starts no exe); the keeper is ours by pid.
      try {
        process.kill(keeper.pid);
      } catch {}
      rmSync(runDir, { recursive: true, force: true });
      die(`the desktop keeper did not start the app: ${info?.error ?? "no answer in 30 s"}`);
    }
    child = { pid: info.pid, exitCode: null };
    deskEnv = { RIG_DESKTOP: desk.name };
  } else {
    const out = openSync(log, "a");
    // Detached: a debug build is a console program, and DETACHED_PROCESS gives it no console window.
    // Not windowsHide: its first ShowWindow would turn into SW_HIDE.
    child = spawn(exe, [], { cwd: runDir, detached: true, stdio: ["ignore", out, out], env: appEnv });
    child.unref();
  }
  const state = {
    id,
    pid: child.pid,
    desktop: desk?.name ?? null,
    keeperPid: desk?.keeper ?? null,
    keeperInfo: desk?.info ?? null,
    dev,
    robloxBefore,
    exe,
    port,
    hwnd: 0,
    repo,
    runDir,
    log,
    ident,
    appData: join(process.env.APPDATA, ident),
    localAppData: join(process.env.LOCALAPPDATA, ident),
    started: new Date().toISOString(),
  };
  writeFileSync(statePath, JSON.stringify(state, null, 1));
  // Watches the foreground while the window is born; ends the rig if it is ever in front or on screen.
  let watchedEarly = null;
  let watchFailed = null;
  const watch = psAsync("watch", child.pid, 15000, exe, ident)
    .then((w) => (watchedEarly = w))
    .catch((e) => {
      watchFailed = e;
      return null;
    });
  let ready = false;
  for (let i = 0; i < 120 && !ready; i++) {
    await sleep(500);
    if (watchedEarly?.violations.length || watchFailed) break;
    if (desktopMode ? !ours(child.pid, exe) : child.exitCode !== null) break;
    try {
      if (!state.hwnd) state.hwnd = ps("find", child.pid).hwnd;
      ready = state.hwnd && (await evaluate(port, "document.readyState === 'complete' && !!document.querySelector('#root')?.children.length"));
    } catch {}
  }
  writeFileSync(statePath, JSON.stringify(state, null, 1));
  const watched = await watch;
  if (!watched) {
    await stopRun(state);
    die(`stopped: the foreground watch failed (${watchFailed?.message ?? "no answer"})`);
  }
  if (watched.violations.length) {
    await stopRun(state);
    die(`stopped: ${watched.violations.join("; ")}`);
  }
  if (!ready) {
    await stopRun(state);
    die(`the window did not load (log: ${log})`);
  }
  await evaluate(port, LOOK).catch(() => {});
  // The app's own word that the cloak and the subclass are in place (rig.rs setup), or in the
  // desktop mode that it runs on its own desktop with the drag refusal in place.
  const text = readFileSync(log, "utf8");
  if (desktopMode) {
    const d = text.match(/rig: main window \S+ on desktop (\S+) \(asked (\S+)\) subclassed (\w+)/);
    if (!d || d[1] !== state.desktop || d[2] !== state.desktop || d[3] !== "true") {
      await stopRun(state);
      die(`the window is not on its own desktop (${d ? d[0] : "no line in the log"})`);
    }
  } else {
    const guard = text.match(/rig: main window \S+ cloaked (\w+) subclassed (\w+)/);
    const hooked = /rig: other windows hooked true/.test(text);
    if (!guard || guard[1] !== "true" || guard[2] !== "true" || !hooked) {
      await stopRun(state);
      die(`the window's guards are not in place (${guard ? guard[0] : "no line in the log"})`);
    }
  }
  const s = ps("state", state.hwnd, state.pid, state.ident);
  const fgAfter = ps("fg");
  console.log(
    JSON.stringify(
      {
        pid: state.pid,
        hwnd: state.hwnd,
        port,
        id,
        desktop: state.desktop,
        dev,
        title: s.title,
        roblox: { before: robloxBefore, now: ps("roblox").pids },
        scale: s.scale,
        rect: s.rect,
        onScreen: s.onScreen,
        foreground: { before: fgBefore.hwnd, after: fgAfter.hwnd, seen: watched.foregrounds, rigWasForeground: false },
        dataFolders: [state.appData, state.localAppData],
        log,
      },
      null,
      1,
    ),
  );
}

async function stopRun(state) {
  if (state.desktop) deskEnv = { RIG_DESKTOP: state.desktop };
  const ended = [];
  if (ours(state.pid, state.exe)) {
    // The verified pid alone, no /T: a tree by parent pid could reach a program whose dead
    // parent once had this pid. Its WebView2 processes go below, by this run's identifier.
    spawnSync("taskkill", ["/PID", String(state.pid), "/F"], { windowsHide: true });
    ended.push(state.pid);
  }
  // WebView2 processes of this run left behind (their command line names its data folder).
  for (let i = 0; i < 10; i++) {
    const left = runProcesses(state.ident);
    if (!left.length) break;
    for (const p of left) {
      try {
        process.kill(p);
        ended.push(p);
      } catch {}
    }
    spawnSync("powershell.exe", ["-NoProfile", "-Command", "Start-Sleep -Milliseconds 500"], { windowsHide: true });
  }
  // The desktop mode: the keeper closes the desktop once the run's processes are gone, then exits.
  let keeper = null;
  if (state.keeperPid) {
    const alive = (p) => {
      try {
        process.kill(p, 0);
        return true;
      } catch {
        return false;
      }
    };
    for (let i = 0; i < 40 && alive(state.keeperPid); i++) await sleep(500);
    let info = null;
    try {
      info = JSON.parse(readFileSync(state.keeperInfo, "utf8"));
    } catch {}
    keeper = { pid: state.keeperPid, exited: !alive(state.keeperPid), desktopClosed: info?.closed ?? null, desktop: state.desktop };
  }
  const removed = [];
  // Exactly the folders this run recorded, never a pattern.
  for (const dir of [state.appData, state.localAppData, state.runDir]) {
    if (!dir || !dir.includes(state.id)) continue;
    for (let i = 0; i < 20 && existsSync(dir); i++) {
      try {
        rmSync(dir, { recursive: true, force: true });
      } catch {
        spawnSync("powershell.exe", ["-NoProfile", "-Command", "Start-Sleep -Milliseconds 500"], { windowsHide: true });
      }
    }
    removed.push({ dir, gone: !existsSync(dir) });
  }
  rmSync(statePath, { force: true });
  const roblox = ps("roblox").pids;
  return {
    ended: [...new Set(ended)],
    left: runProcesses(state.ident),
    keeper,
    roblox: state.robloxBefore ? { before: state.robloxBefore, now: roblox, same: JSON.stringify(state.robloxBefore) === JSON.stringify(roblox) } : undefined,
    foreground: ps("fg"),
    removed,
  };
}

const [cmd, a, b, c] = process.argv.slice(2);
switch (cmd) {
  case "start":
    await start(process.argv.slice(3));
    break;
  case "eval": {
    const s = await needState();
    const v = await evaluate(s.port, a);
    console.log(typeof v === "string" ? v : JSON.stringify(v, null, 1));
    break;
  }
  case "click": {
    const s = await needState();
    const c2 = await cdp(s.port);
    try {
      const r = await c2.send("Runtime.evaluate", {
        returnByValue: true,
        expression: `(() => { const e = document.querySelector(${JSON.stringify(a)}); if (!e) return null;
          // Controls whose picker Chromium draws as a native window of its own process.
          const native = (el) => el && (el.tagName === "SELECT" || (el.tagName === "INPUT" && (/^(date|time|datetime-local|month|week|color|file)$/.test(el.type) || el.hasAttribute("list"))));
          if (native(e) || native(e.closest("label")?.control)) return { refused: e.tagName + (e.type ? "[type=" + e.type + "]" : "") };
          e.scrollIntoView({ block: "center", inline: "center" });
          const r = e.getBoundingClientRect(); const x = r.left + r.width / 2, y = r.top + r.height / 2; const top = document.elementFromPoint(x, y);
          return { x, y, tag: e.tagName, text: (e.innerText || e.getAttribute("aria-label") || "").trim().slice(0, 80), covered: !!top && top !== e && !e.contains(top) ? (top.className || top.tagName) : null }; })()`,
      });
      const at = r.result.value;
      if (!at) die(`nothing matches ${a}`);
      if (at.refused) die(`${a} is a ${at.refused}: its picker is a native popup window; set its value with eval instead`);
      for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) {
        await c2.send("Input.dispatchMouseEvent", { type, x: at.x, y: at.y, button: type === "mouseMoved" ? "none" : "left", clickCount: type === "mouseMoved" ? 0 : 1 });
      }
      // The pointer leaves the page at once: a title= tooltip is a native popup that would open
      // after a moment over the element.
      await c2.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: -50, y: -50, button: "none" });
      console.log(JSON.stringify({ clicked: a, ...at }));
    } finally {
      c2.close();
    }
    break;
  }
  case "shot": {
    const s = await needState();
    if (!a) die("shot <out.png> [client]");
    // The page through DevTools (device pixels), laid over the client area of PrintWindow's frame.
    await evaluate(s.port, LOOK);
    const page = join(s.runDir, `page-${Date.now()}.png`);
    const c2 = await cdp(s.port);
    try {
      const r = await c2.send("Page.captureScreenshot", { format: "png" });
      writeFileSync(page, Buffer.from(r.data, "base64"));
    } finally {
      c2.close();
    }
    try {
      console.log(JSON.stringify(ps("shot", s.hwnd, resolve(a), b === "client" ? "client" : "full", page)));
    } finally {
      rmSync(page, { force: true });
    }
    break;
  }
  case "state": {
    const s = await needState();
    console.log(JSON.stringify({ pid: s.pid, port: s.port, ...ps("state", s.hwnd, s.pid, s.ident) }, null, 1));
    break;
  }
  case "hit": {
    const s = await needState();
    let [x, y] = [Number(a), Number(b)];
    if (a === undefined || b === undefined || !Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0) die("hit <x> <y> [css], x and y numbers >= 0");
    if (c === "css") {
      // CSS px of the page: the client area's offset in the window, then the scale.
      const st = ps("state", s.hwnd, s.pid, s.ident);
      x = Math.round(st.client.left - st.rect.left + x * st.scale);
      y = Math.round(st.client.top - st.rect.top + y * st.scale);
    }
    console.log(JSON.stringify(ps("hit", s.hwnd, x, y)));
    break;
  }
  case "size": {
    const s = await needState();
    console.log(JSON.stringify(ps("size", s.hwnd, a, b)));
    break;
  }
  case "sys": {
    const s = await needState();
    console.log(JSON.stringify(ps("sys", s.hwnd, a)));
    break;
  }
  case "watch": {
    // The foreground every 100 ms for <ms> (default 60000), with each new one's process chain;
    // ends the rig at once if one of its windows is in front or on screen.
    const s = await needState();
    const w = ps("watch", s.pid, Number(a) || 60000, s.exe, s.ident);
    // The watch ended the rig: the rest of the run (WebView2 processes, folders, state) goes too.
    if (w.violations.length) w.stopped = await stopRun(s);
    console.log(JSON.stringify(w, null, 1));
    break;
  }
  case "stop": {
    // Not needState: a dead run is cleared here too, and stopRun checks the pid before ending it.
    const s = readState() ?? die("no rig running for this worktree");
    console.log(JSON.stringify(await stopRun(s), null, 1));
    break;
  }
  default:
    die("commands: start, eval, click, shot, state, hit, size, sys, watch, stop (see the top of tools/win-rig.mjs)");
}
