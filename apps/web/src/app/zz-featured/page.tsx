import { PersonCell } from "@/components/ui/cells";
import { FeaturedBadge } from "@/components/ui/FeaturedBadge";
import { SectionCard } from "@/components/admin/AdminUi";
import { Icon } from "@/components/icons/Icon";

// Local preview (not pushed): Admin → Featured list and the Featured badge. Sample data only.
const ROWS = [
  { name: "Harshit Sharma", sub: "Content Creator", rank: 1 },
  { name: "Saifali Khan", sub: "Content Creator", rank: 2 },
  { name: "bf", sub: "Content Creator", rank: null },
];

export default function Page() {
  return (
    <div id="app" className="shell-console shell-admin">
      <div style={{ flex: 1, minWidth: 0, padding: 24, background: "var(--color-background)", minHeight: "100vh" }}>
        <div className="aud-tabs" role="tablist" style={{ marginBottom: 16 }}>
          <a className="aud-tab active">
            <Icon name="creators" size={14} /> Creators <span className="feat-count">3</span>
          </a>
          <a className="aud-tab">
            <Icon name="brands" size={14} /> Brands / Agencies <span className="feat-count">0</span>
          </a>
        </div>
        <SectionCard title="Featured creators · 3">
          <div className="feat-list">
            {ROWS.map((r, i) => (
              <div className="feat-row" key={r.name}>
                <span className="feat-n">{i + 1}</span>
                <PersonCell href="#" name={r.name} sub={r.sub} />
                <form className="admin-inline-form feat-pos-form">
                  <input name="position" type="number" defaultValue={r.rank ?? ""} placeholder="—" className="admin-input-sm feat-pos" />
                  <button type="button" className="btn btn-secondary btn-sm">Save</button>
                </form>
                <button type="button" className="btn btn-ghost btn-sm">Unfeature</button>
              </div>
            ))}
          </div>
        </SectionCard>
        <SectionCard title="All Users row">
          <PersonCell href="#" name="Harshit Sharma" sub="hello@example.com" badge={<FeaturedBadge rank={1} />} />
        </SectionCard>
      </div>
    </div>
  );
}
