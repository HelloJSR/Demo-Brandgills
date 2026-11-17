// Rebuilds src/app/ui-guard.css from a scan of every stylesheet in src/app.
// Run after adding or changing CSS:  npm run ui:guard   (from apps/web)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const dir = process.argv[2] || path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "src", "app");
const files = fs.readdirSync(dir).filter((f) => f.endsWith(".css") && !f.startsWith("zz-") && f !== "ui-guard.css");
const ROW_OK = /(foot|actions?|acts|cta|btns|buttons-head|button-card-head|toolbar|toolbar-actions|toolbar-right|savebar|facts|tray-actions|row-actions|row-actions-btns|actions-note|kpi-foot|confirm-acts|upload-actions|head-actions|header-actions|form-actions|form-actions-end|popup-actions|preview-cta-row|grid-actions|card-actions|quick-actions|share-actions|custom-actions|plan-actions)$/;
const ROW_SKIP = /(toolbar-title|toolbar-search|topbar|sidebar|tabbar|phone-bar|score-bar|bar-chart|ly-fs|reply-bar-cancel)/;
const rows = new Set(), grids = new Set();
// Split a selector list on top-level commas only (not inside :is(), :not(), [attr]).
function splitTop(list) {
  const out = [];
  let depth = 0, cur = "";
  for (const ch of list) {
    if (ch === "(" || ch === "[") depth++;
    if (ch === ")" || ch === "]") depth--;
    if (ch === "," && depth === 0) {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  out.push(cur);
  // Drop anything with unbalanced brackets, just in case.
  return out.filter((x) => (x.match(/[([]/g) || []).length === (x.match(/[)]]/g) || []).length);
}
const lastToken = (sel) => (sel.match(/[.#]([A-Za-z0-9_-]+)(?![^\s>+~]*[.#\[])\s*$/) || [])[1] || "";
for (const f of files) {
  const css = fs.readFileSync(path.join(dir, f), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const re = /([^{}@]+)\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(css))) {
    const body = m[2];
    for (let sel of splitTop(m[1])) {
      sel = sel.trim().replace(/\s+/g, " ");
      if (!sel || /^(from|to|\d+%)$/.test(sel) || /:(hover|focus|active|before|after|disabled|checked|placeholder|focus-visible|focus-within)/.test(sel) || /::/.test(sel)) continue;
      // Rows of buttons / actions that can't wrap: let them wrap instead of spilling out.
      if (/display:\s*(inline-)?flex/.test(body) && !/flex-direction:\s*column/.test(body) && !/flex-wrap/.test(body) && !/overflow(-x)?:\s*(auto|scroll)/.test(body)) {
        const t = lastToken(sel);
        if (t && ROW_OK.test(t) && !ROW_SKIP.test(sel) && !/\s(button|span|a|i|em|b|li|dt)$/.test(sel)) rows.add(sel);
      }
      // Grids: let their items shrink below their content (stops long text widening the columns).
      if (/display:\s*grid/.test(body) || /grid-template-columns/.test(body)) {
        if (!/\s(button|span|a|i|em|b|li)$/.test(sel)) grids.add(sel);
      }
    }
  }
}
const list = (s) => [...s].sort().join(",\n  ");
const out = `/* UI guard — loaded last on every panel. Keeps the layout inside the screen
   at any window size, browser zoom, phone, tablet, Windows and iOS.
   Generated from a scan of every stylesheet; :where() keeps it at the lowest
   priority, so any rule a page sets on purpose still wins. */

/* 1. Rows of buttons and actions wrap onto a new line instead of spilling out. */
:where(
  ${list(rows)}
) {
  flex-wrap: wrap;
}

/* 2. Grid items may shrink below their content, so a long word or link can't push columns off screen. */
:where(
  ${list(grids)}
) > * {
  min-width: 0;
}

/* 3. Long words, links and codes break instead of overflowing. */
:where(h1, h2, h3, h4, h5, h6, p, dd, li, small, figcaption, blockquote, .hint) {
  overflow-wrap: anywhere;
}
:where(td, th) {
  overflow-wrap: break-word;
}
/* Values in label / value rows ("Company … BrandGills Ventures") break too. Not inside tables, so columns keep whole words. */
:where(b, strong, a, code):not(td *, th *) {
  overflow-wrap: anywhere;
}

/* 4. Media never wider than its box. */
:where(img, video, iframe, embed, object, canvas) {
  max-width: 100%;
}

/* 5. Wide tables scroll sideways inside their card instead of being cut off. */
.table-wrap {
  overflow-x: auto;
  -webkit-overflow-scrolling: touch;
}

/* 6. Cards, panels and form boxes can shrink inside flex and grid layouts. */
:where(.card, .table-wrap, .metric-card, .adm-summary, .adm-form-card, .form-section, .modal-body, .field) {
  min-width: 0;
}

/* 7. Pop-ups and drawers never wider than the screen. */
:where(.modal, .drawer, .overlay > *) {
  max-width: calc(100vw - 16px);
}

/* 8. Phones and iOS. */
html {
  -webkit-text-size-adjust: 100%;
  text-size-adjust: 100%;
}
/* iPhone / iPad zoom into a field whose text is smaller than 16px and the page looks broken after. */
@supports (-webkit-touch-callout: none) {
  input:not([type="checkbox"]):not([type="radio"]):not([type="range"]),
  select,
  textarea {
    font-size: max(16px, 1em);
  }
}
`;
fs.writeFileSync(path.join(dir, "ui-guard.css"), out);
console.log(`rows: ${rows.size}, grids: ${grids.size}, bytes: ${out.length}`);
