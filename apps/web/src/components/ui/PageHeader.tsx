import type { ReactNode } from "react";

export function PageHeader({
  actions,
}: {
  /** No longer rendered — the topbar already shows the current page's name,
      so repeating it (and its description) right below it was duplicate.
      Kept as required props so call sites don't need to change; pass them
      for now in case they're needed again later. */
  title: string;
  sub?: string;
  actions?: ReactNode;
}) {
  // Nothing to show (most pages, now that the topbar carries the page
  // name) — skip the wrapper entirely instead of leaving its margin behind
  // as dead space above the page's real content.
  if (!actions) return null;
  return (
    <div className="page-header">
      <div className="header-actions">{actions}</div>
    </div>
  );
}
