"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { EmptyState } from "@/components/ui/EmptyState";
import { Icon } from "@/components/icons/Icon";
import { ServicePackageCard } from "./ServicePackageCard";
import { deleteService } from "@/app/creator/profile/actions";
import { PackageEditorModal } from "./PackageEditorModal";
import type { CreatorService } from "@brandgills/shared";

/** `country` is the VIEWER's country — prices are shown in their currency. */
export function RateCardSection({ services, editable, inline, country }: { services: CreatorService[]; editable?: boolean; /** Edit in a popup on this page instead of opening Packages & Pricing. */ inline?: boolean; country: string | null }) {
  const categories = useMemo(() => Array.from(new Set(services.map((s) => s.category).filter(Boolean))) as string[], [services]);
  const [active, setActive] = useState("all");
  // null = closed, "new" = adding, otherwise the package being edited.
  const [editing, setEditing] = useState<CreatorService | "new" | null>(null);
  const editor = editable && inline && (
    <PackageEditorModal open={editing !== null} service={editing === "new" ? null : editing} country={country} onClose={() => setEditing(null)} />
  );
  const addButton = editable && inline && (
    <div className="rate-card-add">
      <button type="button" className="btn btn-gold btn-sm" onClick={() => setEditing("new")}>
        <Icon name="plus" size={14} /> Add package
      </button>
    </div>
  );

  if (services.length === 0) {
    return (
      <div>
        <div className="card">
          <EmptyState icon="wallet" title="No packages listed" desc={editable && inline ? "Add your services and prices so brands know what to book." : undefined} compact />
        </div>
        {addButton}
        {editor}
      </div>
    );
  }

  const filtered = active === "all" ? services : services.filter((s) => s.category === active);

  return (
    <div>
      {addButton}
      {categories.length > 1 && (
        <div className="deliv-filter-tabs mb-16">
          <button type="button" className={active === "all" ? "active" : ""} onClick={() => setActive("all")}>
            All ({services.length})
          </button>
          {categories.map((c) => (
            <button type="button" key={c} className={active === c ? "active" : ""} onClick={() => setActive(c)}>
              {c} ({services.filter((s) => s.category === c).length})
            </button>
          ))}
        </div>
      )}
      <div className="card-grid-auto">
        {filtered.map((s) => (
          <ServicePackageCard
            service={s}
            country={country}
            key={s.id}
            footer={
              editable ? (
                <>
                  {inline ? (
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditing(s)}>
                      <Icon name="edit" size={13} /> Edit Package
                    </button>
                  ) : (
                    <Link href={`/creator/profile/packages?edit=${s.id}`} className="btn btn-secondary btn-sm">
                      <Icon name="edit" size={13} /> Edit Package
                    </Link>
                  )}
                  <form action={deleteService.bind(null, s.id)}>
                    <button type="submit" className="icon-btn" title="Remove" style={{ width: 34, height: 34 }}>
                      <Icon name="trash" size={14} />
                    </button>
                  </form>
                </>
              ) : undefined
            }
          />
        ))}
      </div>
      {editor}
    </div>
  );
}
