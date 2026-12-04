import { useEffect, useRef, useState } from "react";
import { api, type Game, type Server } from "../../api";
import { useT } from "../../i18n";
import { JOB_ID } from "../../lib/games";
import { notify, toast } from "../../toast";

/** The game's public servers, to pick one, or the emptiest or fullest with room at once. Also
 * takes a pasted JobId. */
export function ServerBrowser({ game, onPick }: { game: Game; onPick: (g: Game) => void }) {
  const t = useT();
  const [fullest, setFullest] = useState(false);
  const [list, setList] = useState<Server[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [job, setJob] = useState("");
  // A page that answers after the order changed is dropped.
  const latest = useRef(0);

  const load = async (cursor: string | null) => {
    const mine = ++latest.current;
    setLoading(true);
    try {
      const page = await api.servers(game.placeId, fullest, false, cursor);
      if (mine !== latest.current) return;
      setList((l) => (cursor ? [...l, ...page.servers] : page.servers));
      setNext(page.next);
    } catch (e) {
      if (mine === latest.current) toast(e);
    } finally {
      if (mine === latest.current) setLoading(false);
    }
  };
  useEffect(() => {
    setList([]);
    load(null);
  }, [game.placeId, fullest]);

  const choose = (jobId: string | null) => {
    onPick({ ...game, jobId, linkCode: null });
    if (jobId) notify(t.serverPicked);
  };
  const quick = (fullestFirst: boolean) =>
    api
      .servers(game.placeId, fullestFirst, true, null)
      .then((p) => (p.servers[0] ? choose(p.servers[0].id) : notify(t.noRoom, "info")))
      .catch(toast);

  return (
    <div className="servers">
      <div className="servers-head">
        <div className="kit-seg servers-order" role="group">
          <button className={`kit-seg-btn ${fullest ? "" : "on"}`} aria-pressed={!fullest} onClick={() => setFullest(false)}>
            {t.emptiestFirst}
          </button>
          <button className={`kit-seg-btn ${fullest ? "on" : ""}`} aria-pressed={fullest} onClick={() => setFullest(true)}>
            {t.fullestFirst}
          </button>
        </div>
        <button className="pill-btn ghost small" onClick={() => quick(false)}>
          {t.pickEmptiest}
        </button>
        <button className="pill-btn ghost small" onClick={() => quick(true)}>
          {t.pickFullest}
        </button>
        <button className="pill-btn ghost small" disabled={!game.jobId} onClick={() => choose(null)}>
          {t.anyServerButton}
        </button>
      </div>
      <div className="server-list">
        {list.map((s) => {
          const full = s.playing >= s.maxPlayers;
          const on = game.jobId === s.id;
          return (
            <div key={s.id} className={`server ${on ? "on" : ""}`}>
              <span className="server-fill" title={`${s.playing}/${s.maxPlayers}`}>
                <span style={{ width: `${Math.min(100, (s.playing / Math.max(1, s.maxPlayers)) * 100)}%` }} />
              </span>
              <span className="server-count">
                {s.playing}/{s.maxPlayers}
              </span>
              <span className="server-stat muted">{s.ping != null ? `${s.ping} ms` : "–"}</span>
              <span className="server-stat muted">{s.fps != null ? `${Math.round(s.fps)} FPS` : "–"}</span>
              <button className="pill-btn ghost small" disabled={on} onClick={() => choose(s.id)}>
                {on ? t.chosen : full ? t.full : t.choose}
              </button>
            </div>
          );
        })}
        {!loading && list.length === 0 && <span className="muted small">{t.noServers}</span>}
      </div>
      <div className="servers-foot">
        <span className="muted small">{t.pingNote}</span>
        {next && (
          <button className="pill-btn ghost small" disabled={loading} onClick={() => load(next)}>
            {loading ? t.loading : t.loadMore}
          </button>
        )}
      </div>
      <form
        className="job-paste"
        onSubmit={(e) => {
          e.preventDefault();
          if (JOB_ID.test(job.trim())) {
            choose(job.trim().toLowerCase());
            setJob("");
          }
        }}
      >
        <input value={job} placeholder={t.pasteJob} onChange={(e) => setJob(e.target.value)} spellCheck={false} />
        <button className="pill-btn small" disabled={!JOB_ID.test(job.trim())}>
          {t.use}
        </button>
      </form>
    </div>
  );
}
