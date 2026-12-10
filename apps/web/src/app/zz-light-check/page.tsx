import { Icon } from "@/components/icons/Icon";
import { ThemeToggle } from "@/components/shell/ThemeToggle";

// Local-only check (never pushed): gold text on the light theme.
export default function Page() {
  return (
    <div id="app" className="shell-creator portal-brand" style={{ padding: 30, background: "var(--color-background)", minHeight: "100vh" }}>
      <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
        <ThemeToggle />
        <button type="button" className="filter-chip filter-chip-verified"><Icon name="checkCircle" size={12} /> Verified</button>
        <button type="button" className="filter-chip filter-chip-available filter-chip-dot">Available</button>
        <button type="button" className="filter-chip filter-chip-top-rated"><Icon name="star" size={12} /> Top Rated</button>
      </div>
      <div className="card" style={{ padding: 16, maxWidth: 300 }}>
        <b>Harshit Sharma</b>
        <div className="cdc-handle">@harshit223</div>
        <div className="cdc-handle">@••••••••</div>
      </div>
      <div className="cd-stats" style={{ marginTop: 16 }}>
        <div className="cd-stat gold"><span>In exchange</span><b>Coffee sampler pack</b><small>per creator</small></div>
      </div>
      <div className="page-header"><h1>Find Creators</h1></div>
    </div>
  );
}
