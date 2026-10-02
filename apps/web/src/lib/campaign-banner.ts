// The one campaign banner size. Uploads must match it exactly (checked in the
// form and again in createCampaign), and every place a banner is shown —
// brief cards, the campaign pages — uses the same 2:1 frame, so a banner is
// always seen whole instead of cropped.

export const CAMPAIGN_BANNER = { width: 1200, height: 600 } as const;

export const CAMPAIGN_BANNER_LABEL = `${CAMPAIGN_BANNER.width} × ${CAMPAIGN_BANNER.height} px`;

export function bannerSizeError(width: number, height: number): string | null {
  if (width === CAMPAIGN_BANNER.width && height === CAMPAIGN_BANNER.height) return null;
  return `The banner must be exactly ${CAMPAIGN_BANNER_LABEL}. This image is ${width} × ${height} px — resize it and upload again.`;
}
