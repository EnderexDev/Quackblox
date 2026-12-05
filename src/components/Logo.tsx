// The app icon, the two Roblox tiles: gold in Quackblox, green in Quackblox Dev. Which one this
// window belongs to comes from the Rust side (variant.ts).
import gold from "../../src-tauri/icons/128x128.png";
import green from "../../src-tauri/icons-dev/128x128.png";
import { IS_DEV } from "../variant";

export { IS_DEV };
export const APP_NAME = IS_DEV ? "Quackblox Dev" : "Quackblox";

export function Logo({ size }: { size: number }) {
  return <img className="logo" src={IS_DEV ? green : gold} width={size} height={size} alt="" draggable={false} />;
}
