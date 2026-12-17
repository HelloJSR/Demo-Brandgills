"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { SIGNUP_OPTIONS, type RegistrableAccountType } from "@brandgills/shared";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isMobileTaken } from "@/lib/mobile";
import { checkMobile } from "@/lib/phone";
import { isSupportedCountry } from "@/lib/currency";
import { findReferrer, normalizeReferralCode } from "@/lib/referral";
import { REF_COOKIE } from "@/lib/creator-refer";
import { checkUsername } from "@/lib/username";
import { welcomeNewAccount } from "@/lib/welcome";
import { recordSignIn } from "@/lib/login-alert";
import { GOOGLE_SIGNUP_COOKIE, openGoogleSignup } from "@/lib/google-signup";

export type CompleteState = { error?: string } | undefined;

const field = (f: FormData, k: string, max = 200) => String(f.get(k) ?? "").trim().slice(0, max);

/**
 * The form after "Continue with Google" for someone new: checks it like Register
 * does, creates the account already confirmed (Google verified the e-mail), and
 * signs them in. Brand and agency accounts still wait for admin approval.
 */
export async function completeGoogleSignupAction(_prev: CompleteState, formData: FormData): Promise<CompleteState> {
  const jar = await cookies();
  const google = openGoogleSignup(jar.get(GOOGLE_SIGNUP_COOKIE)?.value);
  if (!google) redirect("/login?google=expired");
  const email = google.email;

  const accountType: RegistrableAccountType = formData.get("account_type") === "brand" ? "brand" : "creator";
  const businessTypeRaw = field(formData, "business_type");
  const businessType = accountType === "brand" && businessTypeRaw !== "creator" && (SIGNUP_OPTIONS as readonly string[]).includes(businessTypeRaw) ? businessTypeRaw : null;
  const fullName = field(formData, "full_name", 120);
  const usernameRaw = field(formData, "username", 80);
  const businessName = field(formData, "business_name", 160);
  const category = field(formData, "category", 120);
  const country = field(formData, "country", 4).toUpperCase();
  const mobile = field(formData, "mobile", 32);
  const referralCode = normalizeReferralCode(formData.get("referral_code"));
  const creatorRef = (field(formData, "creator_ref") || jar.get(REF_COOKIE)?.value || "").toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 20);
  const wantsPassword = formData.get("set_password") === "on";
  const password = wantsPassword ? String(formData.get("password") ?? "") : "";
  const whatsappSame = formData.get("whatsapp_same") === "on";
  const whatsapp = whatsappSame ? "" : field(formData, "whatsapp", 32);

  if (!fullName) return { error: "Enter your full name." };
  if (accountType === "brand" && !businessName) return { error: businessType === "agency" ? "Enter your agency name." : "Enter your business name." };
  if ((accountType === "creator" || businessType !== "agency") && !category) return { error: accountType === "creator" ? "Choose your primary category." : "Choose your industry." };
  if (!isSupportedCountry(country)) return { error: "Select your country." };
  if (!mobile) return { error: "Enter your mobile number." };
  const mobileCheck = checkMobile(country, mobile);
  if (!mobileCheck.ok) return { error: mobileCheck.error };
  if (whatsapp) {
    const waCheck = checkMobile(country, whatsapp);
    if (!waCheck.ok) return { error: `WhatsApp number: ${waCheck.error}` };
  }
  if (wantsPassword && password.length < 8) return { error: "Password must be at least 8 characters." };
  if (formData.get("terms") !== "on") return { error: "Please accept the Terms of Service and Privacy Policy." };

  const referrer = referralCode ? await findReferrer(referralCode) : null;
  if (referralCode && !referrer) return { error: "That referral code isn't valid. Check it with your BrandGills Consultant, or leave the field empty." };
  if (await isMobileTaken(mobile)) return { error: "An account with this mobile number already exists. Sign in instead, or use a different number." };

  let username = "";
  if (accountType === "creator") {
    const checked = await checkUsername(usernameRaw);
    if (!checked.ok) return { error: checked.suggestions.length ? `${checked.error} You can use ${checked.suggestions.map((s) => `@${s}`).join(", ")}.` : checked.error };
    username = checked.username;
  }

  // Same metadata Register sends, so the new-user trigger fills the profile the same way.
  const metadata = {
    account_type: accountType,
    business_type: businessType,
    full_name: fullName,
    business_name: businessName || null,
    username: username || null,
    mobile,
    category: category || null,
    country,
    referral_code: referrer?.code ?? null,
    creator_ref: accountType === "creator" ? creatorRef || null : null,
    avatar_url: google.picture,
    signup_method: "google",
  };

  const admin = createAdminClient();
  const created = await admin.auth.admin.createUser({ email, email_confirm: true, ...(password ? { password } : {}), user_metadata: metadata });
  if (created.error || !created.data.user) {
    const msg = created.error?.message ?? "Couldn't create the account.";
    if (/already been registered|already exists/i.test(msg)) {
      jar.delete(GOOGLE_SIGNUP_COOKIE);
      return { error: "An account with this e-mail already exists. Go back to the login page and use Continue with Google again." };
    }
    return { error: msg };
  }
  const userId = created.data.user.id;

  // createUser confirms the e-mail without the UPDATE that normally moves the
  // profile on, so do it here (brands still wait for admin approval). The extra
  // details from this form go into the profile's metadata.
  const { data: prof } = await admin.from("profiles").select("metadata").eq("id", userId).maybeSingle();
  const extras = Object.fromEntries(
    Object.entries({
      whatsapp: whatsappSame ? mobile : whatsapp,
      city: field(formData, "city", 80),
      state: field(formData, "state", 80),
      website: accountType === "brand" ? field(formData, "website", 200) : "",
      gst_number: accountType === "brand" && country === "IN" ? field(formData, "gst", 15).toUpperCase() : "",
      heard_from: field(formData, "heard_from", 60),
      brands_managed: businessType === "agency" ? category : "",
      method: "google",
    }).filter(([, v]) => v),
  );
  await admin
    .from("profiles")
    .update({
      status: accountType === "brand" ? "pending_approval" : "active",
      metadata: { ...((prof?.metadata as Record<string, unknown> | null) ?? {}), signup: extras },
    })
    .eq("id", userId)
    .eq("status", "pending_verification");
  await welcomeNewAccount(userId);

  // Sign in: a one-time code made here (nothing is e-mailed) is verified at once.
  const supabase = await createClient();
  const link = await admin.auth.admin.generateLink({ type: "magiclink", email });
  const code = link.data?.properties?.email_otp;
  const signedIn = code ? await supabase.auth.verifyOtp({ email, token: code, type: "email" }) : null;
  jar.delete(GOOGLE_SIGNUP_COOKIE);
  if (!signedIn || signedIn.error) redirect("/login?google=created");

  const h = await headers();
  await recordSignIn(userId, h.get("user-agent"), h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null);
  redirect("/");
}

/** "Cancel" / "Use a different Google account": forget the Google details. */
export async function cancelGoogleSignupAction(formData: FormData): Promise<void> {
  (await cookies()).delete(GOOGLE_SIGNUP_COOKIE);
  redirect(formData.get("switch") === "1" ? "/api/auth/google" : "/login");
}
