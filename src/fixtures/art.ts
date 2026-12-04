// Pictures for the fixtures, drawn here as SVG data URIs: no avatar or game icon is ever asked
// of Roblox, and no picture of a real account is used.

const uri = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

/** A round face: two colours, the initials, a highlight. */
export function avatar(name: string, from: string, to: string) {
  const initials = name
    .split(/\s+/)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  return uri(
    `<svg xmlns="http://www.w3.org/2000/svg" width="150" height="150" viewBox="0 0 150 150">` +
      `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs>` +
      `<rect width="150" height="150" fill="url(#g)"/>` +
      `<circle cx="75" cy="62" r="30" fill="rgba(255,255,255,.28)"/>` +
      `<rect x="35" y="98" width="80" height="60" rx="30" fill="rgba(255,255,255,.22)"/>` +
      `<text x="75" y="72" font-family="Segoe UI, sans-serif" font-size="30" font-weight="700" fill="#fff" text-anchor="middle">${initials}</text>` +
      `</svg>`,
  );
}

/** A square game icon: a gradient, a shape and two letters. */
export function gameIcon(letters: string, from: string, to: string, shape: "circle" | "diamond" | "wave" = "circle") {
  const deco =
    shape === "diamond"
      ? `<path d="M256 120 L392 256 L256 392 L120 256 Z" fill="rgba(255,255,255,.18)"/>`
      : shape === "wave"
        ? `<path d="M0 360 Q128 300 256 360 T512 360 V512 H0 Z" fill="rgba(255,255,255,.2)"/>`
        : `<circle cx="256" cy="230" r="140" fill="rgba(255,255,255,.18)"/>`;
  return uri(
    `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">` +
      `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs>` +
      `<rect width="512" height="512" fill="url(#g)"/>${deco}` +
      `<text x="256" y="300" font-family="Segoe UI, sans-serif" font-size="150" font-weight="800" fill="#fff" text-anchor="middle">${letters}</text>` +
      `</svg>`,
  );
}

/** Looks like a QR code, encodes nothing: the phone block only draws what it is given. */
export function fakeQr(seed: number) {
  const n = 25;
  let cells = "";
  let x = seed;
  for (let r = 0; r < n; r++)
    for (let c = 0; c < n; c++) {
      const corner = (r < 7 && c < 7) || (r < 7 && c >= n - 7) || (r >= n - 7 && c < 7);
      x = (x * 1103515245 + 12345) & 0x7fffffff;
      const on = corner ? r % 6 === 0 || c % 6 === 0 || (r % 6 >= 2 && r % 6 <= 4 && c % 6 >= 2 && c % 6 <= 4) : (x >> 16) % 2 === 0;
      if (on) cells += `<rect x="${c}" y="${r}" width="1" height="1"/>`;
    }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-2 -2 ${n + 4} ${n + 4}" shape-rendering="crispEdges"><rect x="-2" y="-2" width="${n + 4}" height="${n + 4}" fill="#fff"/><g fill="#000">${cells}</g></svg>`;
}

/** A frame of a client window for the camera wall, as the JPEG bytes capture_frame gives. */
export async function frame(label: string, hue: number, width: number): Promise<ArrayBuffer> {
  const w = Math.max(160, width);
  const h = Math.round((w * 9) / 16);
  const canvas = new OffscreenCanvas(w, h);
  const g = canvas.getContext("2d")!;
  const sky = g.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, `hsl(${hue} 70% 62%)`);
  sky.addColorStop(1, `hsl(${(hue + 40) % 360} 60% 30%)`);
  g.fillStyle = sky;
  g.fillRect(0, 0, w, h);
  g.fillStyle = "rgba(0,0,0,.25)";
  g.fillRect(0, h * 0.72, w, h * 0.28);
  g.fillStyle = "#fff";
  g.font = `600 ${Math.round(h / 9)}px Segoe UI, sans-serif`;
  g.fillText(label, w * 0.05, h * 0.18);
  const blob = await canvas.convertToBlob({ type: "image/jpeg", quality: 0.8 });
  return blob.arrayBuffer();
}
