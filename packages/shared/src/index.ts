// Shared account/role model — single source of truth for both apps/web and apps/api.
// Keep in sync with supabase/migrations (account_type / account_status enums).

export const ACCOUNT_TYPES = ["creator", "brand", "agency", "sales", "admin"] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];

export const ACCOUNT_STATUSES = [
  "pending_verification",
  "pending_approval",
  "active",
  "suspended",
  "rejected",
  "deactivated",
] as const;
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];

// Account types a person can create through public self-registration.
// Admin and Sales Team accounts are created by an administrator only
// (Sales: Admin → Sales Team & Referrals → Add Team Member).
export const REGISTRABLE_ACCOUNT_TYPES = ["creator", "brand"] as const;
export type RegistrableAccountType = (typeof REGISTRABLE_ACCOUNT_TYPES)[number];

// Brand, Agency and Agent all sign up as a "brand" account and share the
// Brand Portal with identical features — the choice is kept as a label
// (profiles.metadata.business_type) for display, filtering and reporting.
export const BUSINESS_TYPES = ["brand", "agency", "agent"] as const;
export type BusinessType = (typeof BUSINESS_TYPES)[number];

/**
 * The options shown on the registration screen. "Agent" is no longer offered
 * at signup; existing Agent accounts keep their business_type.
 */
export const SIGNUP_OPTIONS = ["creator", "brand", "agency"] as const;
export type SignupOption = (typeof SIGNUP_OPTIONS)[number];

export const SIGNUP_OPTION_META: Record<SignupOption, { label: string; description: string }> = {
  creator: { label: "Content Creator", description: "Get discovered & paid for content" },
  brand: { label: "Brand", description: "Run influencer campaigns" },
  agency: { label: "Agency", description: "Run campaigns for your clients" },
};

export const BUSINESS_TYPE_LABEL: Record<BusinessType, string> = {
  brand: "Brand",
  agency: "Agency",
  agent: "Agent",
};

/** Business sub-type of a brand account (defaults to "brand"). */
export function businessTypeOf(metadata: Record<string, unknown> | null | undefined): BusinessType {
  const v = metadata?.business_type;
  return (BUSINESS_TYPES as readonly string[]).includes(v as string) ? (v as BusinessType) : "brand";
}

/** Roles an announcement can target. */
export const AUDIENCE_ACCOUNT_TYPES = ["creator", "brand", "sales"] as const;

// Account types that require administrator approval after email verification
// before they can access their dashboard.
export const APPROVAL_REQUIRED_TYPES: AccountType[] = ["brand", "agency"];

export function dashboardPathFor(accountType: AccountType): string {
  switch (accountType) {
    case "creator":
      return "/creator/dashboard";
    case "brand":
      return "/brand/dashboard";
    case "agency":
      return "/agency/dashboard";
    case "sales":
      return "/sales/dashboard";
    case "admin":
      return "/admin/dashboard";
  }
}

// ---------------------------------------------------------------------------
// Admin team roles — which Admin Console sections each role can open.
// null / "super" = everything. Enforced on routes (proxy) and in AppShell.
// ---------------------------------------------------------------------------
export const ADMIN_ROLES = ["super", "operations", "finance", "support", "content"] as const;
export type AdminRole = (typeof ADMIN_ROLES)[number];
export const ADMIN_ROLE_META: Record<AdminRole, { label: string; desc: string }> = {
  super: { label: "Super admin", desc: "Everything, including settings, access control, audit log and the admin team." },
  operations: { label: "Operations", desc: "Users, approvals, verifications, campaigns, collaborations, social and Google reviews." },
  finance: { label: "Finance", desc: "Transactions, payouts, invoices, memberships, pricing, sales and reports." },
  support: { label: "Support", desc: "Support desk, users, campaigns, collaborations, agreements and deliverables." },
  content: { label: "Content", desc: "Announcements, website content and the support desk." },
};
const ADMIN_ALWAYS = ["/admin/dashboard", "/admin/notifications"];
const ADMIN_ROLE_PATHS: Record<Exclude<AdminRole, "super">, string[]> = {
  operations: ["/admin/users", "/admin/approvals", "/admin/verifications", "/admin/reviews", "/admin/campaigns", "/admin/collaborations", "/admin/chats", "/admin/agreements", "/admin/deliverables", "/admin/social", "/admin/google-reviews", "/admin/support", "/admin/announcements", "/admin/tutorials"],
  finance: ["/admin/users", "/admin/transactions", "/admin/withdrawals", "/admin/bank-transfers", "/admin/invoices", "/admin/memberships", "/admin/coupons", "/admin/trial", "/admin/pricing", "/admin/sales", "/admin/reports", "/admin/exports", "/admin/collaborations", "/admin/tutorials"],
  support: ["/admin/users", "/admin/support", "/admin/collaborations", "/admin/chats", "/admin/agreements", "/admin/deliverables", "/admin/campaigns", "/admin/tutorials"],
  content: ["/admin/announcements", "/admin/content", "/admin/support", "/admin/tutorials"],
};
export function adminCanAccess(role: AdminRole | null | undefined, pathname: string): boolean {
  if (!role || role === "super") return true;
  const allowed = [...ADMIN_ALWAYS, ...(ADMIN_ROLE_PATHS[role] ?? [])];
  return pathname === "/admin" || allowed.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

// ---------------------------------------------------------------------------
// Brand workspaces (migration 0051): team members and agency client brands.
// ---------------------------------------------------------------------------
export const WORKSPACE_ROLES = ["owner", "admin", "editor", "viewer"] as const;
export type WorkspaceRole = (typeof WORKSPACE_ROLES)[number];
export const WORKSPACE_ROLE_META: Record<WorkspaceRole, { label: string; desc: string }> = {
  owner: { label: "Owner", desc: "Full control, including the team." },
  admin: { label: "Admin", desc: "Everything — campaigns, money, brand profile and the team." },
  editor: { label: "Editor", desc: "Runs campaigns, discovery, chats, agreements and deliverables. No wallet, billing, team or brand profile." },
  viewer: { label: "Viewer", desc: "Can see everything, change nothing." },
};
const WS_RANK: Record<WorkspaceRole, number> = { viewer: 1, editor: 2, admin: 3, owner: 4 };
export function workspaceRoleAtLeast(role: WorkspaceRole, min: WorkspaceRole): boolean {
  return (WS_RANK[role] ?? 0) >= WS_RANK[min];
}

export interface Profile {
  id: string;
  account_type: AccountType;
  status: AccountStatus;
  full_name: string | null;
  business_name: string | null;
  username: string | null;
  mobile: string | null;
  category: string | null;
  country: string | null;
  metadata: Record<string, unknown>;
  wallet_balance: number;
  credits: number;
  membership_plan: string | null;
  membership_expires_at: string | null;
  status_reason: string | null;
  referral_code: string | null;
  referred_by: string | null;
  sales_commission_pct: number | null;
  /** Admin team role (migration 0048); null = super admin. */
  admin_role?: AdminRole | null;
  /** Agency that created this client brand (migration 0051). */
  managed_by?: string | null;
  payout_method: "upi" | "bank" | "iban" | null;
  payout_upi_id: string | null;
  payout_bank_account: string | null;
  payout_bank_ifsc: string | null;
  payout_bank_holder_name: string | null;
  /** International payouts (migration 0041). */
  payout_iban?: string | null;
  payout_swift?: string | null;
  payout_bank_name?: string | null;
  created_at: string;
  updated_at: string;
}

export interface WithdrawalRequest {
  id: string;
  creator_id: string;
  amount: number;
  payout_method: "upi" | "bank" | "iban";
  payout_details: Record<string, string>;
  status: "pending" | "paid" | "rejected";
  admin_note: string | null;
  requested_at: string;
  processed_at: string | null;
  /** Platform fee fixed when the request was made (migration 0057; missing on older requests). */
  platform_fee?: number | null;
  /** What the creator actually receives: amount − platform_fee. */
  net_amount?: number | null;
  wallet_transaction_id?: string | null;
}

export const COLLAB_STAGES = [
  "invitation",
  "application",
  "negotiation",
  "agreement",
  "scheduling",
  "escrow_funded",
  "content_creation",
  "content_submission",
  "review",
  "revision",
  "approval",
  "payment",
  "completion",
  "rating",
  "declined",
  "cancelled",
] as const;
export type CollabStage = (typeof COLLAB_STAGES)[number];

/** The linear "happy path" a collaboration moves through — used to render progress. */
export const COLLAB_STAGE_SEQUENCE: CollabStage[] = [
  "invitation",
  "agreement",
  "scheduling",
  "escrow_funded",
  "content_submission",
  "approval",
  "payment",
  "completion",
];

export const COLLAB_STAGE_LABEL: Record<CollabStage, string> = {
  invitation: "Invitation Sent",
  application: "Applied",
  negotiation: "Negotiating",
  agreement: "Agreement Pending",
  scheduling: "Awaiting Payment",
  escrow_funded: "Funds Secured",
  content_creation: "Content Creation",
  content_submission: "Content Submitted",
  review: "In Review",
  revision: "Revision Requested",
  approval: "Approved",
  payment: "Payout Released",
  completion: "Completed",
  rating: "Rated",
  declined: "Declined",
  cancelled: "Cancelled",
};

export const DELIVERABLE_STATUSES = [
  "pending",
  "submitted",
  "under_review",
  "revision_requested",
  "approved",
  "rejected",
] as const;
export type DeliverableStatus = (typeof DELIVERABLE_STATUSES)[number];

export const AGREEMENT_STATUSES = [
  "draft",
  "pending_review",
  "pending_signature",
  "signed",
  "cancelled",
  "expired",
] as const;
export type AgreementStatus = (typeof AGREEMENT_STATUSES)[number];

/** Platform's cut of a collaboration's amount, held back at payout. */
export const PLATFORM_FEE_PCT = 10;

/** Credits a brand spends the first time they start a collaboration with a given creator. */
export const UNLOCK_CREATOR_CREDITS = 5;

/**
 * Credit top-up packages. No payment gateway is wired up yet, so "buying" a
 * package credits the account directly — swap the purchase action's insert
 * for a real payment-confirmed one once Razorpay/Stripe keys are available;
 * this list and the UI around it don't need to change.
 */
export interface CreditPackage {
  id: string;
  label: string;
  credits: number;
  priceInr: number;
  tag?: "popular" | "best_value" | "max_savings";
  /** Who can buy it: creators, brands, agencies, or everyone (Admin → Credits & Commission). */
  audience?: "creator" | "brand" | "agency" | "all";
}
export const CREDIT_PACKAGES: CreditPackage[] = [
  { id: "starter", label: "Starter Pack", credits: 50, priceInr: 499 },
  { id: "growth", label: "Growth Pack", credits: 120, priceInr: 999, tag: "popular" },
  { id: "pro", label: "Pro Pack", credits: 300, priceInr: 2199, tag: "best_value" },
  { id: "agency", label: "Agency Pack", credits: 600, priceInr: 3999, tag: "max_savings" },
];

/**
 * Real, currently-live actions that spend credits — kept as one list so the
 * "what do credits pay for" rate sheet on the Buy Credits screen can render
 * straight from here instead of a hand-written copy that could drift out of
 * sync with what the app actually charges.
 */
export interface CreditRateSheetItem {
  label: string;
  credits: number;
}
export const CREDIT_RATE_SHEET: CreditRateSheetItem[] = [
  { label: "Unlock a Creator (Find Creators / Invite)", credits: UNLOCK_CREATOR_CREDITS },
  { label: "Apply to a Campaign", credits: 0 },
  { label: "Live Media Kit Link", credits: 0 },
];

// -----------------------------------------------------------------------
// Campaign briefs — a brand posts a broadcast brief (budget, creator slots,
// platform/follower requirements); creators discover it and apply. Distinct
// from a Collaboration, which is a 1:1 invite already tied to one creator.
// -----------------------------------------------------------------------

/** Word counts (not characters) — shared with the client form's live counter
 *  so the client-side hint and the server-side rejection never disagree. */
export const CAMPAIGN_DESCRIPTION_MIN_WORDS = 100;
export const CAMPAIGN_DESCRIPTION_MAX_WORDS = 150;

export const CAMPAIGN_TYPES = [
  "paid",
  "barter",
  "product_review",
  "brand_awareness",
  "event_coverage",
  "product_launch",
  "affiliate",
  "giveaway",
  "ugc",
  "custom",
] as const;
export type CampaignBriefType = (typeof CAMPAIGN_TYPES)[number];

/** What a brand can choose for a new campaign. The other types stay above for campaigns already created with them. */
export const OFFERED_CAMPAIGN_TYPES = ["paid", "barter"] as const satisfies readonly CampaignBriefType[];

export const CAMPAIGN_TYPE_META: Record<CampaignBriefType, { label: string; sub: string }> = {
  paid: { label: "Paid Campaign", sub: "Monetary payout" },
  barter: { label: "Barter Campaign", sub: "Product / Service Exchange" },
  product_review: { label: "Product Review", sub: "Honest review content" },
  brand_awareness: { label: "Brand Awareness", sub: "Reach & visibility focus" },
  event_coverage: { label: "Event Coverage", sub: "Live or on-site coverage" },
  product_launch: { label: "Product Launch", sub: "Launch-day promotion" },
  affiliate: { label: "Affiliate", sub: "Commission-based earnings" },
  giveaway: { label: "Giveaway", sub: "Audience contest / giveaway" },
  ugc: { label: "UGC", sub: "User-generated content only" },
  custom: { label: "Custom", sub: "Brand-defined terms" },
};

export const CAMPAIGN_CATEGORIES = [
  "Beauty & Personal Care",
  "Fashion & Apparel",
  "Hospitality & Food",
  "Health & Fitness",
  "Tech & Gadgets",
  "Travel",
  "Home & Lifestyle",
  "Finance",
  "Parenting & Family",
  // Everything Instagram lets accounts pick as a category / topic.
  "Art & Design",
  "Photography & Videography",
  "Music & Audio",
  "Dance",
  "Comedy & Memes",
  "Gaming & Esports",
  "Movies, TV & Entertainment",
  "Books & Literature",
  "Education & Learning",
  "Science & Nature",
  "Sports & Athletics",
  "Yoga & Wellness",
  "Mental Health & Mindfulness",
  "Healthcare & Medical",
  "Cooking & Recipes",
  "Coffee, Tea & Beverages",
  "Skincare",
  "Makeup",
  "Hair Care",
  "Men's Grooming",
  "Women's Fashion",
  "Footwear & Sneakers",
  "Jewellery & Accessories",
  "Luxury & Premium",
  "Home Decor & Interiors",
  "DIY & Crafts",
  "Gardening & Plants",
  "Pets & Animals",
  "Baby & Kids",
  "Weddings & Events",
  "Automotive & Bikes",
  "Real Estate & Property",
  "Business & Entrepreneurship",
  "Marketing & Advertising",
  "Software & Apps",
  "Crypto & Web3",
  "E-commerce & D2C",
  "Shopping & Retail",
  "Environment & Sustainability",
  "Non-profit & Causes",
  "Spirituality & Religion",
  "Motivation & Self-Growth",
  "News & Media",
  "Adventure & Outdoors",
  "Hotels & Resorts",
  "Vlogs & Daily Life",
  "Other",
] as const;

export const CAMPAIGN_LANGUAGES = [
  "English",
  "Hindi",
  "Arabic",
  "Urdu",
  "Bengali",
  "Tamil",
  "Telugu",
  "Marathi",
  "Gujarati",
  "Punjabi",
  "Malayalam",
  "Kannada",
  "Spanish",
  "French",
  "Portuguese",
  "German",
  "Italian",
  "Russian",
  "Mandarin",
  "Japanese",
  "Korean",
  "Indonesian",
  "Vietnamese",
  "Thai",
  "Turkish",
] as const;

export const CAMPAIGN_AUDIENCE_LOCATIONS = [
  "Mumbai",
  "Delhi",
  "Bengaluru",
  "Hyderabad",
  "Chennai",
  "Kolkata",
  "Pune",
  "Ahmedabad",
  "Jaipur",
  "Surat",
  "Lucknow",
  "Chandigarh",
  "Dubai",
  "Abu Dhabi",
  "Sharjah",
  "London",
  "New York",
  "Los Angeles",
  "Toronto",
  "Sydney",
  "Singapore",
] as const;

export const FOLLOWER_TIERS = [
  { value: "starter", label: "Starter (0 – 1K)" },
  { value: "nano", label: "Nano (1K – 10K)" },
  { value: "micro", label: "Micro (10K – 50K)" },
  { value: "mid", label: "Mid (50K – 250K)" },
  { value: "macro", label: "Macro (250K – 1M)" },
  { value: "mega", label: "Mega (1M+)" },
] as const;

export const EXECUTION_MODES = [
  { value: "onsite", label: "On-site Visit Required", sub: "Creator visits venue location", icon: "building" as const },
  { value: "remote", label: "Product Shipment / Online", sub: "Remote creation or product sample", icon: "globe" as const },
] as const;
export type ExecutionMode = (typeof EXECUTION_MODES)[number]["value"];

export const CAMPAIGN_CONTENT_FORMATS = [
  "Reel",
  "Photo Post",
  "Story mentions with tag",
  "Carousel Post",
  "TikTok Video",
  "Shorts",
  "Full Video",
  "Video Post",
] as const;

/** Per-format follow-up fields shown once a content format is selected —
 *  e.g. picking "Reel" reveals duration + how many reels are needed. */
export interface ContentFormatField {
  key: string;
  label: string;
  type: "select" | "number";
  options?: string[];
  defaultValue: string;
}
export const CONTENT_FORMAT_FIELDS: Record<(typeof CAMPAIGN_CONTENT_FORMATS)[number], ContentFormatField[]> = {
  Reel: [
    { key: "reel_duration", label: "Reel Duration", type: "select", options: ["15 Seconds", "30 Seconds", "60 Seconds", "90+ Seconds"], defaultValue: "30 Seconds" },
    { key: "reel_count", label: "Number of Reels Required", type: "number", defaultValue: "1" },
  ],
  "Photo Post": [{ key: "photo_count", label: "How Many Photo Posts Required", type: "number", defaultValue: "1" }],
  "Story mentions with tag": [{ key: "story_count", label: "Number of Story Frames Required", type: "number", defaultValue: "1" }],
  "Carousel Post": [{ key: "carousel_slides", label: "Number of Carousel Slides", type: "number", defaultValue: "3" }],
  "TikTok Video": [
    { key: "tiktok_duration", label: "Video Duration", type: "select", options: ["15 Seconds", "30 Seconds", "60 Seconds", "3+ Minutes"], defaultValue: "30 Seconds" },
    { key: "tiktok_count", label: "Number of Videos Required", type: "number", defaultValue: "1" },
  ],
  Shorts: [
    { key: "shorts_duration", label: "Shorts Duration", type: "select", options: ["15 Seconds", "30 Seconds", "60 Seconds"], defaultValue: "30 Seconds" },
    { key: "shorts_count", label: "Number of Shorts Required", type: "number", defaultValue: "1" },
  ],
  "Full Video": [
    { key: "video_length", label: "Video Length", type: "select", options: ["3-5 Minutes", "5-10 Minutes", "10+ Minutes"], defaultValue: "5-10 Minutes" },
    { key: "video_count", label: "Number of Videos Required", type: "number", defaultValue: "1" },
  ],
  "Video Post": [
    { key: "video_post_duration", label: "Video Duration", type: "select", options: ["Under 1 Minute", "1-3 Minutes", "3+ Minutes"], defaultValue: "1-3 Minutes" },
    { key: "video_post_count", label: "Number of Videos Required", type: "number", defaultValue: "1" },
  ],
};

export interface CampaignContentRequirement {
  format: string;
  [fieldKey: string]: string;
}

export const CAMPAIGN_PLATFORMS = ["Instagram", "TikTok", "YouTube", "Facebook"] as const;

/** Which content formats make sense to ask for, per platform — the create-
 *  campaign form shows the union of these for whichever platforms a brand
 *  has checked, instead of one fixed list that doesn't fit every platform
 *  (e.g. "Carousel Post" isn't a YouTube thing). */
export const PLATFORM_CONTENT_FORMATS: Record<(typeof CAMPAIGN_PLATFORMS)[number], readonly (typeof CAMPAIGN_CONTENT_FORMATS)[number][]> = {
  Instagram: ["Reel", "Photo Post", "Story mentions with tag", "Carousel Post"],
  TikTok: ["TikTok Video"],
  YouTube: ["Shorts", "Full Video"],
  Facebook: ["Photo Post", "Video Post", "Story mentions with tag"],
};

export const CAMPAIGN_VISIBILITY_META: Record<"public" | "invite_only" | "private", { label: string; sub: string; icon: string; badge?: string }> = {
  public: { label: "Public", sub: "Open to all matching creators — anyone can discover & apply", icon: "globe", badge: "Recommended" },
  invite_only: {
    label: "Selected Creators (Invite Only)",
    sub: "Only creators you invite can see and respond to this campaign",
    icon: "users",
  },
  private: { label: "Private / Draft", sub: "Save as a draft — not visible to any creator yet", icon: "lock" },
};

/** Optional eligibility criteria on top of the always-required category,
 *  location, follower_tier and platforms — stored in campaigns.eligibility
 *  (jsonb). Mirrors the same shape as a creator's own audience insights
 *  (CreatorProfile.gender_female_pct / age_bands / top_cities) so a future
 *  matching engine can compare the two directly. */
export interface CampaignEligibility {
  languages?: string[];
  min_followers?: number | null;
  max_followers?: number | null;
  min_engagement?: number | null;
  audience_min_female_pct?: number | null;
  audience_age_bands?: string[];
  audience_locations?: string[];
  /** Barter campaigns: the product or service creators get instead of money. */
  barter_offer?: string;
  /** How the campaign runs: one day (the start date), chosen dates, or the same weekdays every week. */
  schedule?: CampaignSchedule;
  /** On-site campaigns: when the brand can host creators. Days only for weekly campaigns; otherwise the hours apply to the campaign dates. */
  visit_slots?: VisitSlot[];
  /** When content is due: a fixed date (application_deadline), or N days after the visit / product / selection. */
  deadline_rule?: DeadlineRule;
  /** Barter campaigns: no limit on how many creators (creator_slots then holds 1 to satisfy the database). */
  open_slots?: boolean;
}

/** What a relative deliverable deadline is counted from. */
export type DeadlineFrom = "visit" | "product" | "approval";
/**
 * When creators must deliver. "fixed": by campaigns.application_deadline (one-day
 * or fixed-date campaigns). "after": within `days` of the visit / receiving the
 * product / being selected — application_deadline then holds the latest possible
 * day (the campaign's last day + days), so reminders and lists keep working.
 */
export interface DeadlineRule {
  mode: "fixed" | "after";
  days?: number;
  from?: DeadlineFrom;
}
export const DEADLINE_FROM_LABEL: Record<DeadlineFrom, string> = { visit: "the visit", product: "receiving the product", approval: "being selected" };
export const DEADLINE_DAY_CHOICES = [1, 2, 3, 5, 7, 14] as const;
export const MAX_DEADLINE_DAYS = 60;
/** "Within 3 days of the visit" / "By 25 Nov 2026" — fmt formats a YYYY-MM-DD date. */
export function deadlineRuleText(rule: DeadlineRule | null | undefined, fixedDate: string | null | undefined, fmt: (d: string) => string): string {
  if (rule?.mode === "after" && rule.days) return `Within ${rule.days} day${rule.days === 1 ? "" : "s"} of ${DEADLINE_FROM_LABEL[rule.from ?? "approval"]}`;
  return fixedDate ? `By ${fmt(fixedDate)}` : "—";
}

export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

/** Where an extra invoice field is printed. */
export type InvoiceExtraPlace = "company" | "details" | "bottom";
export interface InvoiceExtraField {
  label: string;
  value: string;
  place: InvoiceExtraPlace;
}
/** What every invoice shows. Empty company / address / tax no. fall back to Admin → Settings → Billing. */
export interface InvoiceFormat {
  /** "Invoice", or "Tax Invoice" where BrandGills is tax registered. */
  title: string;
  company: string;
  address: string;
  email: string;
  show_logo: boolean;
  /** Off: no tax lines; `status_line` is printed instead. */
  tax_on: boolean;
  tax_name: string;
  tax_pct: number;
  tax_no: string;
  status_line: string;
  /** The coupon / upgrade / referral discount lines under the plan price. */
  show_discount: boolean;
  /** A platform fee line, when the payment had one. */
  show_fee: boolean;
  footer: string;
  extras: InvoiceExtraField[];
}
// ---------------------------------------------------------------------------
// Agreement templates (Admin → Agreement Templates). Every new agreement starts
// from the matching template; the admin decides which parts a brand may change.
// Built-in parts keep their own columns on the agreement (scope_of_work,
// payment_terms, usage_rights, additional_terms); "custom" parts are the
// admin's own sections. A sent agreement keeps a copy of its layout.
// ---------------------------------------------------------------------------
export type AgreementSectionKey = "scope" | "deliverables" | "payment" | "usage" | "additional" | "custom";
export interface AgreementTemplateSection {
  id: string;
  key: AgreementSectionKey;
  title: string;
  /** Text with auto-fill words like {brand}. Payment: the line printed above the brand's own payment terms. */
  text: string;
  brand_edit: boolean;
}
export type AgreementUseFor = "all" | "paid" | "barter" | "direct";
export const AGREEMENT_USE_FOR: { value: AgreementUseFor; label: string }[] = [
  { value: "all", label: "All collaborations" },
  { value: "paid", label: "Paid campaigns" },
  { value: "barter", label: "Barter campaigns" },
  { value: "direct", label: "Direct invitations" },
];
export interface AgreementTemplate {
  id: string;
  name: string;
  use_for: AgreementUseFor;
  title: string;
  footer: string;
  sections: AgreementTemplateSection[];
}
/** Words the admin can type in any section; each agreement fills in the real details. */
export const AGREEMENT_FILL_WORDS: { key: string; label: string }[] = [
  { key: "brand", label: "Brand name" },
  { key: "creator", label: "Creator name" },
  { key: "campaign", label: "Campaign" },
  { key: "amount", label: "Total fee" },
  { key: "deadline", label: "Deadline" },
];
export const STANDARD_AGREEMENT: AgreementTemplate = {
  id: "standard",
  name: "Standard agreement",
  use_for: "all",
  title: "Content Collaboration Agreement",
  footer: "",
  sections: [
    { id: "scope", key: "scope", title: "Scope of Work", text: 'This agreement is entered into between {brand} ("Brand") and {creator} ("Creator") for the creation and publication of sponsored content for {campaign}.', brand_edit: true },
    { id: "deliverables", key: "deliverables", title: "Deliverables", text: "", brand_edit: false },
    { id: "payment", key: "payment", title: "Payment Terms", text: "Total fee: {amount}, secured by BrandGills and released through the platform's secure payout on approval.", brand_edit: true },
    { id: "usage", key: "usage", title: "Content Usage Rights", text: "", brand_edit: true },
    { id: "additional", key: "additional", title: "Additional Terms & Conditions", text: "", brand_edit: true },
    {
      id: "compliance",
      key: "custom",
      title: "Compliance & Cancellation",
      text: "All sponsored content must carry clear disclosure (e.g. #Ad or Paid Partnership) in line with applicable advertising standards. The Creator retains ownership of the underlying account and content; the Brand receives the usage rights defined above and no broader license.\n\nEither party may cancel before content is delivered with written notice through the platform; funds already secured are refunded to the Brand only if no approved deliverable has been submitted. Either party may raise a dispute through BrandGills support if the agreed terms are not met, and BrandGills' determination on the release of secured funds is final.\n\nThis agreement is governed by the BrandGills Platform Terms of Service, which take precedence over any conflicting term above.",
      brand_edit: false,
    },
  ],
};

export const DEFAULT_INVOICE_FORMAT: InvoiceFormat = {
  title: "Invoice",
  company: "",
  address: "",
  email: "invoice@brandgills.ai",
  show_logo: false,
  tax_on: false,
  tax_name: "VAT",
  tax_pct: 5,
  tax_no: "",
  status_line: "VAT STATUS: NOT VAT REGISTERED - VAT NOT CHARGED",
  show_discount: true,
  show_fee: true,
  footer: "Thank you for choosing BrandGills.",
  extras: [],
};
export type Weekday = (typeof WEEKDAYS)[number];
export type CampaignScheduleMode = "single" | "dates" | "weekly";

export interface CampaignSchedule {
  mode: CampaignScheduleMode;
  /** "dates": the chosen days, YYYY-MM-DD, sorted. */
  dates?: string[];
  /** "weekly": the days it runs each week. */
  weekdays?: Weekday[];
}

export interface VisitSlot {
  days: Weekday[];
  /** 24-hour "HH:MM". */
  from: string;
  to: string;
}

export const SERVICE_CATEGORIES = ["Reel", "Story", "Highlight", "Post", "Live Post", "Shoutout", "Custom"] as const;
export const SERVICE_EQUIPMENT_OPTIONS = ["Camera", "Drone", "Gimbal", "Lighting Kit", "Mic", "iPhone", "Android"] as const;

export interface CreatorService {
  id: string;
  name: string;
  price: number;
  description: string | null;
  deliverables: string | null;
  turnaround_days: number | null;
  category: string | null;
  platforms: string[];
  equipment: string[];
  gear_specs: string | null;
  addon_label: string | null;
  addon_price: number | null;
}

export const APPLICATION_STATUSES = ["applied", "under_review", "selected", "rejected", "withdrawn"] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];
export const APPLICATION_STATUS_LABEL: Record<ApplicationStatus, string> = {
  applied: "Applied",
  under_review: "Under Review",
  selected: "Selected",
  rejected: "Not Selected",
  withdrawn: "Withdrawn",
};

export interface AgeBand {
  k: string;
  v: number;
}

export interface CreatorCertification {
  title: string;
  issuer: string;
  year: number | null;
  url: string | null;
}

export interface CreatorProfile {
  profile_id: string;
  bio: string | null;
  about: string | null;
  categories: string[];
  location: string | null;
  languages: string[];
  /** ISO country code of the creator's nationality (migration 0089); may be missing on older databases. */
  nationality?: string | null;
  availability: "Available" | "Busy" | "Not Available";
  price_from: number | null;
  is_public: boolean;
  verified: boolean;
  cover_url: string | null;
  avatar_url: string | null;
  trust_line: string | null;
  gender_female_pct: number | null;
  age_bands: AgeBand[] | null;
  top_cities: string[] | null;
  license_number: string | null;
  license_document_url: string | null;
  verification_status: "unverified" | "pending" | "verified" | "rejected";
  /** Creator-added certifications (migration 0042). */
  certifications?: CreatorCertification[] | null;
  updated_at: string;
}

export interface BrandSocialLinks {
  instagram?: string;
  facebook?: string;
  linkedin?: string;
  twitter?: string;
  youtube?: string;
  tiktok?: string;
}

export interface BrandHighlight {
  icon: string;
  title: string;
  sub: string;
}

export interface BrandProfile {
  profile_id: string;
  tagline: string | null;
  description: string | null;
  website: string | null;
  social_links: BrandSocialLinks;
  logo_url: string | null;
  cover_url: string | null;
  headquarters: string | null;
  attributes: string[];
  highlights: BrandHighlight[];
  gallery_urls: string[];
  brand_voice: string | null;
  brand_dos: string | null;
  brand_donts: string | null;
  brand_colors: string | null;
  updated_at: string;
}

export interface BrandDocument {
  id: string;
  brand_id: string;
  name: string;
  file_path: string;
  file_size: number | null;
  uploaded_at: string;
}

export const BRAND_TEAM_ROLES = ["admin", "editor", "viewer"] as const;
export type BrandTeamRole = (typeof BRAND_TEAM_ROLES)[number];

export interface BrandTeamInvite {
  id: string;
  brand_id: string;
  email: string;
  role: BrandTeamRole;
  status: "pending" | "accepted" | "revoked";
  invited_at: string;
}

// -----------------------------------------------------------------------
// Admin-configurable platform settings (stored as one jsonb row in
// public.platform_settings). These defaults are merged under whatever an
// admin has saved, so every key always has a value.
// -----------------------------------------------------------------------
// ---------------------------------------------------------------------------
// Verification documents, set by the admin per country (creator + brand).
// Keys are ISO country codes plus "default" for every other country.
// ---------------------------------------------------------------------------
export type VerificationAudience = "creator" | "brand";
export interface VerificationDocRequirement {
  /** Stable id stored with each upload (e.g. "aadhaar"). */
  key: string;
  label: string;
  required: boolean;
  /** Also ask for the document number (ID / licence / GSTIN …). */
  needs_number: boolean;
  /** Short help shown under the field, e.g. "Front and back in one PDF". */
  note: string;
}
export type VerificationDocMap = Record<string, VerificationDocRequirement[]>;

const doc = (key: string, label: string, required: boolean, needs_number: boolean, note = ""): VerificationDocRequirement => ({ key, label, required, needs_number, note });

export const DEFAULT_VERIFICATION_DOCS: Record<VerificationAudience, VerificationDocMap> = {
  creator: {
    IN: [
      doc("aadhaar", "Aadhaar Card", true, true, "Front and back — mask the first 8 digits if you like."),
      doc("pan", "PAN Card", true, true),
      doc("asci_cert", "ASCI Influencer Certification", false, true, "If you've completed ASCI's influencer course."),
      doc("selfie_id", "Selfie holding your ID", false, false, "Helps us match the documents to you."),
    ],
    AE: [
      doc("emirates_id", "Emirates ID", true, true, "Front and back."),
      doc("advertiser_permit", "UAE Media Council Advertiser Permit", true, true, "Required for paid content in the UAE."),
      doc("passport", "Passport", false, true),
    ],
    default: [
      doc("gov_id", "Government photo ID / Passport", true, true),
      doc("address_proof", "Proof of address", false, false, "Utility bill or bank statement from the last 3 months."),
    ],
  },
  brand: {
    IN: [
      doc("gst", "GST Registration Certificate", true, true, "GSTIN on the certificate."),
      doc("company_pan", "Company / Business PAN", true, true),
      doc("incorporation", "Certificate of Incorporation / Udyam Registration", false, true),
      doc("signatory_id", "Authorised signatory's ID", false, false),
    ],
    AE: [
      doc("trade_license", "Trade License", true, true, "Valid, not expired."),
      doc("signatory_eid", "Emirates ID of authorised signatory", true, true),
      doc("vat_trn", "VAT / TRN Certificate", false, true),
    ],
    default: [
      doc("business_registration", "Business registration certificate", true, true),
      doc("signatory_id", "Authorised person's photo ID", true, false),
      doc("tax_registration", "Tax / VAT registration", false, true),
    ],
  },
};

/** The list that applies to a country (its own, else "default"). */
export function verificationDocsFor(map: VerificationDocMap, country: string | null | undefined): VerificationDocRequirement[] {
  const c = (country ?? "").toUpperCase();
  return (c && map[c]) || map.default || [];
}

export interface NicheItem {
  name: string;
  /** Hidden niches can't be picked any more; what already uses them keeps the label. */
  hidden: boolean;
}

export interface PlatformSettings {
  /** Admin → Niches. */
  niches: { items: NicheItem[] };
  general: {
    platform_name: string;
    support_email: string;
    support_phone: string;
    maintenance_mode: boolean;
    session_timeout_minutes: number;
    /** People can reset their own password from the sign-in page (off = they ask, and an admin resets it). */
    self_password_reset: boolean;
  };
  /** Creator menu → Refer & Earn: the landing page creators share (Admin → Platform Settings → Refer & Earn). */
  creator_refer: {
    enabled: boolean;
    url: string;
    title: string;
    text: string;
    /** What the creator gets per friend who joins. */
    reward_type: "credits" | "cash" | "days";
    reward_value: number;
    /** What the friend gets (shown on the page; 0 = nothing). */
    friend_value: number;
    max_referrals: number;
    /** "signup" = when the friend’s account is created; "paid" = on the friend’s first paid membership. */
    reward_when: "signup" | "paid";
    /** YYYY-MM-DD, empty = no limit. */
    starts_on: string;
    ends_on: string;
    msg_whatsapp: string;
    msg_instagram: string;
    msg_email_subject: string;
    banner_url: string;
    show_qr: boolean;
    audience: "all" | "verified";
    /** ISO country codes; empty = every country. */
    countries: string[];
  };
  /** Look of the platform: sidebar logo, browser tab icon, accent colour. */
  branding: {
    logo_url: string;
    favicon_url: string;
    tagline: string;
    /** Hex like "#f3a33a"; empty = the built-in gold. */
    accent_color: string;
  };
  /** Admin → Verifications → Document requirements, per country. */
  verification: Record<VerificationAudience, VerificationDocMap>;
  /** Invoice layout (Admin → Finance → Invoices → Invoice Settings): a default, and changes for single countries. */
  invoice: {
    format: InvoiceFormat;
    /** ISO country code → only the settings that differ from the default. */
    countries: Record<string, Partial<InvoiceFormat>>;
  };
  /** Admin → Agreement Templates. Empty = the standard agreement. */
  agreements: { templates: AgreementTemplate[] };
  /** Seller details printed on platform invoices. */
  billing: {
    company_name: string;
    address: string;
    tax_id: string;
    /** VAT / GST %, included in the invoiced price. */
    tax_pct: number;
    /** BrandGills' bank account: printed on invoices, shown to brands paying by bank transfer and to admins paying creators. */
    bank_account_holder: string;
    bank_iban: string;
    bank_bic: string;
    bank_name: string;
    bank_address: string;
  };
  commission: {
    /** Creator fee: the % held back from a creator's payout (kept under its old name, default_pct). */
    default_pct: number;
    /** Brand fee: the % the brand pays on top of the agreed amount when it secures the funds. */
    brand_pct: number;
    /** Agency fee: the same, for agency accounts. Empty = the brand fee applies to agencies too. */
    agency_pct?: number | null;
    /** No longer used — every campaign type now has the same two fees. */
    by_campaign_type: Partial<Record<CampaignBriefType, number>>;
  };
  payouts: {
    min_withdrawal_inr: number;
    /** Platform fee taken from a withdrawal, as a % of the amount withdrawn (0 = none). */
    withdrawal_fee_pct: number;
    /** Flat platform fee per withdrawal, stored in INR (0 = none). */
    withdrawal_fee_flat_inr: number;
    /** Sales team payouts: smallest request a member can send (INR, 0 = none). */
    sales_min_payout_inr: number;
    /** Sales team payouts: fee as a % of the amount paid out (0 = none). */
    sales_fee_pct: number;
    /** Sales team payouts: flat fee per payout, stored in INR (0 = none). */
    sales_fee_flat_inr: number;
  };
  credits: {
    unlock_creator: number;
    reveal_paid_campaign_brand: number;
    reveal_barter_campaign_brand: number;
    /** Purchased / membership credits expire this many days after they're added (0 = never). */
    validity_days: number;
  };
  ai: {
    provider: string;
    text_model: string;
    image_model: string;
    video_model: string;
    enabled: boolean;
    credits_per_text: number;
    credits_per_image: number;
    credits_per_video: number;
    free_monthly_limit: number;
  };
  notifications: {
    email: boolean;
    whatsapp: boolean;
    sms: boolean;
    push: boolean;
  };
  sales: {
    /** Direct commission % a member earns on their own sales (unless they have a personal rate). */
    default_commission_pct: number;
    /**
     * Team overrides, % of the sale amount: [level 1 = seller's sponsor,
     * level 2 = sponsor's sponsor, …]. Empty = no team commission. The
     * array length is how deep the chain pays.
     */
    override_pcts: number[];
    /**
     * % off a referred client's first paid membership — someone who signed
     * up with a sales member's referral code. 0 = no referral discount.
     */
    referral_discount_pct: number;
    /** "percent" uses referral_discount_pct; "fixed" takes referral_discount_fixed_inr off instead. */
    referral_discount_type: "percent" | "fixed";
    /** Fixed referral discount, INR. */
    referral_discount_fixed_inr: number;
    /** How many days a referral link is remembered on the visitor's device (cookie). */
    referral_cookie_days: number;
    /** % the seller earns on each renewal (monthly / yearly) of a client they brought in, while they stay active. */
    recurring_commission_pct: number;
    /** A member stays active by making a new direct sale every this many days (30, 60 or 90). 0 = no rule. */
    inactive_after_days: number;
    /** Optional: the new direct sales in that window must add up to at least this much (INR). 0 = any sale. */
    inactive_min_sale_inr: number;
  };
  /** Feature access matrix — one entry per page/action feature (see FEATURE_CATALOG). Missing = free. */
  features: Record<string, FeatureConfig>;
  /** Functions added from "Add a function" in Access Control (FEATURE_EXTRAS keys). */
  feature_extras: { added: string[] };
  /**
   * Agency Portal: the same functions as the Brand Portal, priced for agencies on their own.
   * Only what differs from `features` is stored (lock points as "rule.<name>"); missing = the Brand Portal setting.
   */
  agency_features: Record<string, FeatureConfig>;
  /** Access Control Center — one entry per lock point (see ACCESS_RULES). */
  access: Record<AccessRuleKey, AccessRuleConfig>;
}

export const MAX_OVERRIDE_LEVELS = 5;

// -----------------------------------------------------------------------
// Access Control Center (Admin → Access Control). Every place where one
// side could learn who the other is — and take the deal off-platform —
// is a lock point. The admin decides whether it's locked and how many
// credits unlocking costs. Unlocks are per target (per campaign, per
// creator, per collaboration) and recorded in public.access_unlocks
// (creator_profile keeps using public.creator_unlocks).
// -----------------------------------------------------------------------
export const ACCESS_RULE_KEYS = ["brand_identity_paid", "brand_identity_barter", "campaign_apply", "creator_profile", "chat_contact"] as const;
export type AccessRuleKey = (typeof ACCESS_RULE_KEYS)[number];

export interface AccessRuleConfig {
  /** Locked = hidden/blocked until unlocked. Unlocked = open to everyone for free. */
  locked: boolean;
  /** Credits the viewer spends to unlock one target. 0 = free, one click. */
  credits: number;
  /** creator_profile only: which details stay hidden until unlocked. */
  hide?: AccessHideField[];
  /** chat_contact only: can the parties pay to unlock it at all? */
  allow_unlock?: boolean;
}

export const ACCESS_HIDE_FIELDS = ["name", "photo"] as const;
export type AccessHideField = (typeof ACCESS_HIDE_FIELDS)[number];

export interface AccessRuleMeta {
  /** Who hits the lock. */
  portal: "creator" | "brand" | "both";
  title: string;
  description: string;
  /** What one unlock covers. */
  per: string;
  /** Where in the product the lock shows up. */
  appliesTo: string[];
}

export const ACCESS_RULES: Record<AccessRuleKey, AccessRuleMeta> = {
  brand_identity_paid: {
    portal: "creator",
    title: "Brand identity — paid campaigns",
    description: "Creators browsing campaigns see the brief but not which brand posted it. Unlocking reveals the brand name and is required before applying.",
    per: "campaign",
    appliesTo: ["Search Campaigns cards", "Campaign detail page", "Apply page"],
  },
  brand_identity_barter: {
    portal: "creator",
    title: "Brand identity — barter campaigns",
    description: "Same as above for barter (product/service exchange) campaigns. The proposal sets this to 0 credits — still a one-click reveal.",
    per: "campaign",
    appliesTo: ["Search Campaigns cards", "Campaign detail page", "Apply page"],
  },
  campaign_apply: {
    portal: "creator",
    title: "Applying to a campaign",
    description: "Charge creators credits each time they submit a campaign application.",
    per: "application",
    appliesTo: ["Apply page (Submit Application)"],
  },
  creator_profile: {
    portal: "brand",
    title: "Creator identity & full profile",
    description:
      "Brands can open any creator's profile and see their stats, rates and past work, but not who they are. Unlocking reveals the name, @handle and social links. Choose extra details to hide below.",
    per: "creator",
    appliesTo: ["Find Creators", "Creator profile / media kit", "Campaign invites", "Accepting applications", "Send Offer"],
  },
  chat_contact: {
    portal: "both",
    title: "Contact details in chat",
    description:
      "Phone numbers, e-mails, links and @handles typed into chat are automatically replaced with “[hidden]” so the deal stays on BrandGills. Either party can pay to open contact sharing for that collaboration.",
    per: "collaboration",
    appliesTo: ["Chat & Negotiation messages", "Chat offers"],
  },
};

const DEFAULT_ACCESS: Record<AccessRuleKey, AccessRuleConfig> = {
  brand_identity_paid: { locked: true, credits: 2 },
  brand_identity_barter: { locked: true, credits: 0 },
  campaign_apply: { locked: false, credits: 0 },
  creator_profile: { locked: true, credits: UNLOCK_CREATOR_CREDITS, hide: ["name"] },
  chat_contact: { locked: true, credits: 10, allow_unlock: true },
};

// -----------------------------------------------------------------------
// Feature access matrix (Admin → Access Control). Every function of the
// Creator and Brand portals, grouped by module. Each feature is one of:
//  * page   — a whole screen. Free / Credits (a one-time unlock per user,
//             after which it stays open) / Off (hidden from the sidebar and
//             blocked).
//  * action — something done repeatedly. Free / Credits (charged on every
//             use) / Off (blocked).
//  * rule   — one of the ACCESS_RULES lock points above (per-target unlock).
//  * core   — always on; turning it off would break an in-flight deal.
// -----------------------------------------------------------------------
export const FEATURE_MODES = ["free", "credits", "off"] as const;
export type FeatureMode = (typeof FEATURE_MODES)[number];
export interface FeatureConfig {
  mode: FeatureMode;
  credits: number;
}
export type FeatureKind = "page" | "action" | "rule" | "core";
export interface FeatureItem {
  key: string;
  title: string;
  description: string;
  kind: FeatureKind;
  /** page features: the route it gates (also hides/locks the sidebar link). */
  href?: string;
  /** rule features: which ACCESS_RULES entry this row edits. */
  rule?: AccessRuleKey;
  /** Starting setting before an admin changes it (default: Free). */
  defaults?: FeatureConfig;
  /** Optional function the admin added from "Add a function" (FEATURE_EXTRAS). */
  extra?: boolean;
}

// -----------------------------------------------------------------------
// AI Content Studio tools (proposal §4.12). Each tool is its own action
// feature per portal ("creator.ai.caption", "brand.ai.ad_copy"…), so the
// admin prices / disables every tool separately for creators and brands in
// Access Control. `defaultCredits` is the starting price.
// -----------------------------------------------------------------------
export type AiToolKind = "text" | "image" | "video";
export type AiToolGroup = "write" | "visual" | "plan";
export interface AiTool {
  id: string;
  title: string;
  description: string;
  kind: AiToolKind;
  group: AiToolGroup;
  portals: FeaturePortal[];
  defaultCredits: number;
  /** Prompt box placeholder. */
  placeholder: string;
  /** Extra inputs shown for this tool. */
  options: ("platform" | "tone" | "length")[];
  /** What the model is asked to do (system instruction). */
  instruction: string;
}

export const AI_PLATFORMS = ["Instagram", "Facebook", "YouTube", "LinkedIn", "X (Twitter)", "TikTok"] as const;
export const AI_TONES = ["Friendly", "Professional", "Witty", "Luxury", "Bold", "Inspirational"] as const;
export const AI_LENGTHS = ["Short", "Medium", "Long"] as const;

export const AI_TOOLS: AiTool[] = [
  {
    id: "caption",
    title: "Captions",
    description: "Platform-ready captions with a hook and call to action.",
    kind: "text",
    group: "write",
    portals: ["creator", "brand"],
    defaultCredits: 1,
    placeholder: "What's the post about? e.g. Morning skincare routine with the new vitamin C serum",
    options: ["platform", "tone", "length"],
    instruction: "Write 3 alternative social media captions. Each has a strong hook in the first line, fits the platform's style and ends with a call to action. Number them.",
  },
  {
    id: "hashtags",
    title: "Hashtags",
    description: "Relevant and trending hashtags for a post or campaign.",
    kind: "text",
    group: "write",
    portals: ["creator", "brand"],
    defaultCredits: 1,
    placeholder: "Topic, niche or product, e.g. vegan protein bars for gym-goers in Dubai",
    options: ["platform"],
    instruction: "Suggest 25 relevant hashtags grouped as: broad reach, niche, and branded/location. Output hashtags only, one group per line with a short label.",
  },
  {
    id: "post",
    title: "Social post",
    description: "A complete post: copy, emoji and structure.",
    kind: "text",
    group: "write",
    portals: ["creator", "brand"],
    defaultCredits: 2,
    placeholder: "What should the post say? e.g. Announce our Ramadan offer — 20% off all fragrances",
    options: ["platform", "tone", "length"],
    instruction: "Write one complete, ready-to-publish social media post for the platform, with line breaks and a clear call to action.",
  },
  {
    id: "script",
    title: "Reel / video script",
    description: "A shot-by-shot script for a reel, short or YouTube video.",
    kind: "text",
    group: "write",
    portals: ["creator", "brand"],
    defaultCredits: 2,
    placeholder: "Video idea, e.g. 30-second reel reviewing wireless earbuds for runners",
    options: ["platform", "tone", "length"],
    instruction: "Write a short-form video script with a hook (first 3 seconds), scenes with on-screen text and voice-over, and a closing call to action.",
  },
  {
    id: "blog",
    title: "Blog / article",
    description: "Long-form marketing content with headings.",
    kind: "text",
    group: "write",
    portals: ["brand"],
    defaultCredits: 3,
    placeholder: "Topic and audience, e.g. 5 ways cafés can use influencer marketing in 2026",
    options: ["tone", "length"],
    instruction: "Write a well-structured marketing blog article with a title, short intro, H2 sections and a conclusion with a call to action. Use Markdown headings.",
  },
  {
    id: "ad_copy",
    title: "Ad copy",
    description: "High-converting copy for Meta, Google and LinkedIn ads.",
    kind: "text",
    group: "write",
    portals: ["brand"],
    defaultCredits: 2,
    placeholder: "Product, offer and audience, e.g. Online yoga classes, first month free, women 25-40",
    options: ["platform", "tone"],
    instruction: "Write 3 ad variations. Each has a headline (max 40 characters), primary text (max 125 characters) and a call-to-action button label.",
  },
  {
    id: "email",
    title: "Email copy",
    description: "Subject lines and body for a marketing email.",
    kind: "text",
    group: "write",
    portals: ["brand"],
    defaultCredits: 2,
    placeholder: "What's the email for? e.g. Invite past customers to our new store opening",
    options: ["tone", "length"],
    instruction: "Write a marketing email: 3 subject line options, a preview line, and the email body with a clear call to action.",
  },
  {
    id: "ideas",
    title: "Content & campaign ideas",
    description: "Ideas, target audience and a posting plan.",
    kind: "text",
    group: "plan",
    portals: ["creator", "brand"],
    defaultCredits: 2,
    placeholder: "Goal, e.g. Grow my food channel with 10 reel ideas for Dubai cafés",
    options: ["platform"],
    instruction: "Suggest 10 specific content or campaign ideas for the goal, the ideal target audience, and a simple weekly posting schedule.",
  },
  {
    id: "image",
    title: "AI image",
    description: "Promotional images and social creatives.",
    kind: "image",
    group: "visual",
    portals: ["creator", "brand"],
    defaultCredits: 5,
    placeholder: "Describe the image, e.g. Flat-lay of a gold perfume bottle on white marble, soft morning light",
    options: [],
    instruction: "",
  },
  {
    id: "poster",
    title: "Poster / banner",
    description: "Banners, posters and ad creatives with space for text.",
    kind: "image",
    group: "visual",
    portals: ["brand"],
    defaultCredits: 6,
    placeholder: "Describe the poster, e.g. Summer sale banner for a sneaker store, bold colours",
    options: [],
    instruction: "Design a clean marketing poster/banner with clear empty space for headline text.",
  },
  {
    id: "video",
    title: "AI video",
    description: "Short promotional videos and reels.",
    kind: "video",
    group: "visual",
    portals: ["creator", "brand"],
    defaultCredits: 20,
    placeholder: "Describe the video, e.g. 8-second product showcase of a rotating smartwatch",
    options: [],
    instruction: "",
  },
];

export function aiToolFeatureKey(portal: FeaturePortal, toolId: string): string {
  return `${portal}.ai.${toolId}`;
}

function aiToolItems(portal: FeaturePortal): FeatureItem[] {
  return AI_TOOLS.filter((t) => t.portals.includes(portal)).map((t) => ({
    key: aiToolFeatureKey(portal, t.id),
    title: `AI — ${t.title}`,
    description: t.description,
    kind: "action" as const,
    defaults: { mode: "credits" as const, credits: t.defaultCredits },
  }));
}
export interface FeatureModule {
  id: string;
  title: string;
  icon: string;
  items: FeatureItem[];
}
export type FeaturePortal = "creator" | "brand";

export const FEATURE_CATALOG: Record<FeaturePortal, FeatureModule[]> = {
  creator: [
    {
      id: "dashboard",
      title: "Dashboard",
      icon: "dashboard",
      items: [{ key: "creator.dashboard", title: "View dashboard", description: "Earnings, invitations, tasks and profile completion.", kind: "core" }],
    },
    {
      id: "campaigns",
      title: "Campaigns",
      icon: "campaigns",
      items: [
        { key: "creator.campaigns", title: "Search campaigns", description: "Browse open campaign briefs.", kind: "page", href: "/creator/campaigns" },
        { key: "creator.campaign_details", title: "View campaign details", description: "Open a campaign brief to read the full details — deliverables, requirements and brand.", kind: "page" },
        { key: "rule.brand_identity_paid", title: "Reveal brand — paid campaigns", description: "See which brand posted a paid campaign (needed to apply).", kind: "rule", rule: "brand_identity_paid" },
        { key: "rule.brand_identity_barter", title: "Reveal brand — barter campaigns", description: "Same for barter / product-exchange campaigns.", kind: "rule", rule: "brand_identity_barter" },
        { key: "rule.campaign_apply", title: "Apply to a campaign", description: "Submit an application with a quote and notes.", kind: "rule", rule: "campaign_apply" },
      ],
    },
    {
      id: "collaboration",
      title: "Collaborations & Chat",
      icon: "collab",
      items: [
        { key: "creator.collaborations", title: "Collaborations", description: "Accept, decline and run collaborations.", kind: "core" },
        { key: "creator.chat_offer", title: "Send an offer in chat", description: "Counter-offer budget, deliverables and deadline.", kind: "action" },
        { key: "creator.chat_file", title: "Share files in chat", description: "Attach briefs, drafts and mock-ups.", kind: "action" },
        { key: "creator.agreements", title: "Review & sign agreements", description: "Digital agreement signing.", kind: "core" },
        { key: "creator.deliverables", title: "Submit deliverables", description: "Hand in content for brand review.", kind: "core" },
        { key: "creator.calendar", title: "Events & calendar", description: "Visits, deadlines and publishing schedule.", kind: "page", href: "/creator/calendar" },
      ],
    },
    {
      id: "profile",
      title: "Profile & Media Kit",
      icon: "mediakit",
      items: [
        { key: "creator.profile", title: "Edit profile, packages & pricing", description: "Bio, categories, rate card and availability.", kind: "core" },
        { key: "creator.portfolio_add", title: "Add portfolio items", description: "Upload past work and campaign highlights.", kind: "action" },
        { key: "creator.media_kit", title: "Media kit", description: "The presentation-ready media kit page.", kind: "page", href: "/creator/media-kit" },
        { key: "creator.media_kit_pdf", title: "Download media kit PDF", description: "Generate the PDF to share outside BrandGills.", kind: "action" },
        { key: "creator.social", title: "Social accounts", description: "Connect Instagram, YouTube and other platforms.", kind: "page", href: "/creator/social" },
      ],
    },
    {
      id: "ai",
      title: "AI Content Studio",
      icon: "ai",
      items: [
        { key: "creator.ai_studio", title: "Open AI Content Studio", description: "Access to the studio itself. Each tool below is priced per generation.", kind: "page", href: "/creator/ai-studio" },
        ...aiToolItems("creator"),
      ],
    },
    {
      id: "insights",
      title: "Insights",
      icon: "reports",
      items: [{ key: "creator.reports", title: "Reports", description: "Earnings, collaboration and profile reports.", kind: "page", href: "/creator/reports" }],
    },
    {
      id: "account",
      title: "Wallet & Account",
      icon: "wallet",
      items: [
        { key: "creator.wallet", title: "Wallet, credits & payouts", description: "Buy credits, memberships and withdraw earnings.", kind: "core" },
        { key: "creator.support", title: "Help & support", description: "Raise and follow support tickets.", kind: "core" },
      ],
    },
  ],
  brand: [
    {
      id: "dashboard",
      title: "Dashboard & Profile",
      icon: "dashboard",
      items: [
        { key: "brand.dashboard", title: "View dashboard", description: "Campaign stats, secured funds and pending approvals.", kind: "core" },
        { key: "brand.profile", title: "Brand profile", description: "Company details and verification documents.", kind: "core" },
      ],
    },
    {
      id: "discovery",
      title: "Find Creators",
      icon: "discovery",
      items: [
        { key: "brand.discovery", title: "Search creators", description: "Browse and filter creators.", kind: "page", href: "/brand/discovery" },
        { key: "rule.creator_profile", title: "Unlock creator identity & full profile", description: "Reveal the name, @handle and social links. Charged once per creator, also when an offer is sent.", kind: "rule", rule: "creator_profile" },
      ],
    },
    {
      id: "campaigns",
      title: "Campaigns",
      icon: "campaigns",
      items: [
        { key: "brand.campaign_create", title: "Post a campaign", description: "Publish a new campaign brief.", kind: "action" },
        { key: "brand.applications", title: "Review applications", description: "Accept or decline creator applications.", kind: "core" },
      ],
    },
    {
      id: "collaboration",
      title: "Collaborations & Chat",
      icon: "collab",
      items: [
        { key: "brand.invite", title: "Send an offer", description: "Send a creator an offer from Find Creators.", kind: "action" },
        { key: "brand.campaign_invite", title: "Invite to another campaign", description: "From the chat, invite a creator to another of your live campaigns.", kind: "action" },
        { key: "brand.chat_offer", title: "Send an offer in chat", description: "Propose budget, deliverables and deadline.", kind: "action" },
        { key: "brand.chat_file", title: "Share files in chat", description: "Attach briefs, product sheets and references.", kind: "action" },
        { key: "brand.agreements", title: "Agreements, secured funds & approvals", description: "Send agreements, secure funds and approve deliverables.", kind: "core" },
        { key: "brand.calendar", title: "Events", description: "Networking events published by BrandGills.", kind: "page", href: "/brand/calendar" },
      ],
    },
    {
      id: "ai",
      title: "AI Content Studio",
      icon: "ai",
      items: [
        { key: "brand.ai_studio", title: "Open AI Content Studio", description: "Access to the studio itself. Each tool below is priced per generation.", kind: "page", href: "/brand/ai-studio" },
        ...aiToolItems("brand"),
      ],
    },
    {
      id: "marketing",
      title: "Marketing",
      icon: "marketing",
      items: [
        { key: "brand.marketing", title: "Marketing Automation", description: "WhatsApp and Email campaigns to creators in your network.", kind: "page", href: "/brand/marketing" },
        { key: "brand.google_business", title: "Google Reviews", description: "Google Business Profile reviews for every location: AI replies, auto-reply rules, alerts, review requests and review QR posters.", kind: "page", href: "/brand/google-business" },
        { key: "brand.ai_ads", title: "AI Ads Manager", description: "Meta and TikTok ads.", kind: "page", href: "/brand/ai-ads" },
        { key: "brand.loyalty", title: "Loyalty, Coupons & Wallet card", description: "Points and stamp card, rewards, coupon codes, wallet card and the counter screen for each store.", kind: "page", href: "/brand/loyalty" },
        { key: "brand.wifi", title: "WiFi Marketing", description: "Store WiFi login page (captive portal): guests, visits, offers and QR posters for each store.", kind: "page", href: "/brand/wifi" },
      ],
    },
    {
      id: "finance",
      title: "Finance & Reports",
      icon: "wallet",
      items: [
        { key: "brand.wallet", title: "Wallet, credits & payments", description: "Wallet top-ups, credits, memberships and payments.", kind: "core" },
        { key: "brand.reports", title: "Reports", description: "Campaign performance and spend reports.", kind: "page", href: "/brand/reports" },
        { key: "brand.support", title: "Help & support", description: "Raise and follow support tickets.", kind: "core" },
      ],
    },
  ],
};

// -----------------------------------------------------------------------
// Smaller functions the admin can ADD to Access Control ("Add a function").
// Until added they're simply free; once added they get the same Free /
// Credits / Off setting as every other row (enforced where noted).
// -----------------------------------------------------------------------
export interface FeatureExtra extends FeatureItem {
  portal: FeaturePortal;
  /** Which FEATURE_CATALOG module it's listed under. */
  module: string;
}
export const FEATURE_EXTRAS: FeatureExtra[] = [
  { portal: "brand", module: "discovery", key: "brand.discovery_compare", title: "Compare creators", description: "Open the side-by-side comparison of up to 4 creators.", kind: "action", extra: true },
  { portal: "brand", module: "discovery", key: "brand.discovery_shortlist", title: "Shortlist creators", description: "Save a creator to the shortlist.", kind: "action", extra: true },
  { portal: "brand", module: "campaigns", key: "brand.campaign_duplicate", title: "Duplicate a campaign", description: "Start a new brief pre-filled from an existing campaign.", kind: "action", extra: true },
  { portal: "brand", module: "campaigns", key: "brand.campaign_report", title: "Campaign performance report", description: "Per-campaign funnel, spend, reach and creator table.", kind: "page", extra: true },
  { portal: "brand", module: "dashboard", key: "brand.team", title: "Team members", description: "Invite teammates with their own login.", kind: "page", href: "/brand/team", extra: true },
  { portal: "brand", module: "dashboard", key: "brand.clients", title: "Agency client brands", description: "Run several client brands from one agency login.", kind: "page", href: "/brand/clients", extra: true },
  { portal: "creator", module: "account", key: "creator.invoices", title: "Invoices", description: "Download invoices for collaboration payouts.", kind: "page", extra: true },
  { portal: "creator", module: "profile", key: "creator.certifications", title: "Add certifications", description: "Save certifications shown on the media kit.", kind: "action", extra: true },
  { portal: "creator", module: "campaigns", key: "creator.applied_campaigns", title: "Applied campaigns", description: "Track every application and its status.", kind: "page", href: "/creator/applied-campaigns", extra: true },
  { portal: "creator", module: "collaboration", key: "creator.close_deal", title: "Close a deal", description: "Cancel a collaboration and refund the brand.", kind: "action", extra: true },
  { portal: "creator", module: "collaboration", key: "creator.rate_collab", title: "Rate a collaboration", description: "Leave a rating and review for the brand.", kind: "action", extra: true },
  { portal: "creator", module: "collaboration", key: "creator.event_join", title: "Register for events", description: "Sign up for BrandGills events from the calendar.", kind: "action", extra: true },
  { portal: "creator", module: "account", key: "creator.notifications", title: "Notifications", description: "The notifications inbox.", kind: "page", href: "/creator/notifications", extra: true },
  { portal: "creator", module: "account", key: "creator.billing", title: "Billing & plan", description: "Membership plan and billing history.", kind: "page", href: "/creator/billing", extra: true },
  { portal: "creator", module: "account", key: "creator.withdraw", title: "Withdraw earnings", description: "Request a payout of the wallet balance.", kind: "action", extra: true },
  { portal: "brand", module: "collaboration", key: "brand.agreement_send", title: "Send an agreement", description: "Send the contract to the creator for signing.", kind: "action", extra: true },
  { portal: "brand", module: "collaboration", key: "brand.rate_collab", title: "Rate a collaboration", description: "Leave a rating and review for the creator.", kind: "action", extra: true },
  { portal: "brand", module: "marketing", key: "brand.marketing_send", title: "Send a marketing campaign", description: "Queue and send an e-mail / WhatsApp campaign to creators in your network.", kind: "action", extra: true },
  { portal: "brand", module: "dashboard", key: "brand.notifications", title: "Notifications", description: "The notifications inbox.", kind: "page", href: "/brand/notifications", extra: true },
  { portal: "brand", module: "finance", key: "brand.billing", title: "Billing & plan", description: "Membership plan and billing history.", kind: "page", href: "/brand/billing", extra: true },
  { portal: "brand", module: "finance", key: "brand.payments", title: "Payments", description: "Payouts to creators and payment history.", kind: "page", href: "/brand/payments", extra: true },
];

/**
 * Functions a membership plan can cap per membership period ("up to 10
 * campaigns"). Only things that are counted for real and checked in every
 * code path that does them.
 */
export const PLAN_LIMITS: Record<string, { noun: string; portal: FeaturePortal }> = {
  "brand.campaign_create": { noun: "campaigns", portal: "brand" },
  "rule.creator_profile": { noun: "creator profiles unlocked", portal: "brand" },
  "brand.campaign_invite": { noun: "campaign invites", portal: "brand" },
  "rule.campaign_apply": { noun: "campaign applications", portal: "creator" },
  "brand.marketing_whatsapp": { noun: "WhatsApp messages", portal: "brand" },
  "brand.marketing_email": { noun: "marketing emails", portal: "brand" },
};

/** A portal's modules with the extras the admin has added merged in. */
export function featureModules(portal: FeaturePortal, added: string[]): FeatureModule[] {
  const extras = FEATURE_EXTRAS.filter((e) => e.portal === portal && added.includes(e.key));
  return FEATURE_CATALOG[portal].map((m) => ({ ...m, items: [...m.items, ...extras.filter((e) => e.module === m.id)] }));
}

/** Every page/action feature key (rule and core rows are configured elsewhere / not configurable). */
export const FEATURE_KEYS: string[] = [
  ...Object.values(FEATURE_CATALOG)
    .flatMap((mods) => mods.flatMap((m) => m.items))
    .filter((i) => i.kind === "page" || i.kind === "action")
    .map((i) => i.key),
  ...FEATURE_EXTRAS.map((e) => e.key),
];

export function featureItem(key: string): FeatureItem | undefined {
  for (const mods of Object.values(FEATURE_CATALOG)) {
    for (const m of mods) {
      const hit = m.items.find((i) => i.key === key);
      if (hit) return hit;
    }
  }
  return FEATURE_EXTRAS.find((e) => e.key === key);
}

const DEFAULT_FEATURE: FeatureConfig = { mode: "free", credits: 0 };

/** Credits a feature costs right now (0 unless it's in Credits mode). */
export function featureCost(f: FeatureConfig | undefined): number {
  return f && f.mode === "credits" ? Math.max(0, Math.round(f.credits)) : 0;
}

/** Credits to unlock a rule's target right now (0 when the rule is open). */
export function accessCost(rule: AccessRuleConfig): number {
  return rule.locked ? Math.max(0, Math.round(rule.credits)) : 0;
}

export const DEFAULT_PLATFORM_SETTINGS: PlatformSettings = {
  general: {
    platform_name: "BrandGills",
    support_email: "",
    support_phone: "",
    maintenance_mode: false,
    session_timeout_minutes: 60,
    self_password_reset: true,
  },
  branding: { logo_url: "", favicon_url: "", tagline: "", accent_color: "" },
  creator_refer: {
    enabled: true,
    url: "",
    title: "Refer & Earn",
    text: "Invite other creators to BrandGills and earn when they join.",
    reward_type: "credits",
    reward_value: 50,
    friend_value: 0,
    max_referrals: 10,
    reward_when: "signup",
    starts_on: "",
    ends_on: "",
    msg_whatsapp: "Hey! I get paid brand collaborations on BrandGills. Join with my link: {link}",
    msg_instagram: "Creators, I find paid collabs on BrandGills. Join with my link: {link}",
    msg_email_subject: "{name} invited you to BrandGills",
    banner_url: "",
    show_qr: true,
    audience: "all",
    countries: [],
  },
  invoice: { format: DEFAULT_INVOICE_FORMAT, countries: {} },
  agreements: { templates: [] },
  billing: {
    company_name: "",
    address: "",
    tax_id: "",
    tax_pct: 5,
    bank_account_holder: "Brandgills ventures - F.Z.E",
    bank_iban: "AE090860000009165459583",
    bank_bic: "WIOBAEADXXX",
    bank_name: "Wio Bank",
    bank_address: "Etihad Airways Centre 5th Floor, Abu Dhabi, UAE",
  },
  niches: { items: CAMPAIGN_CATEGORIES.filter((c) => c !== "Other").map((name) => ({ name, hidden: false })) },
  verification: DEFAULT_VERIFICATION_DOCS,
  commission: { default_pct: PLATFORM_FEE_PCT, brand_pct: 0, by_campaign_type: {} },
  payouts: { min_withdrawal_inr: 0, withdrawal_fee_pct: 0, withdrawal_fee_flat_inr: 0, sales_min_payout_inr: 0, sales_fee_pct: 0, sales_fee_flat_inr: 0 },
  credits: { unlock_creator: UNLOCK_CREATOR_CREDITS, reveal_paid_campaign_brand: 0, reveal_barter_campaign_brand: 0, validity_days: 0 },
  ai: {
    provider: "gemini",
    text_model: "gemini-3.6-flash",
    // The proposal (§3.3): OpenAI GPT Image (gpt-image-1 is retired; gpt-image-2 replaces it) and Kling 3.0 Standard for video.
    image_model: "gpt-image-2",
    video_model: "kling-3.0",
    enabled: false,
    credits_per_text: 1,
    credits_per_image: 5,
    credits_per_video: 20,
    free_monthly_limit: 20,
  },
  notifications: { email: true, whatsapp: false, sms: false, push: false },
  sales: {
    default_commission_pct: 10,
    override_pcts: [],
    referral_discount_pct: 10,
    referral_discount_type: "percent",
    referral_discount_fixed_inr: 0,
    referral_cookie_days: 30,
    recurring_commission_pct: 5,
    inactive_after_days: 0,
    inactive_min_sale_inr: 0,
  },
  access: DEFAULT_ACCESS,
  features: {},
  feature_extras: { added: [] },
  agency_features: {},
};

/** Deep-merges stored settings over the defaults, one section at a time. */
export function mergePlatformSettings(stored: unknown): PlatformSettings {
  const s = (stored && typeof stored === "object" ? stored : {}) as Partial<Record<keyof PlatformSettings, object>>;
  const out = { ...DEFAULT_PLATFORM_SETTINGS } as Record<keyof PlatformSettings, object>;
  for (const key of Object.keys(DEFAULT_PLATFORM_SETTINGS) as (keyof PlatformSettings)[]) {
    out[key] = { ...DEFAULT_PLATFORM_SETTINGS[key], ...(s[key] ?? {}) };
  }
  const storedNiches = (s.niches as { items?: unknown } | undefined)?.items;
  if (!Array.isArray(storedNiches)) out.niches = DEFAULT_PLATFORM_SETTINGS.niches;
  // Access rules are one level deeper — merge each rule on its own so a
  // newly added rule (or field) always has its default.
  const storedAccess = (s.access ?? {}) as Partial<Record<AccessRuleKey, Partial<AccessRuleConfig>>>;
  const access = Object.fromEntries(ACCESS_RULE_KEYS.map((k) => [k, { ...DEFAULT_ACCESS[k], ...(storedAccess[k] ?? {}) }])) as Record<AccessRuleKey, AccessRuleConfig>;
  // Before the Access Center, the creator-unlock price lived in credits.unlock_creator.
  const legacyUnlock = (s.credits as { unlock_creator?: number } | undefined)?.unlock_creator;
  if (storedAccess.creator_profile?.credits === undefined && typeof legacyUnlock === "number") access.creator_profile.credits = legacyUnlock;
  out.access = access;
  const storedFeatures = (s.features ?? {}) as Record<string, Partial<FeatureConfig>>;
  out.features = Object.fromEntries(
    FEATURE_KEYS.map((k) => {
      const f = { ...DEFAULT_FEATURE, ...(featureItem(k)?.defaults ?? {}), ...(storedFeatures[k] ?? {}) };
      return [k, { mode: (FEATURE_MODES as readonly string[]).includes(f.mode) ? f.mode : "free", credits: Math.max(0, Math.round(Number(f.credits) || 0)) }];
    }),
  );
  const addedRaw = (s.feature_extras as { added?: unknown } | undefined)?.added;
  out.feature_extras = { added: Array.isArray(addedRaw) ? addedRaw.filter((k): k is string => typeof k === "string" && FEATURE_EXTRAS.some((e) => e.key === k)) : [] };
  const storedAgency = (s.agency_features ?? {}) as Record<string, Partial<FeatureConfig>>;
  out.agency_features = Object.fromEntries(
    Object.entries(storedAgency)
      .filter(([k, v]) => (FEATURE_KEYS.includes(k) || k === "rule.creator_profile") && v && (FEATURE_MODES as readonly string[]).includes(v.mode as string))
      .map(([k, v]) => [k, { mode: v.mode as FeatureMode, credits: Math.max(0, Math.round(Number(v.credits) || 0)) }]),
  );
  return out as unknown as PlatformSettings;
}

export interface MembershipPlan {
  /** Per-feature access / credit overrides for this plan's members (migration 0059). */
  access?: Record<string, FeatureConfig> | null;
  id: string;
  name: string;
  /** Who can buy it; a mix is the kinds joined by commas (migration 0094). */
  audience: "creator" | "brand" | "agency" | "all" | "creator,brand" | "creator,agency" | "brand,agency";
  price_inr: number;
  duration_days: number;
  credits_included: number;
  ai_monthly_limit: number | null;
  features: string[];
  active: boolean;
  /** Still being prepared; also inactive (migration 0093). */
  draft?: boolean;
  /** Free trial length in days, 0 = no trial (migration 0095). */
  trial_days?: number;
  /** Price when bought yearly (365 days); null = no yearly option (migration 0096). */
  price_yearly_inr?: number | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export const SUPPORT_CATEGORIES = ["account", "payment", "campaign", "collaboration", "dispute", "technical", "feedback", "other"] as const;
export type SupportCategory = (typeof SUPPORT_CATEGORIES)[number];
export const SUPPORT_PRIORITIES = ["low", "normal", "high", "urgent"] as const;
export type SupportPriority = (typeof SUPPORT_PRIORITIES)[number];
export const SUPPORT_STATUSES = ["open", "in_progress", "resolved", "closed"] as const;
export type SupportStatus = (typeof SUPPORT_STATUSES)[number];

export interface SupportTicket {
  id: string;
  profile_id: string;
  subject: string;
  category: SupportCategory;
  priority: SupportPriority;
  status: SupportStatus;
  collaboration_id: string | null;
  assigned_to: string | null;
  last_reply_by_staff: boolean;
  created_at: string;
  updated_at: string;
}

export interface SupportMessage {
  id: string;
  ticket_id: string;
  sender_id: string | null;
  is_staff: boolean;
  body: string;
  /** Screenshots attached to the message (migration 0078). */
  attachments?: { url: string; name: string }[] | null;
  created_at: string;
}

export const ANNOUNCEMENT_KINDS = ["announcement", "event", "promotion", "feature", "maintenance"] as const;
export type AnnouncementKind = (typeof ANNOUNCEMENT_KINDS)[number];

export const ANNOUNCEMENT_KIND_META: Record<AnnouncementKind, { label: string; sub: string }> = {
  announcement: { label: "Announcement", sub: "General news for users" },
  event: { label: "Event", sub: "Meetup, workshop or launch with a date & venue" },
  promotion: { label: "Promotion", sub: "Offer, discount or campaign" },
  feature: { label: "New Feature", sub: "Product update or release" },
  maintenance: { label: "Maintenance", sub: "Planned downtime notice" },
};

/** none = no date; single = one day with start/end time; range = start → end date & time. */
export type AnnouncementScheduleMode = "none" | "single" | "range";

export interface Announcement {
  id: string;
  title: string;
  body: string;
  kind: AnnouncementKind;
  audience: string[];
  active: boolean;
  starts_at: string;
  ends_at: string | null;
  notified_at: string | null;
  created_at: string;
  image_url: string | null;
  cta_label: string | null;
  cta_url: string | null;
  schedule_mode: AnnouncementScheduleMode;
  event_starts_at: string | null;
  event_ends_at: string | null;
  venue_name: string | null;
  venue_address: string | null;
  venue_map_url: string | null;
  location_mode: AnnouncementLocationMode;
  online_url: string | null;
  online_code: string | null;
}

/** none = no location; venue = physical place; online = shared link (+ optional code). */
export type AnnouncementLocationMode = "none" | "venue" | "online";

export const CMS_TYPES = ["page", "faq", "blog"] as const;
export type CmsType = (typeof CMS_TYPES)[number];

export interface CmsEntry {
  id: string;
  type: CmsType;
  slug: string;
  title: string;
  excerpt: string | null;
  body: string;
  image_url: string | null;
  sort_order: number;
  published: boolean;
  published_at: string | null;
  created_at: string;
  updated_at: string;
}

export const REFERRAL_ITEM_TYPES = ["creator_membership", "brand_membership", "onsite_service", "other"] as const;
export type ReferralItemType = (typeof REFERRAL_ITEM_TYPES)[number];
export const REFERRAL_STATUSES = ["pending", "approved", "paid", "rejected", "cancelled"] as const;
export type ReferralStatus = (typeof REFERRAL_STATUSES)[number];

export interface ReferralSale {
  id: string;
  sales_id: string;
  customer_id: string | null;
  customer_name: string | null;
  source: "platform" | "onsite";
  item_type: ReferralItemType;
  item_label: string;
  sale_amount: number;
  commission_pct: number;
  commission_amount: number;
  status: ReferralStatus;
  /** 0 = the seller's own commission; 1+ = team override for that upline level. */
  level: number;
  /** For override rows: the direct sale that generated it. */
  source_sale_id: string | null;
  /** For override rows: the downline member who made the sale. */
  earned_from_id: string | null;
  /** Set on a Franchise Partner's commission (migration 0080); null for own and team commission. */
  franchise_kind?: FranchiseKind | null;
  /** Recurring on-site sale (migration 0083): the first row, and the monthly rows linked to it. */
  recurring?: boolean;
  recurring_parent_id?: string | null;
  recurring_month?: number | null;
  /** An approved on-site client the admin marked expired (migration 0097); its unpaid commission stops. */
  expired_at?: string | null;
  note: string | null;
  created_at: string;
  approved_at: string | null;
  paid_at: string | null;
}

/** State Franchise Partner (one state) or Country Franchise Partner (one country). */
export type FranchiseKind = "state" | "country";
export const FRANCHISE_LABEL: Record<FranchiseKind, string> = { state: "State Franchise Partner", country: "Country Franchise Partner" };
/** A Franchise Partner's commission on someone else's sale in their area. */
export const isFranchiseSale = (s: Pick<ReferralSale, "franchise_kind">) => !!s.franchise_kind;
/** A sponsor's Team Sales override (level 1+, not franchise). */
export const isTeamSale = (s: Pick<ReferralSale, "level" | "franchise_kind">) => s.level > 0 && !s.franchise_kind;
/** "Direct", "Team L2" or "State franchise" — the short label for a commission row. */
export const saleKindLabel = (s: Pick<ReferralSale, "level" | "franchise_kind">) =>
  s.franchise_kind ? `${s.franchise_kind === "state" ? "State" : "Country"} franchise` : s.level > 0 ? `Team L${s.level}` : "Direct";
