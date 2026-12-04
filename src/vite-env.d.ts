/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Set only by tools/ui-shot.mjs: the build carries src/fixtures/ in place of the Rust side. */
  readonly VITE_FIXTURE?: string;
}
