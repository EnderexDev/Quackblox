import { Toggle } from "../../components/Toggle";

/** One switch of the Settings screen: its label and explanation on the left, the switch on the
 *  right. The row is the switch's <label>: a click anywhere on it flips it, and its text is the
 *  switch's name. */
export function SwitchRow(p: { label: string; hint?: string; on: boolean; disabled?: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="set-row">
      <span className="set-text">
        <span className="set-label">{p.label}</span>
        {p.hint && <span className="set-hint">{p.hint}</span>}
      </span>
      <Toggle on={p.on} disabled={p.disabled} onChange={p.onChange} />
    </label>
  );
}
