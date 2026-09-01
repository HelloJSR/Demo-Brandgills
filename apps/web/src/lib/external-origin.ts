// Route Handlers behind a reverse proxy (Cloudflare tunnel in local dev, any
// real load balancer in production) see `request.url` as the LOCAL
// connection (e.g. http://localhost:3000), not the public HTTPS address the
// browser actually used — Next.js doesn't rewrite it from forwarded headers.
// Redirecting with that local origin sends the browser to a plain-HTTP
// localhost URL that browsers with "always use HTTPS" then fail to load.
export function getExternalOrigin(request: Request): string {
  const proto = request.headers.get("x-forwarded-proto");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (proto && host) return `${proto}://${host}`;

  return process.env.META_TUNNEL_BASE_URL ?? process.env.NEXT_PUBLIC_APP_URL ?? new URL(request.url).origin;
}
