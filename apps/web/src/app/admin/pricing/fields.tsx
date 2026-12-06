import { FormSection } from "@/components/admin/AdminFormPage";
import { toAdmin, ADMIN_CURRENCY_CODE } from "@/lib/format";
import { PackagePriceFields, type PackageDiscountType } from "./PackagePriceFields";

export interface PackageRow {
  id: string;
  label: string;
  credits: number;
  price_inr: number;
  tag: string | null;
  /** Missing before migration 0072 (then everyone). */
  audience?: string | null;
  active: boolean;
  sort_order: number;
  /** On offer: the regular price members see struck through (migration 0110). */
  list_price_inr?: number | null;
  discount_type?: "price" | "pct" | null;
}

/** A package's actual price and discount as the admin typed them (admin currency). */
export function packageOffer(pkg: Pick<PackageRow, "price_inr" | "list_price_inr" | "discount_type">): { actual: number; type: PackageDiscountType; value: string } {
  const price = Number(pkg.price_inr);
  const list = Number(pkg.list_price_inr);
  if (!(list > price)) return { actual: toAdmin(price), type: "none", value: "" };
  if (pkg.discount_type === "pct") return { actual: toAdmin(list), type: "pct", value: String(Math.round((1 - price / list) * 10000) / 100) };
  return { actual: toAdmin(list), type: "price", value: String(toAdmin(price)) };
}

export const TAG_OPTIONS = [
  { value: "", label: "No tag" },
  { value: "popular", label: "Most Popular" },
  { value: "best_value", label: "Best Value" },
  { value: "max_savings", label: "Max Savings" },
];

export const PACKAGE_AUDIENCES = [
  { value: "creator", label: "Creator" },
  { value: "brand", label: "Brand" },
  { value: "agency", label: "Agency" },
  { value: "all", label: "Everyone" },
];

export const audienceLabel = (a: string | null | undefined) => PACKAGE_AUDIENCES.find((x) => x.value === (a || "all"))?.label ?? "Everyone";

export function PackageFields({ pkg }: { pkg?: PackageRow }) {
  return (
    <>
      <FormSection title="Package" hint="What users see on Wallet → Buy Credits.">
        <div className="adm-fields-2">
          <div className="field">
            <label htmlFor="label">Name</label>
            <input id="label" name="label" defaultValue={pkg?.label} placeholder="e.g. Growth Pack" required />
          </div>
          <div className="field">
            <label htmlFor="audience">Available to</label>
            <select id="audience" name="audience" defaultValue={pkg?.audience || "all"}>
              {PACKAGE_AUDIENCES.map((a) => (
                <option key={a.value} value={a.value}>
                  {a.label}
                </option>
              ))}
            </select>
            <div className="hint">The package shows only on that portal&apos;s Wallet → Buy Credits.</div>
          </div>
        </div>
        <div className="adm-fields-2">
          <div className="field">
            <label htmlFor="credits">Credits</label>
            <input id="credits" name="credits" type="number" min="1" step="1" defaultValue={pkg?.credits} required />
          </div>
          <PackagePriceFields
            actual={pkg ? packageOffer(pkg).actual : null}
            type={pkg ? packageOffer(pkg).type : "none"}
            value={pkg ? packageOffer(pkg).value : ""}
            currency={ADMIN_CURRENCY_CODE}
          />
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
