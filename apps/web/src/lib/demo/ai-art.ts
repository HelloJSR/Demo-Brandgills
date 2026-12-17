// Pictures for the AI Studio demo (/zz-ai-studio, dev only), drawn as SVG from the prompt.
// Used by the demo's AI actions and by the sample Library in the demo seed.

export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The topic as a short phrase ("weekend brunch at bandra"). */
export const topicOf = (prompt: string) =>
  prompt
    .split(/\n\s*(?:Style|Format|Size|Platform|Tone|Length)\s*:/i)[0]
    .replace(/\s+/g, " ")
    .replace(/[.?!]+$/, "")
    .trim()
    .slice(0, 90);

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
function wrap(text: string, max: number, lines: number): string[] {
  const out: string[] = [];
  let cur = "";
  for (const w of text.split(/\s+/)) {
    if ((cur + " " + w).trim().length > max) {
      out.push(cur.trim());
      cur = w;
    } else cur += ` ${w}`;
    if (out.length === lines) break;
  }
  if (out.length < lines && cur.trim()) out.push(cur.trim());
  return out.slice(0, lines);
}

/** An on-brand picture drawn as SVG: a "photo" style card for images, a promo layout for posters. */
export function drawImage(tool: string, prompt: string): string {
  const topic = topicOf(prompt);
  const palettes = [
    ["#2b1a10", "#7a4a2a", "#f4c15d"],
    ["#10231c", "#2f6b52", "#f0d9a7"],
    ["#1b1530", "#5b3f8c", "#f5b7a1"],
  ];
  const [a, b, accent] = palettes[topic.length % palettes.length];
  if (tool === "poster") {
    // Headline = the prompt up to its first comma; the rest becomes the line under it.
    const [head, ...rest] = topic.split(/[,.;:–—]/);
    const lines = wrap(head.trim().toUpperCase(), 13, 3);
    const sub = rest.join(",").trim();
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350" viewBox="0 0 1080 1350"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="1080" height="1350" fill="url(#g)"/><circle cx="860" cy="300" r="260" fill="${accent}" opacity=".18"/><circle cx="160" cy="1150" r="200" fill="${accent}" opacity=".12"/><text x="90" y="170" font-family="Georgia,serif" font-size="44" fill="${accent}" letter-spacing="6">BREW &amp; CO</text>${lines.map((l, i) => `<text x="90" y="${500 + i * 112}" font-family="Arial Black,Arial,sans-serif" font-weight="900" font-size="92" fill="#fff">${esc(l)}</text>`).join("")}${sub ? `<text x="90" y="${520 + lines.length * 112}" font-family="Georgia,serif" font-style="italic" font-size="48" fill="${accent}">${esc(cap(sub).slice(0, 34))}</text>` : ""}<text x="90" y="${(sub ? 600 : 540) + lines.length * 112}" font-family="Arial,sans-serif" font-size="36" fill="#fff" opacity=".8">Bandra · Powai · Kala Ghoda · Juhu</text><rect x="90" y="1130" width="420" height="104" rx="52" fill="${accent}"/><text x="300" y="1196" text-anchor="middle" font-family="Arial,sans-serif" font-weight="700" font-size="40" fill="${a}">VISIT US TODAY</text></svg>`;
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  }
  const lines = wrap(cap(topic), 26, 2);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024"><defs><radialGradient id="g" cx=".35" cy=".3" r=".9"><stop offset="0" stop-color="${b}"/><stop offset="1" stop-color="${a}"/></radialGradient></defs><rect width="1024" height="1024" fill="url(#g)"/><ellipse cx="512" cy="600" rx="300" ry="70" fill="#000" opacity=".25"/><path d="M262 420h420l-40 230c-8 46-48 80-95 80H397c-47 0-87-34-95-80z" fill="#f7efe3"/><path d="M682 460h40c40 0 70 32 66 72-4 38-38 66-76 66h-48" fill="none" stroke="#f7efe3" stroke-width="28"/><ellipse cx="472" cy="420" rx="210" ry="38" fill="#6b3e22"/><ellipse cx="472" cy="416" rx="150" ry="22" fill="#a8693d" opacity=".8"/><path d="M420 330c-20-40 30-60 10-100M500 330c-20-40 30-60 10-100" stroke="#fff" stroke-width="10" fill="none" opacity=".35" stroke-linecap="round"/><text x="512" y="840" text-anchor="middle" font-family="Georgia,serif" font-size="46" fill="#fff">${esc(lines[0] ?? "")}</text><text x="512" y="900" text-anchor="middle" font-family="Georgia,serif" font-size="46" fill="#fff">${esc(lines[1] ?? "")}</text><text x="512" y="970" text-anchor="middle" font-family="Arial,sans-serif" font-size="24" fill="${accent}" letter-spacing="4">BREW &amp; CO · DEMO IMAGE</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/**
 * The demo's "made from your picture": the user's own picture with a new look (warm for a
 * festive ask, bright for a clean background) and, for a poster, a headline band.
 */
export function drawFromPicture(tool: string, prompt: string, pic: string): string {
  const poster = tool === "poster";
  const [w, h] = poster ? [1080, 1350] : [1024, 1024];
  const topic = topicOf(prompt);
  const look = /diwali|festive|warm|christmas|eid/i.test(topic)
    ? `<rect width="${w}" height="${h}" fill="#f4a13a" opacity=".22"/>`
    : /white|background|clean|bright/i.test(topic)
      ? `<rect width="${w}" height="${h}" fill="#fff" opacity=".16"/>`
      : "";
  const lines = wrap(topic.split(/[,.;:–—]/)[0].trim().toUpperCase(), 16, 2);
  const band = poster
    ? `<rect y="${h - 380}" width="${w}" height="380" fill="#0c0a08" opacity=".82"/><text x="80" y="${h - 290}" font-family="Georgia,serif" font-size="40" fill="#f4c15d" letter-spacing="6">BREW &amp; CO</text>${lines
        .map((l, i) => `<text x="80" y="${h - 200 + i * 86}" font-family="Arial Black,Arial,sans-serif" font-weight="900" font-size="72" fill="#fff">${esc(l)}</text>`)
        .join("")}`
    : `<text x="${w / 2}" y="${h - 40}" text-anchor="middle" font-family="Arial,sans-serif" font-size="24" fill="#fff" opacity=".85" letter-spacing="4">BREW &amp; CO · DEMO · MADE FROM YOUR PICTURE</text>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="#1a1410"/><image href="${esc(pic)}" xlink:href="${esc(pic)}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="xMidYMid slice"/>${look}${band}</svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}
