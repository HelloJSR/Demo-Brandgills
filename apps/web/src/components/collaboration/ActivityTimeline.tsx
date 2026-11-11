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

// Paid deals wait here for the brand's payment.
const AWAITING_PAYMENT = new Set<CollabStage>(["scheduling"]);

/** Everything that happened on a collaboration, newest first, built from its stored dates. Steps already done are green. */
export function ActivityTimeline({
  collab,
  brandName,
  creatorName,
  viewerRole,
}: {
  collab: CollabDetail;
  brandName: string;
  creatorName: string;
  /** Your own steps read "You …". */
  viewerRole: "creator" | "brand";
}) {
  const brandWho = viewerRole === "brand" ? "You" : brandName;
  const creatorWho = viewerRole === "creator" ? "You" : creatorName;
  const events: TimelineEvent[] = [{ at: collab.created_at, title: "Collaboration started", icon: "collab", tone: "done" }];
  const a = collab.agreement;
  if (a?.sent_at) events.push({ at: a.sent_at, title: "Agreement sent for signature", icon: "agreement", tone: "done" });
  if (a?.signed_brand_at) events.push({ at: a.signed_brand_at, title: `${brandWho} signed the agreement`, icon: "pen", tone: "done" });
  if (a?.signed_creator_at) events.push({ at: a.signed_creator_at, title: `${creatorWho} signed the agreement`, icon: "pen", tone: "done" });
  for (const d of collab.deliverables) {
    events.push({ at: d.created_at, title: `${d.type} submitted`, icon: "upload", tone: "done" });
    if (d.updated_at !== d.created_at) {
      if (d.status === "approved") events.push({ at: d.updated_at, title: `${d.type} approved`, icon: "checkCircle", tone: "done" });
      else if (d.status === "revision_requested") events.push({ at: d.updated_at, title: `Revision requested on ${d.type}`, icon: "refresh", tone: "warn" });
      else if (d.status === "submitted") events.push({ at: d.updated_at, title: `${d.type} resubmitted`, icon: "upload", tone: "done" });
    }
  }
  events.sort((x, y) => (x.at < y.at ? 1 : -1));

  // What's next, shown above what already happened.
  const stage = collab.stage as CollabStage;
  const next =
    AWAITING_PAYMENT.has(stage) && Number(collab.amount ?? 0) > 0
      ? viewerRole === "brand"
        ? "Secure the payment so the creator can start"
        : `Waiting for ${brandName} to secure the payment`
      : null;

  return (
    <div className="card mt-16 act-card">
      <div className="card-header">
        <h3>Activity</h3>
        <span className="act-now">Now: {next ? "Awaiting Payment" : (COLLAB_STAGE_LABEL[stage] ?? collab.stage)}</span>
      </div>
      <ol className="act-list">
        {next && (
          <li className="pending">
            <span className="act-dot">
              <Icon name="clock" size={12} />
            </span>
            <div>
              <b>{next}</b>
              <time>Next step</time>
            </div>
          </li>
        )}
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
