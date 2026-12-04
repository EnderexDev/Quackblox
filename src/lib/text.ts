// Texts made from the app's data: names, error codes, drops, memory, how long ago, presence.
import type { Account, ClientFell, Presence } from "../api";
import { errorNames } from "../errorCodes";
import { getLang, type Texts } from "../i18n";

/** A saved account's name as the cards show it: his nickname, or Roblox's display name. */
export const labelOf = (a: Account) => a.nickname || a.displayName;

/** What a Roblox error code means, or its official name when there is no text for it here. */
export const errorText = (code: number, t: Texts) => t.errors[code] ?? t.errorUnknown(code, errorNames[code]);

/** The notice for a client that dropped, crashed or never got in, with what happens next. */
export function fellText(e: ClientFell, t: Texts) {
  const what =
    e.kind === "crashed" ? t.clientCrashed(e.name) : e.kind === "joinFailed" ? t.clientJoinFailed(e.name) : t.clientLeft(e.name, e.reason ? errorText(e.reason, t) : "");
  const next = e.rejoinIn !== null ? t.rejoinIn(e.rejoinIn) : e.noRejoin ? t.noRejoin(e.noRejoin) : "";
  return [what.trim(), next].filter(Boolean).join(" ");
}

/** RAM as Task Manager rounds it: MB below 1 GB, GB with one decimal above. */
export function memory(bytes: number) {
  const fmt = new Intl.NumberFormat(getLang() === "en" ? "en" : "pt-BR", { maximumFractionDigits: 1 });
  return bytes < 1024 ** 3 ? `${Math.round(bytes / 1024 ** 2)} MB` : `${fmt.format(bytes / 1024 ** 3)} GB`;
}

export function ago(seconds: number | null, t: Texts) {
  if (!seconds) return t.neverPlayed;
  const s = Date.now() / 1000 - seconds;
  if (s < 60) return t.playedNow;
  if (s < 3600) return t.playedMinutes(Math.floor(s / 60));
  if (s < 86400) return t.playedHours(Math.floor(s / 3600));
  return t.playedDays(Math.floor(s / 86400));
}

export function presenceText(p: Presence, t: Texts) {
  if (p.kind === "game") return t.presenceGame(p.location);
  if (p.kind === "site") return t.presenceSite;
  if (p.kind === "studio") return t.presenceStudio(p.location === "Studio" ? "" : p.location);
  return t.presenceOffline;
}
