import type { IconName } from "@/components/icons/Icon";

// Quick-start messages for the Marketing Automation cards. They only use the
// two placeholders the server fills in: {{creator_name}} and {{brand_name}}.
// The text can be edited in the wizard before sending.

export type Channel = "wa" | "email";

export interface MarketingTemplate {
  id: string;
  name: string;
  hint: string;
  icon: IconName;
  subject?: string;
  body: string;
}

export const TEMPLATES: Record<Channel, MarketingTemplate[]> = {
  wa: [
    { id: "welcome", name: "Welcome offer", hint: "10% off a first order", icon: "star", body: "Hi {{creator_name}}! 👋 Welcome to {{brand_name}}. Here is 10% off your first order. Use code WELCOME10 at checkout." },
    { id: "festive", name: "Festive sale", hint: "Seasonal discount blast", icon: "rocket", body: "Hi {{creator_name}}! 🎉 Our festive sale is live, with up to 30% off till Sunday. Tap below to shop." },
    { id: "cart", name: "Cart reminder", hint: "Win back abandoned carts", icon: "clock", body: "Hi {{creator_name}}, you left something in your cart 🛒 Complete your order today and enjoy free delivery." },
  ],
  email: [
    { id: "welcome", name: "Welcome series", hint: "3-email onboarding", icon: "users", subject: "Welcome to {{brand_name}}, {{creator_name}}!", body: "Hi {{creator_name}},\n\nThanks for joining {{brand_name}}. Over the next few days we will share how to get the most out of your account, starting with a quick tour." },
    { id: "launch", name: "Product launch", hint: "Announce something new", icon: "rocket", subject: "Meet our newest arrival", body: "Hi {{creator_name}},\n\nWe have just launched something we think you will love. Be among the first to try it, and get launch-week pricing." },
    { id: "winback", name: "Win-back", hint: "Re-engage inactive customers", icon: "refresh", subject: "We miss you, {{creator_name}}. Here is 15% off", body: "Hi {{creator_name}},\n\nIt has been a while. Come back and enjoy 15% off your next order, valid for the next 7 days." },
  ],
};

/** Typical response patterns for creator outreach: general guidance, not the brand's own data. */
export const BEST_TIME: Record<Channel, { best: string; days: number[]; note: string }> = {
  wa: { best: "Tue · 7 PM", days: [55, 84, 62, 58, 71, 40, 33], note: "Creators tend to reply fastest on weekday evenings." },
  email: { best: "Thu · 10 AM", days: [48, 61, 66, 88, 70, 36, 30], note: "Opens tend to peak on weekday mornings." },
};
export const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** Fills the placeholders with sample values for the live preview. */
export const fillPreview = (s: string, brandName: string) => s.replace(/\{\{creator_name\}\}/g, "Aditi").replace(/\{\{brand_name\}\}/g, brandName);
