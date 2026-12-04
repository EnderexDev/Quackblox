// The Play screen: the game picked, the day's numbers and the account cards.
import { api } from "../api";
import { ArrowUpIcon, FollowIcon, GlobeIcon, PcIcon, PlusIcon, SlidersIcon, TrashIcon, UsersIcon } from "../components/icons";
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
  const hours = Math.floor(today / 3600);
  const minutes = Math.floor((today % 3600) / 60);
  return (
    <>
      <div className="play-top">
        <section className="block">
          <div className="block-head">
            <h2>{t.gameTitle}</h2>
            <span className="muted small">{t.gameHint}</span>
          </div>
          <GamePicker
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
        </section>
        <div className="play-numbers">
        <section className="block number-card" data-number="today">
          <span className="number-label">{t.playedToday}</span>
          <span className="number-big">
            {hours > 0 && (
              <>
                {hours}
                <small>h</small>{" "}
              </>
            )}
            {minutes}
            <small>min</small>
          </span>
        </section>
        <section className="block number-card" data-number="open">
          <span className="number-label">{t.robloxOpen}</span>
          <span className="number-big">{app.windowsOpen}</span>
        </section>
        </div>
      </div>

      <section className="block">
        <div className="block-head">
          <h2>{t.accountsTitle}</h2>
          <span className="muted small">{t.accountsHint}</span>
          <label className="same-server" title={t.sameServerTitle}>
            <Toggle on={app.sameServer} onChange={app.toggleSameServer} />
            {t.sameServer}
          </label>
          <button className="pill-btn ghost" disabled={!game || app.playable < 2 || app.playingAll || app.multi !== true} onClick={app.playAll} title={t.playAllTitle}>
            <UsersIcon size={16} /> {t.playAll}
          </button>
        </div>

        <div className="cards">
          <AccountCard
            tag={
              <>
                <PcIcon size={13} /> {t.robloxApp}
              </>
            }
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
          <button className="card add-card" onClick={() => api.addAccount().catch(toast)}>
            <span className="add-icon">
              <PlusIcon size={22} />
            </span>
            <span className="add-title">{t.addAccount}</span>
            <span className="muted small">{t.addAccountHint}</span>
          </button>
        </div>
      </section>
    </>
  );
}
