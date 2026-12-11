"use client";

import { fillEmail } from "@/lib/email-suite/types";
import type { StudioTemplate } from "@/lib/content-studio/email-types";

// Small pictures of an email template, for the template grids (Emails, and New campaign).

/** A builder-made email, drawn small: its real HTML in a locked-down frame. */
export function HtmlThumb({ html }: { html: string }) {
  return (
    <span className="cem-mail cem-mail-html" aria-hidden>
      <iframe title="" tabIndex={-1} sandbox="" loading="lazy" srcDoc={html} />
    </span>
  );
}

/** A small, always-light picture of the email, the way an inbox would show it. */
export function MiniEmail({ t, brandName }: { t: StudioTemplate; brandName: string }) {
  const vars = { name: "Aditi Sharma", brandName };
  const body = fillEmail(t.body, vars).trim();
  return (
    <span className="cem-mail" aria-hidden>
      <span className="cem-mail-paper">
        <span className="cem-mail-brand">{brandName}</span>
        <span className="cem-mail-subj">{fillEmail(t.subject, vars)}</span>
        {body
          .split(/\n{2,}/)
          .slice(0, 4)
          .map((p, i) => (
            <span key={i} className="cem-mail-p">
              {p}
            </span>
          ))}
        <span className="cem-mail-foot">
          {brandName} © {new Date(t.updated_at).getFullYear()} All rights reserved.
          <br />
          Click here to <u>unsubscribe</u>
        </span>
      </span>
      <span className="cem-mail-by">Sent through BrandGills</span>
    </span>
  );
}
