// The shape of a username, shared by the sign-up form (live typing) and the server checks.
export const USERNAME_MIN = 3;
export const USERNAME_MAX = 20;

/** Lowercase, no leading "@", and nothing but letters and numbers. */
export function cleanUsername(raw: string): string {
  return raw
    .trim()
    .replace(/^@+/, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .slice(0, 60);
}
