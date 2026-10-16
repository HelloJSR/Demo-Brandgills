import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { fetchMedia, whatsappConnected } from "@/lib/whatsapp/provider";

// A photo, voice note or document a customer sent. WhatsApp only gives us a
// media id, and the file needs BrandGills' token to download, so the inbox
// loads it through here. The signed-in person must be able to read the
// message (row level security: the brand and its team).

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const supabase = await createClient();
  const { data: message } = await supabase.from("wa_messages").select("media_id, media_url, media_mime, file_name").eq("id", id).maybeSingle();
  if (!message) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (message.media_url) return NextResponse.redirect(String(message.media_url));
  if (!message.media_id || !whatsappConnected()) return NextResponse.json({ error: "This file isn't available." }, { status: 404 });

  const file = await fetchMedia(String(message.media_id));
  if (!file.ok) return NextResponse.json({ error: file.error }, { status: 502 });
  const name = String(message.file_name ?? "").replace(/[^\w. -]/g, "_");
  return new NextResponse(file.body, {
    headers: {
      "Content-Type": String(message.media_mime || file.mime),
      "Cache-Control": "private, max-age=3600",
      ...(name ? { "Content-Disposition": `inline; filename="${name}"` } : {}),
    },
  });
}
