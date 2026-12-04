// The Hours screen: hours inside a game, by day or week, by account and by game.
import { useApp } from "../state";
import { StatsBlock } from "./hours/StatsBlock";

export function Hours() {
  const app = useApp();
  return <StatsBlock accounts={app.accounts} appUser={app.appUser} stats={app.stats} setStats={app.setStats} />;
}
