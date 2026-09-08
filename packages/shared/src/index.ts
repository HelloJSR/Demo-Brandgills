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
  created_at: string;
  updated_at: string;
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
  updated_at: string;
}
