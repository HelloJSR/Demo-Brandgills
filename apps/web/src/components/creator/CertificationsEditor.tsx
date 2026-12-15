"use client";

import { useActionState, useState } from "react";
import { Icon } from "@/components/icons/Icon";
import { saveCertifications, type CertState } from "@/lib/actions/certifications";
import type { CreatorCertification } from "@brandgills/shared";
import { FieldSuggest } from "@/components/ui/FieldSuggest";

type Row = CreatorCertification & { key: number };
let nextKey = 1000;
const blank = (): Row => ({ key: nextKey++, title: "", issuer: "", year: null, url: null });

/** Profile edit → certifications (courses, platform badges, industry certificates). */
export function CertificationsEditor({ initial }: { initial: CreatorCertification[] }) {
  const [state, action, pending] = useActionState<CertState, FormData>(saveCertifications, undefined);
  const [rows, setRows] = useState<Row[]>(() => (initial.length ? initial.map((c, i) => ({ ...c, key: i })) : [blank()]));

  return (
    <div className="card mt-16">
      <div className="card-header">
        <h3>
          <Icon name="checkCircle" size={15} /> Certifications
        </h3>
      </div>
      <p className="text-sm text-muted mb-16">Courses, platform badges or industry certificates — shown on your media kit next to your awards.</p>
      <form action={action}>
        {state?.error && <div className="auth-error mb-8">{state.error}</div>}
        {state?.success && <div className="dl-success">{state.success}</div>}
        <div className="cert-rows">
          {rows.map((r) => (
            <div className="cert-row" key={r.key}>
              <input name="title" placeholder="e.g. Meta Certified Creator" defaultValue={r.title} aria-label="Certification title" />
              <FieldSuggest kind="certificate_title" starters />
              <input name="issuer" placeholder="Issued by" defaultValue={r.issuer} aria-label="Issuer" />
              <input name="year" type="number" placeholder="Year" defaultValue={r.year ?? ""} aria-label="Year" />
              <input name="url" type="url" placeholder="https:// (optional)" defaultValue={r.url ?? ""} aria-label="Link" />
              <button type="button" className="cert-remove" onClick={() => setRows((all) => all.filter((x) => x.key !== r.key))} aria-label="Remove">
                <Icon name="close" size={13} />
              </button>
            </div>
          ))}
        </div>
        <div className="flex gap-8 mt-12">
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setRows((all) => [...all, blank()])} disabled={rows.length >= 12}>
            <Icon name="plus" size={13} /> Add another
          </button>
          <button type="submit" className="btn btn-gold btn-sm" disabled={pending}>
            {pending ? "Saving…" : "Save certifications"}
          </button>
        </div>
      </form>
    </div>
  );
}
