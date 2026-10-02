import { ActionForm } from "@/components/admin/ActionForm";
import type { CmsEntry, CmsType } from "@brandgills/shared";
import { saveCmsEntry } from "@/app/admin/content/actions";
import { AiTextarea } from "@/components/ai/AiTextarea";

// Shared editor for pages, FAQs and blog posts. Body is plain text with
// blank-line paragraphs (rendered safely as text on the public pages — no
// HTML is ever injected).
export function CmsEntryForm({ type, entry }: { type: CmsType; entry?: CmsEntry }) {
  const isFaq = type === "faq";
  return (
    <ActionForm action={saveCmsEntry.bind(null, entry?.id ?? null)} submitLabel={entry ? "Save" : "Create"}>
      <input type="hidden" name="type" value={type} />
      <div className="field">
        <label>{isFaq ? "Question" : "Title"}</label>
        <input name="title" defaultValue={entry?.title} required />
      </div>
      <div className="field-grid admin-compact-grid">
        <div className="field">
          <label>URL slug</label>
          <input name="slug" defaultValue={entry?.slug} placeholder="Generated from the title" />
        </div>
        <div className="field">
          <label>Display order</label>
          <input name="sort_order" type="number" step="1" defaultValue={entry?.sort_order ?? 0} />
        </div>
      </div>
      {type === "blog" && (
        <>
          <div className="field">
            <label>Excerpt</label>
            <input name="excerpt" defaultValue={entry?.excerpt ?? ""} placeholder="One-line summary for the blog list" />
          </div>
          <div className="field">
            <label>Cover image URL</label>
            <input name="image_url" defaultValue={entry?.image_url ?? ""} placeholder="https://…" />
          </div>
        </>
      )}
      <div className="field">
        <label>{isFaq ? "Answer" : "Content"}</label>
        <AiTextarea name="body" rows={isFaq ? 5 : 16} defaultValue={entry?.body} />
        <div className="hint">Plain text. Leave a blank line between paragraphs.</div>
      </div>
      <label className="checkbox-row mb-12">
        <input type="checkbox" name="published" defaultChecked={entry?.published ?? false} /> Published (visible on the public site)
      </label>
    </ActionForm>
  );
}
