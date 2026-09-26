import { Icon, type IconName } from "@/components/icons/Icon";
import { COLLAB_STAGE_LABEL, type CollabStage } from "@brandgills/shared";
import type { CollabDetail } from "@/lib/collaboration-data";

interface TimelineEvent {
  at: string;
  title: string;
  icon: IconName;
  tone?: "done" | "warn";
}

function when(iso: string): string {
  return new Date(iso).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}

/** Everything that happened on a collaboration, newest first, built from its stored dates. */
export function ActivityTimeline({ collab, brandName, creatorName }: { collab: CollabDetail; brandName: string; creatorName: string }) {
  const events: TimelineEvent[] = [{ at: collab.created_at, title: "Collaboration started", icon: "collab" }];
  const a = collab.agreement;
  if (a?.sent_at) events.push({ at: a.sent_at, title: "Agreement sent for signature", icon: "agreement" });
  if (a?.signed_brand_at) events.push({ at: a.signed_brand_at, title: `${brandName} signed the agreement`, icon: "pen", tone: "done" });
  if (a?.signed_creator_at) events.push({ at: a.signed_creator_at, title: `${creatorName} signed the agreement`, icon: "pen", tone: "done" });
  for (const d of collab.deliverables) {
    events.push({ at: d.created_at, title: `${d.type} submitted`, icon: "upload" });
    if (d.updated_at !== d.created_at) {
      if (d.status === "approved") events.push({ at: d.updated_at, title: `${d.type} approved`, icon: "checkCircle", tone: "done" });
      else if (d.status === "revision_requested") events.push({ at: d.updated_at, title: `Revision requested on ${d.type}`, icon: "refresh", tone: "warn" });
      else if (d.status === "submitted") events.push({ at: d.updated_at, title: `${d.type} resubmitted`, icon: "upload" });
    }
  }
  events.sort((x, y) => (x.at < y.at ? 1 : -1));

  return (
    <div className="card mt-16 act-card">
      <div className="card-header">
        <h3>Activity</h3>
        <span className="act-now">Now: {COLLAB_STAGE_LABEL[collab.stage as CollabStage] ?? collab.stage}</span>
      </div>
      <ol className="act-list">
        {events.map((e, i) => (
          <li key={i} className={e.tone ?? ""}>
            <span className="act-dot">
              <Icon name={e.icon} size={12} />
            </span>
            <div>
              <b>{e.title}</b>
              <time>{when(e.at)}</time>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
