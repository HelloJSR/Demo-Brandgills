// Run: node scripts/gen-light-no-gold.js (from apps/web). Builds src/app/light-no-gold.css: in the light theme, every selected /
// active / focused state that paints gold becomes charcoal like the rest of the site.
const fs = require("fs"), path = require("path");
const dir = path.join(__dirname, "..", "src", "app");
const SKIP_FILES = new Set(["wifi-portal.css", "light-no-gold.css"]);
const files = fs.readdirSync(dir).filter((f) => f.endsWith(".css") && !SKIP_FILES.has(f));
const STATE = /(\.active|\.on\b|\.selected|\.is-active|\.is-on|\.is-current|\.current\b|\[aria-selected="true"\]|\[aria-pressed="true"\]|\[aria-checked="true"\]|:checked|:focus|:focus-visible|:focus-within|\.picked|\.chosen|\.open\b)/;
const VARGOLD = /var\(--color-gold(?:-light|-soft)?[^)]*\)|var\(--adm-ai-(?:grad|1|2)\)/i;
const HARD = /#d9a856|#f8cc5c|#f5bb27|#ffd978|#d9a21b|#efcd8c|#f3d595|217,\s*168,\s*86|248,\s*204,\s*92|245,\s*187,\s*39/i;
const PROPS = /^(background(-color|-image)?|color|border(-[a-z]+)*|outline(-color)?|box-shadow|fill|stroke|accent-color|text-decoration-color)$/;
const SKIP_SEL = /\.ly-stamp|\.ly-pass|\.wp-|\.lp-tl|\.ly-dots/;

const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "));
const rules = [];
for (const f of files) {
  const src = strip(fs.readFileSync(path.join(dir, f), "utf8"));
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(src))) rules.push({ f, sel: m[1].trim().replace(/\s+/g, " "), decl: m[2] });
}

// States that the light theme already turns charcoal (gold-highlight.css, admin-skin.css …): left alone.
const charcoalText = rules
  .filter((r) => /data-theme="light"/.test(r.sel) && /background[^;]*(--brand-btn-bg|--sk-ink|#060607|#18181b|#2a2a2d)/i.test(r.decl))
  .map((r) => r.sel)
  .join(" ");
const lastCompound = (part) => {
  const bits = part.split(/\s+|>|\+|~/).filter(Boolean);
  for (let i = bits.length - 1; i >= 0; i--)
    if (STATE.test(bits[i])) {
      const c = bits[i].replace(/::?(before|after)$/, "");
      // "button.active" alone says nothing: keep its parent ("profile-tab-bar button.active").
      return /^[a-z]/.test(c) && i > 0 ? `${bits[i - 1]} ${c}` : c;
    }
  return bits[bits.length - 1];
};
const alreadyCharcoal = (part) => {
  const c = lastCompound(part);
  return c && charcoalText.includes(c);
};

const lightPart = (part) => {
  if (/^html:root/.test(part)) return part.includes('data-theme="light"') ? part : part.replace(/^html:root/, 'html:root[data-theme="light"]');
  if (/^:root/.test(part)) return "html" + (part.includes('data-theme="light"') ? part : part.replace(/^:root/, ':root[data-theme="light"]'));
  if (/^html\b/.test(part)) return part.replace(/^html/, 'html:root[data-theme="light"]');
  return `html:root[data-theme="light"] ${part}`;
};
const splitSel = (sel) => {
  const out = []; let depth = 0, cur = "";
  for (const ch of sel) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) { out.push(cur.trim()); cur = ""; } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
};
const alpha = (v) => { const m = v.match(/rgba\([^)]*,\s*([\d.]+)\s*\)/); return m ? Number(m[1]) : 1; };
const mixPct = (v) => { if (!/color-mix/.test(v)) return 100; const m = v.match(/(\d+)%/); return m ? Number(m[1]) : 100; };
const isSoft = (v) => /gold-soft/.test(v) || alpha(v) < 0.35 || mixPct(v) < 40 || /transparent\s*\d*%?\)/.test(v) && mixPct(v) < 40;

const blocks = [];
const seen = new Set();
for (const r of rules) {
  if (!STATE.test(r.sel) || SKIP_SEL.test(r.sel)) continue;
  if (/data-theme="dark"|:not\(\[data-theme="light"\]\)/.test(r.sel)) continue;
  const decls = r.decl.split(";").map((d) => d.trim()).filter(Boolean).map((d) => { const i = d.indexOf(":"); return [d.slice(0, i).trim().toLowerCase(), d.slice(i + 1).trim()]; });
  const gold = decls.filter(([p, v]) => PROPS.test(p) && (VARGOLD.test(v) || HARD.test(v)));
  if (!gold.length) continue;
  const parts = splitSel(r.sel).filter((p) => STATE.test(p) && !alreadyCharcoal(p));
  if (!parts.length) continue;
  // Light-theme rules that put a gold icon on a charcoal item are on purpose (as in the menu).
  if (/data-theme="light"/.test(r.sel) && gold.every(([p]) => p === "color")) continue;
  const sel = parts.map(lightPart).join(",\n");
  const out = [];
  const usesVar = gold.some(([, v]) => VARGOLD.test(v));
  if (usesVar) out.push("--color-gold: #18181b", "--color-gold-light: #18181b", "--color-gold-soft: rgba(24, 24, 27, 0.07)", "--adm-ai-1: #18181b", "--adm-ai-2: #18181b", "--adm-ai-grad: var(--brand-btn-bg)");
  let solid = false;
  for (const [p, v] of gold) {
    const isBg = /^background/.test(p);
    if (isBg) {
      if (isSoft(v)) { if (HARD.test(v)) out.push("background: rgba(24, 24, 27, 0.06) !important"); }
      else { solid = true; if (HARD.test(v) || /gradient/.test(v)) out.push("background: var(--brand-btn-bg) !important"); }
    } else if (HARD.test(v)) {
      if (p === "color") out.push("color: var(--color-text) !important");
      else out.push(`${p}: ${v.replace(/!important/, "").replace(/rgba\(\s*217,\s*168,\s*86,\s*([\d.]+)\s*\)/gi, "rgba(24, 24, 27, $1)").replace(/rgba\(\s*248,\s*204,\s*92,\s*([\d.]+)\s*\)/gi, "rgba(24, 24, 27, $1)").replace(/#d9a856|#f8cc5c|#f5bb27|#ffd978|#d9a21b|#efcd8c|#f3d595/gi, "#18181b").trim()} !important`);
    }
  }
  // Text on a charcoal fill reads white (pseudo-elements and switch tracks carry no text).
  if (solid && !/::?(before|after)|track|switch|sw\b|-sw|\.dot|stamp|dots/.test(r.sel)) out.push("color: #ffffff !important");
  if (!out.length) continue;
  const key = sel + out.join(";");
  if (seen.has(key)) continue;
  seen.add(key);
  blocks.push(`/* ${r.f} */\n${sel} {\n  ${out.join(";\n  ")};\n}`);
}

const head = `/* Light theme: no gold on selected, active or focused states. Every chip, tab,
   toggle, picked card, open dropdown and focused field that painted gold (or yellow)
   now uses the charcoal of the selected menu item and the buttons, with white text on
   a charcoal fill. States the light theme already makes charcoal are left alone.
   Generated from the stylesheets in this folder; loaded last (app/layout.tsx). */\n\n`;
fs.writeFileSync(path.join(dir, "light-no-gold.css"), head + blocks.join("\n\n") + "\n");
console.log("rules:", blocks.length);
