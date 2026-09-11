"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { StageBadge } from "@/components/collaboration/StageBadge";
import { useGlobalSearch } from "@/components/shell/SearchContext";
import { initialsOf, fmtRelativeTime } from "@/lib/format";
import type { ChatConversation, ChatStats } from "@/lib/chat-data";

const TERMINAL_STAGES = new Set(["declined", "cancelled", "completion", "rating"]);

export function ChatSidebar({ conversations, stats }: { conversations: ChatConversation[]; stats: ChatStats }) {
  const pathname = usePathname();
  const { query: search } = useGlobalSearch();
  const [tab, setTab] = useState<"all" | "open" | "closed">("all");

  const filtered = useMemo(() => {
    return conversations.filter((c) => {
      const isTerminal = TERMINAL_STAGES.has(c.stage);
      if (tab === "open" && isTerminal) return false;
      if (tab === "closed" && !isTerminal) return false;
      if (search) {
        const haystack = `${c.brandName} ${c.campaignTitle ?? ""}`.toLowerCase();
        if (!haystack.includes(search.toLowerCase())) return false;
      }
      return true;
    });
  }, [conversations, search, tab]);

  return (
    <div className="chat-sidebar">
      <div className="chat-sidebar-top">
        <div className="deliv-filter-tabs mb-16">
          <button type="button" className={tab === "all" ? "active" : ""} onClick={() => setTab("all")}>
            All ({conversations.length})
          </button>
          <button type="button" className={tab === "open" ? "active" : ""} onClick={() => setTab("open")}>
            Open ({conversations.filter((c) => !TERMINAL_STAGES.has(c.stage)).length})
          </button>
          <button type="button" className={tab === "closed" ? "active" : ""} onClick={() => setTab("closed")}>
            Closed ({conversations.filter((c) => TERMINAL_STAGES.has(c.stage)).length})
          </button>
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
            const active = pathname === `/creator/chat/${c.collaborationId}`;
            return (
              <Link
                key={c.collaborationId}
                href={`/creator/chat/${c.collaborationId}`}
                className={`chat-conv-row${active ? " active" : ""}`}
              >
                <div className="avatar sz-36">{initialsOf(c.brandName)}</div>
                <div className="chat-conv-text">
                  <div className="chat-conv-top">
                    <span className="chat-conv-name">{c.brandName}</span>
                    {c.lastMessageAt && <span className="chat-conv-time">{fmtRelativeTime(c.lastMessageAt)}</span>}
                  </div>
                  <div className="chat-conv-preview">{c.lastMessage || "No messages yet"}</div>
                  <StageBadge stage={c.stage} />
                </div>
              </Link>
            );
          })
        )}
      </div>
    </div>
  );
}
