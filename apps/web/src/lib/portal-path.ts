// Agency Portal: agencies use the Brand Portal's pages, but at /agency/… URLs
// (lib/supabase/middleware.ts rewrites /agency/x → /brand/x). Client code that
// compares the current path with Brand Portal routes maps it back first.

/** "/agency/x" → "/brand/x" — the Brand Portal route an agency URL renders. */
export function toBrandPath(path: string): string {
  return path.replace(/^\/agency(?=[/?#]|$)/, "/brand");
}

/** "/brand/x" → "/agency/x" — the public URL an agency sees. */
export function toAgencyPath(path: string): string {
  return path.replace(/^\/brand(?=[/?#]|$)/, "/agency");
}

/** True for paths inside the agency URL space. */
export function isAgencyPath(path: string): boolean {
  return /^\/agency(?=[/?#]|$)/.test(path);
}
