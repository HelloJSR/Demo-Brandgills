import { NextResponse } from "next/server";

// Backs the Campaign Location autocomplete — proxied server-side (rather
// than called from the browser) so we can set the User-Agent Nominatim's
// usage policy requires, and so the upstream provider can be swapped later
// without touching the client component.
interface NominatimResult {
  place_id: number;
  display_name: string;
}

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams.get("q")?.trim() ?? "";
  if (q.length < 3) return NextResponse.json([]);

  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("q", q);
  url.searchParams.set("limit", "8");
  url.searchParams.set("addressdetails", "0");

  const res = await fetch(url, {
    headers: {
      "User-Agent": "BrandGills-CampaignLocation/1.0",
      "Accept-Language": "en",
    },
    next: { revalidate: 3600 },
  });
  if (!res.ok) return NextResponse.json([]);

  const results = (await res.json()) as NominatimResult[];
  return NextResponse.json(results.map((r) => ({ id: String(r.place_id), label: r.display_name })));
}
