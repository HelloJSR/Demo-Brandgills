import { getCurrentProfile } from "@/lib/auth/require-role";
import { getEmailCampaign, getEmailContacts, getEmailSettings, getEmailTemplates } from "@/lib/email-suite/data";
import { isMarketingEmailLive } from "@/lib/email-suite/dispatch";
import { isAgencyPortal } from "@/lib/portal";
import { toAgencyPath } from "@/lib/portal-path";
import { EmailCampaignForm, type CampaignDraft } from "@/components/email/EmailCampaignForm";

const UUID = /^[0-9a-f-]{36}$/i;

// ?template=<id> starts from a saved template, ?edit=<id> reopens a draft.
export default async function NewEmailCampaignPage({ searchParams }: { searchParams: Promise<{ template?: string; edit?: string }> }) {
  const [profile, params, agency] = await Promise.all([getCurrentProfile(), searchParams, isAgencyPortal()]);
  const [templates, contacts, settings, existing] = await Promise.all([
    getEmailTemplates(profile.id),
    getEmailContacts(profile.id),
    getEmailSettings(profile.id),
    params.edit && UUID.test(params.edit) ? getEmailCampaign(profile.id, params.edit) : Promise.resolve(null),
  ]);
  const draft = existing?.campaign.status === "draft" ? existing.campaign : null;
  const tpl = !draft && params.template ? templates.find((t) => t.id === params.template) : undefined;
  const initial: CampaignDraft = draft
    ? { id: draft.id, name: draft.name, subject: draft.subject, body: draft.body, templateId: draft.template_id, tags: draft.audience.tags ?? [] }
    : { name: tpl?.name ?? "", subject: tpl?.subject ?? "", body: tpl?.body ?? "", templateId: tpl?.id ?? null, tags: [] };
  const brandName = profile.business_name || profile.full_name || "Your brand";
  return (
    <EmailCampaignForm
      key={draft?.id ?? tpl?.id ?? "new"}
      initial={initial}
      templates={templates}
      subscribedTags={contacts.filter((c) => c.subscribed).map((c) => c.tags)}
      base={agency ? toAgencyPath("/brand/marketing/email") : "/brand/marketing/email"}
      brandName={brandName}
      sender={settings?.sender_name || brandName}
      live={isMarketingEmailLive()}
    />
  );
}
