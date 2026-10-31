import type { NotifyInput } from "@/lib/notify";

/**
 * The notice a creator gets when their account becomes Verified (in the app, and the
 * e-mail with the blue badge). Both ways an admin can verify a creator send this one.
 */
export function verifiedCreatorNotice(): NotifyInput {
  const approvedOn = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  return {
    category: "account",
    title: "You're now a Verified Creator",
    sub: "Your documents were approved — the Verified badge now shows on your profile.",
    link: "/creator/profile",
    emailSubject: "BrandGills: you're now a Verified Creator",
    heading: "Congratulations, you're now a Verified Creator",
    badge: { label: "Account verified", sub: `Approved on ${approvedOn}` },
    emailBody: "Our team has approved your documents. The blue Verified badge now shows on your BrandGills profile, so brands know your account has been checked.",
    bullets: {
      heading: "What this means for you",
      items: [
        "The **Verified badge** shows on your profile and next to your name.",
        "Brands can see that your identity documents were checked by BrandGills.",
        "Your account is ready for collaborations. Keep your profile up to date.",
      ],
    },
    ctaLabel: "View your profile",
    ctaLink: "/creator/profile",
    secondaryCta: { label: "Find campaigns", link: "/creator/campaigns" },
  };
}
