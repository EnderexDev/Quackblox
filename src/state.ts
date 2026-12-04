// The window's state, handed to every screen and to the frame in one object. App.tsx owns it
// (useAppState: the data, the effects and the actions); a screen reads it with useApp() and never
// needs App.tsx to change for a new look.
import { createContext, useContext } from "react";
import type { AppState } from "./App";

export type { AppState };

/** An account as the pickers show it: its key ("app" or a saved id), its name and face. */
export type Person = { key: string; name: string; avatar?: string };

/** The screens of the icon rail, in its order (Settings sits at the bottom). */
export const SCREENS = ["play", "groups", "watch", "hours", "settings"] as const;
export type ScreenId = (typeof SCREENS)[number];

export const AppContext = createContext<AppState | null>(null);

/** The window's state and actions, inside any screen or piece of the frame. */
export function useApp(): AppState {
  const app = useContext(AppContext);
  if (!app) throw new Error("useApp outside <AppContext.Provider>");
  return app;
}
