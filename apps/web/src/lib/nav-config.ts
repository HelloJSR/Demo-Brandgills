import type { IconName } from "@/components/icons/Icon";
import type { AccountType } from "@brandgills/shared";

export interface NavSubItem {
  id: string;
  label: string;
  icon: IconName;
  hash: string;
}
export interface NavItem {
  id: string;
  label: string;
  icon: IconName;
  href: string;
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
        { id: "campaigns", label: "Campaigns", icon: "campaigns", href: "/creator/campaigns" },
        { id: "appliedCampaigns", label: "Applied Campaigns", icon: "send", href: "/creator/applied-campaigns" },
        { id: "collaborations", label: "Collaborations", icon: "collab", href: "/creator/collaborations" },
        { id: "chat", label: "Chat & Negotiation", icon: "chat", href: "/creator/chat" },
        { id: "agreements", label: "Agreements", icon: "agreement", href: "/creator/agreements" },
        { id: "deliverables", label: "Deliverables", icon: "upload", href: "/creator/deliverables" },
        { id: "calendar", label: "Events & Calendar", icon: "calendar", href: "/creator/calendar" },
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
          subItems: [
            { id: "overview", label: "Overview", icon: "dashboard", hash: "profile-overview" },
            { id: "social", label: "Social Accounts", icon: "social", hash: "profile-social" },
            { id: "audience", label: "Audience & Analytics", icon: "reports", hash: "profile-audience" },
            { id: "portfolio", label: "Portfolio", icon: "image", hash: "profile-portfolio" },
            { id: "services", label: "Services & Pricing", icon: "wallet", hash: "profile-services" },
            { id: "reviews", label: "Ratings & Reviews", icon: "star", hash: "profile-reviews" },
          ],
        },
        { id: "mediaKit", label: "Media Kit", icon: "mediakit", href: "/creator/media-kit" },
      ],
    },
    {
      section: "AI Marketing",
      items: [
        { id: "aiStudio", label: "AI Content Studio", icon: "ai", href: "/creator/ai-studio" },
        { id: "social", label: "Social Accounts", icon: "social", href: "/creator/social" },
      ],
    },
    {
      section: "Finance",
      items: [
        { id: "wallet", label: "Wallet, Credits & Membership", icon: "wallet", href: "/creator/wallet" },
        { id: "reports", label: "Reports", icon: "reports", href: "/creator/reports" },
      ],
    },
    { section: "", items: [{ id: "notifications", label: "Notifications", icon: "notification", href: "/creator/notifications" }] },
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
        { id: "chat", label: "Chat & Negotiation", icon: "chat", href: "/brand/chat" },
        { id: "agreements", label: "Agreements", icon: "agreement", href: "/brand/agreements" },
        { id: "deliverables", label: "Deliverables", icon: "upload", href: "/brand/deliverables" },
        { id: "calendar", label: "Events & Calendar", icon: "calendar", href: "/brand/calendar" },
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
        { id: "reports", label: "Reports", icon: "reports", href: "/brand/reports" },
      ],
    },
    { section: "", items: [{ id: "notifications", label: "Notifications", icon: "notification", href: "/brand/notifications" }] },
  ],
  agency: [{ section: "Overview", items: [{ id: "dashboard", label: "Dashboard", icon: "dashboard", href: "/agency/dashboard" }] }],
  admin: [
    { section: "Overview", items: [{ id: "dashboard", label: "Overview", icon: "dashboard", href: "/admin/dashboard" }] },
    {
      section: "Moderation",
      items: [
        { id: "verifications", label: "Creator Verifications", icon: "shield", href: "/admin/verifications" },
        { id: "withdrawals", label: "Withdrawal Requests", icon: "wallet", href: "/admin/withdrawals" },
      ],
    },
  ],
  sales: [{ section: "Overview", items: [{ id: "dashboard", label: "Dashboard", icon: "dashboard", href: "/sales/dashboard" }] }],
};

export const ROLE_LABEL: Record<AccountType, string> = {
  creator: "Content Creator",
  brand: "Brand",
  agency: "Agency",
  admin: "Administrator",
  sales: "Sales Team",
};
