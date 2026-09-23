"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { EmptyState } from "@/components/ui/EmptyState";
import { Icon } from "@/components/icons/Icon";
import { ServicePackageCard } from "./ServicePackageCard";
import { deleteService } from "@/app/creator/profile/actions";
import type { CreatorService } from "@brandgills/shared";

/** `country` is the VIEWER's country — prices are shown in their currency. */
export function RateCardSection({ services, editable, country }: { services: CreatorService[]; editable?: boolean; country: string | null }) {
  const categories = useMemo(() => Array.from(new Set(services.map((s) => s.category).filter(Boolean))) as string[], [services]);
  const [active, setActive] = useState("all");

  if (services.length === 0) {
    return (
      <div className="card">
        <EmptyState icon="wallet" title="No packages listed" compact />
      </div>
    );
  }

  const filtered = active === "all" ? services : services.filter((s) => s.category === active);

  return (
    <div>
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
                  <Link href={`/creator/profile/packages?edit=${s.id}`} className="btn btn-secondary btn-sm">
                    <Icon name="edit" size={13} /> Edit Package
                  </Link>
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
    </div>
  );
}
