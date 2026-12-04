// A game as `play` and the lists compare it.
import type { Game } from "../api";

export const JOB_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** What `play` takes for a game: the id, or a link that also names the server or the private server. */
export const gameArg = (g: Game) =>
  g.linkCode
    ? `https://www.roblox.com/games/${g.placeId}?privateServerLinkCode=${g.linkCode}`
    : g.jobId
      ? `https://www.roblox.com/games/start?placeId=${g.placeId}&gameInstanceId=${g.jobId}`
      : String(g.placeId);
export const sameGame = (a: Game, b: Game) => a.placeId === b.placeId && a.jobId === b.jobId && (a.linkCode ?? null) === (b.linkCode ?? null);
/** One recent per game, and one per private server: a server picked inside a game replaces it. */
export const sameRecent = (a: Game, b: Game) => a.placeId === b.placeId && (a.linkCode ?? null) === (b.linkCode ?? null);
