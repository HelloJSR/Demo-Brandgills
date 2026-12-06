"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icons/Icon";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { bulkUserAction, type BulkAction, type BulkResult } from "@/app/admin/users/bulk-actions";

// Admin → Users: act on every ticked user at once. The tick boxes are in the
// table (input[data-bulk], rendered by AdminUsersView, UserSegmentPage and the
// Duplicate Accounts page); this bar counts them.

const ACTIONS: { value: BulkAction | ""; label: string }[] = [
  { value: "", label: "Choose an action" },
  { value: "approve", label: "Approve" },
  { value: "reactivate", label: "Reactivate" },
  { value: "suspend", label: "Suspend" },
  { value: "deactivate", label: "Deactivate" },
  { value: "assign_plan", label: "Give a membership plan" },
  { value: "remove_plan", label: "Remove membership plan" },
  { value: "add_credits", label: "Add credits" },
  { value: "verify", label: "Creators: give verified badge" },
  { value: "unverify", label: "Creators: remove verified badge" },
  { value: "feature", label: "Creators: feature in discovery" },
  { value: "unfeature", label: "Creators: stop featuring" },
  { value: "show_profile", label: "Creators: show in discovery" },
  { value: "hide_profile", label: "Creators: hide from discovery" },
  { value: "delete", label: "Delete accounts" },
];

const boxes = () => Array.from(document.querySelectorAll<HTMLInputElement>("input[data-bulk]"));
/** One box per user: a user can be listed twice (e.g. in two duplicate groups). */
const perUser = (list: HTMLInputElement[]) => [...new Map(list.map((b) => [b.value, b])).values()];

/** "2 Active · 1 Deactivated" from the ticked rows' data-* settings. */
function tally(list: HTMLInputElement[], key: "status" | "plan" | "type"): { label: string; n: number }[] {
  const counts = new Map<string, number>();
  for (const b of list) {
    const v = b.dataset[key];
    if (v) counts.set(v, (counts.get(v) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([label, n]) => ({ label, n }));
}

export function BulkUsersBar({ plans }: { plans: { id: string; name: string }[] }) {
  const router = useRouter();
  const [count, setCount] = useState(0);
  const [total, setTotal] = useState(0);
  const [action, setAction] = useState<BulkAction | "">("");
  const [reason, setReason] = useState("");
  const [planId, setPlanId] = useState("");
  const [grant, setGrant] = useState(false);
  const [amount, setAmount] = useState("");
  const [confirm, setConfirm] = useState("");
  const [result, setResult] = useState<BulkResult>(undefined);
  const [pending, start] = useTransition();

  const [summary, setSummary] = useState<{ title: string; items: { label: string; n: number }[] }[]>([]);

  const recount = useCallback(() => {
    const all = perUser(boxes());
    const ticked = all.filter((b) => b.checked);
    setTotal(all.length);
    setCount(ticked.length);
    // What the ticked users have now, so the admin can check before applying.
    setSummary(
      [
        { title: "Type", items: tally(ticked, "type") },
        { title: "Status", items: tally(ticked, "status") },
        { title: "Plan", items: tally(ticked, "plan") },
      ].filter((g) => g.items.length > 0),
    );
  }, []);

  useEffect(() => {
    const onChange = (e: Event) => {
      const box = e.target as HTMLInputElement;
      if (!box.matches?.("input[data-bulk]")) return;
      // The same user listed twice: tick or untick every box of theirs.
      boxes().forEach((b) => {
        if (b !== box && b.value === box.value) b.checked = box.checked;
      });
      recount();
    };
    document.addEventListener("change", onChange);
    // The table re-renders after filters / paging: count again.
    const obs = new MutationObserver(recount);
    const table = document.querySelector(".table-wrap");
    if (table) obs.observe(table, { childList: true, subtree: true });
    const t = setTimeout(recount, 0);
    return () => {
      document.removeEventListener("change", onChange);
      obs.disconnect();
      clearTimeout(t);
    };
  }, [recount]);

  const setAll = (on: boolean) => {
    boxes().forEach((b) => (b.checked = on));
    recount();
  };

  const needs = {
    reason: action === "suspend" || action === "deactivate" || action === "add_credits",
    plan: action === "assign_plan",
    amount: action === "add_credits",
    confirm: action === "delete",
  };
  const ready =
    count > 0 &&
    !!action &&
    (action !== "suspend" || reason.trim() !== "") &&
    (!needs.plan || planId !== "") &&
    (!needs.amount || (Number(amount) > 0 && reason.trim() !== "")) &&
    (!needs.confirm || confirm.trim().toUpperCase() === "DELETE");

  function apply() {
    if (!ready || !action) return;
    const ids = perUser(boxes().filter((b) => b.checked)).map((b) => b.value);
    const fd = new FormData();
    fd.set("reason", reason);
    fd.set("plan_id", planId);
    if (grant) fd.set("grant_credits", "on");
    fd.set("amount", amount);
    fd.set("confirm", confirm);
    setResult(undefined);
    start(async () => {
      const res = await bulkUserAction(ids, action, fd).catch(() => ({ error: "Couldn't reach BrandGills. Try again." }) as BulkResult);
      setResult(res);
      if (res && !res.error) {
        setAll(false);
        setConfirm("");
        setReason("");
        setAmount("");
        router.refresh();
      }
    });
  }

  return (
    <div className={`bub${count ? " on" : ""}`} role="region" aria-label="Bulk actions">
      <div className="bub-row">
        {count === 0 ? (
          <span className="bub-hint">
            <Icon name="check" size={13} /> Tick users to change many at once
          </span>
        ) : (
          <b className="bub-count">{count} selected</b>
        )}
        {total > 0 && count < total && (
          <button type="button" className="bub-link" onClick={() => setAll(true)}>
            Select all {total} on this page
          </button>
        )}
        {count > 0 && (
          <button type="button" className="bub-link" onClick={() => setAll(false)}>
            Clear
          </button>
        )}
        {count > 0 && (
          <div className="bub-controls">
            <div className="bub-select">
              <CustomSelect
                value={action}
                onChange={(v) => {
                  setAction(v as BulkAction | "");
                  setResult(undefined);
                }}
                options={ACTIONS}
                ariaLabel="Bulk action"
              />
            </div>
            {needs.plan && (
              <div className="bub-select">
                <CustomSelect value={planId} onChange={setPlanId} options={[{ value: "", label: "Choose a plan" }, ...plans.map((p) => ({ value: p.id, label: p.name }))]} ariaLabel="Plan" />
              </div>
            )}
            {needs.plan && (
              <label className="bub-check">
                <input type="checkbox" checked={grant} onChange={(e) => setGrant(e.target.checked)} /> Also add its credits
              </label>
            )}
            {needs.amount && <input className="bub-input bub-num" type="number" min="1" step="1" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Credits" aria-label="Credits to add" />}
            {needs.reason && (
              <input
                className="bub-input"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={action === "suspend" ? "Reason (shown to the users)" : action === "add_credits" ? "Reason" : "Reason (optional)"}
                aria-label="Reason"
              />
            )}
            <button type="button" className={`btn btn-sm ${action === "delete" ? "btn-danger" : "btn-gold"}`} onClick={apply} disabled={!ready || pending}>
              {pending ? "Applying…" : action === "delete" ? `Delete ${count}` : `Apply to ${count}`}
            </button>
          </div>
        )}
      </div>

      {count > 0 && summary.length > 0 && (
        <div className="bub-summary" aria-label="Settings of the selected users">
          {summary.map((g) => (
            <span key={g.title} className="bub-sum-group">
              <i>{g.title}</i>
              {g.items.map((it) => (
                <em key={it.label}>
                  {it.label} <b>{it.n}</b>
                </em>
              ))}
            </span>
          ))}
        </div>
      )}

      {count > 0 && action === "delete" && (
        <div className="bub-danger" role="alert">
          <Icon name="warning" size={16} />
          <div>
            <b>
              Delete {count} account{count === 1 ? "" : "s"} for good?
            </b>
            <span>Their login, profile, campaigns, collaborations, chats, reviews and wallet history are removed. This can&apos;t be undone. Users with money in their wallet are skipped. To only block access, use Deactivate instead.</span>
            <input className="bub-input" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="Type DELETE to confirm" aria-label="Type DELETE to confirm" />
          </div>
        </div>
      )}

      {result && (
        <div className={`bub-result${result.error ? " err" : ""}`} role="status">
          {result.error ?? result.message}
          {result.skipped && result.skipped.length > 0 && (
            <ul>
              {result.skipped.map((s, i) => (
                <li key={i}>
                  <b>{s.name}</b>: skipped, {s.why}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
