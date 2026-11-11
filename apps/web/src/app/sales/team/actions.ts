"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth/require-role";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSalesContext } from "@/lib/sales-portal";
import { ENGAGEMENTS, emailAgentLogin, newReferralCode, oneTimePassword, type Engagement } from "@/lib/sales-agents";
import { MUST_CHANGE_PASSWORD, mustChangePassword } from "@/lib/first-login";
import { isSupportedCountry } from "@/lib/currency";
import { AGENT_LANGUAGES } from "@/lib/languages";
import { checkMobile } from "@/lib/phone";
import { isMobileTaken } from "@/lib/mobile";
import { notifyUser } from "@/lib/admin/notify";

// Sales → My Team: a sales member adds an agent under themselves or anyone
// in their own downline. The agent is a normal Sales Team account on the
// admin's standard commission (the sponsor's own rate never changes), gets a
// one-time password by e-mail and must set their own password on first
// sign-in. Privileged writes use the service role after the checks below.

export type AgentField =
  | "name"
  | "email"
  | "phone"
  | "dob"
  | "gender"
  | "photo"
  | "line1"
  | "city"
  | "state"
  | "country"
  | "sponsorId"
  | "joining"
  | "type"
  | "emergencyPhone";

export type AddAgentState =
  | { ok: false; error: string; field?: AgentField }
  | {
      ok: true;
      agentId: string;
      name: string;
      email: string;
      sponsorName: string;
      /** False when the e-mail couldn't be sent — then `otp` is shown to the sponsor once. */
      emailed: boolean;
      otp?: string;
      notes: string[];
    }
  | undefined;

const GENDERS = ["Female", "Male", "Other"];
const EXPERIENCE = ["New to sales", "1–2 years", "3–5 years", "5+ years"];
const MAX_PHOTO = 5 * 1024 * 1024;

const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));

export async function addTeamAgent(_prev: AddAgentState, fd: FormData): Promise<AddAgentState> {
  const me = await requireRole("sales");
  const str = (k: string, max = 120) => String(fd.get(k) ?? "").trim().slice(0, max);
  const fail = (error: string, field?: AgentField): AddAgentState => ({ ok: false, error, field });

  const name = str("name");
  const email = str("email", 254).toLowerCase();
  let phone = str("phone", 30);
  const dob = str("dob", 10);
  const gender = str("gender", 20);
  const line1 = str("line1", 160);
  const line2 = str("line2", 160);
  const city = str("city", 80);
  const state = str("state", 80);
  const country = str("country", 2).toUpperCase();
  const postal = str("postal", 20);
  const sponsorId = str("sponsorId", 40);
  const territory = str("territory", 120);
  const joining = str("joining", 10);
  const engagement = str("type", 20) as Engagement;
  const experience = str("experience", 30);
  const languages = fd
    .getAll("languages")
    .map(String)
    .filter((l) => (AGENT_LANGUAGES as readonly string[]).includes(l));
  const emergencyName = str("emergencyName");
  const emergencyRelation = str("emergencyRelation", 60);
  let emergencyPhone = str("emergencyPhone", 30);
  const notes = str("notes", 1000);
  const photo = fd.get("photo");

  if (!name) return fail("Enter the agent's full name.", "name");
  if (!/^\S+@\S+\.\S+$/.test(email)) return fail("Enter a valid e-mail — the login details go here.", "email");
  if (dob && (!isDate(dob) || dob >= new Date().toISOString().slice(0, 10))) return fail("Enter a valid date of birth.", "dob");
  if (gender && !GENDERS.includes(gender)) return fail("Choose a gender from the list.", "gender");
  if (!line1) return fail("Enter the address.", "line1");
  if (!city) return fail("Enter the city.", "city");
  if (!state) return fail("Enter the state or emirate.", "state");
  if (!isSupportedCountry(country)) return fail("Choose a country from the list.", "country");
  // The numbers must fit the country picked (right code, right length); they are saved with the dial code.
  const mobile = checkMobile(country, phone);
  if (!mobile.ok) return fail(mobile.error, "phone");
  phone = mobile.full;
  if (!isDate(joining)) return fail("Enter the joining date.", "joining");
  // A day of slack: the member's calendar day can be a day ahead of or behind the server's.
  if (joining < new Date(Date.now() - 86_400_000).toISOString().slice(0, 10)) return fail("The joining date can't be in the past.", "joining");
  if (!(engagement in ENGAGEMENTS)) return fail("Choose how they'll work with you.", "type");
  if (emergencyPhone) {
    const emergency = checkMobile(country, emergencyPhone);
    if (!emergency.ok) return fail(emergency.error, "emergencyPhone");
    emergencyPhone = emergency.full;
  }
  const photoFile = photo instanceof File && photo.size > 0 ? photo : null;
  if (photoFile && !photoFile.type.startsWith("image/")) return fail("The photo must be an image.", "photo");
  if (photoFile && photoFile.size > MAX_PHOTO) return fail("The photo must be under 5 MB.", "photo");

  // The sponsor must be the viewer or someone active in their own downline.
  const ctx = await getSalesContext(me);
  const sponsor = sponsorId === me.id ? { id: me.id, name: me.full_name || "You", status: me.status } : ctx.team.find((t) => t.id === sponsorId);
  if (!sponsor) return fail("Choose someone from your own team to report to.", "sponsorId");
  if (sponsor.status !== "active") return fail(`${sponsor.name} isn't active, so no one can be added under them.`, "sponsorId");
  if (await isMobileTaken(phone)) return fail("Another account already uses this mobile number.", "phone");

  const service = createAdminClient();
  const otp = oneTimePassword();
  const created = await service.auth.admin.createUser({
    email,
    password: otp,
    email_confirm: true,
    user_metadata: { full_name: name, mobile: phone, country },
    app_metadata: { [MUST_CHANGE_PASSWORD]: true },
  });
  if (created.error || !created.data.user) {
    const msg = created.error?.message ?? "Couldn't create the account.";
    return /already been registered|already exists|already registered/i.test(msg) ? fail("An account with this e-mail already exists.", "email") : fail(msg);
  }
  const userId = created.data.user.id;

  // The signup trigger made a plain profile; turn it into an active Sales
  // Team account with its own referral code under the chosen sponsor.
  let setupError: string | null = null;
  for (let i = 0; i < 5; i++) {
    const { error } = await service
      .from("profiles")
      .update({
        account_type: "sales",
        status: "active",
        full_name: name,
        mobile: phone,
        country,
        referral_code: newReferralCode(name, i),
        referred_by: sponsor.id,
        sales_commission_pct: null,
      })
      .eq("id", userId);
    setupError = error ? error.message : null;
    if (!error || error.code !== "23505") break;
  }
  if (setupError) {
    // Don't leave a half-made login behind.
    await service.auth.admin.deleteUser(userId);
    return fail(`Couldn't set up the account: ${setupError}`);
  }

  const notesOut: string[] = [];
  let photoUrl: string | null = null;
  if (photoFile) {
    const ext = (photoFile.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
    const path = `${userId}/photo-${Date.now()}.${ext}`;
    const { error } = await service.storage.from("sales-media").upload(path, photoFile, { contentType: photoFile.type, upsert: true });
    if (error) notesOut.push("The photo couldn't be uploaded — they can add one later.");
    else photoUrl = service.storage.from("sales-media").getPublicUrl(path).data.publicUrl;
  }

  const { error: detailsError } = await service.from("sales_agent_details").insert({
    profile_id: userId,
    added_by: me.id,
    email,
    photo_url: photoUrl,
    date_of_birth: dob || null,
    gender: gender || null,
    address_line1: line1,
    address_line2: line2 || null,
    city,
    state,
    country,
    postal_code: postal || null,
    territory: territory || null,
    engagement,
    joining_date: joining,
    experience: EXPERIENCE.includes(experience) ? experience : null,
    languages,
    emergency_name: emergencyName || null,
    emergency_relation: emergencyRelation || null,
    emergency_phone: emergencyPhone || null,
    notes: notes || null,
  });
  if (detailsError) {
    console.error("sales_agent_details insert failed:", detailsError.message);
    notesOut.push("The account is ready, but the address and other details couldn't be saved yet.");
  }

  const mail = await emailAgentLogin({ to: email, name, otp, addedBy: me.full_name || "Your sponsor" });
  if (mail.sent) {
    if (!detailsError) await service.from("sales_agent_details").update({ login_sent_at: new Date().toISOString() }).eq("profile_id", userId);
  } else {
    console.error("Agent login e-mail failed:", mail.error);
  }

  if (sponsor.id !== me.id) {
    await notifyUser(sponsor.id, {
      category: "account",
      title: "New agent in your team",
      sub: `${me.full_name || "Your upline"} added ${name} under you.`,
      link: "/sales/team",
    });
  }

  revalidatePath("/sales/team");
  revalidatePath("/sales/dashboard");
  return {
    ok: true,
    agentId: userId,
    name,
    email,
    sponsorName: sponsor.id === me.id ? "you" : sponsor.name,
    emailed: mail.sent,
    otp: mail.sent ? undefined : otp,
    notes: notesOut,
  };
}

export type ResendState = { ok: true; emailed: boolean; otp?: string; email: string } | { ok: false; error: string } | undefined;

/** A new one-time password for an agent in your downline who hasn't signed in yet. */
export async function resendAgentLogin(agentId: string): Promise<ResendState> {
  const me = await requireRole("sales");
  const ctx = await getSalesContext(me);
  const agent = ctx.team.find((t) => t.id === agentId);
  if (!agent) return { ok: false, error: "That agent isn't in your team." };

  const service = createAdminClient();
  const { data } = await service.auth.admin.getUserById(agentId);
  const user = data.user;
  if (!user?.email) return { ok: false, error: "Agent not found." };
  if (!mustChangePassword(user.app_metadata)) return { ok: false, error: `${agent.name} has already signed in and set their own password.` };

  const otp = oneTimePassword();
  const { error } = await service.auth.admin.updateUserById(agentId, { password: otp, app_metadata: { [MUST_CHANGE_PASSWORD]: true } });
  if (error) return { ok: false, error: error.message };

  const mail = await emailAgentLogin({ to: user.email, name: agent.name, otp, addedBy: me.full_name || "Your sponsor", resent: true });
  if (mail.sent) await service.from("sales_agent_details").update({ login_sent_at: new Date().toISOString() }).eq("profile_id", agentId);
  else console.error("Agent login e-mail failed:", mail.error);

  revalidatePath("/sales/team");
  return { ok: true, emailed: mail.sent, otp: mail.sent ? undefined : otp, email: user.email };
}
