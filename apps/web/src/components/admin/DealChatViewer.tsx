"use client";

import { Fragment, useState } from "react";
import { Icon } from "@/components/icons/Icon";
import type { DealChatMessage } from "@/lib/admin/chats";

// The full transcript of one deal chat for admins: every message (including
// deleted ones, restored from the archive), files with links, offers and
// shared items. Search, filter by type and download as a text file.

type Filter = "all" | "text" | "file" | "offer" | "deleted" | "system";
const FILTERS: { key: Filter; label: string }[] = [
  { key: "all", label: "Everything" },
  { key: "text", label: "Messages" },
  { key: "file", label: "Files" },
  { key: "offer", label: "Offers" },
  { key: "deleted", label: "Deleted" },
  { key: "system", label: "System & shared" },
];

const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true });
const fmtDay = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
const fmtStamp = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

function kindOf(m: DealChatMessage): Filter {
  if (m.type === "file") return "file";
  if (m.type === "offer") return "offer";
  if (m.type === "text") return "text";
  return "system";
}

function textOf(m: DealChatMessage): string {
  if (m.type === "file") return `[File] ${m.file?.name ?? "file"}${m.file?.url ? ` — ${m.file.url}` : ""}${m.body ? ` — ${m.body}` : ""}`;
  if (m.type === "offer") return `[Offer] ${m.offer?.amount != null ? m.offer.amount : ""} ${m.offer?.deliverables ?? ""} ${m.offer?.status ? `(${m.offer.status})` : ""}`.trim();
  if (m.type === "agreement") return "[Agreement shared]";
  if (m.type === "campaign_details") return "[Campaign details shared]";
  return m.body ?? "";
}

export function DealChatViewer({ messages, title, brandName, creatorName }: { messages: DealChatMessage[]; title: string; brandName: string; creatorName: string }) {
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const query = q.trim().toLowerCase();

  const shown = messages.filter((m) => {
    if (filter === "deleted" ? !m.deletedAt : filter !== "all" && kindOf(m) !== filter) return false;
    if (query && !`${m.senderName} ${textOf(m)}`.toLowerCase().includes(query)) return false;
    return true;
  });
  const count = (f: Filter) => (f === "all" ? messages.length : f === "deleted" ? messages.filter((m) => m.deletedAt).length : messages.filter((m) => kindOf(m) === f).length);
  const byId = new Map(messages.map((m) => [m.id, m]));

  const download = () => {
    const lines = [
      `BrandGills — deal chat transcript`,
      title,
      `${brandName} (brand) ↔ ${creatorName} (creator)`,
      `Exported ${fmtStamp(new Date().toISOString())} · ${messages.length} messages`,
      "",
      ...messages.map((m) => `[${fmtStamp(m.createdAt)}] ${m.senderName}${m.deletedAt ? ` (deleted ${fmtStamp(m.deletedAt)})` : ""}: ${textOf(m)}`),
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/plain;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `deal-chat-${title.replace(/[^a-z0-9]+/gi, "-").toLowerCase().slice(0, 40) || "transcript"}.txt`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  let lastDay = "";

  return (
    <section className="dcv">
      <div className="dcv-toolbar">
        <div className="dcv-chips" role="tablist">
          {FILTERS.map((f) => (
            <button type="button" role="tab" key={f.key} aria-selected={filter === f.key} className={filter === f.key ? "active" : ""} onClick={() => setFilter(f.key)}>
              {f.label} <em>{count(f.key)}</em>
            </button>
          ))}
        </div>
        <div className="dcv-tools">
          <label className="dcv-search">
            <Icon name="search" size={14} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search in this chat…" aria-label="Search in this chat" />
          </label>
          <button type="button" className="btn btn-secondary btn-sm" onClick={download}>
            <Icon name="download" size={13} /> Transcript
          </button>
        </div>
      </div>

      <div className="dcv-log">
        {shown.length === 0 ? (
          <div className="dcv-empty">{messages.length ? "No messages match this filter." : "No messages in this chat yet."}</div>
        ) : (
          shown.map((m) => {
            const day = fmtDay(m.createdAt);
            const divider = day !== lastDay;
            lastDay = day;
            const reply = m.replyToId ? byId.get(m.replyToId) : undefined;
            if (m.side === "system" || m.type === "system") {
              return (
                <Fragment key={m.id}>
                  {divider && <div className="dcv-day">{day}</div>}
                  <div className="dcv-system">
                    <Icon name="info" size={12} />
                    <span>{m.body ?? textOf(m)}</span>
                    <time suppressHydrationWarning>{fmtTime(m.createdAt)}</time>
                  </div>
                </Fragment>
              );
            }
            return (
              <Fragment key={m.id}>
                {divider && <div className="dcv-day">{day}</div>}
                <div className={`dcv-row is-${m.side}${m.deletedAt ? " is-deleted" : ""}`}>
                  <span className="dcv-av">{m.senderName.slice(0, 1).toUpperCase()}</span>
                  <div className="dcv-bubble">
                    <div className="dcv-meta">
                      <b>{m.senderName}</b>
                      <span className="dcv-role">{m.side === "brand" ? "Brand" : "Creator"}</span>
                      <time suppressHydrationWarning>{fmtTime(m.createdAt)}</time>
                    </div>
                    {reply && (
                      <div className="dcv-reply">
                        <b>{reply.senderName}</b> {textOf(reply).slice(0, 120)}
                      </div>
                    )}
                    {m.type === "file" ? (
                      <div className="dcv-file">
                        {m.file?.type?.startsWith("image/") && m.file.url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={m.file.url} alt={m.file.name ?? "Shared image"} />
                        ) : (
                          <span className="dcv-file-ic">
                            <Icon name="paperclip" size={16} />
                          </span>
                        )}
                        <span>
                          <b>{m.file?.name ?? "File"}</b>
                          {m.file?.size ? <small>{Math.max(1, Math.round(m.file.size / 1024))} KB</small> : null}
                        </span>
                        {m.file?.url && (
                          <a href={m.file.url} target="_blank" rel="noreferrer" className="dcv-open">
                            Open <Icon name="external" size={11} />
                          </a>
                        )}
                      </div>
                    ) : m.type === "offer" ? (
                      <div className="dcv-offer">
                        <span className="dcv-offer-ic">
                          <Icon name="agreement" size={14} />
                        </span>
                        <span>
                          <b>Offer{m.offer?.amount != null ? ` · ${Number(m.offer.amount).toLocaleString("en-IN")}` : ""}</b>
                          {m.offer?.deliverables && <small>{m.offer.deliverables}</small>}
                          {m.offer?.note && <small>{m.offer.note}</small>}
                        </span>
                        {m.offer?.status && <span className="dcv-offer-status">{m.offer.status}</span>}
                      </div>
                    ) : m.type === "agreement" || m.type === "campaign_details" ? (
                      <div className="dcv-shared">
                        <Icon name={m.type === "agreement" ? "agreement" : "campaigns"} size={13} /> {m.type === "agreement" ? "Agreement shared" : "Campaign details shared"}
                      </div>
                    ) : (
                      <p>{m.body}</p>
                    )}
                    {m.type === "file" && m.body && <p>{m.body}</p>}
                    {m.deletedAt && (
                      <div className="dcv-deleted">
                        <Icon name="trash" size={11} /> Deleted by {m.senderName} · {fmtStamp(m.deletedAt)}
                        {m.restored ? " · original kept for admin review" : " · content not recoverable"}
                      </div>
                    )}
                  </div>
                </div>
              </Fragment>
            );
          })
        )}
      </div>
    </section>
  );
}
