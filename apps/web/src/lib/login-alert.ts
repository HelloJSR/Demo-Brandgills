import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { notifyProfile } from "@/lib/notify";

// "New sign-in to your account": the browser and system of each sign-in are
// remembered on the profile (metadata.last_login_device); when someone signs in
// from a different one, the owner gets an e-mail. The very first sign-in only
// records it. Never throws and never blocks the sign-in.

function describe(ua: string): string {
  const browser = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "a browser";
  const system = /iPhone|iPad/.test(ua) ? "iPhone / iPad" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : /Mac OS X/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : "an unknown device";
  return `${browser} on ${system}`;
}

export async function recordSignIn(profileId: string, userAgent: string | null, ip: string | null): Promise<void> {
  try {
    const device = describe(userAgent ?? "");
    const db = createAdminClient();
    const { data } = await db.from("profiles").select("metadata").eq("id", profileId).maybeSingle();
    const metadata = (data?.metadata ?? {}) as Record<string, unknown>;
    const previous = typeof metadata.last_login_device === "string" ? metadata.last_login_device : null;
    // last_login_at feeds the trial "likely to buy" score (lib/trial.ts).
    await db.from("profiles").update({ metadata: { ...metadata, last_login_device: device, last_login_at: new Date().toISOString() } }).eq("id", profileId);
    if (!previous || previous === device) return;
    await notifyProfile(profileId, {
      category: "account",
      title: "New sign-in to your account",
      sub: `Signed in with ${device}.`,
      link: "/login",
      emailSubject: "New sign-in to your BrandGills account",
      emailBody: `Your BrandGills account was just signed in to from a browser or device we haven't seen before. If this was you, there's nothing to do.\n\nIf it wasn't you, change your password straight away and write to us so we can secure your account.`,
      details: [
        { label: "Device", value: device },
        { label: "When", value: new Date().toUTCString().replace("GMT", "UTC") },
        ...(ip ? [{ label: "IP address", value: ip }] : []),
      ],
      ctaLabel: "Review my account",
    });
  } catch {
    // Never block a sign-in.
  }
}
