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
export interface NavItem {
  id: string;
  label: string;
  icon: IconName;
  href: string;
  /** Keep the sub-items listed in the sidebar on every page, not only inside this section. */
  alwaysOpen?: boolean;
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
  creator: [
    { section: "Overview", items: [{ id: "dashboard", label: "Dashboard", icon: "dashboard", href: "/creator/dashboard" }] },
    {
      section: "Opportunities",
      items: [
        { id: "campaigns", label: "Find Collaborations", icon: "campaigns", href: "/creator/campaigns" },
        { id: "collaborations", label: "My Collaborations", icon: "collab", href: "/creator/collaborations" },
        { id: "chat", label: "Chat & Negotiation", icon: "chatDouble", href: "/creator/chat" },
        { id: "agreements", label: "Agreements", icon: "agreement", href: "/creator/agreements" },
        { id: "deliverables", label: "Deliverables", icon: "upload", href: "/creator/deliverables" },
        { id: "calendar", label: "Events", icon: "calendar", href: "/creator/calendar" },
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
      ],
    },
    {
      section: "AI Marketing",
      items: [
        { id: "aiStudio", label: "AI Content Studio", icon: "ai", href: "/creator/ai-studio", tag: "Soon" },
        { id: "social", label: "Social Accounts", icon: "social", href: "/creator/social" },
      ],
    },
    {
      section: "Finance",
      items: [
        { id: "wallet", label: "Wallet, Credits & Membership", icon: "wallet", href: "/creator/wallet" },
        { id: "billing", label: "Billing", icon: "list", href: "/creator/billing" },
        {
          id: "reports",
          label: "Reports",
          icon: "reports",
          href: "/creator/reports",
          subItems: [{ id: "profileHealth", label: "Profile Health", icon: "shield", href: "/creator/reports/profile-health" }],
        },
      ],
    },
    {
      section: "",
      items: [
        { id: "notifications", label: "Notifications", icon: "notification", href: "/creator/notifications" },
        { id: "support", label: "Help & Support", icon: "info", href: "/creator/support" },
      ],
    },
  ],
  brand: [
    { section: "Overview", items: [{ id: "dashboard", label: "Dashboard", icon: "dashboard", href: "/brand/dashboard" }] },
    {
      section: "Profile",
      items: [{ id: "brandProfile", label: "Brand Profile", icon: "building", href: "/brand/profile" }],
    },
    {
      section: "Campaigns",
      items: [
        { id: "campaignBriefs", label: "Create Campaign", icon: "campaigns", href: "/brand/campaigns" },
        { id: "creatorDiscovery", label: "Creator Discovery", icon: "discovery", href: "/brand/discovery" },
        { id: "campaignApplications", label: "Creators Applications", icon: "users", href: "/brand/campaigns/applications" },
      ],
    },
    {
      section: "Collaborations",
      items: [
        { id: "collaborations", label: "Collaborations", icon: "collab", href: "/brand/collaborations" },
        { id: "inviteCreator", label: "Invite a Creator", icon: "plus", href: "/brand/collaborations/new" },
        { id: "chat", label: "Chat & Negotiation", icon: "chatDouble", href: "/brand/chat" },
        { id: "agreements", label: "Agreements", icon: "agreement", href: "/brand/agreements" },
        { id: "deliverables", label: "Deliverables", icon: "upload", href: "/brand/deliverables" },
        { id: "calendar", label: "Events", icon: "calendar", href: "/brand/calendar" },
      ],
    },
    {
      section: "AI Marketing",
      items: [
        { id: "aiStudio", label: "AI Content Studio", icon: "ai", href: "/brand/ai-studio" },
        {
          id: "marketing",
          label: "Marketing Automation",
          icon: "marketing",
          href: "/brand/marketing",
          subItems: [
            { id: "whatsapp", label: "WhatsApp Marketing", icon: "chat", hash: "marketing-whatsapp" },
            { id: "email", label: "Email Marketing", icon: "mail", hash: "marketing-email" },
          ],
        },
        { id: "googleBusiness", label: "Google Business & Reviews", icon: "google", href: "/brand/google-business" },
        { id: "aiAds", label: "AI Ads Manager", icon: "ads", href: "/brand/ai-ads" },
      ],
    },
    {
      section: "Finance",
      items: [
        { id: "wallet", label: "Wallet & Credits", icon: "wallet", href: "/brand/wallet" },
        { id: "payments", label: "Payments", icon: "dirham", href: "/brand/payments" },
        { id: "billing", label: "Billing", icon: "list", href: "/brand/billing" },
        { id: "reports", label: "Reports", icon: "reports", href: "/brand/reports" },
      ],
    },
    {
      section: "",
      items: [
        { id: "team", label: "Team", icon: "users", href: "/brand/team" },
        { id: "clients", label: "Client Brands", icon: "building", href: "/brand/clients" },
        { id: "notifications", label: "Notifications", icon: "notification", href: "/brand/notifications" },
        { id: "support", label: "Help & Support", icon: "info", href: "/brand/support" },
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
          alwaysOpen: true,
          subItems: [
            { id: "usersBrands", label: "Brands / Agencies", icon: "building", href: "/admin/users/brands" },
            { id: "usersCreators", label: "Creators", icon: "creators", href: "/admin/users/creators" },
            { id: "usersSales", label: "Sales", icon: "sales", href: "/admin/users/sales" },
          ],
        },
        { id: "approvals", label: "Account Approvals", icon: "checkCircle", href: "/admin/approvals" },
        { id: "verifications", label: "Creator Verifications", icon: "shield", href: "/admin/verifications" },
        { id: "duplicates", label: "Duplicate Accounts", icon: "copy", href: "/admin/duplicates" },
        { id: "reviews", label: "Ratings & Featured", icon: "star", href: "/admin/reviews" },
      ],
    },
    {
      section: "Operations",
      items: [
        { id: "campaigns", label: "Campaigns", icon: "campaigns", href: "/admin/campaigns" },
        { id: "collaborations", label: "Collaborations", icon: "collab", href: "/admin/collaborations" },
        { id: "dealChats", label: "Deal Chats", icon: "chatDouble", href: "/admin/chats" },
        { id: "agreements", label: "Agreements", icon: "agreement", href: "/admin/agreements" },
        { id: "deliverables", label: "Deliverables", icon: "upload", href: "/admin/deliverables" },
        { id: "social", label: "Social Integrations", icon: "social", href: "/admin/social" },
        { id: "googleReviews", label: "Google Reviews", icon: "google", href: "/admin/google-reviews" },
      ],
    },
    {
      section: "Finance",
      items: [
        { id: "transactions", label: "Transactions & Revenue", icon: "dirham", href: "/admin/transactions" },
        { id: "withdrawals", label: "Payout Requests", icon: "wallet", href: "/admin/withdrawals" },
        { id: "invoices", label: "Invoices & Refunds", icon: "list", href: "/admin/invoices" },
        { id: "memberships", label: "Membership Plans", icon: "loyalty", href: "/admin/memberships" },
        { id: "pricing", label: "Credits & Commission", icon: "target", href: "/admin/pricing" },
        { id: "access", label: "Access Control", icon: "lock", href: "/admin/access" },
      ],
    },
    {
      section: "Growth & AI",
      items: [
        { id: "sales", label: "Sales Team & Referrals", icon: "sales", href: "/admin/sales" },
        { id: "aiUsage", label: "AI Usage", icon: "ai", href: "/admin/ai-usage" },
      ],
    },
    {
      section: "Content & Support",
      items: [
        { id: "announcements", label: "Announcements", icon: "marketing", href: "/admin/announcements" },
        { id: "content", label: "Website Content", icon: "mediakit", href: "/admin/content" },
        { id: "support", label: "Support Desk", icon: "chat", href: "/admin/support" },
      ],
    },
    {
      section: "Insights & System",
      items: [
        { id: "reports", label: "Reports", icon: "reports", href: "/admin/reports" },
        { id: "audit", label: "Audit Log", icon: "admin", href: "/admin/audit" },
        { id: "team", label: "Admin Team", icon: "shield", href: "/admin/team" },
        { id: "settings", label: "Platform Settings", icon: "settings", href: "/admin/settings" },
      ],
    },
  ],
  // Sales portal — proposal §4.22 (admin-console look).
  sales: [
    { section: "Overview", items: [{ id: "dashboard", label: "Dashboard", icon: "dashboard", href: "/sales/dashboard" }] },
    {
      section: "Selling",
      items: [
        { id: "referral", label: "Referral Link & QR", icon: "qr", href: "/sales/referral" },
        { id: "customers", label: "My Customers", icon: "users", href: "/sales/customers" },
        { id: "commissions", label: "Sales & Commissions", icon: "dirham", href: "/sales/commissions" },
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
    {
      section: "Account",
      items: [
        { id: "notifications", label: "Notifications", icon: "bell", href: "/sales/notifications" },
        { id: "support", label: "Help & Support", icon: "chat", href: "/sales/support" },
        { id: "profile", label: "Profile & Payouts", icon: "settings", href: "/sales/profile" },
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
