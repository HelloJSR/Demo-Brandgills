import Link from "next/link";
import type { ReactNode } from "react";
import { Icon, type IconName } from "@/components/icons/Icon";

// Every admin create/edit form lives on its own page, centred in a single
// column: back link → title block → one card of grouped sections → action
// bar. List pages only show data and link here.
export function AdminFormPage({
  backHref,
  backLabel,
  title,
  description,
  icon = "edit",
  meta,
  children,
}: {
  backHref: string;
  backLabel: string;
  title: string;
  description?: ReactNode;
  icon?: IconName;
  /** Small status line/badges under the title (e.g. "Active · 12 members"). */
  meta?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="adm-form-page">
      <Link href={backHref} className="adm-form-back">
        <Icon name="chevronLeft" size={14} /> {backLabel}
      </Link>
      <header className="adm-form-head">
        <span className="adm-form-icon">
          <Icon name={icon} size={20} />
        </span>
        <div>
          <h2>{title}</h2>
          {description && <p>{description}</p>}
          {meta && <div className="adm-form-meta">{meta}</div>}
        </div>
      </header>
      <div className="adm-form-card">{children}</div>
    </div>
  );
}

/** A titled group of fields inside an AdminFormPage card. */
export function FormSection({ title, hint, children }: { title: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <section className="adm-form-section">
      <div className="adm-form-section-head">
        <h4>{title}</h4>
        {hint && <p>{hint}</p>}
      </div>
      <div className="adm-form-section-body">{children}</div>
    </section>
  );
}
