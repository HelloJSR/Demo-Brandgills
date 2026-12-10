import { FormSection } from "@/components/admin/AdminFormPage";
import { PackagePriceFields } from "../admin/pricing/PackagePriceFields";
import { BuyCreditsForm } from "@/components/wallet/BuyCreditsForm";

// Local preview (not pushed): the credit package form's actual price + Discount,
// and the packs as members see them on Wallet → Buy Credits. Sample data only.
const AED = 22.7; // sample INR per AED

export default function Page() {
  return (
    <div id="app" className="shell-console shell-admin">
      <div style={{ flex: 1, minWidth: 0, padding: 24, background: "var(--color-background)", minHeight: "100vh", display: "grid", gap: 32, alignContent: "start" }}>
        <form className="adm-form" style={{ maxWidth: 980 }}>
          <FormSection title="Package" hint="What users see on Wallet → Buy Credits.">
            <div className="adm-fields-2">
              <div className="field">
                <label htmlFor="credits">Credits</label>
                <input id="credits" name="credits" type="number" defaultValue={120} />
              </div>
              <PackagePriceFields actual={999} type="pct" value="20" currency="AED" />
            </div>
          </FormSection>
        </form>
        <BuyCreditsForm
          country="AE"
          unlockCost={10}
          rateSheet={[]}
          packages={[
            { id: "starter", label: "Starter Pack", credits: 50, priceInr: 499 * AED },
            { id: "growth", label: "Growth Pack", credits: 120, priceInr: 799.2 * AED, listInr: 999 * AED, tag: "popular" },
            { id: "pro", label: "Pro Pack", credits: 300, priceInr: 1999 * AED, listInr: 2199 * AED, tag: "best_value" },
          ]}
        />
      </div>
    </div>
  );
}
