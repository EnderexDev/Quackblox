// The app icon, the two linked blue squares with the gold ribbon; Quackblox Dev's adds the green
// </> badge. Which one this window belongs to comes from the Rust side (variant.ts).
import official from "../../src-tauri/icons/128x128.png";
import dev from "../../src-tauri/icons-dev/128x128.png";
import { IS_DEV } from "../variant";

export { IS_DEV };
export const APP_NAME = IS_DEV ? "Quackblox Dev" : "Quackblox";

export function Logo({ size }: { size: number }) {
  return <img className="logo" src={IS_DEV ? dev : official} width={size} height={size} alt="" draggable={false} />;
}
