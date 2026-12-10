import { CreateCampaignForm } from "@/components/campaigns/CreateCampaignForm";

// Local preview of Brand → Create Campaign (no submitting: it writes to the real database). Never pushed.
export default function ZzCreateCampaignPage() {
  return (
    <div style={{ padding: 24, maxWidth: 1300, margin: "0 auto" }}>
      <CreateCampaignForm
        niches={["Fashion & Apparel", "Food & Beverage"]}
        currencySymbol="AED "
        creators={[]}
        availableCredits={2000}
        unlockCost={5}
        brandCountry="AE"
        brandName="Demo Brand"
        brandWebsite={null}
      />
    </div>
  );
}
