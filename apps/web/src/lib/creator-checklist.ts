import type { IconName } from "@/components/icons/Icon";

// The "get started" list for a creator's profile: what's done, what's next.
// One definition feeds both the checklist on Find Collaborations and the
// "% complete" on the dashboard, so the two always agree.

export interface ChecklistItem {
  key: string;
  label: string;
  hint: string;
  href: string;
  cta: string;
  icon: IconName;
  done: boolean;
}

export interface CreatorChecklist {
  items: ChecklistItem[];
  done: number;
  total: number;
  /** 0–100 */
  pct: number;
}

interface ChecklistInput {
  avatarUrl?: string | null;
  bio?: string | null;
  categories?: string[] | null;
  location?: string | null;
  priceFrom?: number | null;
  socials: number;
  portfolio: number;
  services: number;
}

const EDIT = "/creator/profile/edit";

export function buildCreatorChecklist(i: ChecklistInput): CreatorChecklist {
  const hasBio = !!i.bio?.trim();
  const items: ChecklistItem[] = [
    { key: "photo", label: "Add a profile picture", hint: "Profiles with a face get noticed far more often.", href: EDIT, cta: "Add photo", icon: "creators", done: !!i.avatarUrl },
    { key: "socials", label: "Connect your social media", hint: "Brands see your reach and can invite you to campaigns.", href: "/creator/social", cta: "Connect", icon: "social", done: i.socials > 0 },
    { key: "services", label: "Add your services", hint: "Show what you offer and at what price.", href: "/creator/media-kit", cta: "Add services", icon: "wallet", done: i.services > 0 },
    { key: "bio", label: "Write your bio", hint: "One line that tells brands what you do.", href: EDIT, cta: "Write bio", icon: "pen", done: hasBio },
    { key: "niche", label: "Choose your niche", hint: "Brands search for creators by niche.", href: EDIT, cta: "Add niche", icon: "target", done: (i.categories?.length ?? 0) > 0 },
    { key: "location", label: "Add your city", hint: "Used to show you campaigns near you.", href: EDIT, cta: "Add city", icon: "globe", done: !!i.location?.trim() },
    { key: "price", label: "Set your starting price", hint: "Shown on your creator card.", href: EDIT, cta: "Set price", icon: "wallet", done: !!i.priceFrom },
    { key: "portfolio", label: "Add your best work", hint: "Past campaigns and results build trust.", href: "/creator/portfolio", cta: "Add work", icon: "image", done: i.portfolio > 0 },
    { key: "kit", label: "Update your media kit", hint: "Your bio, services and work come together here.", href: "/creator/media-kit", cta: "Open media kit", icon: "mediakit", done: hasBio && i.services > 0 && i.portfolio > 0 },
  ];
  const done = items.filter((x) => x.done).length;
  return { items, done, total: items.length, pct: Math.round((done / items.length) * 100) };
}
