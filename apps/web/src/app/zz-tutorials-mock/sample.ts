// LOCAL PREVIEW ONLY (never commit): sample data for the tutorials screens.
import type { AdminLessonRow, Course, FeedbackRow, TutorialAnalytics } from "@/components/admin/tutorials/ui";
import { DEFAULT_SETTINGS } from "@/lib/tutorials-shared";

export const courses: Course[] = [
  { id: "c1000000-0000-4000-8000-000000000001", panel: "brand", title: "Get started", blurb: "Set up your brand, get verified and add credits.", icon: "rocket", visible: true, sort_order: 10 },
  { id: "c1000000-0000-4000-8000-000000000002", panel: "brand", title: "Run a campaign", blurb: "Post a brief, find creators and pick the right ones.", icon: "campaigns", visible: true, sort_order: 20 },
  { id: "c1000000-0000-4000-8000-000000000003", panel: "agency", title: "Manage client brands", blurb: "Add your clients and switch between them.", icon: "building", visible: true, sort_order: 10 },
  { id: "c1000000-0000-4000-8000-000000000004", panel: "creator", title: "Find work", blurb: "Find collaborations that fit you.", icon: "campaigns", visible: true, sort_order: 10 },
  { id: "c1000000-0000-4000-8000-000000000005", panel: "sales", title: "Sell BrandGills", blurb: "The demo, the pitch and common questions.", icon: "sales", visible: false, sort_order: 10 },
];
const base = { filters: { plan: "all", users: "all", country: "all" }, captions: {}, try_path: null, watch_paths: [] as string[], status: "published", publish_at: null, updated_at: "", thumbnail_url: null, provider: "youtube", video_url: "https://www.youtube.com/watch?v=aqz-KE-bpKQ" } as const;
const mk = (i: number, course: number, title: string, audience: AdminLessonRow["audience"], extra: Partial<AdminLessonRow> = {}): AdminLessonRow => ({
  ...base, id: `a1000000-0000-4000-8000-00000000000${i}`, course_id: courses[course].id, title, duration_sec: 150 + i * 20, audience, sort_order: i * 10,
  steps: [["Open the page", "Find it in the sidebar."], ["Fill it in", "Add the details you need."], ["Save", "It's live straight away."]],
  views: 40 + i * 31, comp: 50 + i * 6, up: 70 + i * 4, dropAt: 60 + i * 5, openNotes: i === 3 ? 2 : 0, thumbnail_url: "https://i.ytimg.com/vi/aqz-KE-bpKQ/hqdefault.jpg", ...extra,
} as AdminLessonRow);
export const lessons: AdminLessonRow[] = [
  mk(1, 0, "Welcome to BrandGills — a 3-minute tour", ["brand", "agency"], { watch_paths: ["/brand/dashboard"], filters: { plan: "all", users: "new", country: "all" } }),
  mk(2, 0, "Set up your brand profile", ["brand", "agency"], { watch_paths: ["/brand/profile"], try_path: "/brand/profile" }),
  mk(3, 1, "Create your first campaign", ["brand", "agency"], { watch_paths: ["/brand/campaigns"], try_path: "/brand/campaigns", captions: { en: [[0, "Hi! In this video you'll create your first campaign."], [12, "First, choose the campaign type."], [40, "Next, write the brief."], [80, "Now set who can apply."], [130, "Finally, press Publish."]], hi: [[0, "नमस्ते! इस वीडियो में आप अपना पहला कैंपेन बनाएँगे।"], [12, "सबसे पहले कैंपेन का टाइप चुनें।"], [40, "अब ब्रीफ लिखें।"], [80, "अब तय करें कि कौन अप्लाई कर सकता है।"], [130, "आख़िर में Publish दबाएँ।"]] } }),
  mk(4, 1, "Review creator applications", ["brand", "agency"], { status: "draft", views: 0, comp: null, up: null }),
  mk(5, 2, "Add a client brand", ["agency"], { watch_paths: ["/brand/clients"] }),
  mk(6, 3, "Find collaborations that fit you", ["creator"], { status: "scheduled", publish_at: "2026-11-09T05:30:00.000Z" }),
];
export const feedback: FeedbackRow[] = [
  { id: "f1000000-0000-4000-8000-000000000001", lessonId: lessons[2].id, reasons: ["Steps don't match the screen"], note: "The “Set who can apply” part looks different now.", who: "Noor Café", panel: "brand", when: "2 days ago", fixed: false },
  { id: "f1000000-0000-4000-8000-000000000002", lessonId: lessons[2].id, reasons: ["Too fast"], note: null, who: "Urban Bites", panel: "brand", when: "5 days ago", fixed: false },
  { id: "f1000000-0000-4000-8000-000000000003", lessonId: lessons[4].id, reasons: ["Video unclear"], note: "Old design in the video.", who: "Spark Media", panel: "agency", when: "3 weeks ago", fixed: true },
];
export const analytics: TutorialAnalytics = { period: 30, learners: 284, learnersDelta: 22, views: 931, viewsDelta: 18, watchOpens: 173, comp: 68, up: 84, days: Array.from({ length: 30 }, (_, i) => 20 + Math.round(10 * Math.sin(i / 3)) + i), byPanel: { brand: 120, agency: 30, creator: 110, sales: 24 } };
export const settings = DEFAULT_SETTINGS;
