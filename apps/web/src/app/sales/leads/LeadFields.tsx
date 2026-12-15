import type { SalesLead } from "@/lib/sales-leads";
import { FormSection } from "@/components/admin/AdminFormPage";
import { LeadLocation } from "./LeadLocation";
import { FieldSuggest } from "@/components/ui/FieldSuggest";

// The client's details, shared by "Add a lead" and the lead's own page.
export function LeadFields({ lead, defaultCountry = "" }: { lead?: SalesLead; /** The member's own country, pre-selected on a new lead. */ defaultCountry?: string }) {
  return (
    <>
      <FormSection title="Business">
        <div className="input-row">
          <div className="field">
            <label htmlFor="business_name">Business name</label>
            <input id="business_name" name="business_name" required maxLength={160} defaultValue={lead?.business_name ?? ""} placeholder="e.g. Al Noor Restaurant" />
          </div>
          <div className="field">
            <label htmlFor="website">Website</label>
            <input id="website" name="website" maxLength={300} defaultValue={lead?.website ?? ""} placeholder="www.example.com" />
          </div>
        </div>
        <LeadLocation country={lead ? (lead.country ?? "") : defaultCountry} state={lead?.state ?? ""} city={lead?.city ?? ""} />
        <div className="field">
          <label htmlFor="address">Address</label>
          <textarea id="address" name="address" rows={2} maxLength={400} defaultValue={lead?.address ?? ""} placeholder="Building, street, area" />
        </div>
        <div className="field">
          <label htmlFor="social_url">Social media link</label>
          <input id="social_url" name="social_url" maxLength={300} defaultValue={lead?.social_url ?? ""} placeholder="instagram.com/their-page" />
        </div>
      </FormSection>

      <FormSection title="Point of contact">
        <div className="input-row">
          <div className="field">
            <label htmlFor="contact_name">Contact person</label>
            <input id="contact_name" name="contact_name" required maxLength={120} defaultValue={lead?.contact_name ?? ""} />
          </div>
          <div className="field">
            <label htmlFor="phone">Contact number</label>
            <input id="phone" name="phone" type="tel" required maxLength={30} defaultValue={lead?.phone ?? ""} placeholder="+971 50 123 4567" />
          </div>
        </div>
        <div className="field">
          <label htmlFor="email">E-mail</label>
          <input id="email" name="email" type="email" maxLength={160} defaultValue={lead?.email ?? ""} />
        </div>
      </FormSection>

      <FormSection title="Requirements" hint="What the client is looking for: services, budget, timeline.">
        <div className="field">
          <textarea id="requirements" name="requirements" rows={4} maxLength={2000} defaultValue={lead?.requirements ?? ""} aria-label="Requirements" />
          <FieldSuggest kind="lead_requirements" />
        </div>
      </FormSection>
    </>
  );
}
