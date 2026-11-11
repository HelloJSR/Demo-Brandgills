import { LessonClient } from "@/components/learn/LessonClient";
import { WatchHow } from "@/components/learn/WatchHow";
import { lessons } from "../zz-tutorials-mock/sample";

// LOCAL PREVIEW ONLY (never commit): a lesson page + the Watch how button with sample data.
export default function ZzLearnMock() {
  const l = lessons[2];
  return (
    <div style={{ padding: 24 }}>
      <LessonClient lesson={l} base="/brand" course={{ id: "c1000000-0000-4000-8000-000000000002", title: "Run a campaign", icon: "campaigns" }} outline={lessons.slice(2, 4).map((x, i) => ({ id: x.id, title: x.title, duration_sec: x.duration_sec, done: i === 1 }))} startAt={40} tryHref="/brand/campaigns" tryLabel="Create Campaign" defaultLang="en" allowDownload askHelpful />
      <WatchHow map={{ "/zz-learn-mock": { id: l.id, title: l.title, duration_sec: l.duration_sec, provider: l.provider, video_url: l.video_url, steps: l.steps, captions: l.captions, try_path: l.try_path } }} panel="brand" base="/brand" tips tipsOff={[]} helpful lang="en" />
    </div>
  );
}
