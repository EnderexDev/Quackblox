#!/usr/bin/env node
// Builds Quackblox Dev and installs it on this PC, beside the official Quackblox (npm run
// app:dev-install). Like Quack Dev and Quackify Dev, the Dev is a second app: another name,
// identifier, exe and icon, so it runs next to the official one without touching it.
//
//   What it is   The app built with src-tauri/tauri.dev.conf.json (name "Quackblox Dev", identifier
//                dev.enderex.quackblox.dev, the green icon) and src-tauri/tauri.dev-install.conf.json
//                (exe quackblox-dev.exe, no update artifacts, no update address of the official's).
//                Only a release build with the identifier dev.enderex.quackblox is the official app;
//                any other identifier makes it a Dev, and a Dev never checks for or installs an
//                update: a new Dev comes from this script again.
//   Installs to  %LOCALAPPDATA%\Quackblox Dev (the NSIS installer's per-user folder for that product
//                name; the official one is %LOCALAPPDATA%\Quackblox).
//   Its data     %APPDATA%\dev.enderex.quackblox.dev (accounts, settings, logs), apart from the
//                official's %APPDATA%\dev.enderex.quackblox.
//   The multi    stays with the official Quackblox. The Dev never takes, opens or waits on Roblox's
//                lock (ROBLOX_singletonMutex), never signals the official's handover events and never
//                closes a Roblox by name. With the official open, the Roblox the Dev opens sits beside
//                the others because the official holds the lock; with it closed the Dev has no multi,
//                and its window says so.
//
// The installer closes the app running from its install folder (by the full path of the exe)
// before it overwrites it, so the official's installer and the Dev's never close each other. The
// Dev's exe has its own name, quackblox-dev.exe, so the two are told apart in the process list, in
// shortcuts and by the Dev's own check for a running official (src-tauri/src/official.rs counts
// quackblox.exe from the official's install folder). This script still refuses to install while
// quackblox-dev.exe is running (quit the Dev from its tray first); it never ends a process.
//
//   npm run app:dev-install                 build, then install silently
//   npm run app:dev-install -- --dry-run    check and print what it would do, build and install nothing
//   npm run app:dev-install -- --no-build   install the installer an earlier app:dev-build produced
//
// CARGO_TARGET_DIR, when set, is where the build went (and where the installer is looked for).
// DEV_INSTALL_PROCESSES replaces the process list read from Windows (lines of exe names): a test
// hook for the refusal, so it can be proven without the Dev running.
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const EXE = "quackblox-dev.exe";
const PRODUCT = "Quackblox Dev";
const args = new Set(process.argv.slice(2));
const dryRun = args.has("--dry-run");
const noBuild = args.has("--no-build");
for (const a of args) if (!["--dry-run", "--no-build"].includes(a)) fail(`unknown option ${a}`);

function fail(msg) {
  console.error(`[dev-install] ${msg}`);
  process.exit(1);
}
const log = (msg) => console.log(`[dev-install] ${msg}`);

/** Why a child process failed: its spawn error, the signal that ended it, or its exit code. */
const why = (r) => (r.error ? r.error.message : r.signal ? `ended by ${r.signal}` : `exit ${r.status}`);

/** The exe names running now, lower case (tasklist, read only). */
function running() {
  let text = process.env.DEV_INSTALL_PROCESSES;
  if (text === undefined) {
    try {
      text = execFileSync("tasklist", ["/FO", "CSV", "/NH"], { encoding: "utf8", windowsHide: true })
        .split(/\r?\n/)
        .map((l) => l.split('","')[0].replace(/^"/, ""))
        .join("\n");
    } catch (e) {
      fail(`could not read the running processes (tasklist): ${e.message}. Nothing was built or installed.`);
    }
  }
  return new Set(text.split(/[\r\n,]+/).map((s) => s.trim().toLowerCase()).filter(Boolean));
}

/** Refuses while the Dev is open: the installer would close it, running from the install folder. */
function refuseWhileRunning(built = false) {
  if (!running().has(EXE)) return;
  const done = built ? "The build is done but nothing was installed; run it again with --no-build to skip the build." : "Nothing was built or installed.";
  fail(`${PRODUCT} is running (${EXE}). Quit it from its tray icon first, then run this again. ${done}`);
}

const version = JSON.parse(readFileSync(join(ROOT, "src-tauri", "tauri.conf.json"), "utf8")).version;
// Made absolute here and handed to the build as such, so the build and the installer lookup agree
// whatever folder each one runs from.
const target = process.env.CARGO_TARGET_DIR ? resolve(process.env.CARGO_TARGET_DIR) : join(ROOT, "src-tauri", "target");
if (process.env.CARGO_TARGET_DIR) process.env.CARGO_TARGET_DIR = target;
const nsisDir = join(target, "release", "bundle", "nsis");
const installer = join(nsisDir, `${PRODUCT}_${version}_x64-setup.exe`);
const installDir = join(process.env.LOCALAPPDATA ?? "", PRODUCT);

refuseWhileRunning();
if (dryRun) {
  log(`dry run: ${EXE} is not running`);
  if (noBuild) log(`would not build (--no-build): the installer must already be there${existsSync(installer) ? "" : ", and it is not"}`);
  else log(`would build: npm run app:dev-build${process.env.CARGO_TARGET_DIR ? ` (CARGO_TARGET_DIR=${target})` : ""}`);
  log(`would install, silently: ${installer}`);
  log(`into: ${installDir}`);
  process.exit(0);
}

if (!noBuild) {
  log("building Quackblox Dev (npm run app:dev-build)");
  const built = spawnSync("npm", ["run", "app:dev-build"], { cwd: ROOT, stdio: "inherit", shell: true });
  if (built.status !== 0) fail(`the build failed (${why(built)}); nothing was installed`);
}
if (!existsSync(installer)) {
  const found = existsSync(nsisDir) ? readdirSync(nsisDir).filter((f) => f.endsWith("-setup.exe")) : [];
  fail(`no installer at ${installer}${found.length ? `; the folder has: ${found.join(", ")}` : ""}`);
}
log(`installer: ${installer} (${Math.round(statSync(installer).size / 1024 / 1024)} MB)`);

// The build takes minutes: the Dev may have been opened meanwhile.
refuseWhileRunning(!noBuild);
log("installing, silently");
const installed = spawnSync(installer, ["/S"], { stdio: "inherit", windowsHide: true });
if (installed.status !== 0) fail(`the installer failed (${why(installed)})`);
const exe = join(installDir, EXE);
if (!existsSync(exe)) fail(`the installer finished but ${exe} is not there`);
log(`installed: ${exe}`);
log(`its data: ${join(process.env.APPDATA ?? "", "dev.enderex.quackblox.dev")}`);
log("open it from the Start menu (Quackblox Dev). The multi stays with the official Quackblox.");
