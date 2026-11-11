"use client";

import { useActionState, useState } from "react";
import { Icon, type IconName } from "@/components/icons/Icon";
import { markAllNotificationsRead, openNotification, saveNotificationPrefs, type PrefsState } from "@/lib/actions/notifications";
import { NOTIF_CATEGORIES, type NotifPrefs } from "@/lib/notification-prefs";
import { fmtRelativeTime } from "@/lib/format";

interface Row {
  id: string;
  category: string;
  title: string;
  sub: string | null;
  unread: boolean;
  link_route: string | null;
  created_at: string;
}

const CAT_ICON: Record<string, IconName> = {
  account: "shield",
  collaboration: "collab",
  message: "chat",
  payment: "wallet",
  campaign: "campaigns",
  announcement: "marketing",
  support: "info",
};
const CAT_LABEL = Object.fromEntries(NOTIF_CATEGORIES.map((c) => [c.key, c.label]));

function bucket(iso: string): string {
  const d = new Date(iso);
  const t = new Date();
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(t) - day(d)) / 86_400_000);
  return diff <= 0 ? "Today" : diff === 1 ? "Yesterday" : diff < 7 ? "This week" : "Earlier";
}

export function NotificationsBoard({ profileId, rows, prefs }: { profileId: string; rows: Row[]; prefs: NotifPrefs }) {
  const [view, setView] = useState<"all" | "unread">("all");
  const [cat, setCat] = useState<string>("all");
  const [q, setQ] = useState("");
  const [showPrefs, setShowPrefs] = useState(false);
  const unreadCount = rows.filter((r) => r.unread).length;
  const present = NOTIF_CATEGORIES.filter((c) => rows.some((r) => r.category === c.key));
  const query = q.trim().toLowerCase();
  const shown = rows.filter((r) => (view === "all" || r.unread) && (cat === "all" || r.category === cat) && (!query || `${r.title} ${r.sub ?? ""}`.toLowerCase().includes(query)));
  const groups: { label: string; items: Row[] }[] = [];
  for (const r of shown) {
    const label = bucket(r.created_at);
    const g = groups.find((x) => x.label === label);
    if (g) g.items.push(r);
    else groups.push({ label, items: [r] });
  }

  return (
    <div className={`nf${showPrefs ? " prefs-open" : ""}`}>
      <div className="nf-main">
        <div className="nf-toolbar">
          <div className="nf-tabs" role="tablist">
            <button type="button" className={view === "all" ? "active" : ""} onClick={() => setView("all")}>
              All <span>{rows.length}</span>
            </button>
            <button type="button" className={view === "unread" ? "active" : ""} onClick={() => setView("unread")}>
              Unread <span className={unreadCount ? "hot" : ""}>{unreadCount}</span>
            </button>
          </div>
          <label className="fx-search nf-search">
            <Icon name="search" size={14} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search notifications…" aria-label="Search notifications" />
            {q && (
              <button type="button" onClick={() => setQ("")} aria-label="Clear search">
                <Icon name="close" size={12} />
              </button>
            )}
          </label>
          <div className="nf-toolbar-right">
            {unreadCount > 0 && (
              <form action={markAllNotificationsRead.bind(null, profileId)}>
                <button className="btn btn-secondary btn-sm" type="submit">
                  <Icon name="check" size={13} /> Mark all read
                </button>
              </form>
            )}
            <button type="button" className="btn btn-secondary btn-sm nf-prefs-toggle" onClick={() => setShowPrefs((v) => !v)}>
              <Icon name="settings" size={13} /> Preferences
            </button>
          </div>
        </div>

        {present.length > 1 && (
          <div className="nf-cats">
            <button type="button" className={cat === "all" ? "active" : ""} onClick={() => setCat("all")}>
              Everything
            </button>
            {present.map((c) => (
              <button key={c.key} type="button" className={cat === c.key ? "active" : ""} onClick={() => setCat(c.key)}>
                <Icon name={CAT_ICON[c.key] ?? "notification"} size={12} /> {c.label}
              </button>
            ))}
          </div>
        )}

        {groups.length === 0 ? (
          <div className="nf-empty">
            <span className="nf-empty-ic">
              <Icon name="notification" size={22} />
            </span>
            <b>{view === "unread" ? "You're all caught up" : "No notifications yet"}</b>
            <p>Collaboration, message and payment updates will show up here.</p>
          </div>
        ) : (
          groups.map((g) => (
            <section key={g.label} className="nf-group">
              <div className="nf-group-label">{g.label}</div>
              <div className="nf-list">
                {g.items.map((n) => (
                  <form key={n.id} action={openNotification.bind(null, n.id, n.link_route)}>
                    <button type="submit" className={`nf-item cat-${n.category}${n.unread ? " unread" : ""}`}>
                      <span className="nf-ic">
                        <Icon name={CAT_ICON[n.category] ?? "notification"} size={15} />
                      </span>
                      <span className="nf-body">
                        <b>{n.title}</b>
                        {n.sub && <span>{n.sub}</span>}
                        <small>
                          {CAT_LABEL[n.category] ?? n.category} · {fmtRelativeTime(n.created_at)}
                        </small>
                      </span>
                      {n.unread && <span className="nf-dot" aria-label="Unread" />}
                      {n.link_route && <Icon name="chevronRight" size={14} />}
                    </button>
                  </form>
                ))}
              </div>
            </section>
          ))
        )}
      </div>

      <aside className="nf-prefs">
        <PrefsForm prefs={prefs} onClose={() => setShowPrefs(false)} />
      </aside>
    </div>
  );
}

function PrefsForm({ prefs, onClose }: { prefs: NotifPrefs; onClose: () => void }) {
  const [state, action, pending] = useActionState<PrefsState, FormData>(saveNotificationPrefs, undefined);
  return (
    <form action={action} className="nf-prefs-card">
      <div className="nf-prefs-head">
        <div>
          <b>Notification preferences</b>
          <span>Choose what reaches you, and where.</span>
        </div>
        <button type="button" className="nf-prefs-close" onClick={onClose} aria-label="Close preferences">
          <Icon name="close" size={14} />
        </button>
      </div>
      <div className="nf-prefs-table">
        <div className="nf-prefs-row head">
          <span />
          <small>In-app</small>
          <small>E-mail</small>
        </div>
        {NOTIF_CATEGORIES.map((c) => (
          <div className="nf-prefs-row" key={c.key}>
            <span className="nf-prefs-cat">
              <b>
                <Icon name={CAT_ICON[c.key] ?? "notification"} size={13} /> {c.label}
              </b>
              <small>{c.description}</small>
            </span>
            <label className={`nf-switch${c.inappLocked ? " locked" : ""}`} title={c.inappLocked ? "Always on" : undefined}>
              <input type="checkbox" name={`${c.key}.inapp`} defaultChecked={prefs[c.key]?.inapp ?? true} disabled={c.inappLocked} />
              <i />
            </label>
            <label className={`nf-switch${c.emailLocked ? " locked" : ""}`} title={c.emailLocked ? "Always on" : undefined}>
              <input type="checkbox" name={`${c.key}.email`} defaultChecked={c.emailLocked || (prefs[c.key]?.email ?? false)} disabled={c.emailLocked} />
              <i />
            </label>
          </div>
        ))}
      </div>
      {state?.error && <div className="auth-error">{state.error}</div>}
      {state?.success && <div className="dl-success">{state.success}</div>}
      <p className="nf-prefs-note">Account and payment alerts always show in the app and are always e-mailed. E-mails are sent only when BrandGills has e-mail delivery switched on.</p>
      <button type="submit" className="btn btn-gold btn-sm" disabled={pending}>
        {pending ? "Saving…" : "Save preferences"}
      </button>
    </form>
  );
}
