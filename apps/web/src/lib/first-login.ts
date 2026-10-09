// Accounts created with a one-time password (sales agents added by their
// sponsor) carry this flag in the auth user's app_metadata — only the
// service role can set it, so the user can't clear it themselves. Until
// they choose their own password, middleware sends every portal page to
// FIRST_LOGIN_PATH. Edge-safe (imported by middleware).

export const FIRST_LOGIN_PATH = "/first-login";
export const MUST_CHANGE_PASSWORD = "must_change_password";

export function mustChangePassword(appMetadata: unknown): boolean {
  return !!appMetadata && typeof appMetadata === "object" && (appMetadata as Record<string, unknown>)[MUST_CHANGE_PASSWORD] === true;
}

export interface PasswordCheck {
  label: string;
  ok: boolean;
}

/** The rules a new password must meet (shown live on the first-login page and re-checked on the server). */
export function passwordChecks(password: string): PasswordCheck[] {
  return [
    { label: "At least 8 characters", ok: password.length >= 8 },
    { label: "One capital letter", ok: /[A-Z]/.test(password) },
    { label: "One number", ok: /\d/.test(password) },
  ];
}
