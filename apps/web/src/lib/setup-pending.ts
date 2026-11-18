// A feature whose database update (a Supabase migration) hasn't been run yet.
// Users on the live site only ever see a plain message; the technical note
// (which migration to run) is logged for the admin and shown on localhost.

export const SETUP_PENDING_MESSAGE = "This feature is being set up. Please try again in a little while, or contact support if it keeps happening.";

export function setupPending(devNote: string): string {
  if (typeof window === "undefined") console.error(`[setup pending] ${devNote}`);
  return process.env.NODE_ENV === "production" ? SETUP_PENDING_MESSAGE : devNote;
}
