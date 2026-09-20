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

// Account types selectable during public self-registration.
// Admin accounts are provisioned separately, never through public signup.
export const REGISTRABLE_ACCOUNT_TYPES = ["creator", "brand", "agency", "sales"] as const;
export type RegistrableAccountType = (typeof REGISTRABLE_ACCOUNT_TYPES)[number];

export const ACCOUNT_TYPE_META: Record<
  RegistrableAccountType,
  { label: string; description: string }
> = {
  creator: { label: "Content Creator", description: "Get discovered & paid for content" },
  brand: { label: "Brand", description: "Run influencer campaigns" },
  agency: { label: "Agency", description: "Manage brands & creators together" },
  sales: { label: "Agent / Individual", description: "Refer & earn commissions" },
};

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
  payout_method: "upi" | "bank" | null;
  payout_upi_id: string | null;
  payout_bank_account: string | null;
  payout_bank_ifsc: string | null;
  payout_bank_holder_name: string | null;
  created_at: string;
  updated_at: string;
}

export interface WithdrawalRequest {
  id: string;
  creator_id: string;
  amount: number;
  payout_method: "upi" | "bank";
  payout_details: Record<string, string>;
  status: "pending" | "paid" | "rejected";
  admin_note: string | null;
  requested_at: string;
  processed_at: string | null;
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
  scheduling: "Scheduling",
  escrow_funded: "Escrow Funded",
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
  { label: "Unlock a Creator (Discovery / Invite)", credits: UNLOCK_CREATOR_CREDITS },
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

export interface CreatorProfile {
  profile_id: string;
  bio: string | null;
  about: string | null;
  categories: string[];
  location: string | null;
  languages: string[];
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
