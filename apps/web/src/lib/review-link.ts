// Google review links. A Place ID (e.g. "ChIJN1t_tDeuEmsRUsoyG83frY4")
// becomes the official "write a review" URL; a pasted Google link
// (g.page/r/…/review, search.google.com/local/writereview?…, maps.app.goo.gl/…)
// is kept as-is.

const GOOGLE_HOSTS = /(^|\.)(google\.[a-z.]+|g\.page|goo\.gl|maps\.app\.goo\.gl)$/i;

export function reviewUrlFrom(input: string): string | null {
  const v = input.trim();
  if (!v) return null;
  if (/^https?:\/\//i.test(v)) {
    try {
      const u = new URL(v);
      return GOOGLE_HOSTS.test(u.hostname) ? u.toString() : null;
    } catch {
      return null;
    }
  }
  // Bare Place ID.
  if (/^[A-Za-z0-9_-]{16,}$/.test(v)) return `https://search.google.com/local/writereview?placeid=${v}`;
  return null;
}

/** The Place ID inside a writereview link, for showing back in the form. */
export function placeIdOf(url: string | null): string {
  if (!url) return "";
  try {
    return new URL(url).searchParams.get("placeid") ?? url;
  } catch {
    return url;
  }
}
