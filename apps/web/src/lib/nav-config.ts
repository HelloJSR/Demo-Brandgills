import type { IconName } from "@/components/icons/Icon";
import type { AccountType } from "@brandgills/shared";

export interface NavSubItem {
  id: string;
  label: string;
  icon: IconName;
  /** Jump to a section of the parent page… */
  hash?: string;
  /** …or open a page of its own. */
  href?: string;
}
import { AI_MARKETING_LIVE } from "@/lib/ai-marketing";

export interface NavItem {
  id: string;
  label: string;
  icon: IconName;
  href: string;
  /** Small tag after the label, e.g. "Soon". */
  tag?: string;
  subItems?: NavSubItem[];
}
export interface NavSection {
  section: string;
  items: NavItem[];
}

// Only the Creator Portal (Phase 2) is fully wired up. Other roles keep the
// single Dashboard entry until their phases land — matches the actual set of
// routes that exist today rather than linking to screens that don't.
export const NAV_CONFIG: Record<AccountType, NavSection[]> = {
  // Order agreed with the owner (Nov 2026): Overview, the work, Events, Plans, Finance,
  // AI Marketing, Profile, then Notifications / How to use / Help on their own.
  creator: [
    { section: "", items: [{ id: "dashboard", label: "Overview", icon: "dashboard", href: "/creator/dashboard" }] },
    {
      section: "Opportunities",
      items: [
        { id: "campaigns", label: "Find Collaborations", icon: "campaigns", href: "/creator/campaigns" },
        { id: "collaborations", label: "My Collaborations", icon: "collab", href: "/creator/collaborations" },
        { id: "chat", label: "Chat & Negotiation", icon: "chatDouble", href: "/creator/chat" },
        { id: "agreements", label: "Agreements", icon: "agreement", href: "/creator/agreements" },
        { id: "deliverables", label: "Deliverables", icon: "upload", href: "/creator/deliverables" },
      ],
    },
    { section: "", items: [{ id: "calendar", label: "Events", icon: "calendar", href: "/creator/calendar" }] },
    {
      section: "Plans",
      items: [
        { id: "creatorMembership", label: "My Subscription", icon: "loyalty", href: "/creator/membership" },
        { id: "credits", label: "My Credits", icon: "ai", href: "/creator/credits" },
      ],
    },
    {
      section: "Finance",
      items: [
        { id: "wallet", label: "Wallet", icon: "wallet", href: "/creator/wallet" },
        { id: "earnings", label: "My Earnings", icon: "coin", href: "/creator/earnings" },
        { id: "referEarn", label: "Refer & Earn", icon: "users", href: "/creator/refer-earn" },
        { id: "billing", label: "Billing", icon: "list", href: "/creator/billing" },
        { id: "reports", label: "Reports", icon: "reports", href: "/creator/reports" },
      ],
    },
    AI_MARKETING_LIVE
      ? {
          section: "AI Marketing",
          items: [{ id: "aiStudio", label: "AI Content Studio", icon: "ai", href: "/creator/ai-studio", tag: "Soon" }],
        }
      : { section: "", items: [{ id: "aiMarketing", label: "AI Marketing", icon: "ai", href: "/creator/ai-marketing", tag: "Launching soon" }] },
    {
      section: "",
      items: [
        { id: "notifications", label: "Notifications", icon: "notification", href: "/creator/notifications" },
        { id: "learn", label: "How to Use", icon: "video", href: "/creator/learn" },
        { id: "support", label: "Help & Support", icon: "info", href: "/creator/support" },
      ],
    },
    {
      section: "Profile",
      items: [
        {
          id: "myProfile",
          label: "My Profile",
          icon: "creators",
          href: "/creator/profile",
          subItems: [{ id: "editProfile", label: "Edit Profile", icon: "pen", href: "/creator/profile/edit" }],
        },
        { id: "portfolio", label: "Portfolio", icon: "image", href: "/creator/portfolio" },
        { id: "mediaKit", label: "Media Kit", icon: "mediakit", href: "/creator/media-kit" },
        { id: "verification", label: "Verification", icon: "shield", href: "/creator/verification" },
        { id: "social", label: "Social Accounts", icon: "social", href: "/creator/social" },
      ],
    },
  ],
  brand: [
    { section: "", items: [{ id: "dashboard", label: "Overview", icon: "dashboard", href: "/brand/dashboard" }] },
    {
      section: "Campaigns",
      items: [
        { id: "campaignBriefs", label: "Create Campaign", icon: "campaigns", href: "/brand/campaigns" },
        { id: "creatorDiscovery", label: "Find Creators", icon: "discovery", href: "/brand/discovery" },
        { id: "campaignApplications", label: "Creators Applications", icon: "users", href: "/brand/campaigns/applications" },
      ],
    },
    {
      section: "Collaborations",
      items: [
        { id: "collaborations", label: "Collaborations", icon: "collab", href: "/brand/collaborations" },
        { id: "chat", label: "Chat & Negotiation", icon: "chatDouble", href: "/brand/chat" },
        { id: "agreements", label: "Agreements", icon: "agreement", href: "/brand/agreements" },
        { id: "deliverables", label: "Deliverables", icon: "upload", href: "/brand/deliverables" },
      ],
    },
    { section: "", items: [{ id: "calendar", label: "Events", icon: "calendar", href: "/brand/calendar" }] },
    {
      section: "Plans",
      items: [
        { id: "brandMembership", label: "My Subscription", icon: "loyalty", href: "/brand/membership" },
        { id: "credits", label: "My Credits", icon: "ai", href: "/brand/credits" },
      ],
    },
    {
      section: "Finance",
      items: [
        { id: "wallet", label: "Wallet", icon: "wallet", href: "/brand/wallet" },
        { id: "payments", label: "Payments", icon: "coin", href: "/brand/payments" },
        { id: "billing", label: "Billing", icon: "list", href: "/brand/billing" },
        { id: "reports", label: "Reports", icon: "reports", href: "/brand/reports" },
      ],
    },
    AI_MARKETING_LIVE
      ? {
          section: "AI Marketing",
          items: [
            { id: "aiStudio", label: "AI Content Studio", icon: "ai", href: "/brand/ai-studio" },
            { id: "marketing", label: "Marketing Automation", icon: "marketing", href: "/brand/marketing" },
            { id: "googleBusiness", label: "Google Business & Reviews", icon: "google", href: "/brand/google-business" },
            { id: "aiAds", label: "AI Ads Manager", icon: "ads", href: "/brand/ai-ads" },
          ],
        }
      : { section: "", items: [{ id: "aiMarketing", label: "AI Marketing", icon: "ai", href: "/brand/ai-marketing", tag: "Launching soon" }] },
    {
      section: "",
      items: [
        { id: "notifications", label: "Notifications", icon: "notification", href: "/brand/notifications" },
        { id: "learn", label: "How to Use", icon: "video", href: "/brand/learn" },
        { id: "support", label: "Help & Support", icon: "info", href: "/brand/support" },
      ],
    },
    {
      section: "Profile",
      items: [
        { id: "brandProfile", label: "Brand Profile", icon: "building", href: "/brand/profile" },
        { id: "brandVerification", label: "Verification", icon: "shield", href: "/brand/verification" },
        { id: "team", label: "Team", icon: "users", href: "/brand/team" },
        { id: "clients", label: "Client Brands", icon: "building", href: "/brand/clients" },
      ],
    },
  ],
  agency: [{ section: "Overview", items: [{ id: "dashboard", label: "Dashboard", icon: "dashboard", href: "/agency/dashboard" }] }],
  // Admin Portal — proposal §4.18 plus the admin-side duties of every other
  // module (approvals §4.1/4.4, verification §4.3, pricing §4.10,
  // commissions/payouts §4.11, AI §4.12, sales §4.22 …).
  admin: [
    { section: "Overview", items: [{ id: "dashboard", label: "Dashboard", icon: "dashboard", href: "/admin/dashboard" }] },
    {
      section: "User Management",
      items: [
        {
          id: "users",
          label: "All Users",
          icon: "users",
          href: "/admin/users",
          subItems: [
            { id: "usersBrands", label: "Brands / Agencies", icon: "building", href: "/admin/users/brands" },
            { id: "usersCreators", label: "Creators", icon: "creators", href: "/admin/users/creators" },
            { id: "usersSales", label: "Sales", icon: "sales", href: "/admin/users/sales" },
            { id: "usersStatePartners", label: "State Franchise Partners", icon: "flag", href: "/admin/users/state-partners" },
            { id: "usersCountryPartners", label: "Country Franchise Partners", icon: "globe", href: "/admin/users/country-partners" },
          ],
        },
        { id: "approvals", label: "Brand Verification", icon: "checkCircle", href: "/admin/approvals" },
        { id: "verifications", label: "Creator Verifications", icon: "shield", href: "/admin/verifications" },
        { id: "documentRequirements", label: "Document Requirements", icon: "list", href: "/admin/verifications/requirements" },
        { id: "duplicates", label: "Duplicate Accounts", icon: "copy", href: "/admin/duplicates" },
        { id: "reviews", label: "Ratings & Featured", icon: "star", href: "/admin/reviews" },
        { id: "featured", label: "Featured Creators & Brands", icon: "flag", href: "/admin/featured" },
      ],
    },
    {
      section: "Operations",
      items: [
        { id: "campaigns", label: "Campaigns", icon: "campaigns", href: "/admin/campaigns" },
        { id: "collaborations", label: "Collaborations", icon: "collab", href: "/admin/collaborations" },
        { id: "agreementTemplates", label: "Agreement Templates", icon: "agreement", href: "/admin/agreements/templates" },
        { id: "social", label: "Social Analytics", icon: "social", href: "/admin/social" },
        { id: "googleReviews", label: "Google Reviews", icon: "google", href: "/admin/google-reviews" },
      ],
    },
    {
      section: "Finance",
      items: [
        { id: "transactions", label: "Transactions & Revenue", icon: "coin", href: "/admin/transactions" },
        { id: "withdrawals", label: "Payout Requests", icon: "wallet", href: "/admin/withdrawals" },
        { id: "bankTransfers", label: "Bank Transfers", icon: "coin", href: "/admin/bank-transfers" },
        { id: "invoices", label: "Invoices & Refunds", icon: "list", href: "/admin/invoices" },
        {
          id: "sales",
          label: "Sales Team & Referrals",
          icon: "sales",
          href: "/admin/sales",
          subItems: [
            { id: "salesMembers", label: "Team Members", icon: "users", href: "/admin/sales" },
            { id: "salesTree", label: "Team Tree", icon: "sales", href: "/admin/sales/tree" },
            { id: "salesReferrals", label: "Referral Sales", icon: "coin", href: "/admin/sales/referrals" },
            { id: "salesTargets", label: "Targets", icon: "target", href: "/admin/sales/targets" },
            { id: "salesPayouts", label: "Sales Payouts", icon: "wallet", href: "/admin/sales/payouts" },
            { id: "salesRules", label: "Commission Rules", icon: "settings", href: "/admin/sales/settings" },
          ],
        },
      ],
    },
    {
      section: "Memberships",
      items: [
        {
          id: "memberships",
          label: "Membership Plans",
          icon: "loyalty",
          href: "/admin/memberships",
          subItems: [
            { id: "membershipsCreators", label: "Creators", icon: "creators", href: "/admin/memberships/creators" },
            { id: "membershipsBrands", label: "Brands / Agencies", icon: "brands", href: "/admin/memberships/brands" },
          ],
        },
        { id: "coupons", label: "Membership Coupons", icon: "star", href: "/admin/coupons" },
        { id: "trial", label: "Trial Version", icon: "clock", href: "/admin/trial" },
        { id: "pricing", label: "Credits & Commission", icon: "target", href: "/admin/pricing" },
        { id: "countryPricing", label: "Country Pricing", icon: "globe", href: "/admin/pricing/countries" },
        { id: "access", label: "Access Control", icon: "lock", href: "/admin/access" },
      ],
    },
    {
      section: "Growth & AI",
      items: [
        { id: "aiUsage", label: "AI Usage", icon: "ai", href: "/admin/ai-usage" },
      ],
    },
    {
      section: "Content & Support",
      items: [
        { id: "announcements", label: "Announcements", icon: "marketing", href: "/admin/announcements" },
        { id: "niches", label: "Niches", icon: "target", href: "/admin/niches" },
        { id: "followerTiers", label: "Influencer Tiers", icon: "users", href: "/admin/follower-tiers" },
        { id: "tutorials", label: "Tutorials", icon: "video", href: "/admin/tutorials" },
        { id: "support", label: "Support Desk", icon: "chat", href: "/admin/support" },
      ],
    },
    {
      section: "Insights & System",
      items: [
        { id: "reports", label: "Reports", icon: "reports", href: "/admin/reports" },
        { id: "dataExport", label: "Data Export", icon: "download", href: "/admin/exports" },
        { id: "audit", label: "Audit Log", icon: "admin", href: "/admin/audit" },
        { id: "team", label: "Admin Team", icon: "shield", href: "/admin/team" },
        { id: "settings", label: "Platform Settings", icon: "settings", href: "/admin/settings" },
      ],
    },
  ],
  // Sales portal — proposal §4.22 (admin-console look).
  sales: [
    {
      section: "Overview",
      items: [
        { id: "dashboard", label: "Dashboard", icon: "dashboard", href: "/sales/dashboard" },
        { id: "calendar", label: "Events", icon: "calendar", href: "/sales/calendar" },
      ],
    },
    {
      section: "Selling",
      items: [
        { id: "referral", label: "Referral Link & QR", icon: "qr", href: "/sales/referral" },
        { id: "leads", label: "My Leads", icon: "flag", href: "/sales/leads" },
        { id: "customers", label: "My Clients", icon: "users", href: "/sales/customers" },
        { id: "commissions", label: "Sales & Commissions", icon: "coin", href: "/sales/commissions" },
        { id: "earnings", label: "My Earnings", icon: "wallet", href: "/sales/earnings" },
        { id: "record", label: "Report On-site Sale", icon: "plus", href: "/sales/record" },
      ],
    },
    {
      section: "Team",
      items: [
        { id: "team", label: "My Team", icon: "sales", href: "/sales/team" },
        { id: "targets", label: "Targets", icon: "target", href: "/sales/targets" },
        { id: "reports", label: "Reports", icon: "reports", href: "/sales/reports" },
      ],
    },
    { section: "", items: [{ id: "aiMarketing", label: "AI Marketing", icon: "ai", href: "/sales/ai-marketing", tag: "Launching soon" }] },
    {
      section: "Account",
      items: [
        { id: "notifications", label: "Notifications", icon: "bell", href: "/sales/notifications" },
        { id: "learn", label: "How to Use", icon: "video", href: "/sales/learn" },
        { id: "support", label: "Help & Support", icon: "chat", href: "/sales/support" },
        { id: "profile", label: "My Profile", icon: "creators", href: "/sales/profile" },
        { id: "payouts", label: "Payouts", icon: "wallet", href: "/sales/payouts" },
      ],
    },
  ],
};

export const ROLE_LABEL: Record<AccountType, string> = {
  creator: "Content Creator",
  brand: "Brand",
  agency: "Agency",
  admin: "Administrator",
  sales: "Sales Team",
};
