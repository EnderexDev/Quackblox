// The Groups and profiles screen: groups of accounts, one-click profiles and the schedule.
import { useApp } from "../state";
import { OrganizeBlock } from "./groups/Organize";

export function Groups() {
  const app = useApp();
  return (
    <OrganizeBlock
      lists={app.lists}
      onSave={app.saveLists}
      people={app.people}
      game={app.game}
      eco={app.clients.eco}
      sameServer={app.sameServer}
      running={app.playingAll}
      multi={app.multi}
      byOfficial={app.byOfficial}
      onPlayGroup={app.playGroup}
      onRunProfile={app.runProfile}
      open={app.openKeys}
      onClose={app.closeMany}
    />
  );
}
