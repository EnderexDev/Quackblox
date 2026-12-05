// A screen's big title, the same on the five screens of the icon rail: the kit's .kit-title with a
// dimmed part, and the screen's hint line under it when it has one (shared.css .screen-head).
export function ScreenTitle({ lead, dim, hint }: { lead: string; dim: string; hint?: React.ReactNode }) {
  return (
    <div className="screen-head">
      <h1 className="kit-title">
        {lead} <span className="kit-dim">{dim}</span>
      </h1>
      {hint && <p className="muted small screen-hint">{hint}</p>}
    </div>
  );
}
