"use client";

import { OtherDetailField } from "@/components/ui/OtherDetailField";
import { Fragment, useActionState, useEffect, useRef, useState, type ChangeEvent } from "react";
import { createCampaign, type ActionState } from "@/lib/actions/campaigns";
import { startPayment } from "@/lib/actions/payments";
import { Icon, type IconName } from "@/components/icons/Icon";
import { DatePicker } from "@/components/ui/DatePicker";
import { BannerCropField } from "@/components/campaigns/BannerCropField";
import { InviteCreatorsPicker } from "@/components/campaigns/InviteCreatorsPicker";
import { MultiSelectDropdown } from "@/components/ui/MultiSelectDropdown";
import { LocationChips, LocationSelect } from "@/components/ui/LocationSelect";
import { countryName } from "@/lib/geo-regions";
import { Modal } from "@/components/ui/Modal";
import { CampaignBriefCard } from "@/components/campaigns/CampaignBriefCard";
import { CampaignDetailsDoc } from "@/components/chat/CampaignDetailsModal";
import type { ChatCampaignBrief } from "@/lib/chat-data";
import { fmtDate, truncateWords, fmtDateRange } from "@/lib/format";
import type { DiscoveryCreator } from "@/lib/discovery-types";
import {
  CAMPAIGN_TYPE_META,
  OFFERED_CAMPAIGN_TYPES,
  CAMPAIGN_PLATFORMS,
  CAMPAIGN_CONTENT_FORMATS,
  CONTENT_FORMAT_FIELDS,
  PLATFORM_CONTENT_FORMATS,
  FOLLOWER_TIERS,
  CAMPAIGN_LANGUAGES,
  EXECUTION_MODES,
  CAMPAIGN_VISIBILITY_META,
  CAMPAIGN_DESCRIPTION_MIN_WORDS,
  CAMPAIGN_DESCRIPTION_MAX_WORDS,
  WEEKDAYS,
  type CampaignBriefType,
  type CampaignScheduleMode,
  type VisitSlot,
  type Weekday,
  DEADLINE_DAY_CHOICES,
  DEADLINE_FROM_LABEL,
  MAX_DEADLINE_DAYS,
  deadlineRuleText,
  type DeadlineFrom,
  type DeadlineRule,
} from "@brandgills/shared";
import { SCHEDULE_MODES, MAX_SCHEDULE_DATES, MAX_VISIT_SLOTS } from "@/lib/campaign-schedule";
import { RichTextEditor } from "@/components/ui/RichTextEditor";
import { RichText } from "@/components/ui/RichText";
import { CAMPAIGN_BRIEF_TEMPLATES } from "@/lib/editor-templates";
import { countWordsOf, plainText } from "@/lib/markdown-lite";
import { FieldSuggest } from "@/components/ui/FieldSuggest";

const CAMPAIGN_VISIBILITIES = ["public", "invite_only", "private"] as const;
type CampaignVisibility = (typeof CAMPAIGN_VISIBILITIES)[number];
// What a brand can pick now: "Selected Creators (Invite Only)" was taken off (owner, Dec 2026).
const OFFERED_VISIBILITIES: CampaignVisibility[] = ["public", "private"];
const AGE_BAND_LABELS = ["18-24", "25-34", "35-44", "45+"];
const PREVIEW_DESCRIPTION_MAX_WORDS = 22;
const SCHEDULE_ICON: Record<CampaignScheduleMode, IconName> = { single: "calendar", dates: "grid", weekly: "refresh" };
const sortWeekdays = (days: Weekday[]) => [...days].sort((a, b) => WEEKDAYS.indexOf(a) - WEEKDAYS.indexOf(b));

const CAMPAIGN_TYPE_ICONS: Record<CampaignBriefType, IconName> = {
  paid: "wallet",
  barter: "collab",
  product_review: "star",
  brand_awareness: "marketing",
  event_coverage: "calendar",
  product_launch: "rocket",
  affiliate: "link",
  giveaway: "loyalty",
  ugc: "users",
  custom: "settings",
};

const STEPS = [
  { key: "basics", label: "Basics", sub: "Campaign details", intro: "Campaign type, budget, platforms, formats and timeline." },
  { key: "eligibility", label: "Creator Eligibility", sub: "Set requirements", intro: "Optional filters to narrow down which creators this brief is meant for." },
  { key: "creators", label: "Creators", sub: "Who can see this", intro: "Choose who can see this brief: every matching creator, or keep it as a private draft." },
  { key: "review", label: "Review & Publish", sub: "Check and launch", intro: "Double-check everything below before it goes live." },
] as const;

interface PreviewFields {
  title: string;
  category: string;
  location: string;
  followerTier: string;
  startDate: string;
  /** Last day the campaign runs (one-day campaigns end on the start date). */
  endDate: string;
  deadline: string;
  description: string;
  languages: string;
  minEngagement: string;
  minFollowers: string;
  maxFollowers: string;
  audienceMinFemale: string;
  audienceLocations: string;
}
const EMPTY_PREVIEW: PreviewFields = {
  title: "",
  category: "",
  location: "",
  followerTier: "",
  startDate: "",
  endDate: "",
  deadline: "",
  description: "",
  languages: "",
  minEngagement: "",
  minFollowers: "",
  maxFollowers: "",
  audienceMinFemale: "",
  audienceLocations: "",
};

/** Values copied from an existing campaign ("Duplicate") — dates are left for the brand to pick. */
export interface CampaignPrefill {
  title: string;
  description: string;
  category: string;
  location: string;
  followerTier: string;
  campaignType: CampaignBriefType;
  visibility: CampaignVisibility;
  budget: string;
  barterOffer?: string;
  slots: string;
  platforms: string[];
  formats: string[];
  executionMode: string;
  coverUrl: string | null;
  languages: string[];
  minEngagement: string;
  minFollowers: string;
  maxFollowers: string;
  audienceMinFemale: string;
  audienceAgeBands: string[];
  audienceLocations: string[];
  /** Copying a campaign keeps how its deliverable deadline works. */
  deadlineRule?: DeadlineRule;
}

export function CreateCampaignForm({
  prefill,
  currencySymbol,
  creators,
  availableCredits,
  unlockCost,
  brandName,
  brandWebsite,
  brandLogoUrl,
  brandCountry,
  niches,
  brandFeePct = 0,
  followerTiers = FOLLOWER_TIERS as unknown as { value: string; label: string }[],
}: {
  /** Admin → Influencer Tiers: the follower requirements a brand can pick. */
  followerTiers?: { value: string; label: string }[];
  /** Admin → Niches: what the brand can pick, A to Z. */
  niches: string[];
  /** Admin's brand fee %, secured together with a paid campaign's budget. */
  brandFeePct?: number;
  /** ISO code the location dropdowns start from (the brand's own country). */
  brandCountry?: string | null;
  prefill?: CampaignPrefill | null;
  currencySymbol: string;
  creators: DiscoveryCreator[];
  availableCredits: number;
  unlockCost: number;
  brandName: string;
  brandWebsite: string | null;
  brandLogoUrl?: string | null;
}) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(createCampaign, undefined);
  const formRef = useRef<HTMLFormElement>(null);
  const [step, setStep] = useState(0);

  const [campaignType, setCampaignType] = useState<CampaignBriefType>(
    // Duplicating an older campaign of another type starts as Paid.
    (OFFERED_CAMPAIGN_TYPES as readonly CampaignBriefType[]).includes(prefill?.campaignType ?? "paid") ? (prefill?.campaignType ?? "paid") : "paid",
  );
  // "Other" niche → the brand names it; a duplicated campaign with an unlisted niche reopens as Other + that text.
  const prefillListed = !prefill?.category || niches.includes(prefill.category);
  const [categoryChoice, setCategoryChoice] = useState(prefill?.category ? (prefillListed ? prefill.category : "Other") : "");
  const [categoryOther, setCategoryOther] = useState(prefillListed ? "" : (prefill?.category ?? ""));
  const [visibility, setVisibility] = useState<CampaignVisibility>(prefill?.visibility === "private" ? "private" : "public");
  const [budget, setBudget] = useState(prefill?.budget ?? "");
  const [barterOffer, setBarterOffer] = useState(prefill?.barterOffer ?? "");
  const isBarter = campaignType === "barter";
  // Paid campaigns split the budget across the slots, so the number is needed there only.
  const isPaidType = campaignType === "paid";
  // Checkout only (Review & Publish): the platform fee is secured from the wallet together with the budget.
  const budgetNum = Number(budget) || 0;
  const feeLocal = isPaidType && brandFeePct > 0 ? Math.round(budgetNum * brandFeePct) / 100 : 0;
  const fmtMoney = (n: number) => `${currencySymbol.trim()} ${n.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
  const feeRows =
    isPaidType && budgetNum > 0 && feeLocal > 0 ? (
      <>
        <div>
          <span>Platform fee ({brandFeePct}%)</span>
          <b>{fmtMoney(feeLocal)}</b>
        </div>
        <div>
          <span>Total secured from wallet</span>
          <b>{fmtMoney(budgetNum + feeLocal)}</b>
        </div>
      </>
    ) : null;
  // Dates: nothing before today; the start comes first, the visit falls inside the campaign, the deadline last.
  const [today] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  });
  // How the campaign runs, and (on-site) when the brand can host creators.
  const [scheduleMode, setScheduleMode] = useState<CampaignScheduleMode | "">("");
  // Deliverable deadline: within N days of the visit / product / selection, or a fixed date
  // (only for a one-day campaign or one on fixed dates).
  const [deadlineMode, setDeadlineMode] = useState<"after" | "fixed">(prefill?.deadlineRule?.mode === "fixed" ? "fixed" : "after");
  const [deadlineDays, setDeadlineDays] = useState(String(prefill?.deadlineRule?.days ?? 3));
  const [deadlineFrom, setDeadlineFrom] = useState<DeadlineFrom | "">(prefill?.deadlineRule?.from ?? "");
  const [scheduleDates, setScheduleDates] = useState<string[]>([""]);
  const [scheduleWeekdays, setScheduleWeekdays] = useState<Weekday[]>([]);
  const [visitSlots, setVisitSlots] = useState<VisitSlot[]>([{ days: [], from: "", to: "" }]);
  const [scheduleChecked, setScheduleChecked] = useState(false);
  const [visitLocation, setVisitLocation] = useState("");
  // Live preview: beside the form (or tucked away), plus a full-page view of the whole brief.
  const [previewHidden, setPreviewHidden] = useState(false);
  const [fullPreview, setFullPreview] = useState(false);
  useEffect(() => {
    if (!fullPreview) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFullPreview(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [fullPreview]);
  const later = (a: string, b: string) => (a > b ? a : b);
  const [slots, setSlots] = useState(prefill?.slots ?? "1");
  const [selectedPlatforms, setSelectedPlatforms] = useState<string[]>(prefill?.platforms ?? []);
  const [selectedFormats, setSelectedFormats] = useState<string[]>(prefill?.formats ?? []);
  const [executionMode, setExecutionMode] = useState(prefill?.executionMode ?? "");
  const [audienceAgeBands, setAudienceAgeBands] = useState<string[]>(prefill?.audienceAgeBands ?? []);
  const [selectedLanguages, setSelectedLanguages] = useState<string[]>(prefill?.languages ?? []);
  const [selectedAudienceLocations, setSelectedAudienceLocations] = useState<string[]>(prefill?.audienceLocations ?? []);
  const [remoteAnywhere, setRemoteAnywhere] = useState<boolean>(/^(remote|online|anywhere|worldwide|global)$/i.test((prefill?.location ?? "").trim()));
  const [selectedCreatorIds, setSelectedCreatorIds] = useState<string[]>([]);
  const [preview, setPreview] = useState<PreviewFields>(() =>
    prefill
      ? {
          ...EMPTY_PREVIEW,
          title: prefill.title,
          category: prefill.category,
          location: prefill.location,
          followerTier: prefill.followerTier,
          description: prefill.description,
          languages: prefill.languages.join(", "),
          minEngagement: prefill.minEngagement,
          minFollowers: prefill.minFollowers,
          maxFollowers: prefill.maxFollowers,
          audienceMinFemale: prefill.audienceMinFemale,
          audienceLocations: prefill.audienceLocations.join(", "),
        }
      : EMPTY_PREVIEW,
  );
  const [coverUrl, setCoverUrl] = useState<string | null>(prefill?.coverUrl ?? null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  function updatePreview<K extends keyof PreviewFields>(key: K) {
    return (e: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
      setPreview((p) => ({ ...p, [key]: e.target.value }));
  }

  const descriptionWordCount = countWordsOf(preview.description);
  const descriptionTooShort = descriptionWordCount > 0 && descriptionWordCount < CAMPAIGN_DESCRIPTION_MIN_WORDS;
  const descriptionTooLong = descriptionWordCount > CAMPAIGN_DESCRIPTION_MAX_WORDS;

  const perCreator = (() => {
    if (isBarter) return null;
    const b = Number(budget);
    const s = Math.max(1, Math.round(Number(slots) || 1));
    if (!b || b <= 0) return null;
    return Math.round(b / s);
  })();

  // Union of the formats relevant to whichever platforms are checked — e.g.
  // checking Instagram + YouTube shows Reel/Photo Post/Story/Carousel plus
  // Shorts/Full Video. Nothing checked yet -> show every format so the field
  // isn't empty before a platform is picked.
  const availableFormats =
    selectedPlatforms.length === 0
      ? CAMPAIGN_CONTENT_FORMATS
      : CAMPAIGN_CONTENT_FORMATS.filter((f) => selectedPlatforms.some((p) => PLATFORM_CONTENT_FORMATS[p as keyof typeof PLATFORM_CONTENT_FORMATS]?.includes(f)));

  function chooseScheduleMode(mode: CampaignScheduleMode) {
    setScheduleMode(mode);
    // One day ends on the start date.
    if (mode === "single") setPreview((p) => ({ ...p, endDate: p.startDate }));
    // Weekly: visit times start on the campaign's own days.
    if (mode === "weekly") setVisitSlots((list) => list.map((s) => (s.days.length ? s : { ...s, days: scheduleWeekdays })));
  }
  function toggleScheduleWeekday(day: Weekday) {
    const next = scheduleWeekdays.includes(day) ? scheduleWeekdays.filter((d) => d !== day) : sortWeekdays([...scheduleWeekdays, day]);
    // Visit times that still match the old days follow the change.
    setVisitSlots((list) => list.map((s) => (s.days.join() === scheduleWeekdays.join() ? { ...s, days: next } : s)));
    setScheduleWeekdays(next);
  }
  function updateVisitSlot(i: number, patch: Partial<VisitSlot>) {
    setVisitSlots((list) => list.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  }
  function toggleVisitDay(i: number, day: Weekday) {
    const days = visitSlots[i].days;
    updateVisitSlot(i, { days: days.includes(day) ? days.filter((d) => d !== day) : sortWeekdays([...days, day]) });
  }

  function togglePlatform(platform: string) {
    setSelectedPlatforms((prev) => {
      const next = prev.includes(platform) ? prev.filter((p) => p !== platform) : [...prev, platform];
      const stillAvailable =
        next.length === 0
          ? CAMPAIGN_CONTENT_FORMATS
          : CAMPAIGN_CONTENT_FORMATS.filter((f) => next.some((p) => PLATFORM_CONTENT_FORMATS[p as keyof typeof PLATFORM_CONTENT_FORMATS]?.includes(f)));
      setSelectedFormats((formats) => formats.filter((f) => (stillAvailable as readonly string[]).includes(f)));
      return next;
    });
  }

  function toggleFormat(format: string) {
    setSelectedFormats((prev) => (prev.includes(format) ? prev.filter((f) => f !== format) : [...prev, format]));
  }

  function toggleAgeBand(label: string) {
    setAudienceAgeBands((prev) => (prev.includes(label) ? prev.filter((x) => x !== label) : [...prev, label]));
  }

  function updateLanguages(next: string[]) {
    setSelectedLanguages(next);
    setPreview((p) => ({ ...p, languages: next.join(", ") }));
  }

  function updateAudienceLocations(next: string[]) {
    setSelectedAudienceLocations(next);
    setPreview((p) => ({ ...p, audienceLocations: next.join(", ") }));
  }

  // Hidden (non-rendered) required fields are excluded from the native
  // Constraint Validation API, so checkValidity() here only ever looks at
  // whichever step is currently visible — no custom per-step validation
  // logic needed.
  // Something left out: slide to the first problem on this step, outline it in red with the reason, and show a short note.
  const [errorToast, setErrorToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  function showProblem(target: Element, message: string) {
    const form = formRef.current;
    form?.querySelectorAll(".cc-invalid").forEach((el) => {
      el.classList.remove("cc-invalid");
      el.removeAttribute("data-error");
    });
    const field = target.closest(".field") ?? target;
    field.classList.add("cc-invalid");
    field.setAttribute("data-error", message);
    field.scrollIntoView({ behavior: "smooth", block: "center" });
    if (target instanceof HTMLElement && target.tabIndex >= 0 && !target.hasAttribute("aria-hidden")) target.focus({ preventScroll: true });
    setErrorToast(message);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setErrorToast(null), 4500);
  }
  /** The first problem on the visible step, in page order: empty required fields, then what the browser can't check. */
  function firstProblem(): { el: Element; message: string } | null {
    const form = formRef.current;
    if (!form) return null;
    const found: { el: Element; message: string }[] = [];
    const visible = (el: Element) => !el.closest("[hidden]");
    form.querySelectorAll("input, select, textarea").forEach((el) => {
      const input = el as HTMLInputElement;
      if (visible(el) && !input.checkValidity()) {
        const label = el.closest(".field")?.querySelector("label")?.textContent?.replace("*", "").trim();
        found.push({ el, message: input.validity.valueMissing ? `${label || "This field"} is required.` : input.validationMessage || "Check this field." });
      }
    });
    const add = (selector: string, message: string) => {
      const el = form.querySelector(selector);
      if (el && visible(el)) found.push({ el, message });
    };
    if (step === 0) {
      if (descriptionTooShort || descriptionTooLong) add('[name="description"]', `The brief needs ${CAMPAIGN_DESCRIPTION_MIN_WORDS}–${CAMPAIGN_DESCRIPTION_MAX_WORDS} words.`);
      if (!selectedPlatforms.length) add('input[name="platforms"]', "Pick at least one platform.");
      if (!selectedFormats.length) add('input[name="content_formats"]', "Pick at least one content format.");
      if (scheduleDateProblem) add('input[name="schedule_mode"]', scheduleDateProblem);
      if (visitProblem) add("#visit_from_0", visitProblem === "time" ? "Each visit time has to end after it starts." : "Pick the days for each visit time.");
    }
    if (!found.length) return null;
    found.sort((a, b) => (a.el.compareDocumentPosition(b.el) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
    return found[0];
  }
  function goNext() {
    const problem = firstProblem();
    if (problem) {
      setScheduleChecked(true);
      showProblem(problem.el, problem.message);
      return;
    }
    setStep((s) => Math.min(s + 1, STEPS.length - 1));
  }
  // Wallet short when posting: open the payment in a new tab (opened on the click itself, so it isn't blocked),
  // keeping the filled-in form here.
  const [payOpening, setPayOpening] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);
  function payShortfall(amount: number) {
    const tab = window.open("about:blank", "_blank");
    setPayOpening(true);
    setPayError(null);
    startPayment("wallet_topup", "", amount, undefined, "/brand/wallet")
      .then((res) => {
        if ("url" in res) {
          if (tab) tab.location.href = res.url;
          else window.location.assign(res.url);
        } else {
          tab?.close();
          if ("error" in res) setPayError(res.error);
        }
      })
      .catch(() => {
        tab?.close();
        setPayError("Couldn't open the payment page. Top up from your wallet instead.");
      })
      .finally(() => setPayOpening(false));
  }
  // A problem the server found (shown at the top of the form): bring it into view.
  const errorRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (state?.error) errorRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [state]);
  // What the browser's own required checks can't see: chosen dates, weekdays and visit hours.
  const scheduleDateProblem =
    scheduleMode === "dates" && !scheduleDates.some(Boolean)
      ? "Pick at least one campaign date."
      : scheduleMode === "weekly" && !scheduleWeekdays.length
        ? "Pick the days the campaign runs each week."
        : null;
  const visitProblem =
    executionMode !== "onsite"
      ? null
      : visitSlots.some((s) => s.from && s.to && s.to <= s.from)
        ? "time"
        : scheduleMode === "weekly" && visitSlots.some((s) => !s.days.length)
          ? "days"
          : null;
  function goBack() {
    setStep((s) => Math.max(s - 1, 0));
  }
  function goToStep(i: number) {
    if (i <= step) setStep(i);
  }

  // A fixed deadline only for a one-day campaign or one on fixed dates; weekly campaigns count days.
  const fixedDeadlineAllowed = scheduleMode !== "weekly";
  const effectiveDeadlineMode = fixedDeadlineAllowed ? deadlineMode : "after";
  const effectiveDeadlineFrom: DeadlineFrom = deadlineFrom === "visit" && executionMode === "onsite" ? "visit" : deadlineFrom === "product" && executionMode !== "onsite" ? "product" : deadlineFrom === "service" && executionMode !== "onsite" ? "service" : deadlineFrom === "approval" ? "approval" : executionMode === "onsite" ? "visit" : "product";
  const deadlineSummary =
    effectiveDeadlineMode === "after" ? deadlineRuleText({ mode: "after", days: Number(deadlineDays) || 0, from: effectiveDeadlineFrom }, null, fmtDate) : preview.deadline ? fmtDate(preview.deadline) : "—";
  const selectedCreators = creators.filter((c) => selectedCreatorIds.includes(c.id));
  const hasEligibilityFilters =
    !!preview.languages ||
    !!preview.minEngagement ||
    !!preview.minFollowers ||
    !!preview.maxFollowers ||
    !!preview.audienceMinFemale ||
    audienceAgeBands.length > 0 ||
    !!preview.audienceLocations;

  const payoutLabel = isBarter ? barterOffer.trim() || "Product / service" : perCreator ? `${currencySymbol.trim()} ${perCreator.toLocaleString()}` : "—";
  const briefCard = (
    <CampaignBriefCard
      coverUrl={coverUrl}
      editableCoverInputId="cover_photo"
      brandName={brandName}
      brandWebsite={brandWebsite}
      brandLogoUrl={brandLogoUrl}
      typeLabel={CAMPAIGN_TYPE_META[campaignType].label}
      visibilityLabel={visibility !== "public" ? CAMPAIGN_VISIBILITY_META[visibility].label : undefined}
      title={preview.title || "Your campaign title"}
      location={preview.location}
      description={preview.description ? truncateWords(plainText(preview.description), PREVIEW_DESCRIPTION_MAX_WORDS) : undefined}
      deliverablesLabel={selectedFormats.length ? selectedFormats.join(", ") : "—"}
      creatorRequirementLabel={followerTiers.find((t) => t.value === preview.followerTier)?.label ?? "Any"}
      payoutLabel={payoutLabel}
      payoutTitle={isBarter ? "In exchange" : undefined}
      timelineLabel={preview.startDate || preview.endDate || preview.deadline ? fmtDateRange(preview.startDate, preview.endDate || preview.deadline) : "—"}
      platforms={selectedPlatforms}
      eligibility={
        hasEligibilityFilters
          ? {
              languages: preview.languages,
              minEngagement: preview.minEngagement ? `${preview.minEngagement}%` : undefined,
              audience:
                [
                  preview.audienceMinFemale ? `${preview.audienceMinFemale}%+ female` : null,
                  audienceAgeBands.length ? audienceAgeBands.join("/") : null,
                  preview.audienceLocations || null,
                ]
                  .filter(Boolean)
                  .join(" · ") || undefined,
            }
          : undefined
      }
      slotsLabel={!isPaidType && !slots ? "Open to any number of creators" : `${slots || 1} of ${slots || 1} slots remaining`}
      statusLabel={visibility === "private" ? "draft" : "applications open"}
    />
  );
  // Everything the form knows so far, in the shape the creator-side details use.
  const fullBrief: ChatCampaignBrief = {
    title: preview.title || "Your campaign title",
    category: (categoryChoice === "Other" ? categoryOther : categoryChoice) || null,
    budget: null,
    creatorSlots: Math.max(1, Math.round(Number(slots) || 1)),
    platforms: selectedPlatforms,
    followerTier: preview.followerTier || null,
    executionMode: executionMode || null,
    location: preview.location || null,
    deliverablesSummary: selectedFormats.join(", ") || null,
    applicationDeadline: preview.deadline || null,
    campaignType,
    barterOffer: isBarter ? barterOffer.trim() || null : null,
    description: preview.description || null,
    coverUrl,
    startDate: preview.startDate || null,
    visitLocation: visitLocation.trim() || null,
    schedule:
      scheduleMode === "single"
        ? { mode: "single" }
        : scheduleMode === "dates" && scheduleDates.some(Boolean)
          ? { mode: "dates", dates: scheduleDates.filter(Boolean).sort() }
          : scheduleMode === "weekly" && scheduleWeekdays.length
            ? { mode: "weekly", weekdays: scheduleWeekdays }
            : null,
    visitSlots: visitSlots.filter((s) => s.from && s.to && s.from < s.to).map((s) => (scheduleMode === "weekly" ? s : { ...s, days: [] })),
    languages: selectedLanguages,
    minEngagement: preview.minEngagement ? Number(preview.minEngagement) : null,
    minFollowers: preview.minFollowers ? Number(preview.minFollowers) : null,
    maxFollowers: preview.maxFollowers ? Number(preview.maxFollowers) : null,
    audienceLocations: selectedAudienceLocations,
  };

  return (
    <form
      action={formAction}
      className="card"
      ref={formRef}
      onInputCapture={(e) => {
        // Fixing a field clears its red outline.
        const field = (e.target as Element).closest(".cc-invalid");
        if (field) {
          field.classList.remove("cc-invalid");
          field.removeAttribute("data-error");
        }
      }}
      onChangeCapture={(e) => {
        const field = (e.target as Element).closest(".cc-invalid");
        if (field) {
          field.classList.remove("cc-invalid");
          field.removeAttribute("data-error");
        }
      }}
    >
      {errorToast && (
        <div className="cc-error-toast" role="alert">
          <Icon name="warning" size={14} /> {errorToast}
        </div>
      )}
      {state?.error && (
        <div className={state.topUpLocal ? "alert-banner info cc-topup" : "auth-error"} ref={errorRef}>
          <span>{state.error}</span>
          {state.topUpLocal && (
            <>
              <span className="text-sm">The payment opens in a new tab, so everything you filled in here stays. Come back and press Publish once it&apos;s done.</span>
              <button type="button" className="btn btn-gold btn-sm" onClick={() => payShortfall(state.topUpLocal!)} disabled={payOpening}>
                <Icon name="wallet" size={13} /> {payOpening ? "Opening payment…" : `Add ${currencySymbol.trim()} ${state.topUpLocal.toLocaleString()} to your wallet`}
              </button>
              {payError && <span className="cc-field-error">{payError}</span>}
            </>
          )}
        </div>
      )}

      <div className={`cc-layout${previewHidden ? " preview-hidden" : ""}`}>
      <div className="cc-form-col">
      <div className="cc-stepper">
        {STEPS.map((s, i) => (
          <Fragment key={s.key}>
            <button
              type="button"
              className={`cc-stepper-item${i === step ? " active" : ""}${i < step ? " done" : ""}`}
              onClick={() => goToStep(i)}
              disabled={i > step}
            >
              <span className="cc-stepper-circle">{i < step ? <Icon name="check" size={13} /> : i + 1}</span>
              <span className="cc-stepper-text">
                <span className="cc-stepper-label">{s.label}</span>
                <span className="cc-stepper-sub">{s.sub}</span>
              </span>
            </button>
            {i < STEPS.length - 1 && <span className={`cc-stepper-connector${i < step ? " done" : ""}`} />}
          </Fragment>
        ))}
      </div>

      <div className="cc-step-intro">
        <span className="section-kicker">
          Step {step + 1} of {STEPS.length} · {STEPS[step].label}
        </span>
        <p>{STEPS[step].intro}</p>
      </div>

      {/* STEP 1: BASICS */}
      <div hidden={step !== 0}>
        <div className="field">
          <label>
            Campaign Type <span className="req">*</span>
          </label>
          <div className="radio-card-group is-two">
            {OFFERED_CAMPAIGN_TYPES.map((t) => (
              <label className="radio-card" key={t}>
                <input type="radio" name="campaign_type" value={t} checked={campaignType === t} onChange={() => setCampaignType(t)} />
                <span className="rc-check">
                  <Icon name="check" size={11} />
                </span>
                <div className="rc-row">
                  <div className="rc-icon">
                    <Icon name={CAMPAIGN_TYPE_ICONS[t]} size={17} />
                  </div>
                  <div>
                    <div className="rc-title">{CAMPAIGN_TYPE_META[t].label}</div>
                    <div className="rc-sub">{CAMPAIGN_TYPE_META[t].sub}</div>
                  </div>
                </div>
              </label>
            ))}
          </div>
        </div>

        <div className="form-section">
          <div className="form-section-title">
            <span className="section-kicker">
              <Icon name="edit" size={11} /> Campaign Basics
            </span>
            <h4>Add the key details about your campaign</h4>
          </div>
          <div className="field">
            <BannerCropField
              label="Campaign Banner / Product Photo"
              name="cover_photo"
              currentUrl={prefill?.coverUrl ?? null}
              removeName={prefill?.coverUrl ? "remove_cover" : undefined}
              onPreviewChange={setCoverUrl}
            />
            {prefill?.coverUrl && <input type="hidden" name="existing_cover_url" value={prefill.coverUrl} />}
          </div>
          <div className="field">
            <label htmlFor="title">
              Campaign Title <span className="req">*</span>
            </label>
            <input id="title" name="title" type="text" placeholder="e.g. Autumn Staycation &amp; Culinary Showcase" defaultValue={prefill?.title} onChange={updatePreview("title")} required />
            <FieldSuggest kind="campaign_title" starters />
          </div>
          <div className="field">
            <label htmlFor="description">
              Campaign Brief / Description <span className="req">*</span>
            </label>
            <RichTextEditor
              id="description" suggest="campaign_brief"
              name="description"
              placeholder="What are you looking for from creators? Pick a template to start fast."
              rows={6}
              required
              defaultValue={prefill?.description}
              minWords={CAMPAIGN_DESCRIPTION_MIN_WORDS}
              maxWords={CAMPAIGN_DESCRIPTION_MAX_WORDS}
              templates={CAMPAIGN_BRIEF_TEMPLATES}
              onValueChange={(v) => setPreview((p) => ({ ...p, description: v }))}
            />
          </div>
          <div className="input-row cc-cat-loc">
            <div className="field">
              <label htmlFor="category">
                Category / Niche <span className="req">*</span>
              </label>
              <select
                id="category"
                name="category"
                value={categoryChoice}
                onChange={(e) => {
                  setCategoryChoice(e.target.value);
                  setPreview((p) => ({ ...p, category: e.target.value === "Other" ? categoryOther.trim() || "Other" : e.target.value }));
                }}
                required
              >
                <option value="" disabled>
                  Select a category
                </option>
                {[...niches, "Other"].map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <OtherDetailField
                show={categoryChoice === "Other"}
                name="category_other"
                label="Specify your category"
                placeholder="e.g. Pet Care, Photography, Wedding Planning"
                value={categoryOther}
                onChange={(e) => {
                  setCategoryOther(e.target.value);
                  setPreview((p) => ({ ...p, category: e.target.value.trim() || "Other" }));
                }}
              />
            </div>
            <div className="field">
              <label htmlFor="location">
                Campaign Location <span className="req">*</span>
              </label>
              {remoteAnywhere ? (
                <input type="hidden" name="location" value="Remote" />
              ) : (
                <LocationSelect
                  name="location"
                  id="campaign-location"
                  defaultValue={prefill?.location}
                  defaultCountry={brandCountry}
                  lockCountry
                  required
                  requireCity
                  onChange={(v) => setPreview((p) => ({ ...p, location: v }))}
                />
              )}
              <label className="loc-remote">
                <input
                  type="checkbox"
                  checked={remoteAnywhere}
                  onChange={(e) => {
                    setRemoteAnywhere(e.target.checked);
                    setPreview((p) => ({ ...p, location: e.target.checked ? "Remote" : "" }));
                    // Remote is online promotion: nobody visits, so On-site can't stay picked.
                    if (e.target.checked && executionMode === "onsite") setExecutionMode("");
                  }}
                />
                Remote — open to creators anywhere
              </label>
              <div className="hint">
                {remoteAnywhere
                  ? "Online promotion only: creators work from anywhere, so on-site visits are switched off."
                  : brandCountry
                    ? `Campaigns are posted in your registered country, ${countryName(brandCountry)}. Pick the state and city.`
                    : "Pick the state and city."}
              </div>
            </div>
          </div>
        </div>

        <div className="form-section">
          <div className="form-section-title">
            <span className="section-kicker">
              <Icon name="wallet" size={11} /> {isBarter ? "Barter Offer" : "Budget"}
            </span>
            <h4>{isBarter ? "What creators get, and how many creators" : "Set your budget and how many creators"}</h4>
          </div>
          <div className="input-row">
            {isBarter ? (
              <div className="field">
                <label htmlFor="barter_offer">
                  What creators get in exchange <span className="req">*</span>
                </label>
                <textarea
                  id="barter_offer"
                  name="barter_offer"
                  rows={3}
                  maxLength={300}
                  placeholder="e.g. A free dinner for two and a gift voucher"
                  value={barterOffer}
                  onChange={(e) => setBarterOffer(e.target.value)}
                  required
                />
                <div className="hint">Barter has no payout: creators receive this product or service. Nothing is taken from your wallet.</div>
              </div>
            ) : (
            <div className="field">
              <label htmlFor="budget">
                Total Campaign Budget ({currencySymbol.trim()}) <span className="req">*</span>
              </label>
              <input
                id="budget"
                name="budget"
                type="number"
                min="0"
                placeholder="15000"
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
                required
              />
              {/* Fees show only at checkout, never in the form. */}
              <div className="hint">Secured from your wallet when you post this brief.</div>
            </div>
            )}
            <div className="field">
              <label htmlFor="creator_slots">
                Creator Slots Needed {isPaidType ? <span className="req">*</span> : <span className="text-muted" style={{ fontWeight: 400 }}>(optional)</span>}
              </label>
              <input
                id="creator_slots"
                name="creator_slots"
                type="number"
                min="1"
                placeholder={isPaidType ? "5" : "No limit"}
                value={slots}
                onChange={(e) => setSlots(e.target.value)}
                required={isPaidType}
              />
              <div className="hint">{!isPaidType ? "How many creators get this offer. Leave it empty for no limit." : perCreator ? `Estimated payout per creator: ${currencySymbol}${perCreator.toLocaleString()}` : "Split evenly across slots by default."}</div>
            </div>
          </div>
          <div className="field">
            <label htmlFor="follower_tier">
              Follower Requirement <span className="req">*</span>
            </label>
            <select id="follower_tier" name="follower_tier" defaultValue={prefill?.followerTier ?? ""} onChange={updatePreview("followerTier")} required>
              <option value="" disabled>
                Select a tier
              </option>
              {followerTiers.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="form-section">
          <div className="form-section-title">
            <span className="section-kicker">
              <Icon name="social" size={11} /> Target Platforms
            </span>
            <h4>Select where you want creators to create content</h4>
          </div>
          <div className="field">
            <label>
              Platform Requirements (Select All Applicable) <span className="req">*</span>
            </label>
            <div className="platform-tile-group">
              {CAMPAIGN_PLATFORMS.map((p) => (
                <label className="platform-tile" key={p}>
                  <input type="checkbox" name="platforms" value={p} checked={selectedPlatforms.includes(p)} onChange={() => togglePlatform(p)} />
                  {p}
                  <span className="platform-tile-check">
                    <Icon name="check" size={10} />
                  </span>
                </label>
              ))}
            </div>
          </div>
        </div>

        <div className="form-section">
          <div className="form-section-title">
            <span className="section-kicker">
              <Icon name="campaigns" size={11} /> Content &amp; Delivery
            </span>
            <h4>What creators need to produce, and how</h4>
          </div>
          <div className="field">
            <label>
              Required Content Formats <span className="req">*</span>
            </label>
            {selectedPlatforms.length === 0 && <div className="hint mb-8">Pick a platform above to narrow this down to its formats.</div>}
            <div className="chip-select">
              {availableFormats.map((f) => (
                <label className="chip-opt" key={f}>
                  <input type="checkbox" name="content_formats" value={f} checked={selectedFormats.includes(f)} onChange={() => toggleFormat(f)} />
                  {f}
                </label>
              ))}
            </div>

            {selectedFormats.map((format) => (
              <div className="format-detail-block" key={format}>
                <div className="fdb-title">{format} Details</div>
                <div className="input-row">
                  {CONTENT_FORMAT_FIELDS[format as keyof typeof CONTENT_FORMAT_FIELDS].map((field) => (
                    <div className="field" key={field.key} style={{ marginBottom: 0 }}>
                      <label htmlFor={field.key}>
                        {field.label} <span className="req">*</span>
                      </label>
                      {field.type === "select" ? (
                        <select id={field.key} name={field.key} defaultValue={field.defaultValue} required>
                          {field.options!.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input id={field.key} name={field.key} type="number" min="1" defaultValue={field.defaultValue} required />
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>

          <div className="field">
            <label>
              Execution / Delivery Mode <span className="req">*</span>
            </label>
            <div className="radio-card-group">
              {EXECUTION_MODES.filter((m) => !(remoteAnywhere && m.value === "onsite")).map((m) => (
                <label className="radio-card" key={m.value}>
                  <input
                    type="radio"
                    name="execution_mode"
                    value={m.value}
                    checked={executionMode === m.value}
                    onChange={() => setExecutionMode(m.value)}
                    required
                  />
                  <div className="rc-row">
                    <div className="rc-icon">
                      <Icon name={m.icon as IconName} size={17} />
                    </div>
                    <div>
                      <div className="rc-title">{m.label}</div>
                      <div className="rc-sub">{m.sub}</div>
                    </div>
                  </div>
                </label>
              ))}
            </div>
          </div>

          {executionMode === "onsite" && (
            <div className="form-section">
              <div className="form-section-title">
                <span className="section-kicker">On-site Visit Details</span>
                <h4>Required since creators will visit in person</h4>
              </div>
              <div className="field">
                <label htmlFor="visit_location">
                  Visit Location / Venue <span className="req">*</span>
                </label>
                <input
                  id="visit_location"
                  name="visit_location"
                  type="text"
                  placeholder="Store address or Google Maps link"
                  value={visitLocation}
                  onChange={(e) => setVisitLocation(e.target.value)}
                  required
                />
              </div>
            </div>
          )}
        </div>

        <div className="form-section">
          <div className="form-section-title">
            <span className="section-kicker">
              <Icon name="calendar" size={11} /> Campaign Schedule
            </span>
            <h4>When the campaign starts, how often it runs{executionMode === "onsite" ? ", and when creators can visit" : ""}</h4>
          </div>
          <div className="input-row">
            <div className="field">
              <label htmlFor="start_date">
                Campaign Start Date <span className="req">*</span>
              </label>
              <DatePicker
                id="start_date"
                name="start_date"
                value={preview.startDate}
                min={today}
                max={effectiveDeadlineMode === "fixed" ? preview.deadline || undefined : undefined}
                onChange={(v) => {
                  setPreview((p) => ({
                    ...p,
                    startDate: v,
                    endDate: scheduleMode === "single" ? v : p.endDate && v && p.endDate < v ? "" : p.endDate,
                    deadline: p.deadline && v && p.deadline < v ? "" : p.deadline,
                  }));
                  setScheduleDates((list) => list.map((d) => (d && v && d < v ? "" : d)));
                }}
                required
              />
            </div>
            <div className="field">
              <label htmlFor="end_date">
                Campaign End Date {scheduleMode === "single" ? <span className="req">*</span> : <span className="text-muted" style={{ fontWeight: 400 }}>(optional)</span>}
              </label>
              {scheduleMode === "single" ? (
                <>
                  <input type="hidden" name="end_date" value={preview.startDate} />
                  <DatePicker key="end-single" id="end_date" name="end_date_shown" value={preview.startDate} min={preview.startDate || today} max={preview.startDate || undefined} />
                  <div className="hint">A one-day campaign ends on its start date.</div>
                </>
              ) : (
                <DatePicker
                  key="end-range"
                  id="end_date"
                  name="end_date"
                  value={preview.endDate}
                  min={preview.startDate ? later(preview.startDate, today) : today}
                  onChange={(v) => {
                    setPreview((p) => ({ ...p, endDate: v }));
                    setScheduleDates((list) => list.map((d) => (d && v && d > v ? "" : d)));
                  }}
                />
              )}
              {scheduleMode === "weekly" && <div className="hint">Leave it empty to keep the campaign running every week until you close it.</div>}
              {scheduleMode === "dates" && <div className="hint">Leave it empty and the campaign ends on the last date you pick below.</div>}
            </div>
          </div>
          <div className="field">
            <label>
              How does this campaign run? <span className="req">*</span>
            </label>
            <div className="radio-card-group">
              {SCHEDULE_MODES.map((m) => (
                <label className="radio-card" key={m.value}>
                  <input type="radio" name="schedule_mode" value={m.value} checked={scheduleMode === m.value} onChange={() => chooseScheduleMode(m.value)} required />
                  <div className="rc-row">
                    <div className="rc-icon">
                      <Icon name={SCHEDULE_ICON[m.value]} size={17} />
                    </div>
                    <div>
                      <div className="rc-title">{m.label}</div>
                      <div className="rc-sub">{m.sub}</div>
                    </div>
                  </div>
                </label>
              ))}
            </div>
            {scheduleMode === "single" && (
              <div className="hint">The campaign runs on the start date{preview.startDate ? ` (${fmtDate(preview.startDate)})` : ""}.</div>
            )}
            {scheduleMode === "dates" && (
              <div className="format-detail-block">
                <div className="fdb-title">Campaign dates</div>
                <div className="cc-date-list">
                  {scheduleDates.map((d, i) => (
                    <div className="cc-date-item" key={i}>
                      <DatePicker
                        name="schedule_dates"
                        value={d}
                        onChange={(v) => setScheduleDates((list) => list.map((x, j) => (j === i ? v : x)))}
                        min={preview.startDate ? later(preview.startDate, today) : today}
                        max={preview.endDate || undefined}
                        required={i === 0}
                      />
                      {scheduleDates.length > 1 && (
                        <button type="button" className="icon-btn" aria-label="Remove this date" onClick={() => setScheduleDates((list) => list.filter((_, j) => j !== i))}>
                          <Icon name="close" size={13} />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
                {scheduleDates.length < MAX_SCHEDULE_DATES && (
                  <button type="button" className="btn btn-secondary btn-sm mt-8" onClick={() => setScheduleDates((list) => [...list, ""])}>
                    <Icon name="plus" size={12} /> Add a date
                  </button>
                )}
                <div className="hint">Between the start date and the end date.</div>
              </div>
            )}
            {scheduleMode === "weekly" && (
              <div className="format-detail-block">
                <div className="fdb-title">Runs every week on</div>
                <div className="chip-select">
                  {WEEKDAYS.map((d) => (
                    <label className="chip-opt" key={d}>
                      <input type="checkbox" name="schedule_weekdays" value={d} checked={scheduleWeekdays.includes(d)} onChange={() => toggleScheduleWeekday(d)} />
                      {d}
                    </label>
                  ))}
                </div>
                <div className="hint">Every week from the start date to the end date.</div>
              </div>
            )}
            {scheduleChecked && scheduleDateProblem && <div className="cc-field-error">{scheduleDateProblem}</div>}
          </div>
          {executionMode === "onsite" && (
            <div className="field">
              <label>
                Available Timings for Visits <span className="req">*</span>
              </label>
              <div className="hint mb-8">
                {scheduleMode === "weekly"
                  ? "Pick the days and the hours someone is there to help, e.g. Mon to Thu, 12 pm to 7 pm. Add another time if some days are different."
                  : scheduleMode === "dates"
                    ? "The hours someone is there to help on each campaign date."
                    : "The hours someone is there to help on the campaign day."}
              </div>
              <input type="hidden" name="visit_slots" value={JSON.stringify(visitSlots)} />
              {visitSlots.map((s, i) => (
                <div className="format-detail-block" key={i}>
                  <div className="fdb-title">Visit time{visitSlots.length > 1 ? ` ${i + 1}` : ""}</div>
                  {scheduleMode === "weekly" && (
                    <div className="chip-select mb-8">
                      {WEEKDAYS.map((d) => (
                        <label className="chip-opt" key={d}>
                          <input type="checkbox" checked={s.days.includes(d)} onChange={() => toggleVisitDay(i, d)} />
                          {d}
                        </label>
                      ))}
                    </div>
                  )}
                  <div className="input-row">
                    <div className="field" style={{ marginBottom: 0 }}>
                      <label htmlFor={`visit_from_${i}`}>
                        From <span className="req">*</span>
                      </label>
                      <input id={`visit_from_${i}`} type="time" value={s.from} onChange={(e) => updateVisitSlot(i, { from: e.target.value })} required />
                    </div>
                    <div className="field" style={{ marginBottom: 0 }}>
                      <label htmlFor={`visit_to_${i}`}>
                        To <span className="req">*</span>
                      </label>
                      <input id={`visit_to_${i}`} type="time" value={s.to} onChange={(e) => updateVisitSlot(i, { to: e.target.value })} required />
                    </div>
                  </div>
                  {s.from && s.to && s.to <= s.from && <div className="cc-field-error">The end time has to be after the start time.</div>}
                  {scheduleMode === "weekly" && !s.days.length && scheduleChecked && <div className="cc-field-error">Pick at least one day.</div>}
                  {visitSlots.length > 1 && (
                    <button type="button" className="btn btn-secondary btn-sm mt-8" onClick={() => setVisitSlots((list) => list.filter((_, j) => j !== i))}>
                      <Icon name="trash" size={12} /> Remove
                    </button>
                  )}
                </div>
              ))}
              {scheduleMode === "weekly" && visitSlots.length < MAX_VISIT_SLOTS && (
                <button type="button" className="btn btn-secondary btn-sm mt-8" onClick={() => setVisitSlots((list) => [...list, { days: [], from: "", to: "" }])}>
                  <Icon name="plus" size={12} /> Add another time
                </button>
              )}
            </div>
          )}
        </div>

        <div className="form-section">
          <div className="form-section-title">
            <span className="section-kicker">
              <Icon name="clock" size={11} /> Deliverable Deadline
            </span>
            <h4>When creators must deliver their content</h4>
          </div>
          <input type="hidden" name="deadline_mode" value={effectiveDeadlineMode} />
          <div className="radio-card-group is-two">
            <label className="radio-card">
              <input type="radio" name="deadline_mode_pick" value="after" checked={effectiveDeadlineMode === "after"} onChange={() => setDeadlineMode("after")} />
              <div className="rc-row">
                <div className="rc-icon">
                  <Icon name="clock" size={17} />
                </div>
                <div>
                  <div className="rc-title">Within days of {DEADLINE_FROM_LABEL[effectiveDeadlineFrom]}</div>
                  <div className="rc-sub">Each creator gets the same number of days, counted from their own visit or delivery.</div>
                </div>
              </div>
            </label>
            <label className={`radio-card${fixedDeadlineAllowed ? "" : " is-disabled"}`} title={fixedDeadlineAllowed ? undefined : "Fixed dates are for one-day campaigns or campaigns on fixed dates"}>
              <input type="radio" name="deadline_mode_pick" value="fixed" checked={effectiveDeadlineMode === "fixed"} disabled={!fixedDeadlineAllowed} onChange={() => setDeadlineMode("fixed")} />
              <div className="rc-row">
                <div className="rc-icon">
                  <Icon name="calendar" size={17} />
                </div>
                <div>
                  <div className="rc-title">Fixed date</div>
                  <div className="rc-sub">{fixedDeadlineAllowed ? "Everyone delivers by the same day — for a one-day event or fixed dates." : "Only for a one-day campaign or one on fixed dates (Campaign Schedule above)."}</div>
                </div>
              </div>
            </label>
          </div>
          {effectiveDeadlineMode === "after" ? (
            <>
              <div className="field mt-12">
                <label>Counted from</label>
                <div className="chip-select">
                  {(executionMode === "onsite" ? (["visit", "approval"] as const) : (["product", "service", "approval"] as const)).map((f) => (
                    <button type="button" key={f} className={`chip-opt${effectiveDeadlineFrom === f ? " active" : ""}`} onClick={() => setDeadlineFrom(f)}>
                      {f === "visit" ? "Their visit" : f === "product" ? "Receiving the product" : f === "service" ? "Getting service access" : "Being selected"}
                    </button>
                  ))}
                </div>
                <input type="hidden" name="deadline_from" value={effectiveDeadlineFrom} />
              </div>
              <div className="field">
                <label htmlFor="deadline_days">
                  Days to deliver <span className="req">*</span>
                </label>
                <div className="chip-select">
                  {DEADLINE_DAY_CHOICES.map((d) => (
                    <button type="button" key={d} className={`chip-opt${Number(deadlineDays) === d ? " active" : ""}`} onClick={() => setDeadlineDays(String(d))}>
                      {d} day{d === 1 ? "" : "s"}
                    </button>
                  ))}
                  <input
                    id="deadline_days"
                    name="deadline_days"
                    type="number"
                    min={1}
                    max={MAX_DEADLINE_DAYS}
                    step={1}
                    inputMode="numeric"
                    value={deadlineDays}
                    onChange={(e) => setDeadlineDays(e.target.value.replace(/\D/g, "").slice(0, 2))}
                    aria-label="Days to deliver"
                    style={{ width: 90 }}
                    required
                  />
                </div>
                <div className="hint">
                  {Number(deadlineDays) >= 1 ? `Creators deliver within ${Number(deadlineDays)} day${Number(deadlineDays) === 1 ? "" : "s"} of ${DEADLINE_FROM_LABEL[effectiveDeadlineFrom]}.` : "Pick or type the number of days (1 to 60)."}
                </div>
              </div>
            </>
          ) : (
            <div className="field mt-12">
              <label htmlFor="application_deadline">
                Deliverable Deadline <span className="req">*</span>
              </label>
              <DatePicker
                id="application_deadline"
                name="application_deadline"
                value={preview.deadline}
                min={preview.startDate ? later(preview.startDate, today) : today}
                onChange={(v) => {
                  setPreview((p) => ({ ...p, deadline: v }));
                }}
                required
              />
              <div className="hint">Content has to be delivered by this date.</div>
            </div>
          )}
        </div>
      </div>

      {/* STEP 2: ELIGIBILITY */}
      <div hidden={step !== 1}>
        <div className="input-row">
          <div className="field">
            <label htmlFor="languages">Languages</label>
            <input type="hidden" name="languages" value={selectedLanguages.join(",")} />
            <MultiSelectDropdown
              id="languages"
              options={CAMPAIGN_LANGUAGES}
              selected={selectedLanguages}
              onChange={updateLanguages}
              placeholder="Search languages…"
            />
            <div className="hint">Search and select as many as apply.</div>
          </div>
          <div className="field">
            <label htmlFor="min_engagement">Minimum Engagement Rate (%)</label>
            <input id="min_engagement" name="min_engagement" type="number" min="0" max="100" step="0.1" placeholder="3" defaultValue={prefill?.minEngagement} onChange={updatePreview("minEngagement")} />
          </div>
        </div>
        <div className="input-row">
          <div className="field">
            <label htmlFor="min_followers">Follower Range — Min</label>
            <input id="min_followers" name="min_followers" type="number" min="0" placeholder="10000" defaultValue={prefill?.minFollowers} onChange={updatePreview("minFollowers")} />
            <div className="hint">Replaces the tier above with an exact number, if set.</div>
          </div>
          <div className="field">
            <label htmlFor="max_followers">Follower Range — Max</label>
            <input id="max_followers" name="max_followers" type="number" min="0" placeholder="250000" defaultValue={prefill?.maxFollowers} onChange={updatePreview("maxFollowers")} />
          </div>
        </div>
        <div className="input-row">
          <div className="field">
            <label htmlFor="audience_min_female_pct">Min. Female Audience (%)</label>
            <input
              id="audience_min_female_pct"
              name="audience_min_female_pct"
              type="number"
              min="0"
              max="100"
              placeholder="60"
              defaultValue={prefill?.audienceMinFemale}
              onChange={updatePreview("audienceMinFemale")}
            />
          </div>
          <div className="field">
            <label htmlFor="audience_locations">Audience Locations</label>
            <LocationChips name="audience_locations" id="audience-locations" initial={selectedAudienceLocations} defaultCountry={brandCountry} addLabel="Add location" onChange={updateAudienceLocations} />
            <div className="hint">Where the creator&apos;s audience should be. Pick a country, state or city and add it — as many as you need.</div>
          </div>
        </div>
        <div className="field">
          <label>Audience Age Bands</label>
          <div className="chip-select">
            {AGE_BAND_LABELS.map((label) => (
              <label className="chip-opt" key={label}>
                <input type="checkbox" name="audience_age_bands" value={label} checked={audienceAgeBands.includes(label)} onChange={() => toggleAgeBand(label)} />
                {label}
              </label>
            ))}
          </div>
        </div>
      </div>

      {/* STEP 3: CREATORS */}
      <div hidden={step !== 2}>
        <div className="field">
          <label>
            Campaign Visibility <span className="req">*</span>
          </label>
          <div className="radio-card-group radio-card-group-visibility">
            {OFFERED_VISIBILITIES.map((v) => {
              const meta = CAMPAIGN_VISIBILITY_META[v];
              return (
                <label className="radio-card radio-card-visibility" key={v}>
                  <input type="radio" name="visibility" value={v} checked={visibility === v} onChange={() => setVisibility(v)} />
                  {meta.badge && <span className="rc-badge">{meta.badge}</span>}
                  <span className="rc-check">
                    <Icon name="check" size={11} />
                  </span>
                  <div className="rc-row">
                    <div className="rc-icon">
                      <Icon name={meta.icon as IconName} size={18} />
                    </div>
                    <div>
                      <div className="rc-title">{meta.label}</div>
                    </div>
                  </div>
                  <div className="rc-sub">{meta.sub}</div>
                </label>
              );
            })}
          </div>
          {visibility === "invite_only" && (
            <InviteCreatorsPicker creators={creators} availableCredits={availableCredits} unlockCost={unlockCost} selected={selectedCreatorIds} onChange={setSelectedCreatorIds} />
          )}
        </div>
      </div>

      {/* STEP 4: REVIEW */}
      <div hidden={step !== 3}>
        <div className="cc-review-grid">
          <div className="card card-tight">
            <div className="cc-review-title">Campaign Basics</div>
            <div className="cc-review-list">
              <div>
                <span>Title</span>
                <b>{preview.title || "—"}</b>
              </div>
              <div>
                <span>Type</span>
                <b>{CAMPAIGN_TYPE_META[campaignType].label}</b>
              </div>
              <div>
                <span>Category</span>
                <b>{preview.category || "—"}</b>
              </div>
              <div>
                <span>{isBarter ? "In exchange" : "Budget"}</span>
                <b>{isBarter ? barterOffer.trim() || "—" : budget ? `${currencySymbol.trim()} ${Number(budget).toLocaleString()}` : "—"}</b>
              </div>
              {feeRows}
              <div>
                <span>Creator Slots</span>
                <b>{slots || "—"}</b>
              </div>
              {!isBarter && (
                <div>
                  <span>Payout / Creator</span>
                  <b>{perCreator ? `${currencySymbol.trim()} ${perCreator.toLocaleString()}` : "—"}</b>
                </div>
              )}
              <div>
                <span>Platforms</span>
                <b>{selectedPlatforms.join(", ") || "—"}</b>
              </div>
              <div>
                <span>Content Formats</span>
                <b>{selectedFormats.join(", ") || "—"}</b>
              </div>
              <div>
                <span>Execution Mode</span>
                <b>{EXECUTION_MODES.find((m) => m.value === executionMode)?.label ?? "—"}</b>
              </div>
              <div>
                <span>Location</span>
                <b>{preview.location || "—"}</b>
              </div>
              <div>
                <span>Follower Requirement</span>
                <b>{followerTiers.find((t) => t.value === preview.followerTier)?.label ?? "—"}</b>
              </div>
              <div>
                <span>Start Date</span>
                <b>{preview.startDate ? fmtDate(preview.startDate) : "—"}</b>
              </div>
              <div>
                <span>Deliverable deadline</span>
                <b>{deadlineSummary}</b>
              </div>
            </div>
          </div>

          <div className="card card-tight">
            <div className="cc-review-title">Eligibility Filters</div>
            {hasEligibilityFilters ? (
              <div className="cc-review-list">
                {preview.languages && (
                  <div>
                    <span>Languages</span>
                    <b>{preview.languages}</b>
                  </div>
                )}
                {preview.minEngagement && (
                  <div>
                    <span>Min. Engagement</span>
                    <b>{preview.minEngagement}%</b>
                  </div>
                )}
                {(preview.minFollowers || preview.maxFollowers) && (
                  <div>
                    <span>Follower Range</span>
                    <b>
                      {preview.minFollowers ? Number(preview.minFollowers).toLocaleString() : "0"} –{" "}
                      {preview.maxFollowers ? Number(preview.maxFollowers).toLocaleString() : "∞"}
                    </b>
                  </div>
                )}
                {preview.audienceMinFemale && (
                  <div>
                    <span>Min. Female Audience</span>
                    <b>{preview.audienceMinFemale}%</b>
                  </div>
                )}
                {audienceAgeBands.length > 0 && (
                  <div>
                    <span>Age Bands</span>
                    <b>{audienceAgeBands.join(", ")}</b>
                  </div>
                )}
                {preview.audienceLocations && (
                  <div>
                    <span>Audience Locations</span>
                    <b>{preview.audienceLocations}</b>
                  </div>
                )}
              </div>
            ) : (
              <div className="text-sm text-muted">No extra filters set — open to all matching creators.</div>
            )}
          </div>

          <div className="card card-tight">
            <div className="cc-review-title">Visibility &amp; Creators</div>
            <div className="cc-review-list">
              <div>
                <span>Visibility</span>
                <b>{CAMPAIGN_VISIBILITY_META[visibility].label}</b>
              </div>
            </div>
            {visibility === "invite_only" &&
              (selectedCreators.length === 0 ? (
                <div className="text-sm text-muted mt-8">No creators selected yet — go back to the Creators step to invite some.</div>
              ) : (
                <div className="cc-review-creator-chips mt-8">
                  {selectedCreators.map((c) => (
                    <span className="badge badge-neutral" key={c.id}>
                      {c.full_name || "Creator"}
                    </span>
                  ))}
                </div>
              ))}
          </div>

          {preview.description && (
            <div className="card card-tight">
              <div className="cc-review-title">Description</div>
              <RichText text={preview.description} className="text-sm" />
            </div>
          )}
        </div>
      </div>

      <div className="cc-wizard-nav">
        {step > 0 && (
          <button type="button" className="btn btn-secondary" onClick={goBack}>
            <Icon name="chevronLeft" size={15} /> Back
          </button>
        )}
        <div style={{ flex: 1 }} />
        {step < STEPS.length - 1 ? (
          <button type="button" className="btn btn-gold" onClick={goNext}>
            Next <Icon name="chevronRight" size={15} />
          </button>
        ) : (
          <button type="button" className="btn btn-gold" onClick={() => setConfirmOpen(true)} disabled={pending}>
            {pending ? "Posting…" : "Post Campaign Brief"}
          </button>
        )}
      </div>
      </div>

      <Modal open={confirmOpen} onClose={() => setConfirmOpen(false)} title="Publish this campaign?">
        <p className="text-sm text-muted mb-16">
          Once published, this brief goes live and{" "}
          {visibility === "public" ? "any matching creator can discover and apply to it" : visibility === "invite_only" ? "the creators you invited can see and respond to it" : "it stays saved as a draft, visible to no one yet"}
          . Double-check the review below before confirming.
        </p>
        <div className="cc-review-list mb-16">
          <div>
            <span>{isBarter ? "In exchange" : "Budget"}</span>
            <b>{isBarter ? barterOffer.trim() || "—" : budget ? `${currencySymbol.trim()} ${Number(budget).toLocaleString()}` : "—"}</b>
          </div>
          {feeRows}
          <div>
            <span>Creator Slots</span>
            <b>{slots || "—"}</b>
          </div>
          <div>
            <span>Visibility</span>
            <b>{CAMPAIGN_VISIBILITY_META[visibility].label}</b>
          </div>
        </div>
        <div className="cc-confirm-actions">
          <button type="button" className="btn btn-secondary" onClick={() => setConfirmOpen(false)}>
            Cancel, keep editing
          </button>
          <button
            type="button"
            className="btn btn-gold"
            disabled={pending}
            onClick={() => {
              setConfirmOpen(false);
              formRef.current?.requestSubmit();
            }}
          >
            {pending ? "Posting…" : "Yes, publish it"}
          </button>
        </div>
      </Modal>

      {previewHidden ? (
        <button type="button" className="cc-preview-collapsed" onClick={() => setPreviewHidden(false)} title="Show the live preview">
          <Icon name="eye" size={15} />
          <span>Show Preview</span>
        </button>
      ) : (
        <div className="cc-preview-col">
          <div className="cc-live-preview">
            <div className="cc-live-preview-head">
              <div className="cc-live-preview-label" title="This is what creators will see">
                <Icon name="eye" size={13} /> Live Preview
              </div>
              <div className="cc-live-preview-tools">
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setFullPreview(true)}>
                  <Icon name="zoomIn" size={13} /> Full Page
                </button>
                <button type="button" className="icon-btn" onClick={() => setPreviewHidden(true)} title="Hide the preview" aria-label="Hide the preview">
                  <Icon name="chevronRight" size={14} />
                </button>
              </div>
            </div>
            <div className="cc-live-preview-card">{briefCard}</div>
          </div>
        </div>
      )}
      </div>

      {fullPreview && (
        <div className="cc-full-preview" role="dialog" aria-modal="true" aria-label="Full page preview">
          <div className="cc-full-preview-bar">
            <div>
              <div className="cc-full-preview-kicker">
                <Icon name="eye" size={13} /> Full Page Preview
              </div>
              <div className="text-sm text-muted">How creators see your campaign: the card in Find Collaborations, then the full details.</div>
            </div>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setFullPreview(false)}>
              <Icon name="close" size={13} /> Close Preview
            </button>
          </div>
          <div className="cc-full-preview-body">
            <div className="cc-full-preview-card">{briefCard}</div>
            <div className="card cc-full-preview-doc">
              <CampaignDetailsDoc
                brief={fullBrief}
                brandName={brandName}
                amount={null}
                amountLabel={payoutLabel}
                deadline={preview.deadline || null}
                country={brandCountry ?? null}
              />
            </div>
          </div>
        </div>
      )}
    </form>
  );
}
