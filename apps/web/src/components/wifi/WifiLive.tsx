"use client";

import { useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/icons/Icon";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { useWifiHref } from "@/components/wifi/useFlash";
import { WIFI_BASE, initials, maskMobile } from "@/lib/wifi/types";
import type { LiveVisit } from "@/lib/wifi/data";

/** Dashboard → Live on WiFi: guests who logged in during the WiFi session time, per store. */
export function WifiLive({ live, outlets, sessionHours, tz }: { live: LiveVisit[]; outlets: { id: string; name: string }[]; sessionHours: number; tz: string }) {
  const href = useWifiHref();
  const [store, setStore] = useState("all");
  const outletName = new Map(outlets.map((o) => [o.id, o.name]));
  const list = live.filter((v) => store === "all" || v.outlet_id === store);
  const timeOf = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: tz });

  return (
    <div className="card wf-card">
      <div className="wf-card-h">
        <div>
          <h3>Live on WiFi</h3>
          <p>
            Logged in during the last {sessionHours} hour{sessionHours === 1 ? "" : "s"}
          </p>
        </div>
        {outlets.length > 1 ? (
          <div className="wf-sel wf-live-sel">
            <CustomSelect value={store} onChange={setStore} options={[{ value: "all", label: "All stores" }, ...outlets.map((o) => ({ value: o.id, label: o.name }))]} ariaLabel="Store" icon="building" />
          </div>
        ) : (
          <span className="badge badge-gold">{list.length}</span>
        )}
      </div>
      <div className="wf-list">
        {list.length === 0 && <div className="wf-empty">Nobody has logged in to the WiFi{store !== "all" ? ` at ${outletName.get(store) ?? "this store"}` : ""} in this time.</div>}
        {list.slice(0, 6).map((v) => (
          <div className="wf-row" key={v.id}>
            <span className="wf-av">{initials(v.guest?.name ?? null)}</span>
            <span className="wf-row-main">
              <b>{v.guest?.name || (v.guest ? maskMobile(v.guest.mobile) : "Deleted guest")}</b>
              <small>
                {timeOf(v.created_at)} · {outletName.get(v.outlet_id ?? "") ?? "Store removed"} · {v.is_returning ? `visit ${v.guest?.visits ?? ""}`.trim() : "first visit"}
                {v.form_skipped ? " · form skipped" : ""}
              </small>
            </span>
          </div>
        ))}
        {list.length > 6 && <div className="wf-note">+ {list.length - 6} more on the WiFi</div>}
      </div>
      <Link href={href(`${WIFI_BASE}/customers`)} className="btn btn-secondary btn-block">
        <Icon name="users" size={14} /> Open customer list
      </Link>
    </div>
  );
}
