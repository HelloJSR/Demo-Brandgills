"use client";

import { useState, type ReactNode } from "react";
import { Icon, type IconName } from "@/components/icons/Icon";

export interface WalletTab {
  key: string;
  label: string;
  icon: IconName;
  count?: number;
  content: ReactNode;
}

/** Wallet sections behind tabs. Every panel stays mounted (just hidden), so a
 *  half-filled form keeps its values when you switch tabs and back. */
export function WalletTabs({ tabs, initial }: { tabs: WalletTab[]; initial?: string }) {
  const [active, setActive] = useState(initial ?? tabs[0]?.key);
  return (
    <div className="wl-tabs">
      <div className="fx-bar wl-tabbar">
        <div className="fx-tabs" role="tablist">
          {tabs.map((t) => (
            <button type="button" role="tab" key={t.key} aria-selected={active === t.key} className={active === t.key ? "active" : ""} onClick={() => setActive(t.key)}>
              <Icon name={t.icon} size={13} /> {t.label}
              {t.count ? <span>{t.count}</span> : null}
            </button>
          ))}
        </div>
      </div>
      {tabs.map((t) => (
        <div key={t.key} role="tabpanel" hidden={active !== t.key} className="wl-panel">
          {t.content}
        </div>
      ))}
    </div>
  );
}
