import { FormSection } from "@/components/admin/AdminFormPage";
import { toAdmin, ADMIN_CURRENCY_CODE } from "@/lib/format";

export interface PackageRow {
  id: string;
  label: string;
  credits: number;
  price_inr: number;
  tag: string | null;
  active: boolean;
  sort_order: number;
}

export const TAG_OPTIONS = [
  { value: "", label: "No tag" },
  { value: "popular", label: "Most Popular" },
  { value: "best_value", label: "Best Value" },
  { value: "max_savings", label: "Max Savings" },
];

export function PackageFields({ pkg }: { pkg?: PackageRow }) {
  return (
    <>
      <FormSection title="Package" hint="What users see on Wallet → Buy Credits.">
        <div className="field">
          <label htmlFor="label">Name</label>
          <input id="label" name="label" defaultValue={pkg?.label} placeholder="e.g. Growth Pack" required />
        </div>
        <div className="adm-fields-2">
          <div className="field">
            <label htmlFor="credits">Credits</label>
            <input id="credits" name="credits" type="number" min="1" step="1" defaultValue={pkg?.credits} required />
          </div>
          <div className="field">
            <label htmlFor="price">Price ({ADMIN_CURRENCY_CODE})</label>
            <input id="price" name="price" type="number" min="0" step="0.01" defaultValue={pkg ? toAdmin(pkg.price_inr) : undefined} required />
          </div>
        </div>
      </FormSection>
      <FormSection title="Display" hint="Highlight a package and control its position in the list.">
        <div className="adm-fields-2">
          <div className="field">
            <label htmlFor="tag">Tag</label>
            <select id="tag" name="tag" defaultValue={pkg?.tag ?? ""}>
              {TAG_OPTIONS.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="sort_order">Display order</label>
            <input id="sort_order" name="sort_order" type="number" step="1" defaultValue={pkg?.sort_order ?? 0} />
          </div>
        </div>
        <label className="adm-toggle-row">
          <input type="checkbox" name="active" defaultChecked={pkg ? pkg.active : true} />
          <div>
            <b>Active</b>
            <span>Hidden packages can&apos;t be bought.</span>
          </div>
        </label>
      </FormSection>
    </>
  );
}
