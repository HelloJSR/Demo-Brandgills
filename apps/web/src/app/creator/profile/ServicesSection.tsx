"use client";

import { useActionState } from "react";
import { addService, deleteService, type ActionState } from "./actions";
import { EmptyState } from "@/components/ui/EmptyState";
import { Icon } from "@/components/icons/Icon";
import { fmtCurrency } from "@/lib/format";
import { CAMPAIGN_PLATFORMS, SERVICE_CATEGORIES, SERVICE_EQUIPMENT_OPTIONS, type CreatorService } from "@brandgills/shared";

export function ServicesSection({ items }: { items: CreatorService[] }) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(addService, undefined);

  return (
    <div className="card mt-16">
      <div className="card-header">
        <h3>Service Packages</h3>
      </div>

      {items.length === 0 ? (
        <EmptyState icon="wallet" title="No service packages yet" desc="Define pricing for reels, posts, videos or custom collaborations." compact />
      ) : (
        <div className="mb-16">
          {items.map((item) => (
            <div className="partner-row" key={item.id}>
              <div style={{ minWidth: 0 }}>
                <div className="pr-name">
                  {item.name}
                  {item.category && (
                    <span className="badge badge-neutral" style={{ marginLeft: 8 }}>
                      {item.category}
                    </span>
                  )}
                </div>
                <div className="text-xs text-muted mt-8">
                  {item.deliverables || "—"}
                  {item.turnaround_days ? ` · ${item.turnaround_days} day turnaround` : ""}
                </div>
                {(item.platforms.length > 0 || item.equipment.length > 0) && (
                  <div className="flex gap-8 mt-8" style={{ flexWrap: "wrap" }}>
                    {item.platforms.map((p) => (
                      <span className="badge-platform" key={p}>
                        {p}
                      </span>
                    ))}
                    {item.equipment.map((e) => (
                      <span className="badge badge-neutral" key={e}>
                        {e}
                      </span>
                    ))}
                  </div>
                )}
                {item.gear_specs && <div className="text-xs text-muted mt-8">Gear: {item.gear_specs}</div>}
                {item.addon_label && (
                  <div className="text-xs mt-8" style={{ color: "var(--color-gold-light)", fontWeight: 600 }}>
                    +{item.addon_label} {item.addon_price ? `(${fmtCurrency(item.addon_price)})` : ""}
                  </div>
                )}
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span className="pr-value">{fmtCurrency(item.price)}</span>
                <form action={deleteService.bind(null, item.id)}>
                  <button type="submit" className="icon-btn" title="Remove" style={{ width: 30, height: 30 }}>
                    <Icon name="trash" size={14} />
                  </button>
                </form>
              </div>
            </div>
          ))}
        </div>
      )}

      <form action={formAction}>
        {state?.error && <div className="auth-error">{state.error}</div>}
        <div className="input-row">
          <div className="field">
            <label htmlFor="name">
              Package Name <span className="req">*</span>
            </label>
            <input id="name" name="name" type="text" placeholder="Instagram Reel" required />
          </div>
          <div className="field">
            <label htmlFor="price">
              Price (₹) <span className="req">*</span>
            </label>
            <input id="price" name="price" type="number" min="0" placeholder="8000" required />
          </div>
        </div>
        <div className="input-row">
          <div className="field">
            <label htmlFor="deliverables">Deliverables</label>
            <input id="deliverables" name="deliverables" type="text" placeholder="1 Reel + 2 Story frames" />
          </div>
          <div className="field">
            <label htmlFor="turnaround_days">Turnaround (days)</label>
            <input id="turnaround_days" name="turnaround_days" type="number" min="0" placeholder="5" />
          </div>
        </div>
        <div className="field">
          <label htmlFor="category">Category</label>
          <select id="category" name="category" defaultValue="">
            <option value="">No category</option>
            {SERVICE_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label>Platforms</label>
          <div className="chip-select">
            {CAMPAIGN_PLATFORMS.map((p) => (
              <label className="chip-opt" key={p}>
                <input type="checkbox" name="platforms" value={p} />
                {p}
              </label>
            ))}
          </div>
        </div>
        <div className="field">
          <label>Equipment</label>
          <div className="chip-select">
            {SERVICE_EQUIPMENT_OPTIONS.map((e) => (
              <label className="chip-opt" key={e}>
                <input type="checkbox" name="equipment" value={e} />
                {e}
              </label>
            ))}
          </div>
        </div>
        <div className="field">
          <label htmlFor="gear_specs">Gear / Model Specs</label>
          <input id="gear_specs" name="gear_specs" type="text" placeholder="Sony FX3 Cinema Camera + 24-70mm lens" />
        </div>
        <div className="input-row">
          <div className="field">
            <label htmlFor="addon_label">Optional Addon</label>
            <input id="addon_label" name="addon_label" type="text" placeholder="RAW Clips" />
          </div>
          <div className="field">
            <label htmlFor="addon_price">Addon Price (₹)</label>
            <input id="addon_price" name="addon_price" type="number" min="0" placeholder="450" />
          </div>
        </div>
        <button className="btn btn-secondary btn-sm" type="submit" disabled={pending}>
          {pending ? "Adding…" : "Add Package"}
        </button>
      </form>
    </div>
  );
}
