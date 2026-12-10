import "server-only";
import type { Profile } from "@brandgills/shared";
import { DEMO_BRAND_ID } from "@/lib/demo/captive-data";

// Stand-ins for the signed-in brand, its workspace role, the portal and the database,
// used only by the /zz-captive demo pages (copies of the real Captive Portal pages).

const DEMO_PROFILE = {
  id: DEMO_BRAND_ID,
  account_type: "brand",
  role: "brand",
  email: "owner@brewandco.in",
  full_name: "Riya Kapoor",
  business_name: "Brew & Co",
  country: "IN",
  avatar_url: null,
  metadata: { city: "Mumbai", state: "Maharashtra", business_type: "cafe" },
  credits: 1994,
  membership_plan: "Pro",
  membership_expires_at: new Date(Date.now() + 200 * 86400000).toISOString(),
  created_at: new Date(Date.now() - 300 * 86400000).toISOString(),
} as unknown as Profile;

export async function getCurrentProfile(): Promise<Profile> {
  return DEMO_PROFILE;
}
export async function currentWorkspaceRole(): ReturnType<typeof import("@/lib/workspace").currentWorkspaceRole> {
  return "owner";
}
export async function isAgencyPortal(): Promise<boolean> {
  return false;
}

/** The pages only read the brand's logo / colours here; the demo has none. */
type Chain = { [k: string]: (...a: unknown[]) => Chain } & PromiseLike<{ data: null; error: null }>;
function chain(): Chain {
  const done = Promise.resolve({ data: null, error: null });
  return new Proxy({} as Chain, {
    get(_t, prop) {
      if (prop === "then") return done.then.bind(done);
      if (prop === "maybeSingle" || prop === "single") return () => done;
      return () => chain();
    },
  });
}
export async function createClient() {
  return { from: () => chain(), rpc: () => chain() } as unknown as Awaited<ReturnType<typeof import("@/lib/supabase/server").createClient>>;
}
