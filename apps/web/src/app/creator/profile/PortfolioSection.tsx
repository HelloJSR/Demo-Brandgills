"use client";

import { useActionState } from "react";
import { addPortfolioItem, deletePortfolioItem, type ActionState } from "./actions";
import { EmptyState } from "@/components/ui/EmptyState";
import { Icon } from "@/components/icons/Icon";

interface PortfolioItem {
  id: string;
  brand_name: string;
  campaign_name: string | null;
  platform: string | null;
  result_text: string | null;
  cover_url: string | null;
}

export function PortfolioSection({ items }: { items: PortfolioItem[] }) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(addPortfolioItem, undefined);

  return (
    <div className="card mt-16">
      <div className="card-header">
        <h3>Portfolio</h3>
      </div>

      {items.length === 0 ? (
        <EmptyState icon="mediakit" title="No portfolio items yet" desc="Add past collaborations to build credibility with brands." compact />
      ) : (
        <div className="mb-16">
          {items.map((item) => (
            <div className="partner-row" key={item.id}>
              <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
                {item.cover_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={item.cover_url}
                    alt=""
                    style={{ width: 44, height: 44, borderRadius: "var(--radius-sm)", objectFit: "cover", flexShrink: 0 }}
                  />
                ) : (
                  <div className="avatar sz-44" style={{ flexShrink: 0 }}>
                    {item.brand_name.charAt(0)}
                  </div>
                )}
                <div style={{ minWidth: 0 }}>
                  <div className="pr-id">{item.platform || "—"}</div>
                  <div className="pr-name">
                    {item.brand_name}
                    {item.campaign_name ? ` · ${item.campaign_name}` : ""}
                  </div>
                  {item.result_text && <div className="text-xs text-muted mt-8">{item.result_text}</div>}
                </div>
              </div>
              <form action={deletePortfolioItem.bind(null, item.id)}>
                <button type="submit" className="icon-btn" title="Remove" style={{ width: 30, height: 30 }}>
                  <Icon name="trash" size={14} />
                </button>
              </form>
            </div>
          ))}
        </div>
      )}

      <form action={formAction}>
        {state?.error && <div className="auth-error">{state.error}</div>}
        <div className="input-row">
          <div className="field">
            <label htmlFor="brand_name">
              Brand Name <span className="req">*</span>
            </label>
            <input id="brand_name" name="brand_name" type="text" placeholder="Luxeva Cosmetics" required />
          </div>
          <div className="field">
            <label htmlFor="campaign_name">Project / collaboration</label>
            <input id="campaign_name" name="campaign_name" type="text" placeholder="Vitamin C Glow Week" />
          </div>
        </div>
        <div className="input-row">
          <div className="field">
            <label htmlFor="platform">Platform</label>
            <input id="platform" name="platform" type="text" placeholder="Instagram" />
          </div>
          <div className="field">
            <label htmlFor="result_text">Result</label>
            <input id="result_text" name="result_text" type="text" placeholder="220K reach, 8.4% engagement" />
          </div>
        </div>
        <div className="field">
          <label htmlFor="cover_photo">Banner Photo</label>
          <input id="cover_photo" name="cover_photo" type="file" accept="image/*" />
        </div>
        <button className="btn btn-secondary" type="submit" disabled={pending}>
          <Icon name="plus" size={15} /> {pending ? "Adding…" : "Add Portfolio Item"}
        </button>
      </form>
    </div>
  );
}
