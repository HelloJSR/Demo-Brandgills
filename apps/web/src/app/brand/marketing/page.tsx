import Link from "next/link";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { createClient } from "@/lib/supabase/server";
import { getMarketingCampaigns } from "@/lib/marketing-data";
import { isEmailProviderConnected } from "@/lib/email";
import { PageHeader } from "@/components/ui/PageHeader";
import { Icon } from "@/components/icons/Icon";
import { WhatsAppMarketingPanel } from "@/components/marketing/WhatsAppMarketingPanel";
import { EmailMarketingPanel } from "@/components/marketing/EmailMarketingPanel";

export default async function BrandMarketingPage() {
  const profile = await getCurrentProfile();
  const supabase = await createClient();
  const emailConnected = isEmailProviderConnected();
  const [{ count }, { data: brandProfile }, whatsappCampaigns, emailCampaigns] = await Promise.all([
    supabase.from("creator_unlocks").select("creator_id", { count: "exact", head: true }).eq("brand_id", profile.id),
    supabase.from("brand_profiles").select("auto_notify_email, auto_notify_whatsapp").eq("profile_id", profile.id).maybeSingle(),
    getMarketingCampaigns(profile.id, "whatsapp"),
    getMarketingCampaigns(profile.id, "email"),
  ]);
  const networkCount = count ?? 0;

  return (
    <div>
      <PageHeader
        title="Marketing Automation Suite"
        sub="Email, WhatsApp and SMS campaigns with audience segments and delivery reports."
      />

      <div className="marketing-section" id="marketing-whatsapp">
        <div className="card mb-16">
          <div className="card-header">
            <h3>WhatsApp Marketing</h3>
            <span className="badge badge-success">
              <Icon name="shield" size={11} /> No Meta setup needed
            </span>
          </div>
          <p className="text-sm text-muted mb-16">
            Message your own customers on WhatsApp without setting up Meta yourself. Templates, contacts, campaigns and a shared inbox all live in the WhatsApp Campaigns suite. The broadcasts below reach the creators in your network.
          </p>
          <Link href="/brand/marketing/whatsapp" className="btn btn-gold">
            <Icon name="chatDouble" size={14} /> Open WhatsApp Campaigns
          </Link>
        </div>

        <WhatsAppMarketingPanel networkCount={networkCount} campaigns={whatsappCampaigns} autoNotify={brandProfile?.auto_notify_whatsapp ?? false} />
      </div>

      <div className="marketing-section mt-16" id="marketing-email">
        <div className="card mb-16">
          <div className="card-header">
            <h3>Email Marketing</h3>
            {emailConnected ? (
              <span className="badge badge-success">
                <Icon name="checkCircle" size={11} /> Connected
              </span>
            ) : (
              <span className="badge badge-neutral">
                <Icon name="warning" size={11} /> Not Connected
              </span>
            )}
          </div>
          {emailConnected ? (
            <p className="text-sm text-muted" style={{ marginBottom: 0 }}>
              Emails send from {process.env.RESEND_FROM_EMAIL} via Resend. Queue a campaign below, then hit Send Now to deliver it.
            </p>
          ) : (
            <>
              <p className="text-sm text-muted mb-16">
                Connect an email provider to send the broadcasts, templates and automatic notifications set up below.
              </p>
              <button type="button" className="btn btn-gold" disabled title="Set RESEND_API_KEY and RESEND_FROM_EMAIL in the server environment to connect">
                <Icon name="link" size={14} /> Connect Email Provider
              </button>
            </>
          )}
        </div>

        <EmailMarketingPanel
          networkCount={networkCount}
          campaigns={emailCampaigns}
          autoNotify={brandProfile?.auto_notify_email ?? false}
          providerConnected={emailConnected}
        />
      </div>
    </div>
  );
}
