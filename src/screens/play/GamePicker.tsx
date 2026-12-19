// The game picked, inside its card on the Play screen: the paste field (no game yet) or the game
// chosen with the card's corner button to change it, then its favorites and recents as pills on
// one line that scrolls sideways (ChipRow), so the card stays one compact row.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { api, type Favorite, type Game } from "../../api";
import { CloseIcon, LockIcon, SearchIcon, ServerIcon, StarIcon } from "../../components/icons";
import { useT } from "../../i18n";
import { sameGame } from "../../lib/games";
import { toast } from "../../toast";
import { ServerBrowser } from "./ServerBrowser";

export function GamePicker({
  game,
  launch,
  recents,
  onPick,
  onForget,
  favorites,
  onFavorite,
  onUnfavorite,
}: {
  game: Game | null;
  launch: React.ReactNode;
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
          <div className="game-art"><GameIcon game={game} size={280} /></div>
          <div className="game-chosen-text">
            <span className="game-label">{t.chosenGame}</span>
            <h1 className="game-name" title={game.name}>{game.name}</h1>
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
            <span className="game-actions">
              {launch}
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
        <ChipRow picked={game} lead={favorites.length > 0}>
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
        </ChipRow>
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

/**
 * Favorites and recents on one line that scrolls sideways (no scrollbar). A vertical mouse wheel
 * over it moves it sideways, and only while it can move, so the screen still scrolls past it. The
 * edge where chips are cut fades out (.fade-start, .fade-end). A chip that gets the focus is
 * brought whole into view, and so is the game picked after a pick (it moves to the front of the
 * recents). Under the pointer, only an x that shows on hover past the right edge of a chip whose
 * name was whole is brought in: a pick moves the chips under a still pointer, and following every
 * chip it lands on would scroll the picked one away.
 */
function ChipRow({ picked, lead, children }: { picked: Game | null; lead: boolean; children: React.ReactNode }) {
  const row = useRef<HTMLDivElement>(null);
  const [fade, setFade] = useState({ start: false, end: false });
  const measure = () => {
    const el = row.current;
    if (!el) return;
    const start = el.scrollLeft > 1;
    const end = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
    setFade((f) => (f.start === start && f.end === end ? f : { start, end }));
  };
  /** Scrolls the row (never the screen) so the chip is whole inside it, `room` px clear of the edges. */
  const reveal = (chip: Element | null, room = 28, back = true) => {
    const el = row.current;
    if (!el || !(chip instanceof HTMLElement)) return;
    const box = el.getBoundingClientRect();
    const b = chip.getBoundingClientRect();
    if (b.right > box.right - room) el.scrollLeft += b.right - (box.right - room);
    else if (back && b.left < box.left + room) el.scrollLeft -= box.left + room - b.left;
    measure();
  };
  useEffect(() => {
    const el = row.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      const before = el.scrollLeft;
      el.scrollLeft += e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      if (el.scrollLeft !== before) e.preventDefault();
    };
    el.addEventListener("wheel", wheel, { passive: false });
    const resize = new ResizeObserver(measure);
    resize.observe(el);
    return () => {
      el.removeEventListener("wheel", wheel);
      resize.disconnect();
    };
  }, []);
  // The chips change without the row's box changing (one forgotten, one added): measured after
  // every render (setFade keeps the same object when nothing changed, so no loop).
  useLayoutEffect(measure);
  const pickedKey = picked ? `${picked.placeId}-${picked.jobId}-${picked.linkCode}` : "";
  useLayoutEffect(() => {
    const el = row.current;
    if (!el) return;
    const on = el.querySelector(".recent.on");
    if (on) reveal(on);
    else {
      el.scrollLeft = 0;
      measure();
    }
  }, [pickedKey]);
  // The favorites load after the first render, and their chips can push the picked one past the
  // right edge (at 720): brought back when the favorites block comes or goes, only if it is cut.
  useLayoutEffect(() => {
    const el = row.current;
    const on = el?.querySelector(".recent.on");
    if (el && on && on.getBoundingClientRect().right > el.getBoundingClientRect().right) reveal(on);
  }, [lead]);
  return (
    <div
      ref={row}
      className={`game-lists ${fade.start ? "fade-start" : ""} ${fade.end ? "fade-end" : ""}`}
      onScroll={measure}
      onMouseOver={(e) => {
        const chip = (e.target as Element).closest(".recent");
        const name = chip?.querySelector(".recent-pick");
        const el = row.current;
        if (!chip || !name || !el) return;
        // After the x shows (it takes room on hover).
        requestAnimationFrame(() => {
          const edge = el.getBoundingClientRect().right;
          if (name.getBoundingClientRect().right <= edge + 0.5) reveal(chip, 0, false);
        });
      }}
      onFocus={(e) => {
        // Keyboard focus only: a mouse press focuses the button too, and scrolling then would
        // move the chip from under the pointer before the release, and the pick would be lost.
        const chip = (e.target as Element).matches(":focus-visible") && (e.target as Element).closest(".recent");
        if (chip) requestAnimationFrame(() => reveal(chip));
      }}
    >
      {children}
    </div>
  );
}
