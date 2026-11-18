import { uiZoom } from "@/lib/ui-zoom";

export type MenuPosition = { top?: number; bottom?: number; left: number; maxHeight: number };

/**
 * Where to open a fixed dropdown menu under (or above) a button so the whole
 * list fits on screen: below when there's room, above when there's more room
 * there, and never taller than the space — the menu scrolls inside instead.
 * In CSS px (the page may be zoomed out, see lib/ui-zoom.ts).
 */
export function menuPosition(btn: HTMLElement, opts: { width?: number; want?: number } = {}): MenuPosition {
  const z = uiZoom();
  const r = btn.getBoundingClientRect();
  const vh = window.innerHeight / z;
  const vw = window.innerWidth / z;
  const want = opts.want ?? 440;
  const below = vh - r.bottom / z - 14;
  const above = r.top / z - 14;
  const left = Math.max(8, Math.min(r.left / z, vw - (opts.width ?? 220) - 8));
  if (below < Math.min(300, want) && above > below) return { bottom: vh - r.top / z + 6, left, maxHeight: Math.min(want, above) };
  return { top: r.bottom / z + 6, left, maxHeight: Math.min(want, Math.max(160, below)) };
}
