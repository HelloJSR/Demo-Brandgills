import { createClient } from "@/lib/supabase/server";
import { findStaleAccounts } from "@/lib/social-health";
import { kitSlug } from "@/lib/media-kit-link";
import { plainText } from "@/lib/markdown-lite";
import type { IconName } from "@/components/icons/Icon";

// Creator → Reports → Profile Health: every part of a creator's profile that
// brands look at, checked against what's stored, with a weighted score and the
// fixes that would help most. Read-only; nothing here changes data.

export type HealthStatus = "done" | "warn" | "missing";

export interface HealthCheck {
  key: string;
  label: string;
  status: HealthStatus;
  /** What we found, in plain words. */
  detail: string;
  /** How much it matters to brands (relative). */
  weight: number;
  href: string;
  cta: string;
}

export interface HealthGroup {
  key: string;
  title: string;
  icon: IconName;
  checks: HealthCheck[];
  /** 0–100 for this group. */
  score: number;
}

export interface ProfileHealth {
  score: number;
  grade: "Excellent" | "Good" | "Needs work" | "Getting started";
  groups: HealthGroup[];
  /** The fixes with the biggest impact, best first. */
  priorities: HealthCheck[];
  done: number;
  total: number;
}

const EDIT = "/creator/profile/edit";

function gradeFor(score: number): ProfileHealth["grade"] {
  if (score >= 85) return "Excellent";
  if (score >= 65) return "Good";
  if (score >= 40) return "Needs work";
  return "Getting started";
}

const credit = (s: HealthStatus) => (s === "done" ? 1 : s === "warn" ? 0.5 : 0);
const scoreOf = (checks: HealthCheck[]) => {
  const total = checks.reduce((n, c) => n + c.weight, 0);
  return total ? Math.round((checks.reduce((n, c) => n + c.weight * credit(c.status), 0) / total) * 100) : 0;
};

export async function getProfileHealth(creatorId: string, username: string | null): Promise<ProfileHealth> {
  const supabase = await createClient();
  const [{ data: cp }, { data: socials }, { count: portfolioCount }, { data: services }] = await Promise.all([
    supabase.from("creator_profiles").select("*").eq("profile_id", creatorId).maybeSingle(),
    // "*" so this keeps working before ownership_verified (migration 0054) exists.
    supabase.from("social_accounts").select("*").eq("creator_id", creatorId),
    supabase.from("portfolio_items").select("id", { count: "exact", head: true }).eq("creator_id", creatorId),
    supabase.from("creator_services").select("id, description").eq("creator_id", creatorId),
  ]);

  const p = (cp ?? {}) as Record<string, unknown>;
  const str = (k: string) => (typeof p[k] === "string" ? (p[k] as string).trim() : "");
  const arr = (k: string) => (Array.isArray(p[k]) ? (p[k] as unknown[]) : []);
  const accounts = (socials ?? []) as { platform: string; last_synced_at: string | null; ownership_verified?: boolean; followers?: number }[];
  const packages = services ?? [];
  const about = plainText(str("about"));
  const stale = findStaleAccounts(accounts, Date.now());
  const verifiedAccounts = accounts.filter((a) => a.ownership_verified).length;
  const portfolio = portfolioCount ?? 0;
  const verification = str("verification_status") || "unverified";
  const hasAudience = p.gender_female_pct != null || arr("age_bands").length > 0 || arr("top_cities").length > 0;
  const audienceParts = [p.gender_female_pct != null, arr("age_bands").length > 0, arr("top_cities").length > 0].filter(Boolean).length;

  const c = (key: string, label: string, status: HealthStatus, detail: string, weight: number, href: string, cta: string): HealthCheck => ({ key, label, status, detail, weight, href, cta });

  const groups: Omit<HealthGroup, "score">[] = [
    {
      key: "basics",
      title: "Profile basics",
      icon: "creators",
      checks: [
        c("photo", "Profile photo", str("avatar_url") ? "done" : "missing", str("avatar_url") ? "Your photo is set." : "Profiles with a face get noticed far more often.", 3, EDIT, "Add photo"),
        c("cover", "Cover banner", str("cover_url") ? "done" : "missing", str("cover_url") ? "Your cover banner is set." : "A banner makes your profile and Media Kit look finished.", 1, EDIT, "Add banner"),
        c("bio", "Short bio", str("bio") ? "done" : "missing", str("bio") ? "Shown under your name everywhere." : "One line that tells brands what you do.", 2, EDIT, "Write bio"),
        c(
          "about",
          "About section",
          about.length >= 300 ? "done" : about.length > 0 ? "warn" : "missing",
          about.length >= 300 ? `${about.length} characters — detailed and clear.` : about.length > 0 ? `${about.length} characters — aim for 300+ with your niche, audience and past brands.` : "Brands read this before they invite you.",
          3,
          EDIT,
          about ? "Expand" : "Write About",
        ),
        c(
          "niche",
          "Niche / categories",
          arr("categories").length >= 2 ? "done" : arr("categories").length === 1 ? "warn" : "missing",
          arr("categories").length ? `${arr("categories").length} selected — brands filter creators by these.` : "Brands search by niche — add up to 5.",
          3,
          EDIT,
          "Add niches",
        ),
        c("languages", "Languages", arr("languages").length ? "done" : "missing", arr("languages").length ? `${arr("languages").length} language${arr("languages").length === 1 ? "" : "s"} listed.` : "Add the languages you create content in.", 1, EDIT, "Add languages"),
        c("location", "City / location", str("location") ? "done" : "missing", str("location") ? `${str("location")} — used to show you nearby campaigns.` : "Needed to show you campaigns near you.", 2, EDIT, "Add city"),
      ],
    },
    {
      key: "reach",
      title: "Reach & trust",
      icon: "shield",
      checks: [
        c(
          "socials",
          "Connected social accounts",
          accounts.length >= 2 ? "done" : accounts.length === 1 ? "warn" : "missing",
          accounts.length ? `${accounts.length} platform${accounts.length === 1 ? "" : "s"} connected.` : "Brands can't see your reach until you connect a platform.",
          4,
          "/creator/social",
          accounts.length ? "Add more" : "Connect",
        ),
        c(
          "ownership",
          "Verified channel ownership",
          verifiedAccounts > 0 ? "done" : accounts.length ? "warn" : "missing",
          verifiedAccounts > 0 ? `${verifiedAccounts} account${verifiedAccounts === 1 ? "" : "s"} verified as yours.` : "Connect Instagram, Facebook or YouTube with its verified login.",
          3,
          "/creator/social",
          "Verify",
        ),
        c(
          "fresh",
          "Up-to-date stats",
          !accounts.length ? "missing" : stale.length ? "warn" : "done",
          !accounts.length ? "No stats yet." : stale.length ? `${stale.map((s) => s.platform).join(", ")} need${stale.length === 1 ? "s" : ""} a refresh.` : "All connected accounts synced recently.",
          2,
          "/creator/social",
          "Sync now",
        ),
        c(
          "verified",
          "Identity verification",
          p.verified ? "done" : verification === "pending" ? "warn" : "missing",
          p.verified ? "Verified — you have the blue tick." : verification === "pending" ? "Submitted — waiting for BrandGills review." : verification === "rejected" ? "Your documents were rejected — please upload them again." : "Verified creators are trusted and shortlisted more.",
          3,
          EDIT,
          p.verified ? "View" : "Get verified",
        ),
      ],
    },
    {
      key: "commercial",
      title: "Rates & availability",
      icon: "wallet",
      checks: [
        c(
          "packages",
          "Services & packages",
          packages.length >= 3 ? "done" : packages.length > 0 ? "warn" : "missing",
          packages.length ? `${packages.length} package${packages.length === 1 ? "" : "s"} on your rate card${packages.length < 3 ? " — 3+ gives brands options." : "."}` : "Brands want to see what you offer and at what price.",
          4,
          "/creator/media-kit",
          packages.length ? "Add more" : "Add package",
        ),
        c(
          "described",
          "Package descriptions",
          !packages.length ? "missing" : packages.every((s) => (s.description ?? "").trim()) ? "done" : "warn",
          !packages.length ? "Add a package first." : packages.every((s) => (s.description ?? "").trim()) ? "Every package explains what's included." : `${packages.filter((s) => !(s.description ?? "").trim()).length} package(s) without a description.`,
          1,
          "/creator/media-kit",
          "Describe",
        ),
        c("price", "Starting price", p.price_from ? "done" : "missing", p.price_from ? "Shown on your card in Discovery." : "Your starting price appears on your creator card.", 2, EDIT, "Set price"),
        c(
          "availability",
          "Availability",
          str("availability") === "Available" ? "done" : str("availability") ? "warn" : "missing",
          str("availability") === "Available" ? "Open to new collaborations." : str("availability") ? `Set to "${str("availability")}" — brands may skip you.` : "Let brands know you're open to work.",
          2,
          EDIT,
          "Update",
        ),
        c("public", "Public profile", p.is_public === false ? "missing" : "done", p.is_public === false ? "Hidden from Discovery and AI recommendations." : "Visible in Discovery and recommendations.", 3, EDIT, "Make public"),
      ],
    },
    {
      key: "showcase",
      title: "Showcase",
      icon: "image",
      checks: [
        c(
          "portfolio",
          "Portfolio",
          portfolio >= 3 ? "done" : portfolio > 0 ? "warn" : "missing",
          portfolio ? `${portfolio} past project${portfolio === 1 ? "" : "s"}${portfolio < 3 ? " — 3+ builds trust." : "."}` : "Show the brand work you've already done.",
          3,
          "/creator/portfolio",
          portfolio ? "Add more" : "Add work",
        ),
        c(
          "audience",
          "Audience insights",
          audienceParts >= 2 ? "done" : hasAudience ? "warn" : "missing",
          audienceParts >= 2 ? "Brands can see who you reach." : hasAudience ? "Add gender split, age bands and top cities." : "Add who your audience is — gender, age and cities.",
          2,
          EDIT,
          "Add insights",
        ),
        c("certs", "Certifications", arr("certifications").length ? "done" : "missing", arr("certifications").length ? `${arr("certifications").length} certification(s) listed.` : "Courses, awards or press mentions add credibility.", 1, EDIT, "Add"),
        c(
          "kit",
          "Shareable Media Kit",
          kitSlug(username) && p.is_public !== false ? "done" : "missing",
          kitSlug(username) && p.is_public !== false ? "Your public Media Kit link is live." : "Needs a username and a public profile.",
          1,
          "/creator/media-kit",
          "Open kit",
        ),
      ],
    },
  ];

  const scored: HealthGroup[] = groups.map((g) => ({ ...g, score: scoreOf(g.checks) }));
  const all = scored.flatMap((g) => g.checks);
  const score = scoreOf(all);
  const priorities = all
    .filter((x) => x.status !== "done")
    .sort((a, b) => b.weight * (1 - credit(b.status)) - a.weight * (1 - credit(a.status)))
    .slice(0, 3);

  return { score, grade: gradeFor(score), groups: scored, priorities, done: all.filter((x) => x.status === "done").length, total: all.length };
}
