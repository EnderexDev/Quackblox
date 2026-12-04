// The parts of settings.json each block saves on its own.
import type { Settings } from "../api";

export type VigiaSettings = Pick<Settings, "alertWindows" | "alertDiscord" | "discordWebhook" | "loginCheck" | "ramLimitMb" | "ramReopen">;
/** Only the watch's own fields: the whole set also carries the language, which must not ride along. */
export const vigiaOf = (s: Settings): VigiaSettings => ({
  alertWindows: s.alertWindows,
  alertDiscord: s.alertDiscord,
  discordWebhook: s.discordWebhook,
  loginCheck: s.loginCheck,
  ramLimitMb: s.ramLimitMb,
  ramReopen: s.ramReopen,
});
export const NO_VIGIA: VigiaSettings = { alertWindows: true, alertDiscord: false, discordWebhook: "", loginCheck: false, ramLimitMb: 0, ramReopen: false };

/** The phone page and Discord's presence (phase 5): off until he turns them on. */
export type ExtrasSettings = Pick<Settings, "phone" | "richPresence">;
export const extrasOf = (s: Settings): ExtrasSettings => ({ phone: s.phone, richPresence: s.richPresence });
export const NO_EXTRAS: ExtrasSettings = { phone: false, richPresence: false };
