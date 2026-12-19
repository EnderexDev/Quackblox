// Which app this window belongs to: the official Quackblox or Quackblox Dev. The Rust side decides
// (the official is only a release build with the identifier dev.enderex.quackblox; anything else is
// the Dev) and tells the page by an initialization script that runs before any page script:
// window.__QUACKBLOX_VARIANT__ is "official" or "dev". Read here once, synchronously, so the first
// frame already has the right logo and colours. A value that is neither counts as the Dev.
//
// Outside Tauri (a plain browser, tools/ui-shot.mjs) the global is absent and Vite's dev server
// still means the Dev, as before. ui-shot's `--variant dev` sets the global the same way Rust does.
declare global {
  interface Window {
    __QUACKBLOX_VARIANT__?: string;
  }
}

const told = typeof window === "undefined" ? undefined : window.__QUACKBLOX_VARIANT__;

/** Quackblox Dev: the icon with the </> badge, the Dev name, no update checks. */
export const IS_DEV: boolean = told === undefined ? import.meta.env.DEV : told !== "official";
