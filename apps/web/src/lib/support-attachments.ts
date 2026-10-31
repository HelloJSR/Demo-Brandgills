import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

// Screenshots on support tickets: up to 4 images of 5 MB each, on a ticket's first message or any reply
// (from the user or from support). Stored in the public campaign-media bucket under support/…, saved on the
// message as [{ url, name }].

export interface SupportAttachment {
  url: string;
  name: string;
}

const MAX_FILES = 4;
const MAX_BYTES = 5 * 1024 * 1024;

/** The image files picked in a form's "screenshots" field (empty file inputs are ignored). */
export function screenshotFiles(formData: FormData): File[] {
  return formData.getAll("screenshots").filter((f): f is File => f instanceof File && f.size > 0);
}

export async function uploadScreenshots(files: File[], ownerId: string): Promise<{ attachments: SupportAttachment[] } | { error: string }> {
  if (files.length === 0) return { attachments: [] };
  if (files.length > MAX_FILES) return { error: `Attach up to ${MAX_FILES} screenshots.` };
  const storage = createAdminClient().storage.from("campaign-media");
  const attachments: SupportAttachment[] = [];
  for (const [i, file] of files.entries()) {
    if (!file.type.startsWith("image/")) return { error: `“${file.name}” isn't an image. Attach PNG or JPG screenshots.` };
    if (file.size > MAX_BYTES) return { error: `“${file.name}” is over 5 MB.` };
    const ext = (file.name.split(".").pop() || "png").toLowerCase().replace(/[^a-z0-9]/g, "") || "png";
    const path = `support/${ownerId}/${Date.now()}-${i}.${ext}`;
    const { error } = await storage.upload(path, file, { contentType: file.type, upsert: false });
    if (error) return { error: `Couldn't upload “${file.name}”: ${error.message}` };
    attachments.push({ url: storage.getPublicUrl(path).data.publicUrl, name: file.name.slice(0, 120) });
  }
  return { attachments };
}
