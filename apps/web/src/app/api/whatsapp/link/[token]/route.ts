import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

// A tracked website button on a campaign template points here with one token
// per person. We record who opened it, then send them straight to the real link.

export const dynamic = "force-dynamic";

export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const home = new URL("/", request.url);
  if (!/^[A-Za-z0-9_-]{6,40}$/.test(token)) return NextResponse.redirect(home);

  const db = createAdminClient();
  const { data: link } = await db.from("wa_tracked_links").select("brand_id, campaign_id, recipient_id, phone, button_index, button_text, destination").eq("token", token).maybeSingle();
  if (!link || !/^https?:\/\//i.test(String(link.destination))) return NextResponse.redirect(home);

  try {
    await db.from("wa_button_clicks").insert({
      brand_id: link.brand_id,
      campaign_id: link.campaign_id,
      recipient_id: link.recipient_id,
      kind: "link",
      button_index: link.button_index,
      button_text: link.button_text || "Website",
      phone: link.phone,
    });
  } catch (e) {
    console.error("[whatsapp link]", e);
  }
  return NextResponse.redirect(String(link.destination));
}
