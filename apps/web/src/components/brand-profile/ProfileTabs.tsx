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

/** `org`: "Agency" on an agency's own profile, otherwise "Brand". */
export function ProfileTabs({ panels, org = "Brand" }: { panels: Record<string, ReactNode>; org?: "Agency" | "Brand" }) {
  const [active, setActive] = useState(TABS[0].key);
  const label = (t: (typeof TABS)[number]) => (t.key === "guidelines" ? `${org} Guidelines` : t.label);

  return (
    <div>
      <div className="profile-tab-bar">
        {TABS.map((t) => (
          <button type="button" key={t.key} className={active === t.key ? "active" : ""} onClick={() => setActive(t.key)}>
            <Icon name={t.icon} size={14} /> {label(t)}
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
