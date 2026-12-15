import { notFound } from "next/navigation";
import { AdminFormPage, FormSection } from "@/components/admin/AdminFormPage";
import { ActionForm } from "@/components/admin/ActionForm";
import { postAdminChatNote } from "../../actions";
import { loadAdminCollab } from "../load";
import { AiTextarea } from "@/components/ai/AiTextarea";

export default async function MessageBothPartiesPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const x = await loadAdminCollab(id);
  if (!x.thread) notFound();
  return (
    <AdminFormPage
      backHref={x.back}
      backLabel="Collaboration"
      title="Message both parties"
      description="Posts a system message into their chat, signed “BrandGills Support”."
      icon="chat"
      meta={<span>{x.title}</span>}
    >
      <ActionForm action={postAdminChatNote.bind(null, id)} submitLabel="Post to chat" redirectTo={x.back} cancelHref={x.back}>
        <FormSection title="Message">
          <div className="field">
            <label htmlFor="body">Message</label>
            <AiTextarea id="body" suggest="admin_collab" name="body" rows={5} placeholder="e.g. We're reviewing the dispute and will update you within 24 hours." required />
          </div>
        </FormSection>
      </ActionForm>
    </AdminFormPage>
  );
}
