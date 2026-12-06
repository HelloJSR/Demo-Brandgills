"use server";

import { isMobileTaken } from "@/lib/mobile";
import { checkMobile } from "@/lib/phone";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { SIGNUP_OPTIONS, type RegistrableAccountType } from "@brandgills/shared";
import { isSupportedCountry } from "@/lib/currency";
import { isDisposableEmail } from "@/lib/identity";
import { discountRuleFor, findReferrer, normalizeReferralCode, referralDiscountText } from "@/lib/referral";
import { REFERRAL_COOKIE } from "@/lib/referral-cookie";
import { getPlatformSettings } from "@/lib/platform-settings";
import { notifyProfile } from "@/lib/notify";
import { sendPasswordResetLink } from "@/lib/password-reset";
import { welcomeNewAccount } from "@/lib/welcome";
import { REF_COOKIE } from "@/lib/creator-refer";
import { issueLoginCode, issueSignupCode, ownMailReady, resendSignupCode } from "@/lib/auth-mail";
import { checkUsername, type UsernameCheck } from "@/lib/username";
import { recordSignIn } from "@/lib/login-alert";
import { cookies, headers } from "next/headers";
import { getLegalDoc, type LegalDoc } from "@/lib/legal-docs";

export type ActionState = { error?: string; success?: string } | undefined;

export async function loginAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  if (!email || !password) return { error: "Enter your email and password." };

  const supabase = await createClient();
  const { data: signedIn, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { error: error.message };
  if (signedIn.user) {
    const h = await headers();
    await recordSignIn(signedIn.user.id, h.get("user-agent"), h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null);
  }

  redirect("/");
}

// Login with OTP: one code per e-mail every 30 seconds from this server, so the
// button can't be used to flood someone's inbox.
const recentLoginCodes = new Map<string, number>();

export type LoginOtpState = { error?: string; sent?: string } | undefined;

/** Step 1 of Login with OTP: e-mail a 6-digit code (same answer whether or not the address has an account). */
export async function sendLoginOtpAction(_prev: LoginOtpState, formData: FormData): Promise<LoginOtpState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(email)) return { error: "Enter the email linked to your account." };
  const last = recentLoginCodes.get(email) ?? 0;
  if (Date.now() - last < 30_000) return { error: "A code was just sent. Wait a few seconds, then try again.", sent: email };
  recentLoginCodes.set(email, Date.now());

  if (ownMailReady()) {
    const res = await issueLoginCode(email);
    if (!res.ok) return { error: res.error };
  } else {
    // No BrandGills mailbox connected: Supabase e-mails the code (never creating an account).
    const supabase = await createClient();
    const { error } = await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: false } });
    if (error && !/not found|signups not allowed/i.test(error.message)) return { error: friendlyAuthError(error.message) };
  }
  return { sent: email };
}

/** Step 2 of Login with OTP: check the code and sign in. */
export async function verifyLoginOtpAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const token = String(formData.get("token") ?? "").replace(/\D/g, "");
  if (!email || token.length !== 6) return { error: "Enter the 6-digit code sent to your email." };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.verifyOtp({ email, token, type: "email" });
  if (error || !data.user) return { error: /expired|invalid/i.test(error?.message ?? "invalid") ? "That code is wrong or has expired. Check it, or ask for a new one." : (error?.message ?? "Couldn't sign in.") };
  const h = await headers();
  await recordSignIn(data.user.id, h.get("user-agent"), h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null);
  redirect("/");
}

// Supabase's raw e-mail errors are cryptic; these are the ones people hit
// when the verification code "doesn't arrive".
function friendlyAuthError(message: string): string {
  if (/rate limit|too many|seconds/i.test(message)) return "Too many verification e-mails were requested. Wait a minute, then try again.";
  if (/profiles_username|username.*(duplicate|unique|already)/i.test(message)) return "This username was just taken by someone else. Pick another one.";
  if (/error sending (confirmation|signup)|sending.*email|smtp/i.test(message)) return "We couldn't send the verification e-mail right now. Please try again in a few minutes — if it keeps happening, contact support.";
  return message;
}

export async function registerAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  // Public signup only ever creates creator or brand accounts (the DB trigger
  // enforces the same); an Agency is a brand account with a label.
  const accountType: RegistrableAccountType = formData.get("account_type") === "brand" ? "brand" : "creator";
  const businessTypeRaw = String(formData.get("business_type") ?? "");
  // Only Brand and Agency can be picked at signup (Agent is no longer offered).
  const businessType = accountType === "brand" && businessTypeRaw !== "creator" && (SIGNUP_OPTIONS as readonly string[]).includes(businessTypeRaw) ? businessTypeRaw : null;
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const mobile = String(formData.get("mobile") ?? "").trim();
  const fullName = String(formData.get("full_name") ?? "").trim();
  const usernameRaw = String(formData.get("username") ?? "").trim();
  const businessName = String(formData.get("business_name") ?? "").trim();
  const category = String(formData.get("category") ?? "").trim();
  // Decides which currency the user sees every amount in.
  const country = String(formData.get("country") ?? "").trim().toUpperCase();
  const referralCode = normalizeReferralCode(formData.get("referral_code"));
  const creatorRef = (String(formData.get("creator_ref") ?? "") || (await cookies()).get(REF_COOKIE)?.value || "").toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 20);
  const terms = formData.get("terms");

  if (!email || !password || !mobile) {
    return { error: "Please fill in all required fields." };
  }
  if (!isSupportedCountry(country)) {
    return { error: "Select your country." };
  }
  // The number must fit the country (e.g. 10 digits for India, 10 for Japan).
  const mobileCheck = checkMobile(country, mobile);
  if (!mobileCheck.ok) return { error: mobileCheck.error };
  // One person, one account: throw-away mailboxes are how duplicates get made.
  if (isDisposableEmail(email)) {
    return { error: "Temporary or disposable email addresses can't be used. Please sign up with your own email address." };
  }
  if (password.length < 8) {
    return { error: "Password must be at least 8 characters." };
  }
  if (!terms) {
    return { error: "You must accept the Terms of Service and Privacy Policy." };
  }
  // A typo would silently lose the agent their client (and the client their discount).
  const referrer = referralCode ? await findReferrer(referralCode) : null;
  if (referralCode && !referrer) {
    return { error: "That referral code isn't valid. Check it with your BrandGills Consultant, or leave the field empty." };
  }
  if (await isMobileTaken(mobile)) {
    return { error: "An account with this mobile number already exists. Sign in instead, or use a different number." };
  }

  // A creator's username is theirs alone: letters and numbers only, nobody else can hold it.
  let username = "";
  if (accountType === "creator") {
    const checked = await checkUsername(usernameRaw);
    if (!checked.ok) return { error: checked.suggestions.length ? `${checked.error} You can use ${checked.suggestions.map((s) => `@${s}`).join(", ")}.` : checked.error };
    username = checked.username;
  }

  const supabase = await createClient();
  const metadata = {
    account_type: accountType,
    business_type: businessType,
    full_name: fullName || null,
    business_name: businessName || null,
    username: username || null,
    mobile,
    category: category || null,
    country,
    referral_code: referrer?.code ?? null,
    // Creator Refer & Earn: the code from a creator’s link (?by= on this page, or remembered from /r/<code>).
    creator_ref: accountType === "creator" ? creatorRef || null : null,
  };

  // DEV ONLY (SKIP_EMAIL_VERIFICATION=true in .env.local): create the account
  // already confirmed — no e-mail is sent — and sign straight in. Meant for
  // testing before an e-mail provider is connected; leave it unset in production.
  if (process.env.SKIP_EMAIL_VERIFICATION === "true") {
    const service = createAdminClient();
    const created = await service.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: metadata });
    if (created.error || !created.data.user) {
      const msg = created.error?.message ?? "Couldn't create the account.";
      return { error: /already been registered|already exists/i.test(msg) ? "An account with this e-mail already exists. Sign in instead, or use Forgot password." : msg };
    }
    // The confirm-trigger only fires on UPDATE, so move the profile out of
    // pending_verification here (brands still wait for admin approval).
    await service
      .from("profiles")
      .update({ status: accountType === "brand" ? "pending_approval" : "active" })
      .eq("id", created.data.user.id)
      .eq("status", "pending_verification");
    await welcomeNewAccount(created.data.user.id);
    const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });
    if (signInError) return { error: signInError.message };
    redirect("/");
  }

  // With BrandGills' own mailbox connected, the code is e-mailed from there (Supabase
  // only creates it), so sign-up doesn't depend on the SMTP settings in Supabase.
  if (ownMailReady()) {
    const issued = await issueSignupCode(email, password, metadata);
    if (!issued.ok) return { error: issued.error };
    redirect(`/verify-otp?email=${encodeURIComponent(email)}`);
  }

  const { data: signUp, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: metadata },
  });
  if (error) return { error: friendlyAuthError(error.message) };
  // For an e-mail that already has a confirmed account Supabase answers with
  // a fake "success" (user with no identities) and sends NO code — so the
  // person would wait on the verify screen for ever. Say so instead.
  if (signUp.user && (signUp.user.identities?.length ?? 0) === 0) {
    return { error: "An account with this e-mail already exists. Sign in instead, or use Forgot password." };
  }

  redirect(`/verify-otp?email=${encodeURIComponent(email)}`);
}

/** Terms of Service and Privacy Policy for the sign-up consent popup (read from brandgills.ai). */
export async function loadConsentDocs(): Promise<{ terms: LegalDoc | null; privacy: LegalDoc | null }> {
  const [terms, privacy] = await Promise.all([getLegalDoc("terms"), getLegalDoc("privacy")]);
  return { terms, privacy };
}

/** `discount`: "10%" or "AED 50.00" off the first membership, or "" when there's none. */
export type ReferralCheck = { ok: true; code: string; agent: string; discount: string } | { ok: false; error: string };

/** Live check for the referral code field on Register. Shows only the agent's first name and initial. */
export async function checkReferralCode(raw: string, country?: string | null): Promise<ReferralCheck> {
  const code = normalizeReferralCode(raw);
  if (code.length < 4) return { ok: false, error: "Enter the full referral code." };
  const [referrer, settings] = await Promise.all([findReferrer(code), getPlatformSettings()]);
  if (!referrer) return { ok: false, error: "We couldn't find that referral code." };
  const rule = discountRuleFor(settings, referrer.metadata);
  const has = rule.kind === "percent" ? rule.pct > 0 : rule.fixedInr > 0;
  return { ok: true, code: referrer.code, agent: referrer.name, discount: has ? referralDiscountText(rule, country) : "" };
}

/**
 * Remembers a referral link's code on this device for the days the admin set
 * (Sales → Commission rules), so it's filled in even if the visitor signs up later.
 */
export async function rememberReferralCode(raw: string): Promise<void> {
  const code = normalizeReferralCode(raw);
  if (code.length < 4 || !(await findReferrer(code))) return;
  const days = Math.max(1, Math.min(365, Number((await getPlatformSettings()).sales.referral_cookie_days) || 30));
  (await cookies()).set(REFERRAL_COOKIE, code, { maxAge: days * 86_400, path: "/", sameSite: "lax", secure: process.env.NODE_ENV === "production" });
}

/** Live check for the username field on Register: is it well-formed and free, and if not, what could be used instead. */
export async function checkUsernameAction(raw: string): Promise<UsernameCheck> {
  return checkUsername(String(raw ?? "").slice(0, 80));
}

export async function verifyOtpAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const email = String(formData.get("email") ?? "").trim();
  const token = String(formData.get("token") ?? "").trim();
  if (!email || token.length !== 6) {
    return { error: "Enter the 6-digit code sent to your email." };
  }

  const supabase = await createClient();
  let { data, error } = await supabase.auth.verifyOtp({ email, token, type: "signup" });
  // A code from "Resend" is an e-mail (magic-link) code rather than a sign-up one.
  if (error) ({ data, error } = await supabase.auth.verifyOtp({ email, token, type: "email" }));
  if (error) return { error: /expired|invalid/i.test(error.message) ? "That code is wrong or has expired. Check it, or ask for a new one." : error.message };

  // Fallback for databases where 0037_signup_country.sql hasn't run yet: copy
  // the country picked at signup onto the profile if the trigger didn't.
  const signupCountry = String(data.user?.user_metadata?.country ?? "").toUpperCase();
  if (data.user && isSupportedCountry(signupCountry)) {
    await supabase.from("profiles").update({ country: signupCountry }).eq("id", data.user.id).is("country", null);
  }
  if (data.user) await welcomeNewAccount(data.user.id);

  redirect("/");
}

// One new code per e-mail every 30 seconds from this server, so "Resend" can't be used to flood an inbox.
const recentCodes = new Map<string, number>();

export async function resendOtpAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const email = String(formData.get("email") ?? "").trim();
  if (!email) return { error: "Missing email address." };

  if (ownMailReady()) {
    const last = recentCodes.get(email.toLowerCase()) ?? 0;
    if (Date.now() - last < 30_000) return { error: "A code was just sent. Wait a few seconds, then try again." };
    recentCodes.set(email.toLowerCase(), Date.now());
    const res = await resendSignupCode(email);
    if (!res.ok) return { error: res.error };
    return { success: "A new code has been sent to your email." };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.resend({ type: "signup", email });
  if (error) return { error: friendlyAuthError(error.message) };

  return { success: "A new code has been sent to your email." };
}

// One request per e-mail per minute from this server, so the form can't be used to flood someone's inbox.
const recentResets = new Map<string, number>();

export async function forgotPasswordAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  if (!email) return { error: "Enter the email linked to your account." };
  if (!/^\S+@\S+\.\S+$/.test(email)) return { error: "Enter a valid email address." };
  const last = recentResets.get(email) ?? 0;
  if (Date.now() - last < 60_000) return { error: "A request for this email was just sent. Wait a minute, then try again." };
  recentResets.set(email, Date.now());

  const settings = await getPlatformSettings();
  // The same answer whether or not the e-mail has an account, so the form can't be used to find out who is registered.
  if (settings.general.self_password_reset) {
    const res = await sendPasswordResetLink(email);
    if (!res.ok && /rate|wait a minute/i.test(res.error)) return { error: res.error };
    return { success: "If that email is registered, a reset link is on its way. Check your inbox (and spam folder)." };
  }

  // Resets are approved by an admin: tell them, and they reset it from the user's page in one click.
  // (generateLink only looks the account up here; nothing is sent.)
  const admin = createAdminClient();
  const { data } = await admin.auth.admin.generateLink({ type: "recovery", email });
  const userId = data?.user?.id;
  if (userId) {
    const [{ data: profile }, { data: admins }] = await Promise.all([
      admin.from("profiles").select("full_name, business_name, username, account_type").eq("id", userId).maybeSingle(),
      admin.from("profiles").select("id").eq("account_type", "admin").limit(50),
    ]);
    const p = (profile ?? {}) as { full_name?: string | null; business_name?: string | null; username?: string | null; account_type?: string };
    const who = p.full_name || p.business_name || p.username || email;
    for (const a of (admins ?? []) as { id: string }[]) {
      await notifyProfile(a.id, {
        category: "support",
        title: "Password reset requested",
        sub: `${who} (${p.account_type ?? "account"}, ${email}) asked to reset their password.`,
        link: `/admin/users/${userId}`,
      });
    }
  }
  return { success: "Request sent. BrandGills will e-mail you a reset link or a new password once it is approved." };
}

export async function logoutAction() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
