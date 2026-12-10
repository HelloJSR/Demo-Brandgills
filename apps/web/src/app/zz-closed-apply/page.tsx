import { Icon } from "@/components/icons/Icon";
import { applicationsClosed } from "@/lib/campaign-deadline";

// Local-only demo (never pushed).
export default function Page() {
  const closed = applicationsClosed({ status: "published", application_deadline: "2026-12-03" });
  const open = applicationsClosed({ status: "published", application_deadline: "2099-01-01" });
  return (
    <div style={{ padding: 40, maxWidth: 420 }}>
      <p>closed={String(closed)} open={String(open)}</p>
      <div className="card cd-cta-card">
        <div className="camp-opportunity-payout">Barter Campaign</div>
        <div className="cd-closed">
          <Icon name="lock" size={14} />
          <div>
            <b>Applications closed</b>
            <span>This collaboration stopped taking applications on 03 Dec 2026.</span>
          </div>
        </div>
      </div>
    </div>
  );
}
