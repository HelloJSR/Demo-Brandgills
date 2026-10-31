/** The note and offer banner an admin can add to a sales member's monthly target. The member sees both on their Targets page. */
export function SalesTargetFields({ note, bannerUrl }: { note?: string | null; bannerUrl?: string | null }) {
  return (
    <>
      <div className="field">
        <label htmlFor="target_note">Note for the member (optional)</label>
        <textarea id="target_note" name="target_note" rows={3} maxLength={600} defaultValue={note ?? ""} placeholder="e.g. Close 5 membership sales this month to unlock the bonus." />
        <div className="hint">The member sees this next to their target.</div>
      </div>
      <div className="field">
        <label htmlFor="target_banner">Offer banner (optional)</label>
        {bannerUrl && (
          <div className="st-banner-current">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={bannerUrl} alt="Current offer banner" />
            <label className="adm-toggle-row">
              <input type="checkbox" name="remove_banner" />
              <span>Remove this banner</span>
            </label>
          </div>
        )}
        <input id="target_banner" name="target_banner" type="file" accept="image/*" />
        <div className="hint">An image of the offer for completing the target (PNG or JPG, under 3 MB). It shows on the member&apos;s Targets page.</div>
      </div>
    </>
  );
}
