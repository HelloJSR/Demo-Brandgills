import Link from "next/link";
import { getDealChatStats, listDealChats } from "@/lib/admin/chats";
import { pageFrom, sanitizeSearch } from "@/lib/admin/data";
import { COLLAB_STAGE_TONE } from "@/lib/admin/status";
import { Pagination, StatusBadge } from "@/components/admin/AdminUi";
import { Icon, type IconName } from "@/components/icons/Icon";
import { fmtRelativeTime, initialsOf } from "@/lib/format";
import { COLLAB_STAGE_LABEL, type CollabStage } from "@brandgills/shared";

// Admin → Deal Chats: every brand ↔ creator conversation, newest first.

type Search = { q?: string; filter?: string; page?: string };

const FILTERS = [
  { value: "", label: "All chats" },
  { value: "open", label: "Open" },
  { value: "locked", label: "Locked" },
  { value: "recent", label: "Active · 24h" },
  { value: "files", label: "With files" },
  { value: "deleted", label: "With deleted messages" },
];

export default async function AdminDealChatsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const params = await searchParams;
  const page = pageFrom(params.page);
  const q = sanitizeSearch(params.q);
  const filter = FILTERS.some((f) => f.value === params.filter) ? (params.filter ?? "") : "";
  const [{ items, total, pageSize }, stats] = await Promise.all([listDealChats({ q, filter, page }), getDealChatStats()]);

  const kpis: { label: string; value: number; icon: IconName; tone?: string; filter: string }[] = [
    { label: "Deal chats", value: stats.threads, icon: "chatDouble", filter: "" },
    { label: "Messages · last 24h", value: stats.last24h, icon: "chat", filter: "recent" },
    { label: "Files shared", value: stats.files, icon: "paperclip", filter: "files" },
    { label: "Locked chats", value: stats.locked, icon: "lock", tone: stats.locked ? "warn" : undefined, filter: "locked" },
    { label: "Deleted messages kept", value: stats.deleted, icon: "archive", filter: "deleted" },
  ];
  const href = (f: string) => {
    const sp = new URLSearchParams();
    if (q) sp.set("q", q);
    if (f) sp.set("filter", f);
    const s = sp.toString();
    return s ? `/admin/chats?${s}` : "/admin/chats";
  };

  return (
    <div className="dch">
      <section className="dch-hero">
        <span className="dch-hero-ic">
          <Icon name="chatDouble" size={22} />
        </span>
        <div>
          <h1>Deal Chats</h1>
          <p>Full access to every brand ↔ creator conversation — messages, files, offers and deleted messages — for reviews, disputes and audits. Every chat you open is recorded in the audit log.</p>
        </div>
      </section>

      <div className="dch-kpis">
        {kpis.map((k) => (
          <Link key={k.label} href={href(k.filter)} className={`dch-kpi${k.tone ? ` is-${k.tone}` : ""}${filter === k.filter ? " is-current" : ""}`} aria-current={filter === k.filter ? "true" : undefined}>
            <span className="dch-kpi-ic">
              <Icon name={k.icon} size={15} />
            </span>
            <small>{k.label}</small>
            <b>{k.value.toLocaleString("en-IN")}</b>
          </Link>
        ))}
      </div>

      <section className="dch-panel">
        <div className="dch-toolbar">
          <div className="dch-chips">
            {FILTERS.map((f) => (
              <Link key={f.value || "all"} href={href(f.value)} className={filter === f.value ? "active" : ""}>
                {f.label}
              </Link>
            ))}
          </div>
          <form method="get" action="/admin/chats" className="dch-search">
            {filter && <input type="hidden" name="filter" value={filter} />}
            <Icon name="search" size={14} />
            <input name="q" defaultValue={q} placeholder="Brand, creator or campaign" aria-label="Search deal chats" />
          </form>
        </div>

        {items.length === 0 ? (
          <div className="dch-empty">
            <span>
              <Icon name="chatDouble" size={22} />
            </span>
            <b>{q ? "No chats match" : "No deal chats yet"}</b>
            <small>{q ? "Try a brand, creator or campaign name." : "Chats appear here as soon as a brand and creator start talking."}</small>
          </div>
        ) : (
          <ul className="dch-list">
            {items.map((c) => (
              <li key={c.threadId}>
                <Link href={`/admin/chats/${c.threadId}`} className="dch-row">
                  <span className="dch-pair" aria-hidden>
                    <span className="dch-av is-brand">{initialsOf(c.brand.name)}</span>
                    <span className="dch-av is-creator">{initialsOf(c.creator.name)}</span>
                  </span>
                  <span className="dch-main">
                    <span className="dch-names">
                      <b>{c.brand.name}</b>
                      <Icon name="arrowRight" size={11} />
                      <b>{c.creator.name}</b>
                      {c.locked && (
                        <span className="dch-lock">
                          <Icon name="lock" size={10} /> Locked
                        </span>
                      )}
                    </span>
                    <span className="dch-campaign">{c.campaignTitle ?? "Direct collaboration"}</span>
                    <span className="dch-preview">
                      {c.last ? (
                        <>
                          <em>{c.last.by}:</em> {c.last.preview}
                        </>
                      ) : (
                        "No messages yet"
                      )}
                    </span>
                  </span>
                  <span className="dch-meta">
                    {c.stage && <StatusBadge tone={COLLAB_STAGE_TONE[c.stage as CollabStage] ?? "neutral"}>{COLLAB_STAGE_LABEL[c.stage as CollabStage] ?? c.stage}</StatusBadge>}
                    <span className="dch-counts">
                      <span>
                        <Icon name="chat" size={11} /> {c.messages}
                      </span>
                      {c.files > 0 && (
                        <span>
                          <Icon name="paperclip" size={11} /> {c.files}
                        </span>
                      )}
                    </span>
                    <small>{c.last ? fmtRelativeTime(c.last.at) : fmtRelativeTime(c.startedAt)}</small>
                  </span>
                  <span className="dch-open">
                    Open <Icon name="chevronRight" size={11} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        <Pagination basePath="/admin/chats" values={params} page={page} pageSize={pageSize} total={total} />
      </section>
    </div>
  );
}
