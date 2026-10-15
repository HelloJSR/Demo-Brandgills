"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icons/Icon";
import { FilterBar } from "@/components/ui/FilterBar";
import { Modal } from "@/components/ui/Modal";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { deleteEmailTemplate, saveEmailTemplate } from "@/lib/actions/email-suite";
import type { EmailTemplate } from "@/lib/email-suite/types";
import { EmailMessageFields } from "@/components/email/EmailFields";
import { fmtWhen } from "@/components/whatsapp/status";

interface Draft {
  id?: string;
  name: string;
  subject: string;
  body: string;
}
const BLANK: Draft = { name: "", subject: "", body: "" };

export function EmailTemplates({ templates, base, brandName, sender }: { templates: EmailTemplate[]; base: string; brandName: string; sender: string }) {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, startBusy] = useTransition();
  const [confirm, confirmNode] = useConfirm();

  const needle = search.trim().toLowerCase();
  const shown = templates.filter((t) => !needle || t.name.toLowerCase().includes(needle) || t.subject.toLowerCase().includes(needle));

  function save() {
    if (!draft) return;
    setError("");
    startBusy(async () => {
      const res = await saveEmailTemplate(draft);
      if (res?.error) return setError(res.error);
      setDraft(null);
      setNotice({ ok: true, text: res?.success ?? "Saved." });
      router.refresh();
    });
  }

  async function remove(t: EmailTemplate) {
    if (!(await confirm({ title: "Delete template", message: `Delete “${t.name}”? Campaigns already created from it are not affected.`, confirmLabel: "Delete", tone: "danger" }))) return;
    startBusy(async () => {
      const res = await deleteEmailTemplate(t.id);
      setNotice(res?.error ? { ok: false, text: res.error } : { ok: true, text: res?.success ?? "Deleted." });
      router.refresh();
    });
  }

  return (
    <div className="wa-page">
      {confirmNode}
      <FilterBar
        search={search}
        onSearch={setSearch}
        placeholder="Search templates…"
        ariaLabel="Search templates"
        actions={
          <button
            type="button"
            className="btn btn-gold"
            onClick={() => {
              setError("");
              setDraft(BLANK);
            }}
          >
            <Icon name="plus" size={13} /> New Template
          </button>
        }
      />

      {notice && <div className={`wa-notice ${notice.ok ? "ok" : "err"}`}>{notice.text}</div>}

      {shown.length === 0 ? (
        <div className="wa-card wa-need">
          <Icon name="agreement" size={32} />
          <b>{templates.length === 0 ? "No templates yet" : "No templates match your search"}</b>
          {templates.length === 0 && <p className="wa-muted">Save an email you send often, then reuse it in campaigns with one click.</p>}
        </div>
      ) : (
        <div className="em-tpl-grid">
          {shown.map((t) => (
            <article className="wa-card em-tpl" key={t.id}>
              <header>
                <b>{t.name}</b>
                <small>Updated {fmtWhen(t.updated_at)}</small>
              </header>
              <p className="em-tpl-subject">{t.subject}</p>
              <p className="em-tpl-body">{t.body}</p>
              <footer>
                <Link href={`${base}/campaigns/new?template=${t.id}`} className="btn btn-secondary btn-sm">
                  <Icon name="send" size={12} /> Use in campaign
                </Link>
                <span className="em-tpl-tools">
                  <button type="button" className="icon-btn" aria-label={`Edit ${t.name}`} onClick={() => { setError(""); setDraft({ id: t.id, name: t.name, subject: t.subject, body: t.body }); }}>
                    <Icon name="edit" size={14} />
                  </button>
                  <button type="button" className="icon-btn" aria-label={`Delete ${t.name}`} disabled={busy} onClick={() => void remove(t)}>
                    <Icon name="trash" size={14} />
                  </button>
                </span>
              </footer>
            </article>
          ))}
        </div>
      )}

      <Modal open={!!draft} onClose={() => setDraft(null)} title={draft?.id ? "Edit Template" : "New Template"} wide>
        {draft && (
          <>
            <div className="field">
              <label htmlFor="et_name">
                Template name <span className="req">*</span>
              </label>
              <input id="et_name" value={draft.name} maxLength={80} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="e.g. Diwali offer" autoFocus />
            </div>
            <EmailMessageFields
              idPrefix="et"
              subject={draft.subject}
              body={draft.body}
              onSubject={(subject) => setDraft((d) => d && { ...d, subject })}
              onBody={(body) => setDraft((d) => d && { ...d, body })}
              brandName={brandName}
              sender={sender}
            />
            {error && <div className="wa-notice err">{error}</div>}
            <div className="wa-form-actions end">
              <button type="button" className="btn btn-secondary" onClick={() => setDraft(null)} disabled={busy}>
                Cancel
              </button>
              <button type="button" className="btn btn-gold" onClick={save} disabled={busy}>
                {busy ? "Saving…" : "Save Template"}
              </button>
            </div>
          </>
        )}
      </Modal>
    </div>
  );
}
