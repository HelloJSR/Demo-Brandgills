"use client";

import { useActionState, useState } from "react";
import { addService, updateService, type ActionState } from "./actions";
import { CAMPAIGN_PLATFORMS, SERVICE_CATEGORIES, SERVICE_EQUIPMENT_OPTIONS, type CreatorService } from "@brandgills/shared";
import { currencyForCountry, inrToLocal } from "@/lib/currency";
import { RichTextEditor } from "@/components/ui/RichTextEditor";
import { PACKAGE_TEMPLATES } from "@/lib/editor-templates";
import { OtherDetailField } from "@/components/ui/OtherDetailField";

export function PackageForm({
  action,
  pending,
  error,
  defaults,
  onCancel,
  submitLabel,
  country,
}: {
  action: (formData: FormData) => void;
  pending: boolean;
  error?: string;
  defaults?: CreatorService;
  onCancel?: () => void;
  submitLabel: string;
  /** Prices are typed in the creator's own currency (stored in INR). */
  country: string | null;
}) {
  // A package type that isn't in the list reopens as Custom + its own name.
  const listed = !defaults?.category || (SERVICE_CATEGORIES as readonly string[]).includes(defaults.category);
  const [categoryChoice, setCategoryChoice] = useState(defaults?.category ? (listed ? defaults.category : "Custom") : "");
  return (
    <form action={action}>
      {error && <div className="auth-error">{error}</div>}
      {defaults && <input type="hidden" name="id" value={defaults.id} />}
      <div className="input-row">
        <div className="field">
          <label htmlFor="name">
            Package Name <span className="req">*</span>
          </label>
          <input id="name" name="name" type="text" placeholder="Instagram Reel" defaultValue={defaults?.name} required />
        </div>
        <div className="field">
          <label htmlFor="price">
            Price ({currencyForCountry(country).code}) <span className="req">*</span>
          </label>
          <input id="price" name="price" type="number" min="0" step="0.01" placeholder="8000" defaultValue={defaults?.price ? inrToLocal(defaults.price, country) : undefined} required />
        </div>
      </div>
      <div className="input-row">
        <div className="field">
          <label htmlFor="deliverables">Deliverables</label>
          <input
            id="deliverables"
            name="deliverables"
            type="text"
            placeholder="1 Reel + 2 Story frames"
            defaultValue={defaults?.deliverables ?? ""}
          />
        </div>
        <div className="field">
          <label htmlFor="turnaround_days">Turnaround (days)</label>
          <input id="turnaround_days" name="turnaround_days" type="number" min="0" placeholder="5" defaultValue={defaults?.turnaround_days ?? ""} />
        </div>
      </div>
      <div className="field">
        <label htmlFor="category">Category</label>
        <select id="category" name="category" value={categoryChoice} onChange={(e) => setCategoryChoice(e.target.value)}>
          <option value="">No category</option>
          {SERVICE_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>
      <OtherDetailField
        show={categoryChoice === "Custom"}
        name="category_other"
        label="Name your package type"
        placeholder="e.g. Podcast mention, Event appearance"
        defaultValue={listed || defaults?.category === "Custom" ? "" : (defaults?.category ?? "")}
        maxLength={60}
      />
      <div className="field">
        <label>Platforms</label>
        <div className="chip-select">
          {CAMPAIGN_PLATFORMS.map((p) => (
            <label className="chip-opt" key={p}>
              <input type="checkbox" name="platforms" value={p} defaultChecked={defaults?.platforms.includes(p)} />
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
              <input type="checkbox" name="equipment" value={e} defaultChecked={defaults?.equipment.includes(e)} />
              {e}
            </label>
          ))}
        </div>
      </div>
      <div className="field">
        <label htmlFor="gear_specs">Gear / Model Specs</label>
        <input
          id="gear_specs"
          name="gear_specs"
          type="text"
          placeholder="Sony FX3 Cinema Camera + 24-70mm lens"
          defaultValue={defaults?.gear_specs ?? ""}
        />
      </div>
      <div className="field">
        <label htmlFor="description">Package Description &amp; Terms</label>
        <RichTextEditor
          id="description" suggest="package_description"
          name="description"
          rows={4}
          maxLength={1200}
          templates={PACKAGE_TEMPLATES}
          placeholder="Ideal for premium tech & luxury lifestyle launches requiring cinematic 4K aesthetic and maximum engagement."
          defaultValue={defaults?.description ?? ""}
        />
      </div>
      <div className="input-row">
        <div className="field">
          <label htmlFor="addon_label">Optional Addon</label>
          <input id="addon_label" name="addon_label" type="text" placeholder="RAW Clips" defaultValue={defaults?.addon_label ?? ""} />
        </div>
        <div className="field">
          <label htmlFor="addon_price">Addon Price ({currencyForCountry(country).code})</label>
          <input id="addon_price" name="addon_price" type="number" min="0" step="0.01" placeholder="450" defaultValue={defaults?.addon_price ? inrToLocal(defaults.addon_price, country) : ""} />
        </div>
      </div>
      <div style={{ display: "flex", gap: 8 }}>
        <button className="btn btn-gold btn-sm" type="submit" disabled={pending}>
          {pending ? "Saving…" : submitLabel}
        </button>
        {onCancel && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}

export function ServicesSection({ items, initialEditId, country }: { items: CreatorService[]; initialEditId?: string; country: string | null }) {
  const [addState, addAction, addPending] = useActionState<ActionState, FormData>(addService, undefined);
  const [updateState, updateAction, updatePending] = useActionState<ActionState, FormData>(updateService, undefined);
  const [editingId, setEditingId] = useState<string | null>(initialEditId ?? null);

  // Close the edit form once a save succeeds — compared during render (not
  // an effect) so it lands in the same commit as the action's result.
  const [lastUpdateState, setLastUpdateState] = useState(updateState);
  if (updateState !== lastUpdateState) {
    setLastUpdateState(updateState);
    if (updateState?.success) setEditingId(null);
  }

  const editingItem = items.find((i) => i.id === editingId);

  return (
    <div className="mt-16">
      <div className="card">
        <div className="card-header">
          <h3>{editingItem ? `Edit "${editingItem.name}"` : "Add Package"}</h3>
        </div>
        {editingItem ? (
          <PackageForm
            key={editingItem.id}
            action={updateAction}
            pending={updatePending}
            error={updateState?.error}
            defaults={editingItem}
            onCancel={() => setEditingId(null)}
            submitLabel="Save Changes"
            country={country}
          />
        ) : (
          <PackageForm action={addAction} pending={addPending} error={addState?.error} submitLabel="Add Package" country={country} />
        )}
      </div>
    </div>
  );
}
