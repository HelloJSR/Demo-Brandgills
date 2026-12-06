import Link from "next/link";
import type { ReactNode } from "react";

// Rich table-cell building blocks shared by the admin tables: a person with an
// avatar, a two-line text cell, a date with its time, a money amount.

const TONES = ["gold", "creator", "sales", "info", "rose"] as const;

function toneFor(seed: string): (typeof TONES)[number] {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return TONES[h % TONES.length];
}

function initials(name: string): string {
  const parts = name.replace(/[^\p{L}\p{N} ]/gu, " ").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  return (parts.length === 1 ? parts[0].slice(0, 2) : parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/** Avatar + name + a muted second line (e-mail, role, id…). Links when `href` is given. */
export function PersonCell({ name, sub, href, avatarUrl, badge }: { name: string; sub?: ReactNode; href?: string; avatarUrl?: string | null; badge?: ReactNode }) {
  const body = (
    <>
      <span className={`cell-avatar tone-${toneFor(name)}`} aria-hidden>
        {avatarUrl ? <span className="cell-avatar-img" style={{ backgroundImage: `url('${avatarUrl}')` }} /> : initials(name)}
      </span>
      <span className="cell-stack">
        <span className="cell-primary">
          {name}
          {badge}
        </span>
        {sub != null && sub !== "" && <span className="cell-sub">{sub}</span>}
      </span>
    </>
  );
  return href ? (
    <Link href={href} className="cell-person">
      {body}
    </Link>
  ) : (
    <span className="cell-person">{body}</span>
  );
}

/** Bold first line + muted second line, no avatar. */
export function StackCell({ title, sub, href }: { title: ReactNode; sub?: ReactNode; href?: string }) {
  const body = (
    <>
      <span className="cell-primary">{title}</span>
      {sub != null && sub !== "" && <span className="cell-sub">{sub}</span>}
    </>
  );
  return href ? (
    <Link href={href} className="cell-stack cell-link">
      {body}
    </Link>
  ) : (
    <span className="cell-stack">{body}</span>
  );
}

/** "12 Mar 2026" over "04:15 pm". */
export function DateCell({ value, empty = "—" }: { value: string | Date | null | undefined; empty?: string }) {
  if (!value) return <span className="text-muted">{empty}</span>;
  const d = typeof value === "string" ? new Date(value) : value;
  if (isNaN(d.getTime())) return <span className="text-muted">{empty}</span>;
  return (
    <span className="cell-stack">
      <span className="cell-primary cell-plain">{d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}</span>
      <span className="cell-sub">{d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}</span>
    </span>
  );
}

/** Amount, strong and right-aligned by the column's `align: "right"`. */
export function MoneyCell({ children, sub }: { children: ReactNode; sub?: ReactNode }) {
  return (
    <span className="cell-stack cell-money">
      <span className="cell-primary">{children}</span>
      {sub != null && sub !== "" && <span className="cell-sub">{sub}</span>}
    </span>
  );
}

/** A count with a proportional bar behind it (for "usage by tool" style tables). */
export function BarCell({ value, max, label }: { value: number; max: number; label?: ReactNode }) {
  const pct = max > 0 ? Math.max(3, Math.round((value / max) * 100)) : 0;
  return (
    <span className="cell-bar">
      <b>{label ?? value.toLocaleString("en-IN")}</b>
      <i style={{ width: `${pct}%` }} />
    </span>
  );
}
