"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { Icon } from "@/components/icons/Icon";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { useGlobalSearch } from "@/components/shell/SearchContext";
import { fmtRelativeTime } from "@/lib/format";
import { isAgencyPath, toAgencyPath, toBrandPath } from "@/lib/portal-path";
import { COLLAB_STAGE_LABEL } from "@brandgills/shared";
import type { ChatConversation, ChatStats } from "@/lib/chat-data";

const TERMINAL_STAGES = new Set(["declined", "cancelled", "completion", "rating"]);

const SORT_OPTIONS = [
  { label: "Most Recent", value: "recent" },
  { label: "Unread first", value: "unread" },
  { label: "Oldest first", value: "oldest" },
  { label: "Name: A to Z", value: "az" },
];

export function ChatSidebar({ conversations, stats, basePath }: { conversations: ChatConversation[]; stats: ChatStats; basePath: string }) {
  // Agencies browse /agency/chat/… — compare and link in their URL space.
  const rawPathname = usePathname();
  const agency = isAgencyPath(rawPathname);
  const pathname = toBrandPath(rawPathname);
  const { query: search, setQuery: setSearch } = useGlobalSearch();
  const [tab, setTab] = useState<"all" | "unread" | "open" | "closed">("all");
  const [sort, setSort] = useState("recent");

  const filtered = useMemo(() => {
    const rows = conversations.filter((c) => {
      const isTerminal = TERMINAL_STAGES.has(c.stage);
      if (tab === "unread" && !c.unread) return false;
      if (tab === "open" && isTerminal) return false;
      if (tab === "closed" && !isTerminal) return false;
      if (search) {
        const haystack = `${c.otherPartyName} ${c.campaignTitle ?? ""}`.toLowerCase();
        if (!haystack.includes(search.toLowerCase())) return false;
      }
      return true;
    });
    return [...rows].sort((a, b) => {
      if (sort === "az") return a.otherPartyName.localeCompare(b.otherPartyName);
      if (sort === "unread" && a.unread !== b.unread) return a.unread ? -1 : 1;
      if (sort === "oldest") {
        const ao = a.lastMessageAt ? new Date(a.lastMessageAt).getTime() : Infinity;
        const bo = b.lastMessageAt ? new Date(b.lastMessageAt).getTime() : Infinity;
        return ao - bo;
      }
      const at = a.lastMessageAt ? new Date(a.lastMessageAt).getTime() : 0;
      const bt = b.lastMessageAt ? new Date(b.lastMessageAt).getTime() : 0;
      return bt - at;
    });
  }, [conversations, search, tab, sort]);

  return (
    <div className="chat-sidebar">
      <div className="chat-sidebar-top">
        <div className="discovery-search-box mb-8" style={{ maxWidth: "none" }}>
          <Icon name="search" size={13} />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search people or campaigns…"
            aria-label="Search conversations"
          />
          {search && (
            <button type="button" className="discovery-search-clear" aria-label="Clear search" onClick={() => setSearch("")}>
              <Icon name="close" size={10} />
            </button>
          )}
        </div>
        <div className="deliv-filter-tabs mb-8">
          <button type="button" className={tab === "all" ? "active" : ""} onClick={() => setTab("all")}>
            All ({conversations.length})
          </button>
          <button type="button" className={tab === "unread" ? "active" : ""} onClick={() => setTab("unread")}>
            Unread ({conversations.filter((c) => c.unread).length})
          </button>
          <button type="button" className={tab === "open" ? "active" : ""} onClick={() => setTab("open")}>
            Open ({conversations.filter((c) => !TERMINAL_STAGES.has(c.stage)).length})
          </button>
          <button type="button" className={tab === "closed" ? "active" : ""} onClick={() => setTab("closed")}>
            Closed ({conversations.filter((c) => TERMINAL_STAGES.has(c.stage)).length})
          </button>
        </div>
        <div className="mb-16">
          <CustomSelect ariaLabel="Sort" value={sort} onChange={setSort} options={SORT_OPTIONS} />
        </div>
      </div>

      <div className="chat-stats-strip">
        <div className="chat-stat">
          <b>{stats.activeConversations}</b>
          <span>Conversations</span>
        </div>
        <div className="chat-stat">
          <b>{stats.openCollaborations}</b>
          <span>Open</span>
        </div>
        <div className="chat-stat">
          <b>{stats.avgResponseMinutes !== null ? `${stats.avgResponseMinutes}m` : "—"}</b>
          <span>Avg response</span>
        </div>
      </div>

      <div className="chat-conv-list">
        {filtered.length === 0 ? (
          <div className="text-sm text-muted" style={{ padding: 20 }}>
            No conversations here.
          </div>
        ) : (
          filtered.map((c) => {
            const active = pathname === `${basePath}/${c.collaborationId}`;
            return (
              <Link
                key={c.collaborationId}
                href={agency ? toAgencyPath(`${basePath}/${c.collaborationId}`) : `${basePath}/${c.collaborationId}`}
                className={`chat-conv-row${active ? " active" : ""}${c.unread ? " unread" : ""}`}
              >
                <div className="avatar sz-36">
                  {c.otherPartyAvatarUrl ? <Image src={c.otherPartyAvatarUrl} alt={c.otherPartyName} fill sizes="36px" /> : <Icon name="creators" size={16} />}
                </div>
                <div className="chat-conv-text">
                  <div className="chat-conv-top">
                    <span className="chat-conv-name">{c.otherPartyName}</span>
                    {c.lastMessageAt && <span className="chat-conv-time">{fmtRelativeTime(c.lastMessageAt)}</span>}
                  </div>
                  <div className="chat-conv-preview">{c.lastMessage || "No messages yet"}</div>
                  {(c.campaignTitle || c.stage) && (
                    <div className="chat-conv-deal">
                      <span className="chat-conv-campaign">{c.campaignTitle ?? "Collaboration"}</span>
                      <span className="chat-conv-stage">{COLLAB_STAGE_LABEL[c.stage] ?? c.stage}</span>
                    </div>
                  )}
                </div>
                {c.unread && <span className="chat-conv-unread-dot" aria-label="Unread" />}
              </Link>
            );
          })
        )}
      </div>
    </div>
  );
}
