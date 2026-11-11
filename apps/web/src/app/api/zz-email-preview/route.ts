import { NextResponse } from "next/server";
import { composeNotificationEmail, type NotifyInput } from "@/lib/notify";
import { receiptEmail } from "@/lib/payment-fulfil";
import { getPlatformSettings } from "@/lib/platform-settings";
import { EMAIL_LOGO_CID, EMAIL_LOGO_DARK_CID, EMAIL_LOGO_PNG_BASE64, PDF_LOGO_PNG_BASE64 } from "@/lib/email-logo";

// Local-only preview of the e-mail design (?type=membership|topup|approved). Not for production.
export async function GET(req: Request) {
  if (process.env.NODE_ENV === "production") return new NextResponse("Not found", { status: 404 });
  const type = new URL(req.url).searchParams.get("type") ?? "membership";
  const settings = await getPlatformSettings();
  const now = new Date().toISOString();
  const until = new Date(Date.now() + 30 * 864e5).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

  let n: NotifyInput;
  let locked = true;
  if (type === "topup") {
    n = receiptEmail({ account_type: "brand", country: "AE" }, {
      kind: "receipt", number: "RCP-2026-0142", rowId: "w-demo", date: now, item: "Wallet top-up", detail: "Added to your BrandGills wallet",
      amountInr: 25000, paymentRef: "pi_3QxDemo8K2bL9Fz41aT7", next: { title: "AED 1,100 is in your wallet", text: "Use it to secure the budget for your next campaign or to pay creators.",
        links: [{ label: "Post a campaign", link: "/brand/campaigns/new" }, { label: "Open wallet", link: "/brand/wallet" }] },
    }, "Mastercard ending 5454", settings, { name: "Harshit Traders", email: "accounts@harshittraders.com" });
  } else if (type === "approved") {
    locked = true;
    n = {
      category: "account",
      title: "Your account is approved",
      sub: "You can now post campaigns and work with creators on BrandGills.",
      link: "/brand/dashboard",
      emailSubject: "Welcome aboard — your BrandGills account is approved",
      emailBody: "Good news: our team has reviewed your documents and your brand account is now approved.\n\nYou can post your first campaign, discover creators and start collaborating right away.",
      ctaLabel: "Go to your dashboard",
      secondaryCta: { label: "Post a campaign", link: "/brand/campaigns/new" },
      next: { title: "Three quick wins for your first week", text: "Complete your brand profile, add funds to your wallet, and shortlist five creators in your niche.",
        links: [{ label: "Complete profile", link: "/brand/profile" }, { label: "Find creators", link: "/brand/discovery" }] },
    };
  } else {
    n = receiptEmail({ account_type: "brand", country: "IN" }, {
      kind: "invoice", number: "INV-MEM-2026-0087", rowId: "m-demo", date: now, item: "Growth membership", detail: `Valid until ${until}`,
      amountInr: 4999, paymentRef: "pi_3QxDemo4R7mN2Ys80cK1", next: { title: `Your Growth plan is active until ${until}`, text: "Everything in your plan is ready to use now.",
        links: [{ label: "Post a campaign", link: "/brand/campaigns/new" }, { label: "Find creators", link: "/brand/discovery" }] },
    }, "Visa ending 4242", settings, { name: "Harshit Traders", email: "accounts@harshittraders.com" });
  }

  const { html } = composeNotificationEmail(n, { name: "Harshit", locked, accountType: "brand", settings });
  const subject = n.emailSubject ?? n.title;
  const page = html
    .replace(`cid:${EMAIL_LOGO_DARK_CID}"`, `data:image/png;base64,${PDF_LOGO_PNG_BASE64}"`)
    .replace(`cid:${EMAIL_LOGO_CID}"`, `data:image/png;base64,${EMAIL_LOGO_PNG_BASE64}"`)
    .replace("<body", `<body data-subject="${subject.replace(/"/g, "&quot;")}"`);
  return new NextResponse(page, { headers: { "content-type": "text/html; charset=utf-8" } });
}
