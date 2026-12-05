// Seconds as a big number of the kit (.kit-stat-value): "4h 12min", whole hours and minutes cut
// down (never rounded), the hours left out under one.
// The Play screen's "played today" and the Hours screen's numbers both show it, so they agree.
import { splitHours } from "../lib/hours";

export function HoursValue({ secs }: { secs: number }) {
  const { hours, minutes } = splitHours(secs);
  return (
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
  );
}
