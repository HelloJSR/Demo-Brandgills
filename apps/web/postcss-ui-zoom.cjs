// PostCSS plugin that makes the stylesheets work with the page-wide compact
// zoom set by src/lib/ui-zoom.ts (UI_ZOOM_SCRIPT). Runs on every CSS file at
// build time, so stylesheets keep being written the normal way.
//
// 1. vh / vw / dvh … are divided by var(--uiz, 1). Inside a zoomed page
//    100vh would otherwise be only 67% of the screen. --uiz is unset (1)
//    everywhere the page isn't zoomed, so nothing changes there.
//
// 2. Width breakpoints. @media (max-width: 1280px) looks at the real window,
//    but a zoomed page has more room than that. Each width @media rule becomes
//    an @container rule on <html> (globals.css: container bgroot), which sees
//    the zoomed width, plus an untouched @media copy for old browsers with no
//    container queries. Without zoom the two behave the same.

const UNIT = /(^|[^\w.#-])(-?(?:\d+\.?\d*|\.\d+))(dvh|svh|lvh|vh|dvw|svw|lvw|vw|dvmin|dvmax|vmin|vmax)\b/g;
const WIDTH = /^\(\s*(?:(?:min|max)-)?width\s*:|^\([^)]*\bwidth\s*[<>=]|^\([^)]*[<>=]\s*width\b/i;

function convertMedia(at, AtRule) {
  const params = at.params.trim();
  if (!params || params.includes(",")) return; // query lists: leave as they are
  const width = [];
  const other = [];
  for (const raw of params.split(/\s+and\s+/i)) {
    const part = raw.trim();
    if (/^(only\s+)?(screen|all)$/i.test(part)) continue;
    if (/^(only\s+)?print$/i.test(part) || /^not\b/i.test(part)) return;
    if (WIDTH.test(part)) width.push(part);
    else other.push(part);
  }
  if (!width.length) return;

  const container = new AtRule({ name: "container", params: `bgroot ${width.join(" and ")}` });
  container.append(at.nodes.map((n) => n.clone()));
  let modern = container;
  if (other.length) {
    modern = new AtRule({ name: "media", params: other.join(" and ") });
    modern.append(container);
  }
  const fallback = new AtRule({ name: "supports", params: "not (container-type: inline-size)" });
  fallback.append(at.clone());
  at.replaceWith(fallback, modern);
}

const plugin = () => ({
  postcssPlugin: "bg-ui-zoom",
  Once(root, { AtRule }) {
    root.walkDecls((decl) => {
      if (!decl.value || decl.value.includes("--uiz") || !/v(h|w|min|max)\b/.test(decl.value) || /url\(/i.test(decl.value)) return;
      decl.value = decl.value.replace(UNIT, (_m, pre, num, unit) => `${pre}calc(${num}${unit} / var(--uiz, 1))`);
    });
    const medias = [];
    root.walkAtRules("media", (at) => {
      for (let p = at.parent; p; p = p.parent) if (p.type === "atrule" && (p.name === "media" || p.name === "supports" || p.name === "container")) return;
      medias.push(at);
    });
    for (const at of medias) convertMedia(at, AtRule);
  },
});
plugin.postcss = true;
module.exports = plugin;
