"use client";

import { useEffect, useMemo, useState, useSyncExternalStore, useTransition } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Icon } from "@/components/icons/Icon";
import { Modal } from "@/components/ui/Modal";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { EmailMessageFields } from "@/components/email/EmailFields";
import { addEmailContact } from "@/lib/actions/email-suite";
import { createStudioTemplate, deleteStudioTemplate, duplicateStudioTemplate, renameTemplateTag, saveStudioTemplate } from "@/lib/actions/content-emails";
import { getTemplateAudience, sendTemplateTest, sendTemplateToCustomers, type TemplateAudience } from "@/lib/actions/studio-email-send";
import { cleanTag, tagsOf, type OkResult, type StudioEmailsMissing, type StudioTemplate } from "@/lib/content-studio/email-types";
import { fillEmail } from "@/lib/email-suite/types";
import { StatCard, useStudioCreate, weekly } from "@/components/content-studio/StudioBits";
import { isAgencyPath } from "@/lib/portal-path";

// AI Content Studio → Emails: the brand's email templates (shared with Email
// Marketing), with tags, search, grid / list, a two-step create (name, then the
// editor) and a reminder to add customers before anything can be sent.

type Layout = "grid" | "list";

// "Updated 5 minutes ago" needs the clock, which only the browser should read
// (and it ticks once a minute). The server snapshot is 0: no times on first paint.
const subscribeMinute = (cb: () => void) => {
  const t = setInterval(cb, 60_000);
  return () => clearInterval(t);
};
const minuteNow = () => Math.floor(Date.now() / 60_000) * 60_000;
export const useNow = () => useSyncExternalStore(subscribeMinute, minuteNow, () => 0);

export function ago(iso: string, now: number): string {
  if (!now) return "";
  const s = Math.max(0, (now - new Date(iso).getTime()) / 1000);
  const unit = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"} ago`;
  if (s < 60) return "just now";
  if (s < 3600) return unit(Math.floor(s / 60), "minute");
  if (s < 86400) return unit(Math.floor(s / 3600), "hour");
  if (s < 86400 * 30) return unit(Math.floor(s / 86400), "day");
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

export interface StudioEmailsProps {
  initialTemplates: StudioTemplate[];
  initialCustomers: number;
  missing: StudioEmailsMissing;
  canEdit: boolean;
  isDev: boolean;
  brandName: string;
  sender: string;
  /** Emails that went out in the last 30 days. */
  sent30: number;
}

/** The item asked for in ?open=<id> (from Ctrl+K), in the browser only. */
export function openParam<T extends { id: string }>(list: T[]): T | null {
  if (typeof window === "undefined") return null;
  const id = new URLSearchParams(window.location.search).get("open");
  return (id && list.find((x) => x.id === id)) || null;
}

/** Removes a one-time ?key= from the address without reloading. */
export function useDropParam(key: string) {
  useEffect(() => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has(key)) return;
    url.searchParams.delete(key);
    window.history.replaceState(window.history.state, "", url.toString());
  }, [key]);
}

export function StudioEmails({ initialTemplates, initialCustomers, missing, canEdit, isDev, brandName, sender, sent30 }: StudioEmailsProps) {
  const now = useNow();
  const [templates, setTemplates] = useState(initialTemplates);
  const [customers, setCustomers] = useState(initialCustomers);
  const [q, setQ] = useState("");
  const [tag, setTag] = useState("");
  const [layout, setLayout] = useState<Layout>("list");
  const [creating, setCreating] = useState(false);
  const router = useRouter();
  const agency = isAgencyPath(usePathname() ?? "");
  const studioBase = `/${agency ? "agency" : "brand"}/ai-studio`;
  const canWrite = canEdit && !missing;
  // Writers edit in the drag-and-drop builder (a page of its own); viewers get a read-only preview here.
  const builderHref = (id: string) => `/${agency ? "agency" : "brand"}/email-editor/${encodeURIComponent(id)}`;
  const [editing, setEditing] = useState<StudioTemplate | null>(() => (canWrite ? null : openParam(initialTemplates)));
  // "Name & tags" from the ⋮ menu: the small form, content left as it is.
  const [details, setDetails] = useState<StudioTemplate | null>(null);
  useEffect(() => {
    // ?open=<id> (from search) goes straight to the builder for writers.
    const t = canWrite ? openParam(initialTemplates) : null;
    if (t) router.replace(builderHref(t.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on arrival
  }, []);
  useDropParam("open");
  const open = (t: StudioTemplate) => (canWrite ? router.push(builderHref(t.id)) : setEditing(t));
  useStudioCreate("email", () => setCreating(true));
  const [managing, setManaging] = useState(false);
  const [addingCustomer, setAddingCustomer] = useState(false);
  // "Send" from the ⋮ menu: send to customers, or a test copy.
  const [sending, setSending] = useState<StudioTemplate | null>(null);
  const [menu, setMenu] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [confirm, confirmUi] = useConfirm();
  const [busy, startBusy] = useTransition();

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2800);
    return () => clearTimeout(t);
  }, [toast]);

  // The ⋮ menu closes on any click outside it, and on Escape.
  useEffect(() => {
    if (!menu) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !(e.target as Element | null)?.closest?.(".cem-menu-wrap")) setMenu(null);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [menu]);

  const allTags = useMemo(() => {
    const m = new Map<string, number>();
    for (const t of templates) for (const g of t.tags) m.set(g, (m.get(g) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [templates]);

  const visible = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return templates.filter((t) => (!tag || t.tags.includes(tag)) && (!needle || `${t.name} ${t.subject} ${t.body}`.toLowerCase().includes(needle)));
  }, [templates, q, tag]);

  const upsert = (t: StudioTemplate) => setTemplates((list) => [t, ...list.filter((x) => x.id !== t.id)]);

  const duplicate = (t: StudioTemplate) =>
    startBusy(async () => {
      setMenu(null);
      const res = await duplicateStudioTemplate(t.id);
      if ("error" in res) return setToast(res.error);
      upsert(res.template);
      setToast(`Made “${res.template.name}”`);
    });

  const remove = async (t: StudioTemplate) => {
    setMenu(null);
    const ok = await confirm({ title: "Delete this template?", message: `“${t.name}” will be deleted here and in Email Marketing. Campaigns already sent are not affected. This can't be undone.`, confirmLabel: "Delete", tone: "danger" });
    if (!ok) return;
    const res = await deleteStudioTemplate(t.id);
    if ("error" in res) return setToast(res.error);
    setTemplates((list) => list.filter((x) => x.id !== t.id));
    setToast("Template deleted");
  };

  return (
    <div className="cem">
      {missing === "0068" && (
        <div className="ccal-notice" role="status">
          <Icon name="info" size={16} />
          <span>
            {isDev ? (
              <>
                Email templates need the Email Marketing database update. Run <b>supabase/migrations/0068_email_suite.sql</b> (or <b>supabase/EMAIL_RUN_ONCE.sql</b>), then <b>0102</b>, in the Supabase SQL editor and reload.
              </>
            ) : (
              "We are finishing the setup of email templates. Please check back shortly."
            )}
          </span>
        </div>
      )}
      {missing === "0102" && (
        <div className="ccal-notice" role="status">
          <Icon name="info" size={16} />
          <span>
            {isDev ? (
              <>
                Template tags need one database update. Run <b>supabase/EMAIL_TEMPLATE_TAGS_RUN_ONCE.sql</b> (migration 0102) in the Supabase SQL editor, then reload. Until then templates can be viewed but not changed.
              </>
            ) : (
              "We are finishing an update to email templates. You can look around; editing opens shortly."
            )}
          </span>
        </div>
      )}
      {!missing && customers === 0 && (
        <div className="st-banner" role="status">
          <span className="st-banner-ic" aria-hidden>
            <Icon name="warning" size={18} />
          </span>
          <span className="st-banner-t">
            <b>You need to have customers to send emails.</b>
            <small>Add people who agreed to hear from you. Everyone can unsubscribe from any email.</small>
          </span>
          {canEdit && (
            <button type="button" className="btn btn-sm st-btn-ink" onClick={() => setAddingCustomer(true)}>
              <Icon name="plus" size={14} />
              Add Customer
            </button>
          )}
        </div>
      )}

      <section className="st-bento" aria-label="Overview">
        <StatCard label="Templates" icon="mail" value={templates.length} spark={now ? weekly(templates.map((t) => new Date(t.created_at)), 8, now) : undefined} color="#3b82f6" feature />
        <StatCard label="Tagged" icon="flag" value={templates.filter((t) => t.tags.length).length} delta={allTags.length ? `${allTags.length} tag${allTags.length === 1 ? "" : "s"}` : undefined} color="#8b5cf6" />
        <StatCard
          label="Customers"
          icon="users"
          value={
            <>
              <span className="st-stat-n">{customers.toLocaleString("en-IN")}</span>
              <span className="st-stat-acts">
                {canEdit && !missing && customers > 0 && (
                  <button type="button" className="st-chip" onClick={() => setAddingCustomer(true)}>
                    <Icon name="plus" size={12} />
                    Add
                  </button>
                )}
                <Link href={`${studioBase}/emails/customers`} className="st-chip" aria-label="View all customers">
                  View all
                  <Icon name="chevronRight" size={12} />
                </Link>
              </span>
            </>
          }
          color="#d97706"
        />
        <StatCard label="Sent · 30 days" icon="send" value={sent30.toLocaleString("en-IN")} color="#16a34a" />
      </section>

      {templates.length > 0 && (
      <div className="ccal-bar">
        <label className="ccal-search">
          <Icon name="search" size={16} />
          <input type="text" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search contents" aria-label="Search templates" />
        </label>
        <span className="ccal-sp" />
        {canWrite && (
          <button type="button" className="btn btn-secondary cem-tall" onClick={() => setManaging(true)}>
            <Icon name="flag" size={15} />
            Manage Tags
          </button>
        )}
        <div className="ccal-seg" role="group" aria-label="Layout">
          <button type="button" className={layout === "list" ? "on" : ""} onClick={() => setLayout("list")}>
            <Icon name="list" size={15} />
            List
          </button>
          <button type="button" className={layout === "grid" ? "on" : ""} onClick={() => setLayout("grid")}>
            <Icon name="grid" size={15} />
            Grid
          </button>
        </div>
      </div>
      )}

      {allTags.length > 0 && (
        <div className="st-tagrow" role="group" aria-label="Filter by tag">
          <button type="button" className={`st-chip${tag ? "" : " on"}`} onClick={() => setTag("")}>
            All
          </button>
          {allTags.map(([t, n]) => (
            <button key={t} type="button" className={`st-chip${tag === t ? " on" : ""}`} aria-pressed={tag === t} onClick={() => setTag(tag === t ? "" : t)}>
              {t} <span className="st-chip-n">{n}</span>
            </button>
          ))}
        </div>
      )}

      {!templates.length ? (
        <div className="ccal-card">
          <div className="ccal-empty">
            <b>No email templates yet</b>
            {canWrite ? "Use Create email above: give it a name, then design it in the builder." : "Email templates your team makes show up here."}
          </div>
        </div>
      ) : !visible.length ? (
        <div className="ccal-card">
          <div className="ccal-empty">
            <b>No templates match</b>
            Try another search or tag.
          </div>
        </div>
      ) : layout === "grid" ? (
        <div className="cem-grid">
          {visible.map((t) => (
            <article key={t.id} className="cem-card">
              <div className="st-thumb-wrap">
                <button type="button" className="cem-thumb" onClick={() => open(t)} aria-label={`${canWrite ? "Edit" : "Open"} ${t.name}`}>
                  {t.html ? <HtmlThumb html={t.html} /> : <MiniEmail t={t} brandName={brandName} />}
                </button>
                <div className="st-over">
                  <button type="button" className="btn" onClick={() => open(t)}>
                    <Icon name={canWrite ? "edit" : "eye"} size={13} />
                    {canWrite ? "Edit" : "Open"}
                  </button>
                  {canWrite && (
                    <button type="button" className="btn" onClick={() => duplicate(t)} disabled={busy}>
                      <Icon name="copy" size={13} />
                      Duplicate
                    </button>
                  )}
                </div>
              </div>
              <div className="cem-card-b">
                <div className="cem-card-top">
                  <span className="cem-type">
                    <Icon name="mail" size={14} />
                    Email
                  </span>
                  <RowMenu t={t} open={menu === t.id} canWrite={canWrite} busy={busy} onToggle={() => setMenu(menu === t.id ? null : t.id)} onEdit={() => {
                    setMenu(null);
                    open(t);
                  }} onDetails={() => {
                    setMenu(null);
                    setDetails(t);
                  }} onSend={() => {
                    setMenu(null);
                    setSending(t);
                  }} onDuplicate={() => duplicate(t)} onDelete={() => remove(t)} />
                </div>
                <h3 className="cem-name">{t.name}</h3>
                {t.tags.length > 0 && (
                  <div className="cem-tags">
                    {t.tags.map((g) => (
                      <span key={g} className="cem-tag">
                        {g}
                      </span>
                    ))}
                  </div>
                )}
                <p className="cem-upd">{now ? `Updated ${ago(t.updated_at, now)}` : " "}</p>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="ccal-card">
          <div className="ccal-tbl-wrap cem-tbl-wrap">
            <table className="ccal-tbl">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Subject</th>
                  <th>Tags</th>
                  <th>Updated</th>
                  <th>
                    <span className="visually-hidden">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {visible.map((t) => (
                  <tr key={t.id}>
                    <td>
                      <button type="button" className="cem-rowname" onClick={() => open(t)}>
                        <span className="cem-type-ic">
                          <Icon name="mail" size={14} />
                        </span>
                        {t.name}
                      </button>
                    </td>
                    <td className="cem-subj">{fillEmail(t.subject, { name: "Aditi Sharma", brandName })}</td>
                    <td>
                      <div className="cem-tags">
                        {t.tags.length ? (
                          t.tags.map((g) => (
                            <span key={g} className="cem-tag">
                              {g}
                            </span>
                          ))
                        ) : (
                          <span className="ccal-muted">—</span>
                        )}
                      </div>
                    </td>
                    <td className="ccal-nowrap">{ago(t.updated_at, now)}</td>
                    <td>
                      <div className="ccal-acts">
                        <RowMenu t={t} open={menu === t.id} canWrite={canWrite} busy={busy} onToggle={() => setMenu(menu === t.id ? null : t.id)} onEdit={() => {
                    setMenu(null);
                    open(t);
                  }} onDetails={() => {
                    setMenu(null);
                    setDetails(t);
                  }} onSend={() => {
                    setMenu(null);
                    setSending(t);
                  }} onDuplicate={() => duplicate(t)} onDelete={() => remove(t)} />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="cem-mlist">
            {visible.map((t) => (
              <button key={t.id} type="button" className="ccal-mrow" onClick={() => open(t)}>
                <span className="cem-type-ic">
                  <Icon name="mail" size={14} />
                </span>
                <span className="ccal-mrow-t">
                  <b>{t.name}</b>
                  <small>{now ? `Updated ${ago(t.updated_at, now)}` : " "}</small>
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {creating && (
        <CreateDrawer
          onClose={() => setCreating(false)}
          onCreated={(t) => {
            upsert(t);
            router.push(builderHref(t.id));
          }}
        />
      )}
      {details && (
        <TemplateEditor
          key={`d-${details.id}`}
          t={details}
          readOnly={false}
          detailsOnly
          allTags={allTags.map(([g]) => g)}
          brandName={brandName}
          sender={sender}
          onClose={() => setDetails(null)}
          onSaved={(t) => {
            upsert(t);
            setDetails(null);
            setToast("Template saved");
          }}
        />
      )}
      {editing && (
        <TemplateEditor
          key={editing.id}
          t={editing}
          readOnly={!canWrite}
          allTags={allTags.map(([g]) => g)}
          brandName={brandName}
          sender={sender}
          onClose={() => setEditing(null)}
          onSaved={(t) => {
            upsert(t);
            setEditing(null);
            setToast("Template saved");
          }}
        />
      )}
      {managing && (
        <ManageTags
          tags={allTags}
          confirm={confirm}
          onClose={() => setManaging(false)}
          onRenamed={(from, to, msg) => {
            setTemplates((list) => list.map((t) => (t.tags.includes(from) ? { ...t, tags: tagsOf(t.tags.flatMap((g) => (g === from ? (to ? [to] : []) : [g]))) } : t)));
            if (tag === from) setTag(to);
            setToast(msg);
          }}
        />
      )}
      {addingCustomer && (
        <AddCustomer
          onClose={() => setAddingCustomer(false)}
          onAdded={() => {
            setCustomers((n) => n + 1);
            setAddingCustomer(false);
            setToast("Customer added");
          }}
        />
      )}
      {sending && (
        <SendTemplate
          t={sending}
          onClose={() => setSending(null)}
          onAddCustomer={() => {
            setSending(null);
            setAddingCustomer(true);
          }}
          onDone={(msg) => {
            setSending(null);
            setToast(msg);
            router.refresh();
          }}
        />
      )}
      {confirmUi}
      {toast && (
        <div className="ccal-toast" role="status">
          <Icon name="check" size={15} />
          {toast}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

/** A builder-made email, drawn small: its real HTML in a locked-down frame. */
function HtmlThumb({ html }: { html: string }) {
  return (
    <span className="cem-mail cem-mail-html" aria-hidden>
      <iframe title="" tabIndex={-1} sandbox="" loading="lazy" srcDoc={html} />
    </span>
  );
}

/** A small, always-light picture of the email, the way an inbox would show it. */
function MiniEmail({ t, brandName }: { t: StudioTemplate; brandName: string }) {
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

function RowMenu({
  t,
  open,
  canWrite,
  busy,
  onToggle,
  onEdit,
  onDetails,
  onSend,
  onDuplicate,
  onDelete,
}: {
  t: StudioTemplate;
  open: boolean;
  canWrite: boolean;
  busy: boolean;
  onToggle: () => void;
  onEdit: () => void;
  onDetails: () => void;
  onSend: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}) {
  return (
    <span className="cem-menu-wrap">
      <button type="button" className="cem-kebab" aria-label={`More for ${t.name}`} aria-haspopup="menu" aria-expanded={open} onClick={onToggle}>
        <Icon name="moreHoriz" size={16} />
      </button>
      {open && (
        <span className="cem-menu" role="menu">
          <button type="button" role="menuitem" onClick={onEdit}>
            <Icon name={canWrite ? "edit" : "eye"} size={14} />
            {canWrite ? "Edit" : "Open"}
          </button>
          {canWrite && (
            <>
              <button type="button" role="menuitem" onClick={onSend}>
                <Icon name="send" size={14} />
                Send
              </button>
              <button type="button" role="menuitem" onClick={onDetails}>
                <Icon name="pen" size={14} />
                Name &amp; tags
              </button>
              <button type="button" role="menuitem" onClick={onDuplicate} disabled={busy}>
                <Icon name="copy" size={14} />
                Duplicate
              </button>
              <button type="button" role="menuitem" className="danger" onClick={onDelete}>
                <Icon name="trash" size={14} />
                Delete
              </button>
            </>
          )}
        </span>
      )}
    </span>
  );
}

/** Step one: a side panel that asks only for the name (the editor opens next). */
function CreateDrawer({ onClose, onCreated }: { onClose: () => void; onCreated: (t: StudioTemplate) => void }) {
  const [name, setName] = useState("");
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const empty = !name.trim();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="overlay drawer-overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <aside className="drawer cem-drawer" role="dialog" aria-modal="true" aria-labelledby="cem-new-title">
        <form
          className="cem-drawer-form"
          onSubmit={(e) => {
            e.preventDefault();
            setTouched(true);
            setError(null);
            if (empty) return;
            start(async () => {
              const res = await createStudioTemplate(name);
              if ("error" in res) return setError(res.error);
              onCreated(res.template);
            });
          }}
        >
          <header className="cem-drawer-h">
            <div>
              <h3 id="cem-new-title">Create Email Template</h3>
              <p>Create a new email template for your content</p>
            </div>
            <button type="button" className="ccal-x" onClick={onClose} aria-label="Close">
              <Icon name="close" size={18} />
            </button>
          </header>
          <div className="cem-drawer-b">
            <div className="field">
              <label htmlFor="cem-new-name">Name</label>
              <input
                id="cem-new-name"
                type="text"
                value={name}
                maxLength={80}
                autoFocus
                placeholder="Enter template name"
                aria-invalid={touched && empty}
                aria-describedby={touched && empty ? "cem-new-err" : undefined}
                className={touched && empty ? "cem-invalid" : undefined}
                onChange={(e) => setName(e.target.value)}
                onBlur={() => setTouched(true)}
              />
              {touched && empty && (
                <p id="cem-new-err" className="cem-field-err">
                  This field is required
                </p>
              )}
            </div>
            {error && (
              <p className="ccal-error" role="alert">
                {error}
              </p>
            )}
          </div>
          <footer className="cem-drawer-f">
            <button type="button" className="btn btn-secondary" onClick={onClose} disabled={pending}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary cem-grow" disabled={pending}>
              {pending ? "Saving…" : "Save"}
            </button>
          </footer>
        </form>
      </aside>
    </div>
  );
}

export function TagInput({ value, onChange, suggestions, disabled }: { value: string[]; onChange: (v: string[]) => void; suggestions: string[]; disabled?: boolean }) {
  const [draft, setDraft] = useState("");
  const add = (raw: string) => {
    const t = cleanTag(raw);
    if (t) onChange(tagsOf([...value, t]));
    setDraft("");
  };
  return (
    <div className="cem-taginput">
      {value.map((t) => (
        <span key={t} className="cem-tag on">
          {t}
          {!disabled && (
            <button type="button" aria-label={`Remove tag ${t}`} onClick={() => onChange(value.filter((x) => x !== t))}>
              <Icon name="close" size={11} />
            </button>
          )}
        </span>
      ))}
      {!disabled && (
        <input
          type="text"
          list="cem-tag-options"
          value={draft}
          maxLength={30}
          placeholder={value.length ? "Add another tag" : "Type a tag and press Enter"}
          aria-label="Add a tag"
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === ",") {
              e.preventDefault();
              add(draft);
            } else if (e.key === "Backspace" && !draft && value.length) onChange(value.slice(0, -1));
          }}
          onBlur={() => draft && add(draft)}
        />
      )}
      <datalist id="cem-tag-options">
        {suggestions
          .filter((s) => !value.includes(s))
          .map((s) => (
            <option key={s} value={s} />
          ))}
      </datalist>
    </div>
  );
}

/** Step two: name, tags, subject and message, with a live preview (Email Marketing's fields). */
function TemplateEditor({
  t,
  readOnly,
  detailsOnly,
  allTags,
  brandName,
  sender,
  onClose,
  onSaved,
}: {
  t: StudioTemplate;
  readOnly: boolean;
  /** Only the name and tags (the content is edited in the builder). */
  detailsOnly?: boolean;
  allTags: string[];
  brandName: string;
  sender: string;
  onClose: () => void;
  onSaved: (t: StudioTemplate) => void;
}) {
  const [name, setName] = useState(t.name);
  const [tags, setTags] = useState(t.tags);
  const [subject, setSubject] = useState(t.subject);
  const [body, setBody] = useState(t.body);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <Modal open wide={!detailsOnly} onClose={onClose} title={detailsOnly ? "Name & tags" : readOnly ? t.name : "Edit email template"}>
      <form
        className="ccal-form cem-editor"
        onSubmit={(e) => {
          e.preventDefault();
          if (readOnly) return;
          setError(null);
          start(async () => {
            const res = await saveStudioTemplate(t.id, { name, subject, body, tags });
            if ("error" in res) return setError(res.error);
            onSaved(res.template);
          });
        }}
      >
        <fieldset disabled={readOnly || pending}>
          <div className="ccal-two">
            <div className="field">
              <label htmlFor="cem-ed-name">
                Name <span className="req">*</span>
              </label>
              <input id="cem-ed-name" type="text" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="field">
              <label>Tags</label>
              <TagInput value={tags} onChange={setTags} suggestions={allTags} disabled={readOnly} />
            </div>
          </div>
          {readOnly && t.html ? (
            <iframe className="cem-html-view" title={`Preview of ${t.name}`} sandbox="" srcDoc={t.html} />
          ) : detailsOnly ? null : (
          <EmailMessageFields subject={subject} body={body} onSubject={setSubject} onBody={setBody} brandName={brandName} sender={sender} samples={!readOnly} idPrefix="cem" />
          )}
        </fieldset>
        {error && (
          <p className="ccal-error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-footer ccal-form-ft">
          <span className="ccal-sp" />
          {readOnly ? (
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Close
            </button>
          ) : (
            <>
              <button type="button" className="btn btn-secondary" onClick={onClose} disabled={pending}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={pending}>
                <Icon name="check" size={14} />
                {pending ? "Saving…" : "Save template"}
              </button>
            </>
          )}
        </div>
      </form>
    </Modal>
  );
}

/** Rename or remove a tag on every item that has it. Shared by Emails and Messaging. */
export function ManageTags({
  tags,
  confirm,
  onClose,
  onRenamed,
  rename = renameTemplateTag,
  noun = "template",
  emptyHint = "No tags yet. Open a template and add tags like “Offers” or “Welcome” to group your emails.",
}: {
  tags: [string, number][];
  confirm: ReturnType<typeof useConfirm>[0];
  onClose: () => void;
  onRenamed: (from: string, to: string, msg: string) => void;
  rename?: (from: string, to: string) => Promise<OkResult>;
  noun?: string;
  emptyHint?: string;
}) {
  const [edit, setEdit] = useState<{ tag: string; value: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (from: string, to: string) =>
    start(async () => {
      setError(null);
      const res = await rename(from, to);
      if ("error" in res) return setError(res.error);
      onRenamed(from, cleanTag(to), res.message ?? "Done");
      setEdit(null);
    });
  return (
    <Modal open onClose={onClose} title="Manage Tags">
      <div className="cem-mtags">
        {!tags.length ? (
          <p className="ccal-muted">{emptyHint}</p>
        ) : (
          tags.map(([t, n]) => (
            <div key={t} className="cem-mtag">
              {edit?.tag === t ? (
                <form
                  className="cem-mtag-edit"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (cleanTag(edit.value) && cleanTag(edit.value) !== t) run(t, edit.value);
                    else setEdit(null);
                  }}
                >
                  <input type="text" value={edit.value} maxLength={30} autoFocus aria-label={`New name for ${t}`} onChange={(e) => setEdit({ tag: t, value: e.target.value })} />
                  <button type="submit" className="btn btn-primary btn-sm" disabled={pending}>
                    Save
                  </button>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEdit(null)} disabled={pending}>
                    Cancel
                  </button>
                </form>
              ) : (
                <>
                  <span className="cem-tag on">{t}</span>
                  <span className="ccal-muted cem-mtag-n">
                    {n} {noun}
                    {n === 1 ? "" : "s"}
                  </span>
                  <span className="ccal-sp" />
                  <button type="button" className="cem-kebab" aria-label={`Rename ${t}`} onClick={() => setEdit({ tag: t, value: t })} disabled={pending}>
                    <Icon name="edit" size={14} />
                  </button>
                  <button
                    type="button"
                    className="cem-kebab danger"
                    aria-label={`Delete ${t}`}
                    disabled={pending}
                    onClick={async () => {
                      const ok = await confirm({ title: `Delete the tag “${t}”?`, message: `It will be removed from ${n} ${noun}${n === 1 ? "" : "s"}. The ${noun}s stay.`, confirmLabel: "Delete tag", tone: "danger" });
                      if (ok) run(t, "");
                    }}
                  >
                    <Icon name="trash" size={14} />
                  </button>
                </>
              )}
            </div>
          ))
        )}
        {error && (
          <p className="ccal-error" role="alert">
            {error}
          </p>
        )}
      </div>
      <div className="modal-footer ccal-form-ft">
        <span className="ccal-sp" />
        <button type="button" className="btn btn-secondary" onClick={onClose}>
          Done
        </button>
      </div>
    </Modal>
  );
}

function AddCustomer({ onClose, onAdded }: { onClose: () => void; onAdded: () => void }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <Modal open onClose={onClose} title="Add customer">
      <form
        className="ccal-form"
        onSubmit={(e) => {
          e.preventDefault();
          setError(null);
          start(async () => {
            const res = await addEmailContact({ name, email, tags });
            if (res?.error) return setError(res.error);
            onAdded();
          });
        }}
      >
        <fieldset disabled={pending}>
          <div className="field">
            <label htmlFor="cem-c-name">Name</label>
            <input id="cem-c-name" type="text" value={name} maxLength={80} autoFocus placeholder="e.g. Aditi Sharma" onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="cem-c-email">
              Email <span className="req">*</span>
            </label>
            <input id="cem-c-email" type="email" value={email} maxLength={200} required placeholder="name@example.com" onChange={(e) => setEmail(e.target.value)} />
            <p className="hint">Only add people who agreed to get emails from you. Everyone can unsubscribe from any email.</p>
          </div>
          <div className="field">
            <label>Tags</label>
            <TagInput value={tags} onChange={setTags} suggestions={[]} />
          </div>
        </fieldset>
        {error && (
          <p className="ccal-error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-footer ccal-form-ft">
          <span className="ccal-sp" />
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={pending}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={pending}>
            <Icon name="plus" size={14} />
            {pending ? "Adding…" : "Add customer"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/** Send a template: to all subscribed customers or chosen tags, or a [Test] copy to one address. */
function SendTemplate({ t, onClose, onDone, onAddCustomer }: { t: StudioTemplate; onClose: () => void; onDone: (msg: string) => void; onAddCustomer: () => void }) {
  const [aud, setAud] = useState<TemplateAudience | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [mode, setMode] = useState<"all" | "tags">("all");
  const [picked, setPicked] = useState<string[]>([]);
  const [testTo, setTestTo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [testing, startTest] = useTransition();
  const [sure, setSure] = useState(false);

  useEffect(() => {
    let live = true;
    getTemplateAudience()
      .then((res) => {
        if (!live) return;
        if ("error" in res) return setLoadError(res.error);
        setAud(res);
        setTestTo(res.testEmail);
      })
      .catch(() => live && setLoadError("Couldn't load your customers. Please try again."));
    return () => {
      live = false;
    };
  }, []);

  // Customers with any of the chosen tags (a person with two chosen tags counts once at most, so this is an upper bound).
  const count = !aud ? 0 : mode === "all" ? aud.total : Math.min(aud.total, aud.tags.filter((g) => picked.includes(g.tag)).reduce((n, g) => n + g.count, 0));
  const overLimit = !!aud && count > aud.remainingToday;
  const canSend = !!aud && aud.live && !aud.suspended && count > 0 && (mode === "all" || picked.length > 0);

  return (
    <Modal open onClose={onClose} title={`Send “${t.name}”`}>
      <div className="ccal-form">
        {loadError && <p className="ccal-error" role="alert">{loadError}</p>}
        {!aud && !loadError && <p className="ccal-muted">Loading your customers…</p>}
        {aud && (
          <>
            {!aud.live && <p className="ccal-error" role="alert">BrandGills' email provider isn't connected yet, so nothing can be sent.</p>}
            {aud.suspended && <p className="ccal-error" role="alert">Sending is on hold for your account (too many bounces or spam reports). Contact BrandGills support.</p>}

            <div className="field">
              <label>Send a test first</label>
              <div style={{ display: "flex", gap: 8 }}>
                <input type="email" value={testTo} maxLength={200} placeholder="you@example.com" onChange={(e) => setTestTo(e.target.value)} style={{ flex: 1 }} aria-label="Test email address" />
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={testing || !aud.live || !testTo.trim()}
                  onClick={() =>
                    startTest(async () => {
                      setError(null);
                      setNote(null);
                      const res = await sendTemplateTest(t.id, testTo);
                      if (res?.error) return setError(res.error);
                      setNote(res?.success ?? "Test sent.");
                    })
                  }
                >
                  <Icon name="send" size={14} />
                  {testing ? "Sending…" : "Send test"}
                </button>
              </div>
              <p className="hint">The subject starts with [Test] and {"{{name}}"} shows a sample name.</p>
            </div>

            {aud.total === 0 ? (
              <div className="field">
                <label>Customers</label>
                <p className="ccal-muted">You have no subscribed customers yet. Add people who agreed to get emails from you.</p>
                <button type="button" className="btn btn-secondary btn-sm" onClick={onAddCustomer}>
                  <Icon name="plus" size={14} />
                  Add customer
                </button>
              </div>
            ) : (
              <div className="field">
                <label>Send to</label>
                <label style={{ display: "flex", gap: 8, alignItems: "center", fontWeight: 400 }}>
                  <input type="radio" name="cem-send-mode" checked={mode === "all"} onChange={() => (setMode("all"), setSure(false))} />
                  All subscribed customers ({aud.total.toLocaleString("en-IN")})
                </label>
                <label style={{ display: "flex", gap: 8, alignItems: "center", fontWeight: 400 }}>
                  <input type="radio" name="cem-send-mode" checked={mode === "tags"} disabled={!aud.tags.length} onChange={() => (setMode("tags"), setSure(false))} />
                  Customers with these tags{aud.tags.length ? "" : " (no tags yet)"}
                </label>
                {mode === "tags" && (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
                    {aud.tags.map((g) => {
                      const on = picked.includes(g.tag);
                      return (
                        <button key={g.tag} type="button" className={`st-chip${on ? " on" : ""}`} aria-pressed={on} onClick={() => (setPicked((p) => (on ? p.filter((x) => x !== g.tag) : [...p, g.tag])), setSure(false))}>
                          {g.tag} · {g.count}
                        </button>
                      );
                    })}
                  </div>
                )}
                <p className="hint">
                  About <b>{count.toLocaleString("en-IN")}</b> {count === 1 ? "person" : "people"} will get this email. You can send {aud.remainingToday.toLocaleString("en-IN")} more today
                  {overLimit ? "; the rest stay queued and go out when you press “Send remaining” tomorrow." : "."}
                </p>
              </div>
            )}
          </>
        )}
        {note && <p className="ccal-muted" role="status">{note}</p>}
        {error && (
          <p className="ccal-error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-footer ccal-form-ft">
          <span className="ccal-sp" />
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={pending}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={pending || !canSend}
            onClick={() => {
              if (!sure) return setSure(true);
              start(async () => {
                setError(null);
                const res = await sendTemplateToCustomers(t.id, mode === "tags" ? picked : null);
                if (res?.error) return setError(res.error);
                onDone(res?.success ?? "Sent");
              });
            }}
          >
            <Icon name="send" size={14} />
            {pending ? "Sending…" : sure ? `Yes, send to ${count.toLocaleString("en-IN")}` : "Send now"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
