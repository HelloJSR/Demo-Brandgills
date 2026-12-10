"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Icon } from "@/components/icons/Icon";
import { Modal } from "@/components/ui/Modal";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { toTemplateName } from "@/components/whatsapp/templateRules";
import { isAgencyPath } from "@/lib/portal-path";
import { WaBubble, WaPhone } from "@/components/whatsapp/WaBubble";
import { TEMPLATE_STATUS } from "@/components/whatsapp/status";
import { ManageTags, TagInput, ago, openParam, useDropParam, useNow } from "@/components/content-studio/StudioEmails";
import { StatCard, useStudioCreate, weekly } from "@/components/content-studio/StudioBits";
import { addWaContact, deleteWaTemplate, syncWaTemplates } from "@/lib/actions/whatsapp";
import { renameMessageTag, setMessageTags } from "@/lib/actions/content-messages";
import { tagsOf } from "@/lib/content-studio/email-types";
import { WA_LANGUAGES, WA_TEMPLATE_CATEGORIES } from "@/lib/whatsapp/types";
import type { StudioMessage, StudioMessagesMissing } from "@/lib/content-studio/message-types";

// AI Content Studio → Messaging: the brand's WhatsApp message templates (the same
// ones WhatsApp Campaigns uses), with tags, search, grid / list, WhatsApp's own
// template editor, and a reminder to add contacts before anything can be sent.
// The server is the source of truth: after a change the page refreshes its data.

type Layout = "grid" | "list";

export interface StudioMessagesProps {
  messages: StudioMessage[];
  contacts: number;
  missing: StudioMessagesMissing;
  live: boolean;
  canEdit: boolean;
  isDev: boolean;
  businessName: string;
  /** "Use in a campaign" link (without ?template=); null while WhatsApp Campaigns is closed. */
  campaignHref: string | null;
  /** How many WhatsApp campaigns the brand has (Messaging → Campaigns); null while closed. */
  campaigns: number | null;
}

export function StudioMessages({ messages, contacts, missing, live, canEdit, isDev, businessName, campaignHref, campaigns }: StudioMessagesProps) {
  const router = useRouter();
  const now = useNow();
  // Changes made here show at once; the refreshed server data then takes over.
  const [tagEdits, setTagEdits] = useState<Record<string, string[]>>({});
  const [deleted, setDeleted] = useState<Set<string>>(new Set());
  const [extraContacts, setExtraContacts] = useState(0);
  const [q, setQ] = useState("");
  const [tag, setTag] = useState("");
  const [layout, setLayout] = useState<Layout>("list");
  const [status, setStatus] = useState<"all" | StudioMessage["status"]>("all");
  const [creating, setCreating] = useState(false);
  const [viewing, setViewing] = useState<StudioMessage | null>(() => openParam(messages));
  useDropParam("open");
  // Like Emails: the name first, then the full-screen editor (its own page).
  const agency = isAgencyPath(usePathname() ?? "");
  const studioBase = `/${agency ? "agency" : "brand"}/ai-studio`;
  const editorHref = (q: Record<string, string>) => `/${agency ? "agency" : "brand"}/message-editor/new?${new URLSearchParams(q).toString()}`;
  useStudioCreate("message", () => setCreating(true));
  const [tagging, setTagging] = useState<StudioMessage | null>(null);
  const [managing, setManaging] = useState(false);
  const [addingContact, setAddingContact] = useState(false);
  const [menu, setMenu] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  // The editor comes back with ?saved=<message> after submitting.
  useEffect(() => {
    const saved = new URL(window.location.href).searchParams.get("saved");
    if (saved) queueMicrotask(() => setToast(saved.slice(0, 200)));
  }, []);
  useDropParam("saved");
  const [confirm, confirmUi] = useConfirm();
  const [busy, startBusy] = useTransition();
  // Template tags need 0103; creating / deleting only needs the WhatsApp tables.
  const suiteReady = missing !== "0065" && missing !== "0066";
  const canWrite = canEdit && suiteReady;
  const canTag = canEdit && !missing;
  const contactCount = contacts + extraContacts;

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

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

  const list = useMemo(() => messages.filter((m) => !deleted.has(m.id)).map((m) => (tagEdits[m.id] ? { ...m, tags: tagEdits[m.id] } : m)), [messages, deleted, tagEdits]);

  const allTags = useMemo(() => {
    const m = new Map<string, number>();
    for (const t of list) for (const g of t.tags) m.set(g, (m.get(g) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [list]);

  const visible = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return list.filter((t) => (status === "all" || t.status === status) && (!tag || t.tags.includes(tag)) && (!needle || `${t.name} ${t.header_text ?? ""} ${t.body} ${t.footer ?? ""}`.toLowerCase().includes(needle)));
  }, [list, q, tag, status]);

  const remove = async (m: StudioMessage) => {
    setMenu(null);
    const ok = await confirm({
      title: "Delete this message?",
      message: `“${m.name}” will be deleted here and in WhatsApp Campaigns${live ? ", and removed from WhatsApp" : ""}. This can't be undone.`,
      confirmLabel: "Delete",
      tone: "danger",
    });
    if (!ok) return;
    startBusy(async () => {
      const res = await deleteWaTemplate(m.id);
      if (res?.error) return setToast(res.error);
      setDeleted((s) => new Set(s).add(m.id));
      setToast("Message deleted");
      router.refresh();
    });
  };

  const sync = () =>
    startBusy(async () => {
      const res = await syncWaTemplates();
      setToast(res?.error ?? res?.success ?? "Review status updated");
      router.refresh();
    });

  const menuFor = (m: StudioMessage) => (
    <span className="cem-menu-wrap">
      <button type="button" className="cem-kebab" aria-label={`More for ${m.name}`} aria-haspopup="menu" aria-expanded={menu === m.id} onClick={() => setMenu(menu === m.id ? null : m.id)}>
        <Icon name="moreHoriz" size={16} />
      </button>
      {menu === m.id && (
        <span className="cem-menu" role="menu">
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setMenu(null);
              setViewing(m);
            }}
          >
            <Icon name="eye" size={14} />
            Preview
          </button>
          {canTag && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenu(null);
                setTagging(m);
              }}
            >
              <Icon name="flag" size={14} />
              Edit tags
            </button>
          )}
          {campaignHref && m.status === "approved" && (
            <Link role="menuitem" href={`${campaignHref}?template=${m.id}`} className="cem-menu-link">
              <Icon name="send" size={14} />
              Use in a campaign
            </Link>
          )}
          {canWrite && (
            <button type="button" role="menuitem" className="danger" onClick={() => remove(m)} disabled={busy}>
              <Icon name="trash" size={14} />
              Delete
            </button>
          )}
        </span>
      )}
    </span>
  );

  const statusBadge = (m: StudioMessage) => {
    const st = TEMPLATE_STATUS[m.status];
    return <span className={`badge badge-${st.tone}`}>{st.label}</span>;
  };

  return (
    <div className="cem cmsg">
      {(missing === "0065" || missing === "0066") && (
        <div className="ccal-notice" role="status">
          <Icon name="info" size={16} />
          <span>
            {isDev ? (
              <>
                Messaging needs the WhatsApp database update. Run <b>supabase/WHATSAPP_RUN_ONCE.sql</b> (migrations 0065 and 0066), then <b>0103</b>, in the Supabase SQL editor and reload.
              </>
            ) : (
              "We are finishing the setup of Messaging. Please check back shortly."
            )}
          </span>
        </div>
      )}
      {missing === "0103" && (
        <div className="ccal-notice" role="status">
          <Icon name="info" size={16} />
          <span>
            {isDev ? (
              <>
                Message tags need one database update. Run <b>supabase/WHATSAPP_TEMPLATE_TAGS_RUN_ONCE.sql</b> (migration 0103) in the Supabase SQL editor, then reload. Creating and deleting messages already works.
              </>
            ) : (
              "We are finishing an update to message tags. Everything else works."
            )}
          </span>
        </div>
      )}
      {suiteReady && contactCount === 0 && (
        <div className="st-banner" role="status">
          <span className="st-banner-ic" aria-hidden>
            <Icon name="warning" size={18} />
          </span>
          <span className="st-banner-t">
            <b>You need to have contacts to send WhatsApp messages.</b>
            <small>Add people who agreed to get WhatsApp messages from you.</small>
          </span>
          {canEdit && (
            <button type="button" className="btn btn-sm st-btn-ink" onClick={() => setAddingContact(true)}>
              <Icon name="plus" size={14} />
              Add Contact
            </button>
          )}
        </div>
      )}

      <section className="st-bento" aria-label="Overview">
        <StatCard label="Messages" icon="chatDouble" value={list.length} spark={now ? weekly(list.map((m) => new Date(m.created_at)), 8, now) : undefined} color="#16a34a" feature />
        <StatCard label="Approved" icon="checkCircle" value={list.filter((m) => m.status === "approved").length} color="#16a34a" />
        <StatCard label="In review" icon="clock" value={list.filter((m) => m.status === "pending").length} delta={list.some((m) => m.status === "rejected") ? `${list.filter((m) => m.status === "rejected").length} rejected` : undefined} down color="#d97706" />
        <StatCard
          label="Contacts"
          icon="users"
          value={
            <>
              <span className="st-stat-n">{contactCount.toLocaleString("en-IN")}</span>
              <span className="st-stat-acts">
                {canEdit && suiteReady && contactCount > 0 && (
                  <button type="button" className="st-chip" onClick={() => setAddingContact(true)}>
                    <Icon name="plus" size={12} />
                    Add
                  </button>
                )}
                <Link href={`${studioBase}/messaging/contacts`} className="st-chip" aria-label="View all contacts">
                  View all
                  <Icon name="chevronRight" size={12} />
                </Link>
              </span>
            </>
          }
          color="#3b82f6"
        />
        {campaigns !== null && (
          <StatCard
            label="Campaigns"
            icon="send"
            value={
              <>
                <span className="st-stat-n">{campaigns.toLocaleString("en-IN")}</span>
                <span className="st-stat-acts">
                  {canEdit && suiteReady && (
                    <Link href={`${studioBase}/messaging/campaigns/new`} className="st-chip">
                      <Icon name="plus" size={12} />
                      New
                    </Link>
                  )}
                  <Link href={`${studioBase}/messaging`} className="st-chip" aria-label="View all campaigns">
                    View all
                    <Icon name="chevronRight" size={12} />
                  </Link>
                </span>
              </>
            }
            color="#16a34a"
          />
        )}
      </section>

      {list.length > 0 && (
      <div className="ccal-bar">
        <label className="ccal-search">
          <Icon name="search" size={16} />
          <input type="text" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search..." aria-label="Search messages" />
        </label>
        <div className="st-seg" role="group" aria-label="Review status">
          {(
            [
              ["all", "All"],
              ["approved", "Approved"],
              ["pending", "In review"],
              ["rejected", "Rejected"],
            ] as const
          ).map(([v, l]) => (
            <button key={v} type="button" className={status === v ? "on" : ""} aria-pressed={status === v} onClick={() => setStatus(v)}>
              {l}
            </button>
          ))}
        </div>
        <span className="ccal-sp" />
        {canWrite && live && list.some((m) => m.status === "pending") && (
          <button type="button" className="btn btn-secondary cem-tall" onClick={sync} disabled={busy} title="Check WhatsApp for new review results">
            <Icon name="refresh" size={14} />
            {busy ? "Checking…" : "Check review status"}
          </button>
        )}
        {canTag && (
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

      {suiteReady && !live && <p className="ccal-muted cmsg-mode">Test mode: messages are approved at once. On the live WhatsApp line, WhatsApp reviews each one first (usually within a few hours).</p>}

      {!list.length ? (
        <div className="ccal-card">
          <div className="ccal-empty">
            <b>No messages yet</b>
            {canWrite ? "Use Create message above. Make a WhatsApp message once and use it in campaigns, or to follow up with customers." : "WhatsApp messages your team makes show up here."}
          </div>
        </div>
      ) : !visible.length ? (
        <div className="ccal-card">
          <div className="ccal-empty">
            <b>No messages match</b>
            Try another search or tag.
          </div>
        </div>
      ) : layout === "grid" ? (
        <div className="cem-grid">
          {visible.map((m) => (
            <article key={m.id} className="cem-card">
              <div className="st-thumb-wrap">
                <button type="button" className="cem-thumb cmsg-thumb" onClick={() => setViewing(m)} aria-label={`Preview ${m.name}`}>
                  <span className="cmsg-chat" aria-hidden>
                    <WaBubble direction="in" headerType={m.header_type} header={m.header_text} headerMedia={m.header_media_url} body={m.body} footer={m.footer} buttons={m.buttons} />
                  </span>
                </button>
                <div className="st-over">
                  <button type="button" className="btn" onClick={() => setViewing(m)}>
                    <Icon name="eye" size={13} />
                    Preview
                  </button>
                  {canTag && (
                    <button type="button" className="btn" onClick={() => setTagging(m)}>
                      <Icon name="flag" size={13} />
                      Tags
                    </button>
                  )}
                  {campaignHref && m.status === "approved" && (
                    <Link href={`${campaignHref}?template=${m.id}`} className="btn">
                      <Icon name="send" size={13} />
                      Use
                    </Link>
                  )}
                </div>
              </div>
              <div className="cem-card-b">
                <div className="cem-card-top">
                  <span className="cem-type">
                    <span className="cmsg-wa-ic">
                      <Icon name="chatDouble" size={12} />
                    </span>
                    WhatsApp
                    {statusBadge(m)}
                  </span>
                  {menuFor(m)}
                </div>
                <h3 className="cem-name">{m.name}</h3>
                {m.tags.length > 0 && (
                  <div className="cem-tags">
                    {m.tags.map((g) => (
                      <span key={g} className="cem-tag">
                        {g}
                      </span>
                    ))}
                  </div>
                )}
                {m.status === "rejected" && m.rejection_reason && <p className="cmsg-reject">{m.rejection_reason}</p>}
                <p className="cem-upd">{now ? `Created ${ago(m.created_at, now)}` : " "}</p>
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
                  <th>Platform</th>
                  <th>Status</th>
                  <th>Tags</th>
                  <th>Created</th>
                  <th>
                    <span className="visually-hidden">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {visible.map((m) => (
                  <tr key={m.id}>
                    <td>
                      <button type="button" className="cem-rowname" onClick={() => setViewing(m)}>
                        <span className="cmsg-wa-ic lg">
                          <Icon name="chatDouble" size={14} />
                        </span>
                        {m.name}
                      </button>
                    </td>
                    <td>WhatsApp</td>
                    <td>{statusBadge(m)}</td>
                    <td>
                      <div className="cem-tags">
                        {m.tags.length ? (
                          m.tags.map((g) => (
                            <span key={g} className="cem-tag">
                              {g}
                            </span>
                          ))
                        ) : (
                          <span className="ccal-muted">—</span>
                        )}
                      </div>
                    </td>
                    <td className="ccal-nowrap">{ago(m.created_at, now)}</td>
                    <td>
                      <div className="ccal-acts">{menuFor(m)}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="cem-mlist">
            {visible.map((m) => (
              <button key={m.id} type="button" className="ccal-mrow" onClick={() => setViewing(m)}>
                <span className="cmsg-wa-ic lg">
                  <Icon name="chatDouble" size={14} />
                </span>
                <span className="ccal-mrow-t">
                  <b>{m.name}</b>
                  <small>{now ? `Created ${ago(m.created_at, now)}` : " "}</small>
                </span>
                {statusBadge(m)}
              </button>
            ))}
          </div>
        </div>
      )}

      {creating && <CreateMessageDrawer onClose={() => setCreating(false)} onNext={(name) => router.push(editorHref({ name }))} />}
      {viewing && (
        <Modal open onClose={() => setViewing(null)} title={viewing.name}>
          <div className="cmsg-view">
            <WaPhone title={businessName}>
              <WaBubble direction="in" headerType={viewing.header_type} header={viewing.header_text} headerMedia={viewing.header_media_url} body={viewing.body} footer={viewing.footer} buttons={viewing.buttons} />
            </WaPhone>
            <dl className="cmsg-facts">
              <div>
                <dt>Status</dt>
                <dd>{statusBadge(viewing)}</dd>
              </div>
              <div>
                <dt>Category</dt>
                <dd>{WA_TEMPLATE_CATEGORIES.find((c) => c.value === viewing.category)?.label ?? viewing.category}</dd>
              </div>
              <div>
                <dt>Language</dt>
                <dd>{WA_LANGUAGES.find((l) => l.value === viewing.language)?.label ?? viewing.language}</dd>
              </div>
              {viewing.tags.length > 0 && (
                <div>
                  <dt>Tags</dt>
                  <dd className="cem-tags">
                    {viewing.tags.map((g) => (
                      <span key={g} className="cem-tag">
                        {g}
                      </span>
                    ))}
                  </dd>
                </div>
              )}
              {viewing.status === "rejected" && viewing.rejection_reason && (
                <div>
                  <dt>Why it was rejected</dt>
                  <dd className="cmsg-reject">{viewing.rejection_reason}</dd>
                </div>
              )}
            </dl>
          </div>
          <div className="modal-footer ccal-form-ft">
            <span className="ccal-sp" />
            {campaignHref && viewing.status === "approved" && (
              <Link href={`${campaignHref}?template=${viewing.id}`} className="btn btn-secondary">
                <Icon name="send" size={14} />
                Use in a campaign
              </Link>
            )}
            {canWrite && (
              <button type="button" className="btn btn-secondary" onClick={() => router.push(editorHref({ from: viewing.id }))}>
                <Icon name="copy" size={14} />
                Edit as copy
              </button>
            )}
            <button type="button" className="btn btn-primary" onClick={() => setViewing(null)}>
              Done
            </button>
          </div>
        </Modal>
      )}
      {tagging && (
        <EditTags
          m={tagging}
          suggestions={allTags.map(([g]) => g)}
          onClose={() => setTagging(null)}
          onSaved={(tags) => {
            setTagEdits((e) => ({ ...e, [tagging.id]: tags }));
            setTagging(null);
            setToast("Tags saved");
            router.refresh();
          }}
        />
      )}
      {managing && (
        <ManageTags
          tags={allTags}
          confirm={confirm}
          rename={renameMessageTag}
          noun="message"
          emptyHint="No tags yet. Use “Edit tags” on a message to add tags like “Offers” or “Follow-up”."
          onClose={() => setManaging(false)}
          onRenamed={(from, to, msg) => {
            setTagEdits((e) => {
              const next = { ...e };
              for (const m of list) if (m.tags.includes(from)) next[m.id] = tagsOf(m.tags.flatMap((g) => (g === from ? (to ? [to] : []) : [g])));
              return next;
            });
            if (tag === from) setTag(to);
            setToast(msg);
            router.refresh();
          }}
        />
      )}
      {addingContact && (
        <AddContact
          onClose={() => setAddingContact(false)}
          onAdded={() => {
            setExtraContacts((n) => n + 1);
            setAddingContact(false);
            setToast("Contact added");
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

function EditTags({ m, suggestions, onClose, onSaved }: { m: StudioMessage; suggestions: string[]; onClose: () => void; onSaved: (tags: string[]) => void }) {
  const [tags, setTags] = useState(m.tags);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <Modal open onClose={onClose} title={`Tags for ${m.name}`}>
      <form
        className="ccal-form"
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            const clean = tagsOf(tags);
            const res = await setMessageTags(m.id, clean);
            if ("error" in res) return setError(res.error);
            onSaved(clean);
          });
        }}
      >
        <div className="field">
          <label>Tags</label>
          <TagInput value={tags} onChange={setTags} suggestions={suggestions} disabled={pending} />
          <p className="hint">Type a tag and press Enter. Tags help you find and group messages.</p>
        </div>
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
            <Icon name="check" size={14} />
            {pending ? "Saving…" : "Save tags"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function AddContact({ onClose, onAdded }: { onClose: () => void; onAdded: () => void }) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <Modal open onClose={onClose} title="Add WhatsApp contact">
      <form
        className="ccal-form"
        onSubmit={(e) => {
          e.preventDefault();
          setError(null);
          start(async () => {
            const res = await addWaContact({ name, phone, tags });
            if (res?.duplicate) return setError(`That number is already saved${res.duplicate.name ? ` as ${res.duplicate.name}` : ""}.`);
            if (res?.error) return setError(res.error);
            onAdded();
          });
        }}
      >
        <fieldset disabled={pending}>
          <div className="field">
            <label htmlFor="cmsg-c-name">Name</label>
            <input id="cmsg-c-name" type="text" value={name} maxLength={80} autoFocus placeholder="e.g. Aditi Sharma" onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="cmsg-c-phone">
              WhatsApp number <span className="req">*</span>
            </label>
            <input id="cmsg-c-phone" type="tel" value={phone} maxLength={20} required placeholder="+91 98765 43210" onChange={(e) => setPhone(e.target.value)} />
            <p className="hint">With the country code. Only add people who agreed to get WhatsApp messages from you.</p>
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
            {pending ? "Adding…" : "Add contact"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/** Step one of a new message: just the name (the full-screen editor opens next). */
function CreateMessageDrawer({ onClose, onNext }: { onClose: () => void; onNext: (name: string) => void }) {
  const [name, setName] = useState("");
  const [touched, setTouched] = useState(false);
  const [going, setGoing] = useState(false);
  const clean = toTemplateName(name.trim()).replace(/^_+|_+$/g, "");
  const bad = !clean;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="overlay drawer-overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <aside className="drawer cem-drawer" role="dialog" aria-modal="true" aria-labelledby="cmsg-new-title">
        <form
          className="cem-drawer-form"
          onSubmit={(e) => {
            e.preventDefault();
            setTouched(true);
            if (bad) return;
            setGoing(true);
            onNext(clean);
          }}
        >
          <header className="cem-drawer-h">
            <div>
              <h3 id="cmsg-new-title">New WhatsApp message</h3>
              <p>Give it a name. You write the message on the next screen.</p>
            </div>
            <button type="button" className="ccal-x" onClick={onClose} aria-label="Close">
              <Icon name="close" size={18} />
            </button>
          </header>
          <div className="cem-drawer-b">
            <div className="field">
              <label htmlFor="cmsg-new-name">
                Message name <span className="req">*</span>
              </label>
              <input
                id="cmsg-new-name"
                type="text"
                value={name}
                maxLength={60}
                autoFocus
                placeholder="e.g. Weekend brunch offer"
                aria-invalid={touched && bad}
                aria-describedby="cmsg-new-hint"
                className={touched && bad ? "cem-invalid" : undefined}
                onChange={(e) => setName(e.target.value)}
                onBlur={() => setTouched(true)}
              />
              {touched && bad ? (
                <p id="cmsg-new-hint" className="cem-field-err">
                  Enter a name for this message
                </p>
              ) : (
                <p id="cmsg-new-hint" className="hint">
                  {clean ? <>Saved as <b>{clean}</b> (WhatsApp allows lowercase letters, numbers and _). Customers don&apos;t see it.</> : "WhatsApp allows lowercase letters, numbers and _. Customers don't see it."}
                </p>
              )}
            </div>
          </div>
          <footer className="cem-drawer-f">
            <button type="button" className="btn btn-secondary" onClick={onClose} disabled={going}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary cem-grow" disabled={going}>
              {going ? "Opening editor…" : "Continue"}
              {!going && <Icon name="chevronRight" size={14} />}
            </button>
          </footer>
        </form>
      </aside>
    </div>
  );
}
