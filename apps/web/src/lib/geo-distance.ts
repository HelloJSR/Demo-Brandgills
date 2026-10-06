// Distance helpers for "campaigns near me". Pure functions only — safe to use
// from client components. The geocoding (place name → coordinates) lives in
// lib/geo-resolve.ts, which is server-only.

export interface LatLng {
  lat: number;
  lng: number;
}

/** Great-circle distance in kilometres. */
export function haversineKm(a: LatLng, b: LatLng): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** The circles around the creator, in km. 0 = no limit. */
export const RADIUS_STEPS = [25, 100, 250, 500, 1000] as const;

export function distanceLabel(km: number): string {
  if (km < 15) return "In your city";
  return `${km.toLocaleString("en-IN")} km away`;
}

/** Empty or "Remote" campaign location = open to creators anywhere. */
export const ANYWHERE_LOCATION = /^(remote|online|anywhere|worldwide|global|remote \/ any|pan india)$/i;
export const isAnywhere = (location: string | null | undefined) => {
  const t = (location ?? "").trim();
  return !t || ANYWHERE_LOCATION.test(t);
};
