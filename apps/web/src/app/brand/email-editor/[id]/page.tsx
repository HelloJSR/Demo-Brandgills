import { notFound } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { isAgencyPortal } from "@/lib/portal";
import { toAgencyPath } from "@/lib/portal-path";
import { getPlatformSettings } from "@/lib/platform-settings";
import { aiAvailability } from "@/lib/ai";
import { getStudioTemplate } from "@/lib/content-studio/emails";
import { getEmailSettings } from "@/lib/email-suite/data";
import { EmailEditorFrame } from "@/components/content-studio/EmailEditorFrame";

// Brand → AI Content Studio → Emails → the drag-and-drop builder for one template.
export default async function EmailEditorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [profile, agency, settings] = await Promise.all([getCurrentProfile(), isAgencyPortal(), getPlatformSettings()]);
  const [template, email] = await Promise.all([getStudioTemplate(profile.id, id), getEmailSettings(profile.id)]);
  if (!template) notFound();

  const brandName = profile.business_name || profile.full_name || "Your brand";
  // The footer address: the Email Marketing footer if one is set, else the city / state on the profile.
  const meta = (profile.metadata ?? {}) as Record<string, unknown>;
  const place = [meta.city, meta.state].filter((v): v is string => typeof v === "string" && !!v.trim()).join(", ");
  const address = email?.footer?.split("\n").map((l) => l.trim()).find(Boolean) || [place, profile.country].filter(Boolean).join(", ") || "";
  const emailsPath = "/brand/ai-studio/emails";

  return (
    <EmailEditorFrame
      template={{ id: template.id, name: template.name, subject: template.subject, body: template.body, design: template.design, updated: template.updated_at !== template.created_at }}
      brand={{ name: email?.sender_name || brandName, address, email: email?.reply_to || "" }}
      aiEnabled={aiAvailability(settings, "text").ok}
      backHref={agency ? toAgencyPath(emailsPath) : emailsPath}
    />
  );
}
