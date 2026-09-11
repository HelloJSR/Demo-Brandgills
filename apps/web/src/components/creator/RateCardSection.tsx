"use client";

import { useMemo, useState } from "react";
import { EmptyState } from "@/components/ui/EmptyState";
import { ServicePackageCard } from "./ServicePackageCard";
import type { CreatorService } from "@brandgills/shared";

export function RateCardSection({ services }: { services: CreatorService[] }) {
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
      <div className="grid grid-2 gap-16">
        {filtered.map((s) => (
          <ServicePackageCard service={s} key={s.id} />
        ))}
      </div>
    </div>
  );
}
