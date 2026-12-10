import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth/require-role";
import { currentWorkspaceRole } from "@/lib/workspace";
import { isAgencyPortal } from "@/lib/portal";
import { toAgencyPath } from "@/lib/portal-path";
import { getWaAccount, getWaTemplates, waMissingMigration } from "@/lib/whatsapp/data";
import { MessageEditorPage } from "@/components/content-studio/MessageEditorPage";
import { MESSAGES_SUBPATH } from "@/lib/content-studio/paths";

// Brand → AI Content Studio → Messaging → Create message, step two: the full-screen
// editor. ?name= comes from step one; ?from=<id> starts from a copy of that message.
export default async function NewMessagePage({ searchParams }: { searchParams: Promise<{ name?: string; from?: string }> }) {
  const sp = await searchParams;
  const [profile, role, agency, missing] = await Promise.all([getCurrentProfile(), currentWorkspaceRole(), isAgencyPortal(), waMissingMigration()]);
  // Back to the Messages (templates) page, where the "saved" note shows.
  const messagingPath = (agency ? toAgencyPath("/brand/ai-studio") : "/brand/ai-studio") + MESSAGES_SUBPATH;
  if (role === "viewer" || missing) redirect(messagingPath);

  const [account, templates] = await Promise.all([getWaAccount(profile.id), sp.from ? getWaTemplates(profile.id) : Promise.resolve([])]);
  const copyOf = sp.from ? (templates.find((t) => t.id === sp.from) ?? null) : null;
  return (
    <MessageEditorPage
      businessName={account?.display_name || profile.business_name || profile.full_name || "Your business"}
      name={String(sp.name ?? "")}
      copyOf={copyOf}
      backHref={messagingPath}
    />
  );
}
