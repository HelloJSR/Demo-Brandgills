"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/auth/require-role";
import { logAdminAction } from "@/lib/admin/audit";
import { CMS_TYPES, type CmsType } from "@brandgills/shared";
import type { AdminActionState } from "@/components/admin/ActionForm";

function slugify(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80);
}

function revalidatePublic(type: CmsType, slug: string) {
  revalidatePath("/admin/content");
  if (type === "page") revalidatePath(`/p/${slug}`);
  if (type === "faq") revalidatePath("/faq");
  if (type === "blog") {
    revalidatePath("/blog");
    revalidatePath(`/blog/${slug}`);
  }
}

// Create (entryId = null) or update a CMS entry (§4.18 "Manage website
// banners, landing pages, FAQs, blogs, announcements, terms & conditions,
// privacy policy, and other static content").
export async function saveCmsEntry(entryId: string | null, _prev: AdminActionState, formData: FormData): Promise<AdminActionState> {
  const admin = await requireRole("admin");
  const type = String(formData.get("type") ?? "") as CmsType;
  const title = String(formData.get("title") ?? "").trim();
  const slug = slugify(String(formData.get("slug") ?? "") || title);
  const excerpt = String(formData.get("excerpt") ?? "").trim() || null;
  const body = String(formData.get("body") ?? "");
  const imageUrl = String(formData.get("image_url") ?? "").trim() || null;
  const sortOrder = Math.round(Number(formData.get("sort_order") ?? 0)) || 0;
  const published = formData.get("published") === "on";

  if (!CMS_TYPES.includes(type)) return { error: "Choose a content type." };
  if (!title) return { error: type === "faq" ? "Enter the question." : "Enter a title." };
  if (!slug) return { error: "Enter a URL slug." };
  // Rendered inside a CSS url(), so no quotes/brackets/whitespace allowed.
  if (imageUrl && !/^https:\/\/[^\s'"()\\]+$/.test(imageUrl)) return { error: "Image URL must be a plain https:// link." };

  const supabase = await createClient();
  const { data: existing } = entryId ? await supabase.from("cms_entries").select("published_at").eq("id", entryId).single() : { data: null };
  const row = {
    type,
    slug,
    title,
    excerpt,
    body,
    image_url: imageUrl,
    sort_order: sortOrder,
    published,
    published_at: published ? existing?.published_at ?? new Date().toISOString() : null,
  };

  let id = entryId;
  if (entryId) {
    const { error } = await supabase.from("cms_entries").update(row).eq("id", entryId);
    if (error) return { error: error.code === "23505" ? "Another entry already uses that slug." : error.message };
  } else {
    const { data, error } = await supabase.from("cms_entries").insert(row).select("id").single();
    if (error) return { error: error.code === "23505" ? "Another entry already uses that slug." : error.message };
    id = data.id;
  }

  await logAdminAction(admin.id, entryId ? "content.update" : "content.create", { entityType: "cms_entry", entityId: id ?? slug, notes: title, metadata: { type, slug, published } });
  revalidatePublic(type, slug);
  if (!entryId) redirect(`/admin/content/${id}`);
  return { success: published ? "Saved and published." : "Saved as draft." };
}

export async function deleteCmsEntry(entryId: string, _prev: AdminActionState, _formData: FormData): Promise<AdminActionState> {
  const admin = await requireRole("admin");
  const supabase = await createClient();
  const { data: entry } = await supabase.from("cms_entries").select("type, slug, title").eq("id", entryId).single();
  if (!entry) return { error: "Entry not found." };
  const { error } = await supabase.from("cms_entries").delete().eq("id", entryId);
  if (error) return { error: error.message };
  await logAdminAction(admin.id, "content.delete", { entityType: "cms_entry", entityId: entryId, notes: entry.title, metadata: entry });
  revalidatePublic(entry.type as CmsType, entry.slug);
  redirect(`/admin/content?type=${entry.type}`);
}
