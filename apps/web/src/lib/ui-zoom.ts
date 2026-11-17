// Compact layout on laptops with Windows display scaling.
//
// Most Windows laptops run at 125–200% display scaling, so at 100% browser zoom
// the site gets only ~1280 CSS px of width and everything looks oversized.
// UI_ZOOM_SCRIPT (run in <head> before first paint) zooms the whole page out so
// it gets ~1900px of room (e.g. 2560×1440 at 200% or 1920×1080 at 150% → 0.675).
// Macs, phones, tablets and low-resolution screens are never touched, and
// browser zoom (Ctrl + / −) still works as usual on top.
//
// The page-wide zoom has two side effects that are handled elsewhere:
//  • vh / vw units would shrink with it. postcss-ui-zoom.cjs divides every one
//    by var(--uiz) at build time.
//  • @media width breakpoints would still see the small window. The same plugin
//    turns them into @container queries on <html>, which see the zoomed width.
//
// To try it on any machine: localStorage "bg-uiz" = a number (e.g. "0.667"),
// or "off" to switch it off.
export const UI_ZOOM_SCRIPT = `
(function () {
  var d = document.documentElement;
  if (!window.CSS || !CSS.supports("zoom", "0.5") || !CSS.supports("container-type", "inline-size")) return;
  function factor() {
    var o = null;
    try { o = localStorage.getItem("bg-uiz"); } catch (e) {}
    if (o === "off") return 1;
    if (o && +o >= 0.4 && +o <= 1) return +o;
    if (/Mac|iPhone|iPad|iPod|Android/.test(navigator.userAgent) || window.innerWidth < 900 || !window.outerWidth || !window.outerHeight) return 1;
    // devicePixelRatio = Windows scaling × browser zoom. The window's outer size
    // is not affected by browser zoom, so outer / inner is the browser zoom and
    // the rest is the Windows scaling. Ctrl + / Ctrl − keep working as usual on
    // top. The toolbar only adds height and a side panel only adds width, so
    // the smaller of the two ratios is the closest to the real browser zoom.
    var zoom = Math.min(window.outerWidth / window.innerWidth, window.outerHeight / window.innerHeight);
    var s = (window.devicePixelRatio || 1) / zoom;
    // screen.width is the screen in scaled pixels (1280 for 2560 px at 200%,
    // 1280 for 1920 px at 150%, 1536 for 1920 px at 125%). Only sharp screens
    // (at least 1800 real pixels wide) are compacted, so text stays readable;
    // the page then gets ~1900 px of room (67.5% on a 1280-wide screen).
    var w = window.screen && window.screen.width;
    if (!w || s < 1.2 || w * s < 1800 || w >= 1880) return 1;
    return Math.max(0.5, w / 1896);
  }
  function apply() {
    var z = Math.round(factor() * 1000) / 1000;
    if (z === 1) { d.style.removeProperty("zoom"); d.style.removeProperty("--uiz"); }
    else { d.style.zoom = String(z); d.style.setProperty("--uiz", String(z)); }
  }
  apply();
  window.addEventListener("resize", apply);
})();
`;

/**
 * The page's current compact factor (1 when not zoomed). getBoundingClientRect(),
 * mouse positions and window.innerWidth/innerHeight are in screen pixels;
 * divide by this before using them as CSS px (top, left, width, max-height …).
 */
export function uiZoom(): number {
  if (typeof document === "undefined") return 1;
  const z = parseFloat(document.documentElement.style.zoom);
  return z > 0 && z <= 1 ? z : 1;
}
