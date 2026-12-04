// The game picked, inside its card on the Play screen: the paste field (no game yet) or the game
// chosen with the card's corner button to change it, then its favorites and recents as pills.
import { useRef, useState } from "react";
import { api, type Favorite, type Game } from "../../api";
import { CloseIcon, LockIcon, SearchIcon, ServerIcon, StarIcon } from "../../components/icons";
import { useT } from "../../i18n";
import { sameGame } from "../../lib/games";
import { toast } from "../../toast";
import { ServerBrowser } from "./ServerBrowser";

export function GamePicker({
  game,
  recents,
  onPick,
  onForget,
  favorites,
  onFavorite,
  onUnfavorite,
}: {
  game: Game | null;
  recents: Game[];
  onPick: (g: Game | null) => void;
  onForget: (g: Game) => void;
  favorites: Favorite[];
  onFavorite: (name: string) => void;
  onUnfavorite: (f: Favorite) => void;
}) {
  const t = useT();
  const [text, setText] = useState("");
  /** The name being typed for a new favorite, while its box is open. */
  const [naming, setNaming] = useState<string | null>(null);
  const isFavorite = !!game?.linkCode && favorites.some((f) => f.game.placeId === game.placeId && f.game.linkCode === game.linkCode);
  const [loading, setLoading] = useState(false);
  const [browsing, setBrowsing] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  // Bumped by every search and every pick: a search that answers after a newer one, or after a
  // recent was picked, is dropped.
  const latest = useRef(0);

  const resolve = async (value: string) => {
    if (!value.trim()) return;
    const mine = ++latest.current;
    setLoading(true);
    try {
      const g = await api.game(value);
      if (mine !== latest.current) return;
      onPick(g);
      setText("");
    } catch (e) {
      if (mine === latest.current) toast(e);
    } finally {
      if (mine === latest.current) setLoading(false);
    }
  };

  /** A recent or a favorite: a search still answering after it is dropped (latest). */
  const pickRecent = (g: Game) => {
    latest.current++;
    setLoading(false);
    onPick(g);
  };

  return (
    <div className="game-picker">
      {game ? (
        <div className="game-chosen">
          <GameIcon game={game} size={76} />
          <div className="game-chosen-text">
            <span className="game-label">{t.gameTitle}</span>
            <span className="game-name">{game.name}</span>
            <span className="muted small game-where">
              ID {game.placeId}
              {" · "}
              {game.linkCode ? (
                <>
                  <LockIcon size={13} /> {t.privateServer}
                </>
              ) : game.jobId ? (
                t.serverChosen
              ) : (
                t.anyServer
              )}
            </span>
            {(!game.linkCode || (!isFavorite && naming === null)) && (
              <span className="game-actions">
                {!game.linkCode && (
                  <button className={`pill-btn ghost small ${browsing ? "on" : ""}`} onClick={() => setBrowsing((b) => !b)} title={t.serversTitle} aria-expanded={browsing}>
                    <ServerIcon size={15} /> {t.servers}
                  </button>
                )}
                {game.linkCode && !isFavorite && naming === null && (
                  <button className="pill-btn ghost small" onClick={() => setNaming(game.name)} title={t.favoriteTitle}>
                    <StarIcon size={15} /> {t.favorite}
                  </button>
                )}
              </span>
            )}
          </div>
          {/* The card's corner button: back to the paste field, for another game. */}
          <button className="kit-corner-btn game-change" onClick={() => { setNaming(null); setBrowsing(false); onPick(null); setTimeout(() => input.current?.focus()); }} title={t.changeGame} aria-label={t.changeGame}>
            <CloseIcon size={14} />
          </button>
        </div>
      ) : (
        <>
          <div className="game-empty-head">
            <span className="game-label">{t.gameTitle}</span>
            <span className="muted small">{t.gameHint}</span>
          </div>
          <form className="game-search" onSubmit={(e) => { e.preventDefault(); resolve(text); }}>
            <SearchIcon size={18} />
            <input
              ref={input}
              value={text}
              placeholder={t.gamePlaceholder}
              onChange={(e) => setText(e.target.value)}
              onPaste={(e) => {
                const pasted = e.clipboardData.getData("text");
                e.preventDefault();
                setText(pasted);
                resolve(pasted);
              }}
              autoFocus
              spellCheck={false}
            />
            <button className="pill-btn" disabled={loading || !text.trim()}>
              {loading ? t.searching : t.use}
            </button>
          </form>
        </>
      )}
      {game && naming !== null && (
        <form
          className="job-paste"
          onSubmit={(e) => {
            e.preventDefault();
            if (!naming.trim()) return;
            onFavorite(naming.trim());
            setNaming(null);
          }}
        >
          <input value={naming} placeholder={t.favoriteName} onChange={(e) => setNaming(e.target.value)} autoFocus maxLength={40} />
          <button className="pill-btn ghost small" type="button" onClick={() => setNaming(null)}>
            {t.cancel}
          </button>
          <button className="pill-btn small" disabled={!naming.trim()}>
            {t.save}
          </button>
        </form>
      )}
      {game && browsing && !game.linkCode && <ServerBrowser game={game} onPick={onPick} />}
      {(favorites.length > 0 || recents.length > 0) && (
        <div className="game-lists">
          {favorites.length > 0 && (
            <div className="recents" data-list="favorites">
              <span className="recents-label">{t.favorites}</span>
              <div className="recent-row">
                {favorites.map((f) => (
                  <div key={f.id} className={`recent ${game && sameGame(game, f.game) ? "on" : ""}`}>
                    <button className="recent-pick" onClick={() => pickRecent(f.game)} title={`${f.name} · ${f.game.name}`}>
                      <StarIcon size={14} />
                      <span>{f.name}</span>
                    </button>
                    <button className="recent-x" onClick={() => onUnfavorite(f)} aria-label={t.forgetFavorite(f.name)}>
                      <CloseIcon size={12} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
          {recents.length > 0 && (
            <div className="recents" data-list="recents">
              <span className="recents-label">{t.recents}</span>
              <div className="recent-row">
                {recents.map((r) => (
                  <div key={`${r.placeId}-${r.jobId}-${r.linkCode}`} className={`recent ${game && sameGame(game, r) ? "on" : ""}`}>
                    <button className="recent-pick" onClick={() => pickRecent(r)} title={r.name}>
                      <GameIcon game={r} size={22} />
                      <span>{r.name}</span>
                    </button>
                    <button className="recent-x" onClick={() => onForget(r)} aria-label={t.forgetRecent(r.name)}>
                      <CloseIcon size={12} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function GameIcon({ game, size }: { game: Game; size: number }) {
  return game.icon ? (
    <img className="game-icon" src={game.icon} width={size} height={size} alt="" />
  ) : (
    <span className="game-icon empty" style={{ width: size, height: size }} />
  );
}
