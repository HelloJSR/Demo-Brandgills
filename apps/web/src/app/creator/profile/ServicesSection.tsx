"use client";

import { useActionState } from "react";
import { addService, deleteService, type ActionState } from "./actions";
import { EmptyState } from "@/components/ui/EmptyState";
import { Icon } from "@/components/icons/Icon";
import { fmtCurrency } from "@/lib/format";

interface ServiceItem {
  id: string;
  name: string;
  price: number;
  deliverables: string | null;
  turnaround_days: number | null;
}

export function ServicesSection({ items }: { items: ServiceItem[] }) {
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
                <div className="pr-name">{item.name}</div>
                <div className="text-xs text-muted mt-8">
                  {item.deliverables || "—"}
                  {item.turnaround_days ? ` · ${item.turnaround_days} day turnaround` : ""}
                </div>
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
        <button className="btn btn-secondary btn-sm" type="submit" disabled={pending}>
          {pending ? "Adding…" : "Add Package"}
        </button>
      </form>
    </div>
  );
}
