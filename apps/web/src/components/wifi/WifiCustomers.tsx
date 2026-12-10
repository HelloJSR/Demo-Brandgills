"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icons/Icon";
import { Modal } from "@/components/ui/Modal";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { ExportCsvButton } from "@/components/ui/ExportCsvButton";
import { EmptyState } from "@/components/ui/EmptyState";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { archiveWifiGuests, deleteWifiGuest, deleteWifiSegment, getWifiGuestVisits, markWifiSendUsed, redeemWifiCode, saveWifiGuestMeta, saveWifiSegment, tagWifiGuests } from "@/lib/actions/wifi";
import { initials, maskMobile, type WifiGuest } from "@/lib/wifi/types";
import { FILTER_FIELDS, GUEST_TAGS, MAX_RULE_GROUPS, MAX_RULES, RULE_FIELDS, VIP_VISITS, daysSince, filterIsEmpty, filterText, matchesFilter, matchesGroups, newRule, segmentDefs, type GuestFilter, type GuestRule, type RuleField, type GuestRhythm, type QuickOffer, type WifiSegment, type WifiSend } from "@/lib/wifi/upgrades";
import { useFlash } from "@/components/wifi/useFlash";
import { WifiSendOffer } from "@/components/wifi/WifiSendOffer";

const PAGE = 50;

export function WifiCustomers({
  guests: everyone,
  outlets,
  tz,
  canEdit,
  initialQuery,
  segments,
  sends,
  offers,
  brandName,
  now,
  month,
  initialSeg,
  autoSend,
  upgradesReady,
  rhythm,
}: {
  guests: WifiGuest[];
  outlets: { id: string; name: string }[];
  tz: string;
  canEdit: boolean;
  initialQuery: string;
  segments: WifiSegment[];
  sends: WifiSend[];
  offers: QuickOffer[];
  brandName: string;
  now: number;
  month: number;
  initialSeg: string;
  autoSend: boolean;
  /** False until migration 0091 has been run: groups, tags and offers can't be saved yet. */
  upgradesReady: boolean;
  /** Each guest's last 90 days: days seen this week, weekdays or weekends, time of day. */
  rhythm: Record<string, GuestRhythm>;
}) {
  const router = useRouter();
  // Archived guests (migration 0107) are left out of everything until restored.
  const [archivedView, setArchivedView] = useState(false);
  const [busyArchive, startArchive] = useTransition();
  const archivedCount = useMemo(() => everyone.filter((g) => !!g.archived_at).length, [everyone]);
  const guests = useMemo(() => everyone.filter((g) => !!g.archived_at === archivedView), [everyone, archivedView]);
  const [flash, flashEl] = useFlash();
  const [confirm, confirmEl] = useConfirm();
  const defs = useMemo(() => segmentDefs(segments, now, month, rhythm), [segments, now, month, rhythm]);
  const [seg, setSeg] = useState(defs.some((d) => d.id === initialSeg) ? initialSeg : "all");
  const [q, setQ] = useState(initialQuery);
  const [outlet, setOutlet] = useState("all");
  const [shown, setShown] = useState(PAGE);
  const [openId, setOpenId] = useState<string | null>(null);
  const [visits, setVisits] = useState<{ created_at: string; outlet_id: string | null }[] | null>(null);
  // From a dashboard tip ("Send We miss you"): the group opens with the send window.
  const [sendFor, setSendFor] = useState<{ title: string; guests: WifiGuest[]; startWith?: string } | null>(() => {
    const d = defs.find((x) => x.id === initialSeg);
    if (!autoSend || !canEdit || !upgradesReady || !d) return null;
    const members = guests.filter(d.test);
    return members.some((g) => g.consent_offers) ? { title: `Send an offer to "${d.name}"`, guests: members, startWith: d.id === "bday" ? "bday" : d.id === "vip" ? "vip" : d.id === "risk" ? "miss" : undefined } : null;
  });
  const [building, setBuilding] = useState(false);
  // Filters on top of the group, ticked guests, and the tag / save-group windows.
  const [flt, setFlt] = useState<GuestFilter>({});
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
  const [tagging, setTagging] = useState<"add" | "remove" | null>(null);
  const [savingGroup, setSavingGroup] = useState(false);
  const [redeeming, setRedeeming] = useState(false);
  const [busy, start] = useTransition();

  const def = defs.find((d) => d.id === seg) ?? defs[0];
  const outletName = useMemo(() => new Map(outlets.map((o) => [o.id, o.name])), [outlets]);
  const sendsBy = useMemo(() => {
    const m = new Map<string, WifiSend[]>();
    for (const s of sends) if (s.guest_id) m.set(s.guest_id, [...(m.get(s.guest_id) ?? []), s]);
    return m;
  }, [sends]);
  const todayKey = new Date(now).toDateString();
  const sentToday = (g: WifiGuest) => (sendsBy.get(g.id) ?? []).some((s) => new Date(s.created_at).toDateString() === todayKey);
  const fmt = (iso: string, withTime = false) =>
    new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}), timeZone: tz });
  const ago = (iso: string) => {
    const d = daysSince(iso, now);
    return d <= 0 ? "Today" : d === 1 ? "Yesterday" : d < 7 ? `${d} days ago` : d < 31 ? `${Math.round(d / 7)} week${Math.round(d / 7) > 1 ? "s" : ""} ago` : `${Math.round(d / 30)} month${Math.round(d / 30) > 1 ? "s" : ""} ago`;
  };

  const inSeg = useMemo(() => guests.filter(def.test), [guests, def]);
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    const digits = s.replace(/\D/g, "");
    return inSeg.filter(
      (g) =>
        (outlet === "all" || g.last_outlet_id === outlet || g.first_outlet_id === outlet) &&
        matchesFilter(g, flt, rhythm[g.id], now) &&
        (!s || (g.name ?? "").toLowerCase().includes(s) || (g.email ?? "").toLowerCase().includes(s) || (g.tags ?? []).some((t) => t.toLowerCase().includes(s)) || (digits.length >= 3 && g.mobile.includes(digits))),
    );
  }, [inSeg, q, outlet, flt, rhythm, now]);
  // Every tag in use, plus the ready-made ones: for the Tag filter, the tag window and the guest drawer.
  const allTags = useMemo(() => Array.from(new Set([...GUEST_TAGS, ...guests.flatMap((g) => g.tags ?? [])])).sort((a, b) => a.localeCompare(b)), [guests]);
  const pickedList = useMemo(() => guests.filter((g) => picked.has(g.id)), [guests, picked]);
  const pageRows = list.slice(0, shown);
  const allPagePicked = pageRows.length > 0 && pageRows.every((g) => picked.has(g.id));
  const filtering = !filterIsEmpty(flt);
  const setF = (k: Exclude<keyof GuestFilter, "groups">, v: string) => (setFlt((cur) => { const next = { ...cur }; if (v) next[k] = v; else delete next[k]; return next; }), setShown(PAGE), setPicked(new Set()));
  const togglePick = (id: string) => setPicked((cur) => { const next = new Set(cur); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  const canGet = list.filter((g) => g.consent_offers).length;
  const sentHere = list.filter(sentToday).length;
  const open = openId ? guests.find((g) => g.id === openId) ?? null : null;

  const groupSend = () => setSendFor({ title: `Send an offer to "${def.name}"`, guests: list, startWith: seg === "bday" ? "bday" : seg === "vip" ? "vip" : seg === "risk" ? "miss" : undefined });


  const openGuest = (g: WifiGuest) => {
    setOpenId(g.id);
    setVisits(null);
    getWifiGuestVisits(g.id).then(setVisits, () => setVisits([]));
  };

  if (guests.length === 0) {
    return <EmptyState icon="users" title="No WiFi guests yet" desc="Guests appear here after they log in to your store WiFi through the BrandGills form." />;
  }

  return (
    <>
      <div className="wf-segs mb-16">
        {defs.map((d) => (
          <button type="button" key={d.id} className={`wf-seg${seg === d.id ? " on" : ""}`} onClick={() => (setSeg(d.id), setShown(PAGE))}>
            <span className="wf-seg-top">
              <span className="wf-dot" style={{ background: d.color }} />
              <b>{d.name}</b>
            </span>
            <span className="wf-seg-n">{guests.filter(d.test).length.toLocaleString("en-US")}</span>
            <small>{d.desc}</small>
            {d.custom && canEdit && (
              <span
                className="wf-seg-rm"
                role="button"
                tabIndex={0}
                aria-label={`Remove ${d.name}`}
                onClick={async (e) => {
                  e.stopPropagation();
                  if (await confirm({ title: `Remove "${d.name}"?`, message: "Only the group goes. The guests stay.", confirmLabel: "Remove group", tone: "danger", icon: "trash" })) {
                    const r = await deleteWifiSegment(d.id);
                    if (r.ok) {
                      if (seg === d.id) setSeg("all");
                      flash(r.message ?? "Removed");
                      router.refresh();
                    } else flash(r.error, "bad");
                  }
                }}
              >
                <Icon name="close" size={11} />
              </span>
            )}
          </button>
        ))}
        {canEdit && (
          <button type="button" className="wf-seg add" onClick={() => setBuilding(true)}>
            <Icon name="plus" size={15} /> New group
          </button>
        )}
      </div>

      <div className="table-wrap">
        <div className="wf-segbar">
          <span className="wf-tile" style={{ color: def.color }}>
            <Icon name={def.icon} size={17} />
          </span>
          <div className="wf-segbar-sum">
            <b>{def.name}</b>
            <small>
              {list.length} guest{list.length === 1 ? "" : "s"} · {canGet} can get offers · {def.desc}
              {sentHere ? ` · ${sentHere} got an offer today` : ""}
            </small>
          </div>
          <ExportCsvButton
            filename={`wifi-${def.name.toLowerCase().replace(/\W+/g, "-")}.csv`}
            title={`WiFi guests · ${def.name}`}
            headers={["Name", "Mobile", "E-mail", "Birthday", "Visits", "First visit", "Last visit", "Last store", "Offers allowed", "Tags", "Note", "Answers"]}
            rows={list.map((g) => [
              g.name ?? "",
              `+${g.mobile}`,
              g.email ?? "",
              g.birthday ?? "",
              g.visits,
              fmt(g.first_seen),
              fmt(g.last_seen),
              outletName.get(g.last_outlet_id ?? "") ?? "",
              g.consent_offers ? "Yes" : "No",
              (g.tags ?? []).join(", "),
              g.note ?? "",
              Object.values(g.answers ?? {})
                .map((a) => `${a.label}: ${a.value}`)
                .join(" | "),
            ])}
          />
          {canEdit && (
            <>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setRedeeming(true)} disabled={!upgradesReady}>
                <Icon name="checkCircle" size={14} /> Check a code
              </button>
              <button type="button" className="btn btn-primary btn-sm" onClick={groupSend} disabled={!canGet || !upgradesReady}>
                <Icon name="send" size={14} /> Send offer to this group
              </button>
            </>
          )}
        </div>
        {!upgradesReady && <div className="alert-banner wf-pending">Groups, tags and offers switch on after migration 0091_wifi_upgrades.sql is run in Supabase.</div>}

        <div className="wf-toolbar">
          <label className="wf-search">
            <Icon name="search" size={15} />
            <input type="text" value={q} onChange={(e) => (setQ(e.target.value), setShown(PAGE))} placeholder="Name, mobile, e-mail or tag" aria-label="Search guests" />
          </label>
          {outlets.length > 1 && (
            <div className="wf-sel">
              <CustomSelect value={outlet} onChange={(v) => (setOutlet(v), setShown(PAGE))} options={[{ value: "all", label: "All stores" }, ...outlets.map((o) => ({ value: o.id, label: o.name }))]} ariaLabel="Store" icon="building" />
            </div>
          )}
        </div>
        {/* Filters on top of the group: visits, last visit, this week, weekdays or weekends, time of day, tag, offers. */}
        {(archivedCount > 0 || archivedView) && (
          <div className="wf-viewtabs" role="tablist">
            {([false, true] as const).map((a) => (
              <button key={String(a)} type="button" role="tab" aria-selected={archivedView === a} className={archivedView === a ? "on" : ""} onClick={() => (setArchivedView(a), setPicked(new Set()))}>
                {a ? `Archived (${archivedCount})` : `Active (${everyone.length - archivedCount})`}
              </button>
            ))}
          </div>
        )}
        <div className="wf-filters">
          {FILTER_FIELDS.map((field) => (
            <div className={`wf-fsel${flt[field.key] ? " on" : ""}`} key={field.key}>
              <CustomSelect value={flt[field.key] ?? ""} onChange={(v) => setF(field.key, v)} options={[{ value: "", label: `${field.label}: any` }, ...field.options.map(([value, label]) => ({ value, label }))]} ariaLabel={field.label} />
            </div>
          ))}
          <div className={`wf-fsel${flt.tag ? " on" : ""}`}>
            <CustomSelect value={flt.tag ?? ""} onChange={(v) => setF("tag", v)} options={[{ value: "", label: "Tag: any" }, ...allTags.map((t) => ({ value: t, label: t })), { value: "__none", label: "No tag" }]} ariaLabel="Tag" />
          </div>
          {filtering && (
            <>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => (setFlt({}), setPicked(new Set()))}>
                Clear filters
              </button>
              {canEdit && (
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSavingGroup(true)} disabled={!upgradesReady}>
                  <Icon name="filter" size={14} /> Save as group
                </button>
              )}
            </>
          )}
        </div>
        {canEdit && picked.size > 0 && (
          <div className="wf-bulk">
            <b>{picked.size}</b>
            <span>selected</span>
            {picked.size < list.length && (
              <button type="button" className="wf-linkbtn" onClick={() => setPicked(new Set(list.map((g) => g.id)))}>
                Select all {list.length}
              </button>
            )}
            <span className="wf-bulk-sp" />
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setTagging("add")} disabled={!upgradesReady}>
              <Icon name="tag" size={14} /> Add tag
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setTagging("remove")} disabled={!upgradesReady}>
              Remove tag
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={!upgradesReady || !pickedList.some((g) => g.consent_offers)}
              onClick={() => setSendFor({ title: `Send an offer to ${pickedList.length} selected guest${pickedList.length === 1 ? "" : "s"}`, guests: pickedList })}
            >
              <Icon name="send" size={14} /> Send offer
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={busyArchive}
              onClick={() =>
                startArchive(async () => {
                  const r = await archiveWifiGuests({ guestIds: [...picked], restore: archivedView });
                  if (r.ok) {
                    setPicked(new Set());
                    flash(r.message ?? "Done");
                    router.refresh();
                  } else flash(r.error, "bad");
                })
              }
            >
              <Icon name={archivedView ? "refresh" : "archive"} size={14} /> {archivedView ? "Restore" : "Archive"}
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPicked(new Set())}>
              Clear
            </button>
          </div>
        )}

        <div className="wf-table" role="table" aria-label="WiFi customers">
          <div className="wf-tr head" role="row">
            <span role="columnheader">
              {canEdit && (
                <input
                  type="checkbox"
                  className="wf-cb"
                  checked={allPagePicked}
                  aria-label="Select the guests shown"
                  onChange={(e) => setPicked((cur) => { const next = new Set(cur); for (const g of pageRows) if (e.target.checked) next.add(g.id); else next.delete(g.id); return next; })}
                />
              )}
            </span>
            <span role="columnheader">Guest</span>
            <span role="columnheader">Mobile</span>
            <span role="columnheader">Store</span>
            <span role="columnheader">Visits</span>
            <span role="columnheader">Last 7 days</span>
            <span role="columnheader">Last visit</span>
            <span role="columnheader">Offers</span>
          </div>
          {pageRows.map((g) => (
            <div
              className={`wf-tr${picked.has(g.id) ? " picked" : ""}`}
              role="row"
              tabIndex={0}
              key={g.id}
              onClick={() => openGuest(g)}
              onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && e.target === e.currentTarget && (e.preventDefault(), openGuest(g))}
            >
              <span role="cell" onClick={(e) => e.stopPropagation()}>
                {canEdit && <input type="checkbox" className="wf-cb" checked={picked.has(g.id)} onChange={() => togglePick(g.id)} aria-label={`Select ${g.name || "guest"}`} />}
              </span>
              <span className="wf-who" role="cell">
                <span className="wf-av">{initials(g.name)}</span>
                <span>
                  <b>{g.name || "No name"}</b>
                  <small className="wf-chips">
                    {g.visits >= VIP_VISITS && <span className="wf-chip gold">VIP</span>}
                    {g.visits <= 1 && <span className="wf-chip">New</span>}
                    {defs.find((d) => d.id === "bday")?.test(g) && <span className="wf-chip">Birthday</span>}
                    {(g.tags ?? []).map((t) => (
                      <span className="wf-chip" key={t}>
                        {t}
                      </span>
                    ))}
                    {sentToday(g) && (
                      <span className="wf-chip ok">
                        <Icon name="check" size={10} /> Offer sent
                      </span>
                    )}
                    {!g.tags?.length && g.visits < VIP_VISITS && !sentToday(g) && (g.email || (g.birthday ? `Birthday ${g.birthday}` : ""))}
                  </small>
                </span>
              </span>
              <span className="num" role="cell">
                {maskMobile(g.mobile)}
              </span>
              <span role="cell">{outletName.get(g.last_outlet_id ?? "") ?? "—"}</span>
              <span className="num" role="cell">
                {g.visits}
              </span>
              <span role="cell" title="Last 7 days, oldest first">
                <span className="wf-week">
                  {(rhythm[g.id]?.week ?? [false, false, false, false, false, false, false])
                    .slice()
                    .reverse()
                    .map((on, i) => (
                      <i key={i} className={on ? "on" : ""} />
                    ))}
                </span>
                <small className="wf-week-n">{rhythm[g.id]?.days7 ?? 0} of 7 days</small>
              </span>
              <span role="cell">{ago(g.last_seen)}</span>
              <span role="cell" className={g.consent_offers ? "wf-yes" : "wf-no"}>
                {g.consent_offers ? "Yes" : "No"}
              </span>
            </div>
          ))}
          {list.length === 0 && <div className="wf-empty">{inSeg.length ? "No guest matches. Try another name or number." : "Nobody is in this group right now."}</div>}
        </div>
        <div className="wf-foot">
          <span>
            {Math.min(shown, list.length)} of {list.length} guests
          </span>
          {shown < list.length && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setShown((n) => n + PAGE)}>
              Show more
            </button>
          )}
        </div>
      </div>

      {open && (
        <GuestDrawer
          key={open.id}
          g={open}
          allTags={allTags}
          visits={visits}
          sends={sendsBy.get(open.id) ?? []}
          outletName={outletName}
          fmt={fmt}
          canEdit={canEdit}
          upgradesReady={upgradesReady}
          busy={busy}
          onClose={() => setOpenId(null)}
          onSend={() => setSendFor({ title: `Send an offer to ${open.name || "this guest"}`, guests: [open] })}
          onFlash={flash}
          onDelete={async () => {
            const g = open;
            if (
              await confirm({
                title: `Delete ${g.name || "this guest"}'s data?`,
                message: "Their details, answers and name are removed for good. Their visits stay in your numbers, without a name.",
                confirmLabel: "Delete data",
                tone: "danger",
                icon: "trash",
              })
            ) {
              start(async () => {
                const r = await deleteWifiGuest(g.id);
                if (r.ok) {
                  setOpenId(null);
                  flash(r.message ?? "Deleted");
                  router.refresh();
                } else flash(r.error, "bad");
              });
            }
          }}
        />
      )}

      {sendFor && (
        <WifiSendOffer
          title={sendFor.title}
          guests={sendFor.guests}
          offers={offers}
          sends={sends}
          brandName={brandName}
          startWith={sendFor.startWith}
          now={now}
          onClose={() => setSendFor(null)}
          onSent={(m) => {
            setSendFor(null);
            flash(m);
            router.refresh();
          }}
        />
      )}
      {building && (
        <SegmentBuilder
          guests={guests}
          outlets={outlets}
          rhythm={rhythm}
          allTags={allTags}
          now={now}
          onClose={() => setBuilding(false)}
          onSaved={(id, m) => {
            setBuilding(false);
            flash(m);
            setSeg(id);
            router.refresh();
          }}
        />
      )}
      {tagging && (
        <TagModal
          mode={tagging}
          guests={pickedList}
          allTags={allTags}
          onClose={() => setTagging(null)}
          onDone={(m) => {
            setTagging(null);
            setPicked(new Set());
            flash(m);
            router.refresh();
          }}
        />
      )}
      {savingGroup && (
        <SaveFilterGroup
          filter={flt}
          outlet={outlet === "all" ? null : outlet}
          outletLabel={outlet === "all" ? null : outletName.get(outlet) ?? null}
          count={list.length}
          onClose={() => setSavingGroup(false)}
          onSaved={(id, m) => {
            setSavingGroup(false);
            setFlt({});
            setOutlet("all");
            flash(m);
            setSeg(id);
            router.refresh();
          }}
        />
      )}
      {redeeming && <RedeemModal onClose={() => setRedeeming(false)} onDone={(m) => (flash(m), router.refresh())} />}
      {flashEl}
      {confirmEl}
    </>
  );
}

function GuestDrawer({
  g,
  allTags,
  visits,
  sends,
  outletName,
  fmt,
  canEdit,
  upgradesReady,
  busy,
  onClose,
  onSend,
  onFlash,
  onDelete,
}: {
  g: WifiGuest;
  allTags: string[];
  visits: { created_at: string; outlet_id: string | null }[] | null;
  sends: WifiSend[];
  outletName: Map<string, string>;
  fmt: (iso: string, withTime?: boolean) => string;
  canEdit: boolean;
  upgradesReady: boolean;
  busy: boolean;
  onClose: () => void;
  onSend: () => void;
  onFlash: (t: string, tone?: "ok" | "bad") => void;
  onDelete: () => void;
}) {
  const router = useRouter();
  const [tags, setTags] = useState<string[]>(g.tags ?? []);
  const [note, setNote] = useState(g.note ?? "");
  const [newTag, setNewTag] = useState("");
  const [saving, start] = useTransition();
  const save = (nextTags: string[], nextNote: string) =>
    start(async () => {
      const r = await saveWifiGuestMeta(g.id, { tags: nextTags, note: nextNote });
      if (r.ok) router.refresh();
      else onFlash(r.error, "bad");
    });

  const timeline = [
    ...sends.map((s) => ({ kind: "offer" as const, at: s.created_at, s })),
    ...(visits ?? []).map((v) => ({ kind: "visit" as const, at: v.created_at, v })),
  ].sort((a, b) => b.at.localeCompare(a.at));

  return (
    <div className="wf-scrim" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <aside className="wf-drawer" aria-label={`${g.name ?? "Guest"} details`}>
        <div className="wf-dr-h">
          <span className="wf-av lg">{initials(g.name)}</span>
          <div>
            <b>{g.name || "No name"}</b>
            <small>
              +{g.mobile} · {g.visits >= VIP_VISITS ? "VIP" : g.visits > 1 ? "Returning" : "New"}
            </small>
          </div>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>
            <Icon name="close" size={16} />
          </button>
        </div>
        <div className="wf-dr-stats">
          <div>
            <b>{g.visits}</b>
            <small>Visits</small>
          </div>
          <div>
            <b>{fmt(g.last_seen)}</b>
            <small>Last visit</small>
          </div>
          <div>
            <b className={g.consent_offers ? "wf-yes" : "wf-no"}>{g.consent_offers ? "Yes" : "No"}</b>
            <small>Offers</small>
          </div>
        </div>
        {upgradesReady && (
          <>
            <section>
              <h4>Tags</h4>
              <div className="wf-tagrow">
                {Array.from(new Set([...allTags, ...tags])).map((t) => {
                  const on = tags.includes(t);
                  return (
                    <button
                      type="button"
                      key={t}
                      className={`wf-tagb${on ? " on" : ""}`}
                      disabled={!canEdit || saving}
                      onClick={() => {
                        const next = on ? tags.filter((x) => x !== t) : [...tags, t];
                        setTags(next);
                        save(next, note);
                      }}
                    >
                      {on && <Icon name="check" size={11} />}
                      {t}
                    </button>
                  );
                })}
              </div>
              {canEdit && (
                <form
                  className="wf-newtag"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const t = newTag.trim().slice(0, 30);
                    if (!t || tags.includes(t)) return setNewTag("");
                    const next = [...tags, t];
                    setTags(next);
                    setNewTag("");
                    save(next, note);
                  }}
                >
                  <input type="text" value={newTag} onChange={(e) => setNewTag(e.target.value)} maxLength={30} placeholder="New tag, e.g. Gym crowd" aria-label="New tag" disabled={saving} />
                  <button type="submit" className="btn btn-secondary btn-sm" disabled={!newTag.trim() || saving}>
                    <Icon name="plus" size={13} /> Add
                  </button>
                </form>
              )}
            </section>
            <section>
              <h4>Note</h4>
              <textarea
                className="wf-note-in"
                rows={2}
                maxLength={500}
                value={note}
                disabled={!canEdit}
                placeholder="e.g. Likes oat milk, sits by the window"
                onChange={(e) => setNote(e.target.value)}
                onBlur={() => note !== (g.note ?? "") && (save(tags, note), onFlash("Note saved"))}
              />
            </section>
          </>
        )}
        <section>
          <h4>Details</h4>
          <dl className="wf-kv">
            <dt>E-mail</dt>
            <dd>{g.email || "—"}</dd>
            <dt>Birthday</dt>
            <dd>{g.birthday || "—"}</dd>
            <dt>First visit</dt>
            <dd>{fmt(g.first_seen)}</dd>
          </dl>
        </section>
        {Object.keys(g.answers ?? {}).length > 0 && (
          <section>
            <h4>Form answers</h4>
            <dl className="wf-kv stack">
              {Object.entries(g.answers).map(([k, a]) => (
                <div key={k}>
                  <dt>{a.label}</dt>
                  <dd>{a.value}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}
        <section>
          <h4>Timeline</h4>
          {visits === null ? (
            <div className="wf-empty">Loading…</div>
          ) : timeline.length === 0 ? (
            <div className="wf-empty">Nothing saved yet.</div>
          ) : (
            <ul className="wf-tl">
              {timeline.map((x) =>
                x.kind === "offer" ? (
                  <li className="offer" key={`o-${x.s.id}`}>
                    <i />
                    <div>
                      <b>Offer sent: {x.s.offer_name}</b>
                      <small>
                        {fmt(x.s.created_at, true)} · code <span className="wf-code">{x.s.code}</span>
                        {x.s.status === "used" ? " · used" : ""}
                      </small>
                    </div>
                    {canEdit && (
                      <button
                        type="button"
                        className={`btn btn-sm ${x.s.status === "used" ? "btn-secondary" : "btn-ghost"}`}
                        onClick={async () => {
                          const r = await markWifiSendUsed(x.s.id, x.s.status !== "used");
                          if (r.ok) {
                            onFlash(r.message ?? "Saved");
                            router.refresh();
                          } else onFlash(r.error, "bad");
                        }}
                      >
                        {x.s.status === "used" ? "Used ✓" : "Mark used"}
                      </button>
                    )}
                  </li>
                ) : (
                  <li className="visit" key={`v-${x.v.created_at}`}>
                    <i />
                    <div>
                      <b>WiFi visit · {outletName.get(x.v.outlet_id ?? "") ?? "Store removed"}</b>
                      <small>{fmt(x.v.created_at, true)}</small>
                    </div>
                  </li>
                ),
              )}
            </ul>
          )}
        </section>
        {canEdit && (
          <section className="wf-dr-acts">
            <button type="button" className="btn btn-primary btn-block" disabled={!g.consent_offers || !upgradesReady} onClick={onSend}>
              <Icon name="send" size={14} /> Send an offer
            </button>
            {!g.consent_offers && <small className="wf-note">This guest didn&apos;t allow offers, so you can&apos;t message them.</small>}
            <button type="button" className="btn btn-outline-danger btn-block" disabled={busy} onClick={onDelete}>
              <Icon name="trash" size={14} /> Delete this guest&apos;s data
            </button>
          </section>
        )}
      </aside>
    </div>
  );
}

// "New group": conditions (every one in a box must match) and OR boxes (another way in), with a live count.
function SegmentBuilder({
  guests,
  outlets,
  rhythm,
  allTags,
  now,
  onClose,
  onSaved,
}: {
  guests: WifiGuest[];
  outlets: { id: string; name: string }[];
  rhythm: Record<string, GuestRhythm>;
  allTags: string[];
  now: number;
  onClose: () => void;
  onSaved: (id: string, message: string) => void;
}) {
  const fresh = (f: RuleField) => newRule(f, allTags[0] ?? "", outlets[0]?.id ?? "");
  const [name, setName] = useState("");
  const [groups, setGroups] = useState<GuestRule[][]>([[fresh("visits"), fresh("last")]]);
  const [consent, setConsent] = useState(true);
  const [error, setError] = useState("");
  const [busy, start] = useTransition();
  const fields = (Object.keys(RULE_FIELDS) as RuleField[]).filter((f) => f !== "outlet" || outlets.length > 1);

  const live = groups.filter((g) => g.length);
  const matched = guests.filter((g) => (!consent || g.consent_offers) && live.length > 0 && matchesGroups(g, live, rhythm[g.id], now));
  const withEmail = matched.filter((g) => !!g.email).length;
  const allowed = guests.filter((g) => g.consent_offers).length;
  const pct = allowed ? Math.round((matched.filter((g) => g.consent_offers).length / allowed) * 1000) / 10 : 0;

  const edit = (gi: number, ri: number, patch: Partial<GuestRule>) =>
    setGroups((gs) => gs.map((g, i) => (i !== gi ? g : g.map((r, j) => (j !== ri ? r : patch.f ? fresh(patch.f) : { ...r, ...patch })))));
  const remove = (gi: number, ri: number) => setGroups((gs) => gs.map((g, i) => (i === gi ? g.filter((_, j) => j !== ri) : g)).filter((g, i) => g.length || i === 0));

  return (
    <Modal open onClose={onClose} title="New group" wide>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!live.length) return setError("Add at least one condition.");
          start(async () => {
            const r = await saveWifiSegment({ name: name || "My group", min_visits: 1, away_days: 0, outlet_id: null, consent_only: consent, filters: { groups: live } });
            if (r.ok) onSaved(r.id!, r.message ?? "Saved");
            else setError(r.error);
          });
        }}
      >
        <div className="field">
          <label htmlFor="wfs_name">Group name</label>
          <input id="wfs_name" type="text" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="e.g. Weekend regulars, Bandra" autoFocus />
        </div>
        {groups.map((grp, gi) => (
          <div key={gi}>
            {gi > 0 && <div className="wf-or">OR</div>}
            <div className="wf-rules">
              <div className="wf-rules-head">
                {gi ? "Or a guest matches all of these" : "A guest must match every condition below"}
                {gi > 0 && (
                  <button type="button" className="wf-link" onClick={() => setGroups((gs) => gs.filter((_, i) => i !== gi))}>
                    Remove
                  </button>
                )}
              </div>
              {grp.map((r, ri) => {
                const F = RULE_FIELDS[r.f];
                return (
                  <div className="wf-rule" key={ri}>
                    <select aria-label="Field" value={r.f} onChange={(e) => edit(gi, ri, { f: e.target.value as RuleField })}>
                      {fields.map((f) => (
                        <option key={f} value={f}>
                          {RULE_FIELDS[f].label}
                        </option>
                      ))}
                    </select>
                    <select aria-label="Operator" value={r.op} onChange={(e) => edit(gi, ri, { op: e.target.value })}>
                      {F.ops.map(([o, l]) => (
                        <option key={o} value={o}>
                          {l}
                        </option>
                      ))}
                    </select>
                    {F.kind === "num" ? (
                      <span className="wf-rule-num">
                        <input aria-label="Value" type="number" min={0} max={3650} value={r.v} onChange={(e) => edit(gi, ri, { v: e.target.value })} />
                        {F.unit && <small>{F.unit}</small>}
                      </span>
                    ) : (
                      <select aria-label="Value" value={r.v} onChange={(e) => edit(gi, ri, { v: e.target.value })}>
                        {(F.kind === "tag" ? allTags.map((t) => [t, t] as [string, string]) : F.kind === "outlet" ? outlets.map((o) => [o.id, o.name] as [string, string]) : (F.vals ?? [])).map(([v, l]) => (
                          <option key={v} value={v}>
                            {l}
                          </option>
                        ))}
                      </select>
                    )}
                    <button type="button" className="icon-btn" aria-label="Remove condition" onClick={() => remove(gi, ri)}>
                      <Icon name="close" size={14} />
                    </button>
                  </div>
                );
              })}
              {grp.length < MAX_RULES && (
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setGroups((gs) => gs.map((g, i) => (i === gi ? [...g, fresh("tag")] : g)))}>
                  <Icon name="plus" size={13} /> Add condition
                </button>
              )}
            </div>
          </div>
        ))}
        {groups.length < MAX_RULE_GROUPS && (
          <button type="button" className="btn btn-secondary btn-sm mt-8" onClick={() => setGroups((gs) => [...gs, [fresh("birthday")]])}>
            Add OR group
          </button>
        )}
        <label className="wf-dup mt-12">
          <span>Only guests who allowed offers</span>
          <button type="button" role="switch" aria-checked={consent} className={`wf-switch${consent ? " on" : ""}`} onClick={() => setConsent((v) => !v)} />
        </label>
        <div className="wf-est">
          <div>
            <b>{matched.length.toLocaleString("en-IN")}</b>
            <span>guests now</span>
          </div>
          <div>
            <b>{withEmail.toLocaleString("en-IN")}</b>
            <span>with email</span>
          </div>
          <div>
            <b>{pct}%</b>
            <span>of guests who allowed offers</span>
          </div>
        </div>
        <p className="wf-note">It updates by itself as guests come and go.</p>
        {error && <div className="form-err mt-8">{error}</div>}
        <div className="wf-modal-acts">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? "Saving…" : "Save group"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

// Add a tag to (or remove it from) the ticked guests. Pick one in use, or type a new one.
function TagModal({ mode, guests, allTags, onClose, onDone }: { mode: "add" | "remove"; guests: WifiGuest[]; allTags: string[]; onClose: () => void; onDone: (message: string) => void }) {
  const inUse = mode === "remove" ? allTags.filter((t) => guests.some((g) => (g.tags ?? []).includes(t))) : allTags;
  const [tag, setTag] = useState("");
  const [typed, setTyped] = useState("");
  const [error, setError] = useState("");
  const [busy, start] = useTransition();
  const chosen = (typed.trim() || tag).trim();
  const n = guests.length;
  return (
    <Modal open onClose={onClose} title={mode === "add" ? `Add a tag to ${n} guest${n === 1 ? "" : "s"}` : `Remove a tag from ${n} guest${n === 1 ? "" : "s"}`}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!chosen) return setError(mode === "add" ? "Pick a tag or type a new one." : "Pick the tag to remove.");
          start(async () => {
            const r = await tagWifiGuests({ guestIds: guests.map((g) => g.id), tag: chosen, remove: mode === "remove" });
            if (r.ok) onDone(r.message ?? "Saved");
            else setError(r.error);
          });
        }}
      >
        {inUse.length > 0 ? (
          <div className="wf-tagrow mb-12">
            {inUse.map((t) => (
              <button type="button" key={t} className={`wf-tagb${tag === t && !typed ? " on" : ""}`} onClick={() => (setTag(t), setTyped(""), setError(""))}>
                {tag === t && !typed && <Icon name="check" size={11} />}
                {t}
              </button>
            ))}
          </div>
        ) : (
          <p className="wf-note">None of these guests has a tag yet.</p>
        )}
        {mode === "add" && (
          <div className="field">
            <label htmlFor="wft_new">Or a new tag</label>
            <input id="wft_new" type="text" value={typed} onChange={(e) => (setTyped(e.target.value), setError(""))} maxLength={30} placeholder="e.g. Morning regulars" autoFocus />
            <div className="hint">You can use it later to filter guests and to pick who gets a loyalty coupon.</div>
          </div>
        )}
        {error && <div className="form-err mt-8">{error}</div>}
        <div className="wf-modal-acts">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy || !chosen}>
            {busy ? "Saving…" : mode === "add" ? `Add${chosen ? ` "${chosen}"` : " tag"}` : `Remove${chosen ? ` "${chosen}"` : " tag"}`}
          </button>
        </div>
      </form>
    </Modal>
  );
}

// The filters picked on the page, saved as a group that updates by itself.
function SaveFilterGroup({ filter, outlet, outletLabel, count, onClose, onSaved }: { filter: GuestFilter; outlet: string | null; outletLabel: string | null; count: number; onClose: () => void; onSaved: (id: string, message: string) => void }) {
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [busy, start] = useTransition();
  return (
    <Modal open onClose={onClose} title="Save as a group">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            const r = await saveWifiSegment({ name: name || "My group", min_visits: 1, away_days: 0, outlet_id: outlet, consent_only: false, filters: filter });
            if (r.ok) onSaved(r.id!, r.message ?? "Saved");
            else setError(r.error);
          });
        }}
      >
        <div className="field">
          <label htmlFor="wfg_name">Group name</label>
          <input id="wfg_name" type="text" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="e.g. Weekend regulars" autoFocus />
        </div>
        <p className="wf-note">
          {filterText(filter)}
          {outletLabel ? ` · ${outletLabel}` : ""}. <b>{count}</b> guest{count === 1 ? "" : "s"} today; the group updates by itself as guests come and go.
        </p>
        {error && <div className="form-err mt-8">{error}</div>}
        <div className="wf-modal-acts">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? "Saving…" : "Save group"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function RedeemModal({ onClose, onDone }: { onClose: () => void; onDone: (message: string) => void }) {
  const [code, setCode] = useState("");
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, start] = useTransition();
  return (
    <Modal open onClose={onClose} title="Check an offer code">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            const r = await redeemWifiCode(code);
            setResult(r.ok ? { ok: true, text: r.message ?? "Valid" } : { ok: false, text: r.error });
            if (r.ok) {
              setCode("");
              onDone(r.message ?? "Marked as used");
            }
          });
        }}
      >
        <div className="field">
          <label htmlFor="wfr_code">Code the guest shows you</label>
          <input id="wfr_code" type="text" value={code} onChange={(e) => (setCode(e.target.value.toUpperCase()), setResult(null))} maxLength={24} placeholder="e.g. MISS-7KQ4" autoFocus autoComplete="off" />
          <div className="hint">A valid code is marked as used, so it can&apos;t be used twice.</div>
        </div>
        {result && <div className={result.ok ? "wf-redeem ok" : "form-err"}>{result.text}</div>}
        <div className="wf-modal-acts">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Close
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy || code.trim().length < 4}>
            {busy ? "Checking…" : "Check code"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
