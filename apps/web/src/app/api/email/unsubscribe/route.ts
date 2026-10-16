import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { validUnsubscribeToken } from "@/lib/email-suite/dispatch";

// The "Unsubscribe" link at the bottom of every marketing email (and the
// one-click header mail apps show). The signed token proves the link was
// issued for this contact; no sign-in is needed.

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const page = (title: string, message: string, status = 200) =>
  new NextResponse(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title></head>` +
      `<body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#f6f6f4;font-family:Arial,Helvetica,sans-serif;color:#1a1a1a">` +
      `<main style="max-width:420px;margin:24px;padding:32px;background:#fff;border:1px solid #e5e5e5;border-radius:12px;text-align:center">` +
      `<h1 style="margin:0 0 10px;font-size:22px">${esc(title)}</h1><p style="margin:0;line-height:1.55;color:#555">${esc(message)}</p></main></body></html>`,
    { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } },
  );

async function unsubscribe(url: URL) {
  const id = url.searchParams.get("c") ?? "";
  const token = url.searchParams.get("t") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(id) || !validUnsubscribeToken(id, token)) {
    return page("Link not valid", "This unsubscribe link is incomplete or has expired. Reply to the email and ask to be removed.", 400);
  }
  const admin = createAdminClient();
  const { data: contact } = await admin.from("email_contacts").select("id, brand_id, subscribed").eq("id", id).maybeSingle();
  if (!contact) return page("Already removed", "We couldn't find you on this list, so you will not receive more emails from it.");
  if (contact.subscribed) await admin.from("email_contacts").update({ subscribed: false, unsubscribed_at: new Date().toISOString() }).eq("id", id);
  const { data: brand } = await admin.from("profiles").select("business_name, full_name").eq("id", contact.brand_id).maybeSingle();
  const name = brand?.business_name || brand?.full_name || "this sender";
  return page("You are unsubscribed", `You will no longer receive marketing emails from ${name}. This can take a moment to apply to campaigns already being sent.`);
}

export async function GET(req: Request) {
  return unsubscribe(new URL(req.url));
}

// Mail apps' one-click unsubscribe (RFC 8058) posts to the same address.
export async function POST(req: Request) {
  return unsubscribe(new URL(req.url));
}
