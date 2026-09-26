import Link from "next/link";
import { Icon } from "@/components/icons/Icon";
import type { StaleAccount } from "@/lib/social-health";

/** Warns about social accounts whose stats are out of date. */
export function ReconnectBanner({ accounts, showLink = true }: { accounts: StaleAccount[]; showLink?: boolean }) {
  if (accounts.length === 0) return null;
  const auto = accounts.filter((a) => a.auto);
  const manual = accounts.filter((a) => !a.auto);
  return (
    <div className="reconnect-banner" role="status">
      <span className="reconnect-ic">
        <Icon name="refresh" size={16} />
      </span>
      <div className="reconnect-text">
        <b>{auto.length > 0 ? "Reconnect to keep your stats live" : "Your stats may be out of date"}</b>
        <span>
          {auto.length > 0 &&
            `${auto.map((a) => a.platform).join(", ")} ${auto.length === 1 ? "hasn't" : "haven't"} synced ${
              auto.every((a) => a.days === null) ? "yet" : `in ${Math.max(...auto.map((a) => a.days ?? 0))} days`
            } — the connection has probably expired.`}
          {auto.length > 0 && manual.length > 0 ? " " : ""}
          {manual.length > 0 && `${manual.map((a) => a.platform).join(", ")}: numbers not updated in over a month.`} Brands see these numbers.
        </span>
      </div>
      {showLink && (
        <Link href="/creator/social" className="btn btn-gold btn-sm">
          Update now
        </Link>
      )}
    </div>
  );
}
