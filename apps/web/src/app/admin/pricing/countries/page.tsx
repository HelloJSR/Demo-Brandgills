import "../../../country-pricing.css";
import { createClient } from "@/lib/supabase/server";
import { CountryPricing, type PriceAudience, type PriceItem } from "@/components/admin/CountryPricing";
import { getCountryPriceRows } from "@/lib/country-pricing";
import { isTrialPlanName } from "@/lib/trial";
import { audienceKinds, audienceLabel } from "@/lib/plan-audience";

// Admin → Credits & Commission → Country Pricing: a price per country for the
// membership plans and credit packs. The UAE price is the base for the rest.
const audienceOf = (a: string | null | undefined): PriceAudience => (a === "creator" || a === "brand" || a === "agency" ? a : "all");

export default async function AdminCountryPricingPage() {
  const supabase = await createClient();
  const [{ data: plans }, { data: packs }, { data: people }, rows] = await Promise.all([
    supabase.from("membership_plans").select("id, name, audience, price_inr, duration_days, credits_included").eq("active", true).order("sort_order"),
    // "*": the audience column only exists once migration 0072 has been run.
    supabase.from("credit_packages").select("*").eq("active", true).order("sort_order"),
    supabase.from("profiles").select("country").not("country", "is", null).limit(5000),
    getCountryPriceRows(),
  ]);

  const WHO: Record<string, string> = { creator: "Creators", brand: "Brands", agency: "Agencies", all: "Everyone" };
  const planItems: PriceItem[] = ((plans ?? []) as { id: string; name: string; audience: string; price_inr: number; duration_days: number; credits_included: number }[])
    .filter((p) => !isTrialPlanName(p.name))
    .map((p) => ({
      id: p.id,
      name: p.name,
      sub: [WHO[p.audience] ?? audienceLabel(p.audience), `${p.duration_days} days`, p.credits_included > 0 ? `${p.credits_included.toLocaleString("en-US")} credits` : null].filter(Boolean).join(" · "),
      inr: Number(p.price_inr),
      audience: audienceOf(p.audience),
      ...(p.audience.includes(",") ? { kinds: audienceKinds(p.audience), who: audienceLabel(p.audience) } : {}),
    }));
  const packItems: PriceItem[] = ((packs ?? []) as { id: string; label: string; credits: number; price_inr: number; audience?: string | null }[]).map((p) => ({
    id: p.id,
    name: p.label,
    sub: [p.audience && p.audience !== "all" ? WHO[p.audience] : null, `${p.credits.toLocaleString("en-US")} credits`].filter(Boolean).join(" · "),
    inr: Number(p.price_inr),
    audience: audienceOf(p.audience),
  }));

  // Countries with prices of their own are listed; where customers are is offered first in "Add a country".
  const countries = Array.from(new Set(rows.map((r) => r.country)));
  const customerCountries = Array.from(new Set(((people ?? []) as { country: string }[]).map((p) => p.country.toUpperCase())));

  // A new key starts the editor again from the saved prices.
  const signature = JSON.stringify([rows, planItems.map((p) => p.inr), packItems.map((p) => p.inr)]);
  return <CountryPricing key={signature} plans={planItems} packs={packItems} rows={rows} countries={countries} customerCountries={customerCountries} />;
}
