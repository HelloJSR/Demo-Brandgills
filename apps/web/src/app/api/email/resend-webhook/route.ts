import { NextResponse } from "next/server";
import { createHmac, timingSafeEqual } from "crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { notifyAdmins, notifyProfile } from "@/lib/notify";

// Resend's webhook (Resend → Webhooks → https://<site>/api/email/resend-webhook) reports
// what happened to each marketing email: delivered, opened, clicked, bounced, marked as spam.
// Bounces and spam reports suppress the address for every brand and unsubscribe the contact;
// a brand whose mail bounces or is reported too often has its sending put on hold.
// Signed with Svix (https://docs.svix.com/receiving/verifying-payloads/how-manual):
// RESEND_WEBHOOK_SECRET is the "whsec_…" signing secret Resend shows for the webhook.

/** Over the last 30 days, with at least this many sent, these rates put a brand's sending on hold. */
const HEALTH_MIN_SENT = 100;
const MAX_BOUNCE_RATE = 0.05;
const MAX_COMPLAINT_RATE = 0.003;

function verified(body: string, headers: Headers): boolean {
  const secret = process.env.RESEND_WEBHOOK_SECRET ?? "";
  const id = headers.get("svix-id");
  const timestamp = headers.get("svix-timestamp");
  const signatures = headers.get("svix-signature");
  if (!secret || !id || !timestamp || !signatures) return false;
  // Old deliveries could be replayed: accept only five minutes either side.
  if (Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) return false;
  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  const expected = Buffer.from(createHmac("sha256", key).update(`${id}.${timestamp}.${body}`).digest("base64"));
  return signatures.split(" ").some((part) => {
    const sig = Buffer.from(part.split(",")[1] ?? "");
    return sig.length === expected.length && timingSafeEqual(sig, expected);
  });
}

interface ResendEvent {
  type: string;
  created_at?: string;
  data?: {
    email_id?: string;
    to?: string[];
    tags?: Tags;
    bounce?: { type?: string; subType?: string; message?: string };
  };
}

type Tags = Record<string, string> | { name: string; value: string }[];

function tagOf(tags: Tags | undefined, name: string): string | null {
  if (!tags) return null;
  if (Array.isArray(tags)) return tags.find((t) => t.name === name)?.value ?? null;
  return tags[name] ?? null;
}

const COLUMN: Record<string, string> = {
  "email.delivered": "delivered_at",
  "email.opened": "opened_at",
  "email.clicked": "clicked_at",
  "email.bounced": "bounced_at",
  "email.complained": "complained_at",
};

export async function POST(req: Request) {
  const body = await req.text();
  if (!verified(body, req.headers)) return NextResponse.json({ error: "Invalid signature" }, { status: 401 });

  let event: ResendEvent;
  try {
    event = JSON.parse(body) as ResendEvent;
  } catch {
    return NextResponse.json({ error: "Bad JSON" }, { status: 400 });
  }
  const column = COLUMN[event.type];
  if (!column) return NextResponse.json({ ok: true, ignored: event.type });

  const admin = createAdminClient();
  const providerId = event.data?.email_id ?? null;
  const taggedId = tagOf(event.data?.tags, "message_id");
  let q = admin.from("email_messages").select("id, brand_id, contact_id, to_email, status");
  q = providerId ? q.eq("provider_message_id", providerId) : taggedId && /^[0-9a-f-]{36}$/i.test(taggedId) ? q.eq("id", taggedId) : q.eq("id", "00000000-0000-0000-0000-000000000000");
  const { data: msg } = await q.maybeSingle();
  if (!msg) return NextResponse.json({ ok: true, unknown: true });

  const at = event.created_at && !Number.isNaN(Date.parse(event.created_at)) ? new Date(event.created_at).toISOString() : new Date().toISOString();
  // Keep the first time each thing happened (an email can be opened many times).
  await admin.from("email_messages").update({ [column]: at }).eq("id", msg.id).is(column, null);

  const bounced = event.type === "email.bounced";
  const complained = event.type === "email.complained";
  if (!bounced && !complained) return NextResponse.json({ ok: true });

  // Soft bounces (mailbox full, server busy) are temporary: only hard bounces suppress the address.
  const hard = complained || !event.data?.bounce?.type || /permanent|hard/i.test(event.data.bounce.type);
  if (bounced) await admin.from("email_messages").update({ status: "failed", error: `Bounced${event.data?.bounce?.message ? `: ${event.data.bounce.message}` : ""}`.slice(0, 300) }).eq("id", msg.id);
  if (hard) {
    const email = String(msg.to_email).toLowerCase();
    await admin.from("email_suppressions").upsert({ email, reason: complained ? "complaint" : "bounce", brand_id: msg.brand_id, detail: event.data?.bounce?.message?.slice(0, 300) ?? null }, { onConflict: "email", ignoreDuplicates: true });
    await admin.from("email_contacts").update({ subscribed: false, unsubscribed_at: at }).eq("email", email).eq("subscribed", true);
  }
  await checkHealth(admin, String(msg.brand_id));
  return NextResponse.json({ ok: true });
}

/** Puts a brand's sending on hold when too much of its mail bounces or is reported as spam. */
async function checkHealth(admin: ReturnType<typeof createAdminClient>, brandId: string) {
  const since = new Date(Date.now() - 30 * 24 * 3600_000).toISOString();
  const count = async (column: string) => {
    const { count: n } = await admin.from("email_messages").select("id", { count: "exact", head: true }).eq("brand_id", brandId).gte("sent_at", since).not(column, "is", null);
    return n ?? 0;
  };
  const [sent, bounced, complained] = await Promise.all([count("sent_at"), count("bounced_at"), count("complained_at")]);
  if (sent < HEALTH_MIN_SENT) return;
  const bounceRate = bounced / sent;
  const complaintRate = complained / sent;
  if (bounceRate <= MAX_BOUNCE_RATE && complaintRate <= MAX_COMPLAINT_RATE) return;

  const { data: cur } = await admin.from("email_sending_limits").select("suspended").eq("brand_id", brandId).maybeSingle();
  if (cur?.suspended) return;
  const reason = bounceRate > MAX_BOUNCE_RATE ? `Bounce rate ${(bounceRate * 100).toFixed(1)}% over the last 30 days (limit ${MAX_BOUNCE_RATE * 100}%).` : `Spam reports ${(complaintRate * 100).toFixed(2)}% over the last 30 days (limit ${MAX_COMPLAINT_RATE * 100}%).`;
  await admin.from("email_sending_limits").upsert({ brand_id: brandId, suspended: true, suspended_reason: reason, updated_at: new Date().toISOString() }, { onConflict: "brand_id" });
  await notifyProfile(brandId, {
    category: "account",
    title: "Email sending is on hold",
    sub: `${reason} Clean your list (remove old or bought addresses), then contact BrandGills support.`,
    link: "/brand/marketing/email",
  });
  await notifyAdmins({ category: "account", title: "A brand's email sending was put on hold", sub: reason, link: `/admin/users/${brandId}` });
}
