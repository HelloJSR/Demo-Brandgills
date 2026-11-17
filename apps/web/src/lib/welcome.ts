import "server-only";
import { recordCreatorReferral } from "@/lib/creator-refer";
import { createAdminClient } from "@/lib/supabase/admin";
import { notifyProfile } from "@/lib/notify";
import { startTrial } from "@/lib/trial";

/**
 * A new account has just confirmed its e-mail: welcome the user (or tell them
 * their registration is being reviewed), and tell the admins when one is
 * waiting for approval. Never throws.
 */
export async function welcomeNewAccount(profileId: string): Promise<void> {
  // Creator Refer & Earn: credit the creator whose link this account came from.
  await recordCreatorReferral(profileId);
  try {
    const admin = createAdminClient();
    const { data: p } = await admin.from("profiles").select("full_name, business_name, username, account_type, status").eq("id", profileId).maybeSingle();
    if (!p) return;
    const name = p.business_name || p.full_name || p.username || "there";
    const role = p.account_type === "creator" ? "creator" : "brand";

    if (p.status === "pending_approval") {
      await notifyProfile(profileId, {
        category: "account",
        title: "We received your registration",
        sub: "Our team is reviewing your account. You'll get an e-mail as soon as it's approved — usually within 24 hours.",
        link: "/pending-approval",
        emailSubject: "BrandGills: we received your registration",
        emailBody: `Hi ${name},\n\nThanks for registering on BrandGills. Our team is reviewing your account and you'll get an e-mail as soon as it's approved — usually within 24 hours.\n\nIf we need anything else, we'll ask you by e-mail.`,
      });
      const { data: admins } = await admin.from("profiles").select("id").eq("account_type", "admin").limit(50);
      for (const a of (admins ?? []) as { id: string }[]) {
        await notifyProfile(a.id, {
          category: "account",
          title: "New account waiting for approval",
          sub: `${name} (${p.account_type}) registered and is waiting for approval.`,
          link: `/admin/users/${profileId}`,
          emailSubject: `BrandGills: ${name} is waiting for approval`,
          emailBody: `${name} (${p.account_type}) just registered and is waiting for approval.`,
        });
      }
      return;
    }

    await notifyProfile(profileId, {
      category: "account",
      title: "Welcome to BrandGills",
      sub: "Your account is ready. Complete your profile to get started.",
      link: `/${role}/dashboard`,
      emailSubject: "Welcome to BrandGills",
      emailBody: `Hi ${name},\n\nWelcome to BrandGills — your account is ready. Complete your profile so ${role === "creator" ? "brands can find you" : "creators can see who you are"}, then explore what's waiting for you.`,
    });
    // Admin → Trial Version: a free trial at sign-up, when it is switched on.
    await startTrial(profileId, "signup");
  } catch {
    // A welcome e-mail failing must never block sign-up.
  }
}
