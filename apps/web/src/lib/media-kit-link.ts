/** The /kit/<slug> part of a creator's public media-kit link, or null when
 *  their username can't be used publicly (empty, or an e-mail address —
 *  which would leak it). A leading "@" is dropped. */
export function kitSlug(username: string | null | undefined): string | null {
  const slug = (username ?? "").trim().replace(/^@/, "");
  return /^[\w.-]{2,40}$/.test(slug) ? slug : null;
}
