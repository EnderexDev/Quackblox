import { useState } from "react";
import { api } from "../api";
import { ArrowUpIcon, FollowIcon, GlobeIcon, PcIcon, PlusIcon, SlidersIcon, TrashIcon, PlayIcon } from "../components/icons";
import { HoursValue } from "../components/HoursValue";
import { ScreenTitle } from "../components/ScreenTitle";
import { Toggle } from "../components/Toggle";
import { useT } from "../i18n";
import { playedToday } from "../lib/hours";
import { ago, labelOf } from "../lib/text";
import { useApp } from "../state";
import { notify, toast } from "../toast";
import { AccountCard } from "./play/AccountCard";
import { GamePicker } from "./play/GamePicker";

export function Play() {
  const t = useT();
  const app = useApp();
  const { game, lists, saveLists, accounts, appUser, appSaved, avatars } = app;
  const today = app.stats ? playedToday(app.stats) : 0;
  const [picked, setPicked] = useState<Set<number>>(() => new Set());
  const keys = app.launchKeys(picked.size ? picked : undefined);
  const selection = (id: number) => ({
    selected: picked.has(id),
    toggle: () => setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    }),
  });
  const launch = (
    <button className="pill-btn play-all"
      disabled={!game || !keys.length || app.playingAll || (keys.length > 1 && app.multi !== true) || keys.some((k) => app.busy.has(k))}
      onClick={() => app.playSelected(keys)}
      title={app.byOfficial && app.multi === false ? t.multiOfficialOffTitle : t.playAllTitle}>
      <PlayIcon size={16} /> {picked.size ? t.playWith(keys.length) : t.playAll}
    </button>
  );
  return (
    <>
      {!game && <ScreenTitle lead={t.playTitle} dim={t.playTitleDim(app.playable)} />}
      <div className={game ? "play-game" : "kit-card play-game"}>
        <GamePicker
          launch={launch}
          game={game}
          recents={app.recents}
          onPick={app.pickGame}
          onForget={app.forgetRecent}
          favorites={lists.favorites}
          onFavorite={(name) =>
            game &&
            saveLists({ ...lists, favorites: [...lists.favorites, { id: crypto.randomUUID(), name, game: { ...game, jobId: null } }] }).then(
              (ok) => ok && notify(t.favoriteSaved(name), "info"),
            )
          }
          onUnfavorite={(f) => saveLists({ ...lists, favorites: lists.favorites.filter((x) => x.id !== f.id) })}
        />
      </div>
      <section className="kit-card account-list">
        <div className="accounts-head">
          <h2>{t.accountsTitle}</h2>
          <span className="muted small accounts-hint">{t.accountsHint}</span>
          <label className="same-server" title={t.sameServerTitle}>
            <Toggle on={app.sameServer} onChange={app.toggleSameServer} />
            {t.sameServer}
          </label>
        </div>

        <div className="cards">
          <AccountCard
            tag={
              <>
                <PcIcon size={13} /> {t.robloxApp}
              </>
            }
            {...(appUser && selection(appUser.id))}
            user={appUser}
            nickname={appSaved?.nickname}
            color={appSaved?.color}
            avatar={appUser ? avatars[appUser.id] : undefined}
            sub={app.appError ?? (appUser ? t.appAccountSub : t.readingAppLogin)}
            missing={!!app.appError}
            busy={app.busy.has("app")}
            canPlay={!!game && !!appUser}
            onPlay={() => app.play("app")}
            {...app.live("app")}
            menu={
              appUser
                ? [
                    { icon: <FollowIcon size={16} />, label: t.followFriend, run: () => app.setFriendsOf({ key: "app", name: app.nameOf("app") }) },
                    { icon: <SlidersIcon size={16} />, label: t.accountSettings, run: () => app.setSettingsOf("app") },
                  ]
                : undefined
            }
          />
          {accounts.map((a, i) => (
            <AccountCard
              key={a.id}
              {...selection(a.id)}
              user={a}
              nickname={a.nickname}
              color={a.color}
              avatar={avatars[a.id]}
              sub={a.expired ? t.loginExpired : ago(a.lastPlayed, t)}
              missing={a.expired}
              busy={app.busy.has(String(a.id))}
              canPlay={!!game && !a.expired}
              onPlay={() => app.play(String(a.id))}
              onRelogin={a.expired ? () => api.addAccount().catch(toast) : undefined}
              {...app.live(String(a.id), i)}
              dragId={a.id}
              dragging={app.dragId === a.id}
              dragHandlers={app.dragHandlers(a)}
              menu={[
                { icon: <SlidersIcon size={16} />, label: t.accountSettings, run: () => app.setSettingsOf(String(a.id)) },
                ...(a.expired ? [] : [{ icon: <FollowIcon size={16} />, label: t.followFriend, run: () => app.setFriendsOf({ key: String(a.id), name: labelOf(a) }) }]),
                ...(a.expired ? [] : [{ icon: <GlobeIcon size={16} />, label: t.openSite, run: () => api.openSite(String(a.id)).catch(toast) }]),
                ...(i > 0 ? [{ icon: <ArrowUpIcon size={16} />, label: t.moveUp, run: () => app.moveUp(a, i) }] : []),
                { icon: <TrashIcon size={16} />, label: t.removeAccount, run: () => app.remove(a), danger: true },
              ]}
            />
          ))}
        </div>
        <footer className="account-footer">
          <button className="add-account" title={t.addAccountHint} onClick={() => api.addAccount().catch(toast)}>
            <PlusIcon size={16} /> {t.addAccount}
          </button>
          <span>{t.playedToday} <HoursValue secs={today} /></span>
          <span>{t.robloxOpen} {app.windowsOpen}{app.windowsOpen <= app.playable && app.playable > 0 && " " + t.ofTotal(app.playable)}</span>
          <button disabled={!picked.size} onClick={() => setPicked(new Set())} title={t.clearPicked}>{t.selectedCount(picked.size ? keys.length : 0)}{picked.size ? " ×" : ""}</button>
        </footer>
      </section>
    </>
  );
}
