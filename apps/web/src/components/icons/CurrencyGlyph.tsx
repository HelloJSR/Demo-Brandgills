import { currencyForCountry } from "@/lib/currency";

// The viewer's real currency sign (₹ $ £ € …) instead of one hand-drawn icon
// for everybody. The UAE dirham has no reliable font glyph yet, so it is
// drawn as a filled mark; every other currency is plain text in the page font.
export function CurrencyGlyph({ country, size = 13 }: { country: string | null | undefined; size?: number }) {
  const { code, symbol } = currencyForCountry(country);

  if (code === "AED") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="butt" strokeLinejoin="round" aria-label="UAE Dirham" role="img">
        <path d="M7 3.5v17" />
        <path d="M7 3.5h4.6c4.2 0 7.4 3.4 7.4 8.5s-3.2 8.5-7.4 8.5H7" />
        <path d="M3 9.4h13.5" />
        <path d="M3 14.6h13.5" />
      </svg>
    );
  }

  const sign = symbol.trim();
  const scale = sign.length === 1 ? 1 : sign.length === 2 ? 0.78 : 0.6;
  return (
    <span aria-label={code} role="img" style={{ fontSize: size * scale, fontWeight: 700, lineHeight: 1, letterSpacing: sign.length > 1 ? "-0.02em" : undefined }}>
      {sign}
    </span>
  );
}
