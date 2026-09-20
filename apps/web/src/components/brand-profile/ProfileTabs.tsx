"use client";

import { useState, type ReactNode } from "react";
import { Icon, type IconName } from "@/components/icons/Icon";

const TABS: { key: string; label: string; icon: IconName }[] = [
  { key: "about", label: "About", icon: "creators" },
  { key: "contact", label: "Contact Details", icon: "mail" },
  { key: "social", label: "Social Links", icon: "link" },
  { key: "documents", label: "Documents", icon: "paperclip" },
  { key: "guidelines", label: "Brand Guidelines", icon: "star" },
  { key: "team", label: "Team", icon: "users" },
  { key: "preferences", label: "Preferences", icon: "settings" },
];

export function ProfileTabs({ panels }: { panels: Record<string, ReactNode> }) {
  const [active, setActive] = useState(TABS[0].key);

  return (
    <div>
      <div className="profile-tab-bar">
        {TABS.map((t) => (
          <button type="button" key={t.key} className={active === t.key ? "active" : ""} onClick={() => setActive(t.key)}>
            <Icon name={t.icon} size={14} /> {t.label}
          </button>
        ))}
      </div>
      {TABS.map((t) => (
        <div key={t.key} hidden={active !== t.key} className="profile-tab-panel">
          {panels[t.key]}
        </div>
      ))}
    </div>
  );
}
