import { useEffect, useState } from "react";
import { api, type Friend, type Game } from "../api";
import { useT } from "../i18n";
import { toast } from "../toast";
import { CloseIcon } from "./icons";
import { useWindowModal } from "./WindowControls";

/** The friends of an account who are in a game now, to go to the server of one. */
export function FriendsSheet(p: { account: string; name: string; onClose: () => void; onPick: (g: Game, friend: string) => void }) {
  // Over the whole window: the window's buttons and drag area stay above it (kit).
  useWindowModal();
  const t = useT();
  const [friends, setFriends] = useState<Friend[] | null>(null);
  const [faces, setFaces] = useState<Record<number, string>>({});
  const [going, setGoing] = useState<number | null>(null);
  useEffect(() => {
    api
      .friendsInGame(p.account)
      .then((list) => {
        setFriends(list);
        if (list.length) api.avatars(list.map((f) => f.id)).then((pairs) => setFaces(Object.fromEntries(pairs)));
      })
      .catch((e) => {
        toast(e);
        p.onClose();
      });
  }, [p.account]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && p.onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [p.onClose]);

  const go = async (f: Friend) => {
    setGoing(f.id);
    try {
      const g = await api.game(`https://www.roblox.com/games/start?placeId=${f.placeId}&gameInstanceId=${f.jobId}`);
      p.onPick(g, f.displayName || f.name);
    } catch (e) {
      toast(e);
    } finally {
      setGoing(null);
    }
  };

  return (
    <div className="sheet-backdrop" onMouseDown={(e) => e.target === e.currentTarget && p.onClose()}>
      <div className="sheet play-sheet" role="dialog" aria-label={t.friendsTitle(p.name)}>
        <div className="sheet-head">
          <h3>{t.friendsTitle(p.name)}</h3>
          <button className="kit-icon-btn" onClick={p.onClose} aria-label={t.close} title={t.close}>
            <CloseIcon size={14} />
          </button>
        </div>
        <div className="sheet-body">
          {friends === null ? (
            <span className="muted small">{t.loading}</span>
          ) : friends.length === 0 ? (
            <span className="muted small">{t.noFriendsInGame}</span>
          ) : (
            <div className="friend-list">
              {friends.map((f) => (
                <div key={f.id} className="friend">
                  {faces[f.id] ? <img className="friend-face" src={faces[f.id]} alt="" /> : <span className="friend-face" />}
                  <div className="friend-text">
                    <span className="friend-name">{f.displayName || f.name}</span>
                    <span className="muted small">
                      {f.location}
                      {!f.jobId && ` · ${t.serverHidden}`}
                    </span>
                  </div>
                  <button className="pill-btn small" disabled={!f.jobId || going !== null} onClick={() => go(f)}>
                    {going === f.id ? t.searching : t.goWith}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
