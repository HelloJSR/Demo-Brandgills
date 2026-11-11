// The campaign banner frame. Brands upload any photo and crop it in the form
// (BannerCropField), which saves exactly this size; every place a banner is
// shown (brief cards, the campaign pages) uses the same 2:1 frame, so a
// banner is always seen whole on desktop, tablet and phone.

export const CAMPAIGN_BANNER = { width: 1200, height: 600 } as const;

export const CAMPAIGN_BANNER_LABEL = `${CAMPAIGN_BANNER.width} × ${CAMPAIGN_BANNER.height} px`;

/** Largest photo a brand can pick before cropping. */
export const BANNER_MAX_UPLOAD_MB = 10;

/** Server check on the saved banner: the 2:1 frame (a little rounding allowed) and big enough to stay sharp. */
export function bannerSizeError(width: number, height: number): string | null {
  const ratio = width / Math.max(1, height);
  if (Math.abs(ratio - 2) <= 0.06 && width >= CAMPAIGN_BANNER.width / 2) return null;
  return "The banner didn't come through cropped. Upload the photo again and press “Use this banner” in the crop window.";
}
