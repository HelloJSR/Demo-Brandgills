"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { CountryStateFilter, type LocationValue } from "@/components/ui/CountryStateFilter";
import { ADMIN_LOCATION_COOKIE } from "@/lib/admin/location-cookie";

// The admin top-bar location picker: Country → State → City. Picking one
// stores it in a cookie and refreshes the page, so every admin page that
// supports it narrows its data to that place.
export function AdminLocationFilter({ initial }: { initial: LocationValue }) {
  const router = useRouter();
  const [value, setValue] = useState<LocationValue>(initial);

  function change(next: LocationValue) {
    setValue(next);
    const raw = next.country ? [next.country, next.state, next.city].join("|") : "";
    document.cookie = raw
      ? `${ADMIN_LOCATION_COOKIE}=${encodeURIComponent(raw)}; path=/; max-age=${60 * 60 * 24 * 90}; samesite=lax`
      : `${ADMIN_LOCATION_COOKIE}=; path=/; max-age=0; samesite=lax`;
    router.refresh();
  }

  return (
    <div className="admin-loc" title="Show the whole admin panel for one location">
      <CountryStateFilter regions={[]} value={value} onChange={change} hideCounts />
    </div>
  );
}
