import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { notifyProfile, type NotifyInput } from "@/lib/notify";
import { getTrialPlans, isTrialPlanName, runTrialJobs } from "@/lib/trial";

// The daily reminders (run by /api/cron/reminders). Each one is recorded in
// email_reminders (migration 0075) before it goes out, so a person never gets
// the same reminder twice.

type Db = ReturnType<typeof createAdminClient>;
const DAY = 86_400_000;
const isoDay = (d: Date) => d.toISOString().slice(0, 10);
const nice = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
const portal = (type: string | null | undefined) => (type === "creator" ? "creator" : type === "sales" ? "sales" : "brand");

/** Claims the reminder (true = not sent before, send it now). */
async function claim(db: Db, profileId: string, key: string): Promise<boolean> {
  const { error } = await db.from("email_reminders").insert({ profile_id: profileId, reminder_key: key });
  return !error;
}

async function remind(db: Db, profileId: string, key: string, n: NotifyInput): Promise<boolean> {
  if (!(await claim(db, profileId, key))) return false;
  await notifyProfile(profileId, n);
  return true;
}

async function memberships(db: Db, now: Date): Promise<number> {
  let sent = 0;
  const trialPlans = await getTrialPlans();
  const windows: { from: number; to: number; tag: string }[] = [
    { from: 6 * DAY, to: 7 * DAY, tag: "7d" },
    { from: 2 * DAY, to: 3 * DAY, tag: "3d" },
    { from: 0, to: DAY, tag: "1d" },
    { from: -DAY, to: 0, tag: "ended" },
  ];
  for (const w of windows) {
    const { data } = await db
      .from("profiles")
      .select("id, account_type, membership_plan, membership_expires_at")
      .not("membership_plan", "is", null)
      .gte("membership_expires_at", new Date(now.getTime() + w.from).toISOString())
      .lt("membership_expires_at", new Date(now.getTime() + w.to).toISOString())
      .limit(1000);
    for (const p of (data ?? []) as { id: string; account_type: string; membership_plan: string; membership_expires_at: string }[]) {
      const ends = nice(p.membership_expires_at);
      const link = `/${portal(p.account_type)}/${p.account_type === "creator" ? "wallet" : "membership"}`;
      // Free trials (Admin → Trial Version): 3 days before, the last day and when it ends — with the plans.
      const trial = isTrialPlanName(p.membership_plan);
      if (trial ? w.tag === "7d" : w.tag === "3d") continue;
      if (trial) {
        // Each trial reminder can be switched off on Admin → Trial Version.
        const rem = Object.values(trialPlans).find((t) => t?.name === p.membership_plan)?.config.remind;
        if (rem && ((w.tag === "3d" && !rem.d3) || (w.tag === "1d" && !rem.last) || (w.tag === "ended" && !rem.end))) continue;
        const t: NotifyInput =
          w.tag === "ended"
            ? {
                category: "payment",
                title: "Your free trial has ended",
                sub: "Pick a plan to keep everything you were using.",
                link,
                eyebrow: "Free trial",
                emailSubject: "Your BrandGills free trial has ended",
                emailBody: `Your free trial ended on ${ends}. Your account and everything you created are still here — choose a plan to keep using the features that came with the trial.`,
                ctaLabel: "See plans",
              }
            : {
                category: "payment",
                title: `Your free trial ends ${w.tag === "1d" ? "tomorrow" : "in 3 days"}`,
                sub: `It ends on ${ends}. Pick a plan to keep going without a break.`,
                link,
                eyebrow: "Free trial",
                emailSubject: `Your BrandGills free trial ends ${w.tag === "1d" ? "tomorrow" : "in 3 days"}`,
                emailBody: `Your free trial ends on ${ends}. Choose a plan before then to keep the features you've been using, without a break.`,
                details: [{ label: "Ends on", value: ends }],
                ctaLabel: "See plans",
              };
        if (await remind(db, p.id, `trial-${w.tag}:${p.membership_expires_at.slice(0, 10)}`, t)) sent++;
        continue;
      }
      const n: NotifyInput =
        w.tag === "ended"
          ? {
              category: "payment",
              title: `Your ${p.membership_plan} membership has ended`,
              sub: "Renew it to keep your plan's features and prices.",
              link,
              emailSubject: `Your ${p.membership_plan} membership has ended`,
              emailBody: `Your ${p.membership_plan} membership ended on ${ends}. Your account is still here, but the features and prices that came with the plan are no longer active.\n\nYou can renew it at any time and pick up where you left off.`,
              details: [
                { label: "Plan", value: p.membership_plan },
                { label: "Ended on", value: ends },
              ],
              ctaLabel: "Renew membership",
            }
          : {
              category: "payment",
              title: `Your ${p.membership_plan} membership ends ${w.tag === "1d" ? "tomorrow" : "in 7 days"}`,
              sub: `It ends on ${ends}. Renew to keep your plan without a break.`,
              link,
              emailSubject: `Your ${p.membership_plan} membership ends ${w.tag === "1d" ? "tomorrow" : "in 7 days"}`,
              emailBody: `Your ${p.membership_plan} membership ends on ${ends}. Renew before then to keep your plan's features and prices without a break.`,
              details: [
                { label: "Plan", value: p.membership_plan },
                { label: "Ends on", value: ends },
              ],
              ctaLabel: "Renew membership",
            };
      if (await remind(db, p.id, `membership-${w.tag}:${p.membership_expires_at.slice(0, 10)}`, n)) sent++;
    }
  }
  return sent;
}

async function credits(db: Db, now: Date): Promise<number> {
  let sent = 0;
  // Credits that expire within the next 7 days.
  const { data } = await db
    .from("credit_transactions")
    .select("profile_id, expires_at")
    .eq("direction", "credit")
    .gte("expires_at", now.toISOString())
    .lt("expires_at", new Date(now.getTime() + 7 * DAY).toISOString())
    .limit(2000);
  const soonest = new Map<string, string>();
  for (const r of (data ?? []) as { profile_id: string; expires_at: string }[]) {
    const cur = soonest.get(r.profile_id);
    if (!cur || r.expires_at < cur) soonest.set(r.profile_id, r.expires_at);
  }
  if (soonest.size) {
    const { data: people } = await db.from("profiles").select("id, account_type, credits").in("id", [...soonest.keys()]).gt("credits", 0);
    for (const p of (people ?? []) as { id: string; account_type: string; credits: number }[]) {
      const on = nice(soonest.get(p.id)!);
      if (
        await remind(db, p.id, `credits-expiring:${soonest.get(p.id)!.slice(0, 10)}`, {
          category: "payment",
          title: "Some of your credits expire soon",
          sub: `Unused credits from an earlier pack expire on ${on}.`,
          link: `/${portal(p.account_type)}/wallet`,
          emailSubject: "Some of your BrandGills credits expire soon",
          emailBody: `Some of the credits in your account expire on ${on}. Use them before then so they don't go to waste.`,
          details: [
            { label: "Credits in your account", value: String(p.credits) },
            { label: "First expiry", value: on },
          ],
          ctaLabel: "Use my credits",
        })
      )
        sent++;
    }
  }
  // Running low: two credits or fewer (once a month at most).
  const month = isoDay(now).slice(0, 7);
  const { data: low } = await db.from("profiles").select("id, account_type, credits").in("account_type", ["creator", "brand", "agency"]).gt("credits", 0).lte("credits", 2).limit(1000);
  for (const p of (low ?? []) as { id: string; account_type: string; credits: number }[]) {
    if (
      await remind(db, p.id, `credits-low:${month}`, {
        category: "payment",
        title: "You're running low on credits",
        sub: `You have ${p.credits} credit${p.credits === 1 ? "" : "s"} left.`,
        link: `/${portal(p.account_type)}/wallet`,
        emailSubject: "You're running low on BrandGills credits",
        emailBody: `You have ${p.credits} credit${p.credits === 1 ? "" : "s"} left. Top up now so unlocking profiles and using the AI tools isn't interrupted.`,
        ctaLabel: "Buy credits",
      })
    )
      sent++;
  }
  return sent;
}

async function deliverables(db: Db, now: Date): Promise<number> {
  let sent = 0;
  const tomorrow = isoDay(new Date(now.getTime() + DAY));
  const yesterday = isoDay(new Date(now.getTime() - DAY));
  const { data } = await db
    .from("deliverables")
    .select("id, type, due_date, status, collaboration_id, collaborations(creator_id, brand_id, campaigns(title))")
    .in("status", ["pending", "revision_requested"])
    .in("due_date", [tomorrow, yesterday])
    .limit(1000);
  type Row = { id: string; type: string; due_date: string; collaboration_id: string; collaborations: { creator_id: string; brand_id: string; campaigns: { title: string } | null } | null };
  for (const d of (data ?? []) as unknown as Row[]) {
    const c = d.collaborations;
    if (!c) continue;
    const what = c.campaigns?.title ?? "your collaboration";
    const due = nice(d.due_date);
    if (d.due_date === tomorrow) {
      if (
        await remind(db, c.creator_id, `deliverable-due:${d.id}`, {
          category: "collaboration",
          title: `${d.type} is due tomorrow`,
          sub: `For "${what}", due ${due}.`,
          link: `/creator/collaborations/${d.collaboration_id}`,
          emailSubject: `Reminder: ${d.type} is due tomorrow`,
          emailBody: `Your ${d.type} for "${what}" is due tomorrow. Submit it on time so the brand can review it and your payment isn't held up.`,
          details: [
            { label: "Deliverable", value: d.type },
            { label: "Campaign", value: what },
            { label: "Due", value: due },
          ],
          ctaLabel: "Submit deliverable",
        })
      )
        sent++;
    } else {
      const overdue: NotifyInput = {
        category: "collaboration",
        title: `${d.type} is overdue`,
        sub: `It was due ${due} for "${what}".`,
        link: `/creator/collaborations/${d.collaboration_id}`,
        emailSubject: `${d.type} is overdue`,
        emailBody: `The ${d.type} for "${what}" was due on ${due} and hasn't been submitted yet. Please submit it as soon as you can, or message the brand if you need more time.`,
        details: [
          { label: "Deliverable", value: d.type },
          { label: "Campaign", value: what },
          { label: "Was due", value: due },
        ],
        ctaLabel: "Submit deliverable",
      };
      if (await remind(db, c.creator_id, `deliverable-overdue:${d.id}`, overdue)) sent++;
      if (
        await remind(db, c.brand_id, `deliverable-overdue:${d.id}`, {
          ...overdue,
          sub: `The creator hasn't submitted it yet (due ${due}).`,
          link: `/brand/collaborations/${d.collaboration_id}`,
          emailBody: `The creator hasn't submitted the ${d.type} for "${what}" yet. It was due on ${due}. You can message them from the collaboration page.`,
          ctaLabel: "Open the collaboration",
        })
      )
        sent++;
    }
  }
  return sent;
}

async function campaignDeadlines(db: Db, now: Date): Promise<number> {
  let sent = 0;
  const inTwoDays = isoDay(new Date(now.getTime() + 2 * DAY));
  const { data } = await db.from("campaigns").select("id, brand_id, title, application_deadline").eq("application_deadline", inTwoDays).in("status", ["published", "applications_open"]).limit(500);
  for (const c of (data ?? []) as { id: string; brand_id: string; title: string; application_deadline: string }[]) {
    const { count } = await db.from("campaign_applications").select("id", { count: "exact", head: true }).eq("campaign_id", c.id).in("status", ["applied", "under_review"]);
    const waiting = count ?? 0;
    if (
      await remind(db, c.brand_id, `campaign-deadline:${c.id}`, {
        category: "campaign",
        title: `Applications for "${c.title}" close in 2 days`,
        sub: waiting ? `${waiting} application${waiting === 1 ? " is" : "s are"} waiting for your review.` : "No applications are waiting right now.",
        link: "/brand/campaigns/applications",
        emailSubject: `Applications for "${c.title}" close in 2 days`,
        emailBody: `Applications for "${c.title}" close on ${nice(c.application_deadline)}. ${waiting ? `${waiting} application${waiting === 1 ? " is" : "s are"} waiting for your review, so now is a good time to pick your creators.` : "No applications are waiting right now. Inviting creators directly can help fill your slots."}`,
        details: [
          { label: "Campaign", value: c.title },
          { label: "Applications close", value: nice(c.application_deadline) },
          { label: "Waiting for review", value: String(waiting) },
        ],
        ctaLabel: "Review applications",
      })
    )
      sent++;
  }
  return sent;
}

async function unfinishedProfiles(db: Db, now: Date): Promise<number> {
  let sent = 0;
  const { data } = await db
    .from("profiles")
    .select("id, account_type, full_name, business_name")
    .in("account_type", ["creator", "brand"])
    .eq("status", "active")
    .gte("created_at", new Date(now.getTime() - 4 * DAY).toISOString())
    .lt("created_at", new Date(now.getTime() - 2 * DAY).toISOString())
    .limit(1000);
  for (const p of (data ?? []) as { id: string; account_type: string }[]) {
    const creator = p.account_type === "creator";
    const { data: extra } = creator
      ? await db.from("creator_profiles").select("bio, categories").eq("profile_id", p.id).maybeSingle()
      : await db.from("brand_profiles").select("description, logo_url").eq("profile_id", p.id).maybeSingle();
    const e = (extra ?? {}) as { bio?: string | null; categories?: string[] | null; description?: string | null; logo_url?: string | null };
    const done = creator ? !!e.bio && (e.categories?.length ?? 0) > 0 : !!e.description && !!e.logo_url;
    if (done) continue;
    if (
      await remind(db, p.id, "profile-incomplete", {
        category: "account",
        title: "Finish setting up your profile",
        sub: creator ? "Add a short bio and your categories so brands can find you." : "Add your logo and a short description so creators know who you are.",
        link: creator ? "/creator/profile/edit" : "/brand/profile/edit",
        emailSubject: "Finish setting up your BrandGills profile",
        emailBody: creator
          ? "Your account is ready, but your profile is still missing a few details. Creators with a bio and categories show up in more brand searches and get more invites."
          : "Your account is ready, but your profile is still missing a few details. Brands with a logo and a short description get more applications from creators.",
        ctaLabel: "Complete my profile",
      })
    )
      sent++;
  }
  return sent;
}

/**
 * Service-based campaigns (migration 0109): the brand hasn't shared the access 2 days into
 * the deal, or the creator hasn't confirmed it 2 days after it was shared. A nudge only:
 * the creator's delivery time never starts on its own.
 */
async function serviceAccess(db: Db, now: Date): Promise<number> {
  let sent = 0;
  const twoDays = new Date(now.getTime() - 2 * DAY).toISOString();
  const open = ["escrow_funded", "content_creation", "accepted", "agreement", "negotiation"];
  // Shared but not confirmed by the creator.
  const { data: waiting, error } = await db
    .from("collaborations")
    .select("id, creator_id, brand_id, stage, product_shipped_at, product_received_at, service_access")
    .not("service_access", "is", null)
    .is("product_received_at", null)
    .lt("product_shipped_at", twoDays)
    .limit(500);
  if (error) return 0;
  for (const c of waiting ?? []) {
    if (!open.includes(String(c.stage))) continue;
    if (await remind(db, c.creator_id, `svc-confirm:${c.id}`, { category: "collaboration", title: "Did the service access work?", sub: "Tap Received in your deal chat once you can use it. Your delivery time starts then.", link: `/creator/chat/${c.id}` })) sent++;
  }
  // Service campaigns whose access the brand hasn't shared yet.
  const { data: camps } = await db.from("campaigns").select("id").eq("execution_mode", "remote").eq("eligibility->deadline_rule->>from", "service").limit(1000);
  const ids = (camps ?? []).map((c) => c.id);
  if (!ids.length) return sent;
  const { data: pending } = await db
    .from("collaborations")
    .select("id, brand_id, stage, created_at, service_access")
    .in("campaign_id", ids)
    .is("service_access", null)
    .in("stage", ["escrow_funded", "content_creation"])
    .lt("created_at", twoDays)
    .limit(500);
  for (const c of pending ?? []) {
    if (await remind(db, c.brand_id, `svc-share:${c.id}`, { category: "collaboration", title: "Share the service access", sub: "Your creator is waiting for the link and login to start.", link: `/brand/chat/${c.id}` })) sent++;
  }
  return sent;
}

export async function runDailyReminders(): Promise<Record<string, number | string>> {
  const db = createAdminClient();
  const now = new Date();
  const out: Record<string, number | string> = {};
  const jobs: [string, (db: Db, now: Date) => Promise<number>][] = [
    ["memberships", memberships],
    ["credits", credits],
    ["deliverables", deliverables],
    ["campaignDeadlines", campaignDeadlines],
    ["unfinishedProfiles", unfinishedProfiles],
    ["trials", (d) => runTrialJobs(d)],
    ["serviceAccess", serviceAccess],
  ];
  for (const [name, job] of jobs) {
    try {
      out[name] = await job(db, now);
    } catch (e) {
      out[name] = e instanceof Error ? e.message : "failed";
    }
  }
  return out;
}
