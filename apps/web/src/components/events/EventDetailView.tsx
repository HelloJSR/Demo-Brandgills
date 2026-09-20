import Link from "next/link";
import { Icon } from "@/components/icons/Icon";
import { fmtEventDate, RegisterButton } from "@/components/events/EventsBoard";
import type { PlatformEvent } from "@/lib/events-data";

export function EventDetailView({ event, registered, basePath }: { event: PlatformEvent; registered: boolean; basePath: string }) {
  return (
    <div>
      <div className="breadcrumb">
        <Link className="bc-link" href={basePath}>
          Events &amp; Networking Studio
        </Link>
        <Icon name="chevronRight" size={11} />
        <span>{event.title}</span>
      </div>

      <div className="event-detail-cover" style={event.cover_url ? { backgroundImage: `url('${event.cover_url}')` } : undefined}>
        <span className="badge badge-gold event-card-tag">{event.category}</span>
      </div>

      <div className="event-detail-header">
        <h1>{event.title}</h1>
        <RegisterButton eventId={event.id} registered={registered} />
      </div>

      <div className="event-detail-metarow">
        <div>
          <Icon name="calendar" size={14} /> {fmtEventDate(event.start_at, event.end_at)}
        </div>
        <div>
          <Icon name="discovery" size={14} /> {event.is_virtual ? "Virtual" : event.location || "Location TBA"}
        </div>
        {event.host_name && (
          <div>
            <Icon name="creators" size={14} /> Hosted by {event.host_name}
          </div>
        )}
      </div>

      <div className="grid grid-12 gap-16">
        <div className="col-span-8">
          <div className="card">
            <div className="card-header">
              <h3>About This Event</h3>
            </div>
            <p className="text-sm" style={{ lineHeight: 1.6, whiteSpace: "pre-wrap" }}>
              {event.description || "No further details have been published for this event yet."}
            </p>
          </div>
        </div>
        <div className="col-span-4">
          <div className="card">
            <div className="card-header">
              <h3>Registration</h3>
            </div>
            <div className="profile-facts" style={{ borderLeft: "none", paddingLeft: 0, display: "grid", gap: 14 }}>
              <div>
                <span>Status</span>
                <b>{registered ? "You're registered" : "Not registered yet"}</b>
              </div>
              <div>
                <span>Format</span>
                <b>{event.is_virtual ? "Virtual" : "In Person"}</b>
              </div>
            </div>
            <div className="mt-16">
              <RegisterButton eventId={event.id} registered={registered} />
            </div>
            {event.info_url && (
              <a href={event.info_url} target="_blank" rel="noreferrer" className="btn btn-secondary btn-block mt-8">
                <Icon name="external" size={14} /> Info Link
              </a>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
