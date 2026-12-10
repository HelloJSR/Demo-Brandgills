import "server-only";
import type { GrConnection, GrFeedback, GrLocation, GrRequest, GrReview, GrSettings } from "@/lib/google-reviews/types";
import { demoStore } from "@/lib/demo/store";

const demoGr = () => demoStore().gr;

// The Google Reviews data loaders, answered from the demo data (same names and shapes as
// lib/google-reviews/data.ts). Used only by the /zz-captive demo pages.

export { nowMs } from "@/lib/google-reviews/data";

export async function grMissingMigration(): Promise<boolean> {
  return false;
}
export async function getGrSettings(_brandId: string): Promise<GrSettings> {
  return demoGr().settings;
}
export async function getGrConnection(_brandId: string): Promise<GrConnection | null> {
  return demoGr().connection;
}
export async function getGrLocations(_brandId: string): Promise<GrLocation[]> {
  return demoGr().locations;
}
export async function getGrReviews(_brandId: string, max = 3000): Promise<GrReview[]> {
  return demoGr().reviews.slice(0, max);
}
export async function getGrRequests(_brandId: string): Promise<GrRequest[]> {
  return demoGr().requests;
}
export async function getGrFeedback(_brandId: string): Promise<GrFeedback[]> {
  return demoGr().feedback;
}
export async function getAudienceSizes(_brandId: string, now: number): Promise<Record<"wifi" | "loyalty" | "recent", number>> {
  const guests = demoStore().wifi.guests.filter((g) => g.consent_offers);
  const since = (days: number) => guests.filter((g) => Date.parse(g.last_seen) >= now - days * 86400000).length;
  return { wifi: since(2), loyalty: 124, recent: since(30) };
}
