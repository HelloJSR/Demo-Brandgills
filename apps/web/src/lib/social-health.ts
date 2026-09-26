// Which connected social accounts need attention: auto-synced platforms
// (YouTube, Instagram, Facebook) whose last sync is over two weeks old —
// usually an expired token — and manually entered ones not updated in a
// month. Stale numbers make a creator look worse (or better) than they are.

export const AUTO_SYNCED_PLATFORMS = new Set(["YouTube", "Instagram", "Facebook"]);
const AUTO_STALE_DAYS = 14;
const MANUAL_STALE_DAYS = 30;

export interface StaleAccount {
  platform: string;
  /** Days since the last sync/update, or null when it never synced. */
  days: number | null;
  auto: boolean;
}

export function findStaleAccounts(accounts: { platform: string; last_synced_at: string | null }[], now: number): StaleAccount[] {
  const out: StaleAccount[] = [];
  for (const a of accounts) {
    const auto = AUTO_SYNCED_PLATFORMS.has(a.platform);
    const days = a.last_synced_at ? Math.floor((now - new Date(a.last_synced_at).getTime()) / 86_400_000) : null;
    const limit = auto ? AUTO_STALE_DAYS : MANUAL_STALE_DAYS;
    if (days === null ? auto : days >= limit) out.push({ platform: a.platform, days, auto });
  }
  return out;
}
