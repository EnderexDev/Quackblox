// The app's texts in Portuguese and English. The language is saved in settings.json by the Rust
// side (settings.rs), which also uses it for the tray menu and its own error messages; main.tsx
// reads it before the first render. `useT()` in components, `t()` anywhere else.
//
// The texts live by area, both languages in each file: shared.ts (notices, sheets, the palette,
// names and error codes), frame.ts (top bar, rail, dock), one per screen (play, groups, watch,
// hours, settings) and setup.ts (the installer). A new text goes in the area that shows it; a key
// in two areas is an error at start (below), not a silent override.
import { useSyncExternalStore } from "react";
import * as shared from "./shared";
import * as frame from "./frame";
import * as play from "./play";
import * as groups from "./groups";
import * as watch from "./watch";
import * as hours from "./hours";
import * as settings from "./settings";
import * as setup from "./setup";

export type Lang = "pt" | "en";

const AREAS = { shared, frame, play, groups, watch, hours, settings, setup };

const pt = { ...shared.pt, ...frame.pt, ...play.pt, ...groups.pt, ...watch.pt, ...hours.pt, ...settings.pt, ...setup.pt };

export type Texts = typeof pt;

const en: Texts = { ...shared.en, ...frame.en, ...play.en, ...groups.en, ...watch.en, ...hours.en, ...settings.en, ...setup.en };

// A key two areas both define would win in one and vanish from the other with no type error.
// Said at start, in the console (the test rig fails on a console error).
{
  const seen = new Map<string, string>();
  for (const [area, texts] of Object.entries(AREAS))
    for (const key of Object.keys(texts.pt)) {
      if (seen.has(key)) console.error(`i18n: "${key}" is in both ${seen.get(key)}.ts and ${area}.ts`);
      seen.set(key, area);
    }
}

const dicts = { pt, en };

let lang: Lang = "pt";
const listeners = new Set<() => void>();

export const getLang = () => lang;
export const t = () => dicts[lang];

export function setLang(l: Lang) {
  document.documentElement.lang = l === "en" ? "en" : "pt-BR";
  if (l === lang) return;
  lang = l;
  listeners.forEach((f) => f());
}

// Outside the hook: a new function each render would make React subscribe again every time.
const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => {
    listeners.delete(f);
  };
};

/** The texts in the current language; the component renders again when it changes. */
export function useT() {
  return dicts[useSyncExternalStore(subscribe, getLang)];
}
