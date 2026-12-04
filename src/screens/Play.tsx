// The Play screen (option A of the layout spec): a big title, then the game picked and the day's
// two numbers in a row of cards, then the accounts as cards (3 a row at 980 wide).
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
      <h1 className="kit-title play-title">
        {t.playTitle} <span className="kit-dim">{t.playTitleDim(app.playable)}</span>
      </h1>

      <div className="play-top">
        <div className="kit-card play-game">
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
        </div>
        <div className="kit-card play-number" data-number="today">
          <div className="kit-stat">
            <span className="kit-stat-label">{t.playedToday}</span>
            <span className="kit-stat-value">
              {hours > 0 && (
                <>
                  {hours}
                  <small>h</small>{" "}
                </>
              )}
              {minutes}
              <small>min</small>
            </span>
          </div>
        </div>
        <div className="kit-card play-number" data-number="open">
          <div className="kit-stat">
            <span className="kit-stat-label">{t.robloxOpen}</span>
            <span className="kit-stat-value">
              {app.windowsOpen}
              {/* "of M": the accounts that can play. A Roblox opened outside Quackblox can make
                  the count pass them, and then only the count shows. */}
              {app.playable > 0 && app.windowsOpen <= app.playable && <small>{t.ofTotal(app.playable)}</small>}
            </span>
          </div>
        </div>
      </div>

      <div className="accounts-head">
        <h2>{t.accountsTitle}</h2>
        <span className="muted small accounts-hint">{t.accountsHint}</span>
        <label className="same-server" title={t.sameServerTitle}>
          <Toggle on={app.sameServer} onChange={app.toggleSameServer} />
          {t.sameServer}
        </label>
        <button className="pill-btn play-all" disabled={!game || app.playable < 2 || app.playingAll || app.multi !== true} onClick={app.playAll} title={t.playAllTitle}>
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
        <button className="kit-card add-card" onClick={() => api.addAccount().catch(toast)}>
          <span className="add-icon">
            <PlusIcon size={22} />
          </span>
          <span className="add-title">{t.addAccount}</span>
          <span className="muted small">{t.addAccountHint}</span>
        </button>
      </div>
    </>
  );
}
