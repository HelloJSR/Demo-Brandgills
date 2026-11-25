import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/PageHeader";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { EmptyState } from "@/components/ui/EmptyState";
import { Icon } from "@/components/icons/Icon";
import { ActionForm } from "@/components/admin/ActionForm";
import { StatusBadge } from "@/components/admin/AdminUi";
import { AnnouncementCard } from "@/components/announcements/AnnouncementCard";
import { announcementStatus, type AnnouncementStatus } from "@/lib/announcements";
import { ROLE_LABEL } from "@/lib/nav-config";
import { fmtDateTime, nowMs } from "@/lib/format";
import type { Announcement } from "@brandgills/shared";
import { deleteAnnouncement, notifyAnnouncement, setAnnouncementActive } from "./actions";

type Search = { status?: string };

const STATUS_META: Record<AnnouncementStatus, { label: string; tone: string }> = {
  live: { label: "Live", tone: "success" },
  scheduled: { label: "Scheduled", tone: "info" },
  ended: { label: "Ended", tone: "neutral" },
  hidden: { label: "Hidden", tone: "neutral" },
};

export default async function AdminAnnouncementsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const params = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase.from("announcements").select("*").order("created_at", { ascending: false }).limit(100);
  const all = (data ?? []) as Announcement[];
  const now = nowMs();
  const withStatus = all.map((a) => ({ a, status: announcementStatus(a, now) }));
  const counts = withStatus.reduce<Record<AnnouncementStatus, number>>((acc, x) => ({ ...acc, [x.status]: acc[x.status] + 1 }), { live: 0, scheduled: 0, ended: 0, hidden: 0 });
  const filter = params.status && params.status in STATUS_META ? (params.status as AnnouncementStatus) : null;
  const rows = filter ? withStatus.filter((x) => x.status === filter) : withStatus;


  return (
    <div>
      <PageHeader
        title="Announcements"
        actions={
          <Link href="/admin/announcements/new" className="btn btn-gold">
            <Icon name="plus" size={15} /> New Announcement
          </Link>
        }
      />

      <div className="grid grid-4 mb-16">
        <MetricCard label="Live Now" value={counts.live} icon="marketing" note="Showing in the portals" />
        <MetricCard label="Scheduled" value={counts.scheduled} icon="calendar" note="Go live later" />
        <MetricCard label="Ended" value={counts.ended} icon="clock" />
        <MetricCard label="Hidden" value={counts.hidden} icon="eyeOff" />
      </div>

      <div className="tabs">
        <Link href="/admin/announcements" className={`tab-item${!filter ? " active" : ""}`}>
          All <span className="text-muted">({all.length})</span>
        </Link>
        {(Object.keys(STATUS_META) as AnnouncementStatus[]).map((s) => (
          <Link key={s} href={`/admin/announcements?status=${s}`} className={`tab-item${filter === s ? " active" : ""}`}>
            {STATUS_META[s].label} <span className="text-muted">({counts[s]})</span>
          </Link>
        ))}
      </div>

      {rows.length === 0 ? (
        <EmptyState
          icon="marketing"
          title={filter ? `No ${STATUS_META[filter].label.toLowerCase()} announcements` : "No announcements yet"}
          desc="Share news, events, promotions or maintenance notices with creators and brands."
          action={
            <Link href="/admin/announcements/new" className="btn btn-gold btn-sm mt-12">
              <Icon name="plus" size={13} /> Create one
            </Link>
          }
        />
      ) : (
        <div className="ann-grid">
          {rows.map(({ a, status }) => (
            <AnnouncementCard
              key={a.id}
              a={a}
              topRight={<StatusBadge tone={STATUS_META[status].tone}>{STATUS_META[status].label}</StatusBadge>}
              footer={
                <>
                  <div className="ann-card-admin-meta">
                    <span>
                      <Icon name="users" size={12} /> {a.audience.length ? a.audience.map((r) => ROLE_LABEL[r as keyof typeof ROLE_LABEL] ?? r).join(", ") : "Everyone"}
                    </span>
                    <span>
                      <Icon name="send" size={12} /> {status === "scheduled" ? `Goes live ${fmtDateTime(a.starts_at)}` : `Published ${fmtDateTime(a.starts_at)}`}
                    </span>
                    {a.notified_at && (
                      <span>
                        <Icon name="bell" size={12} /> Notified
                      </span>
                    )}
                  </div>
                  <div className="admin-inline-actions">
                    <Link href={`/admin/announcements/${a.id}`} className="btn btn-secondary btn-sm">
                      <Icon name="edit" size={13} /> Edit
                    </Link>
                    <ActionForm
                      action={setAnnouncementActive.bind(null, a.id, !a.active)}
                      submitLabel={a.active ? "Hide" : "Show again"}
                      submitClassName="btn btn-ghost btn-sm"
                      inline
                    />
                    {!a.notified_at && (
                      <ActionForm
                        action={notifyAnnouncement.bind(null, a.id)}
                        submitLabel="Send as notification"
                        submitClassName="btn btn-ghost btn-sm"
                        confirmMessage="Send this to every user in its audience as an in-app notification?"
                        inline
                      />
                    )}
                    <ActionForm
                      action={deleteAnnouncement.bind(null, a.id)}
                      submitLabel="Delete"
                      submitClassName="btn btn-ghost btn-sm"
                      confirmMessage="Delete this announcement for good? Notifications already sent stay in people's inboxes."
                      inline
                    />
                  </div>
                </>
              }
            />
          ))}
        </div>
      )}

    </div>
  );
}
