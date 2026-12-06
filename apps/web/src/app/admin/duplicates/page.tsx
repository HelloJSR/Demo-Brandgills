import Link from "next/link";
import { PageHeader } from "@/components/ui/PageHeader";
import { Icon } from "@/components/icons/Icon";
import { FilterBar, StatusBadge } from "@/components/admin/AdminUi";
import { createAdminClient } from "@/lib/supabase/admin";
import { mobileDigits } from "@/lib/mobile";
import { ACCOUNT_STATUS_LABEL, ACCOUNT_STATUS_TONE, displayName } from "@/lib/admin/data";
import { fmtDate } from "@/lib/format";
import type { AccountStatus } from "@brandgills/shared";
import { BulkUsersBar } from "@/components/admin/BulkUsersBar";
import { isTrialPlanName } from "@/lib/trial";

// One creator identity = one BrandGills account. This lists every place two
// or more accounts share the same identity signal — the same social handle,
// the same platform account id, or the same mobile number — so an admin can
// review them and suspend, deactivate or delete the extras: tick them and use
// the bulk bar, or open the account (Users → account → Manage).

interface Person {
  id: string;
  full_name: string | null;
  business_name: string | null;
  username: string | null;
  account_type: string;
  status: AccountStatus;
  membership_plan: string | null;
  created_at: string;
}
interface Group {
  kind: "Social handle" | "Platform account" | "Mobile number";
  label: string;
  people: Person[];
}

type Search = { q?: string; kind?: string; type?: string; status?: string };

export default async function AdminDuplicatesPage({ searchParams }: { searchParams: Promise<Search> }) {
  const params = await searchParams;
  const admin = createAdminClient();

  const [{ data: socials }, { data: profiles }, { data: planRows }] = await Promise.all([
    admin.from("social_accounts").select("creator_id, platform, handle, handle_key, platform_account_id").limit(20000),
    admin.from("profiles").select("id, full_name, business_name, username, mobile, account_type, status, membership_plan, created_at").limit(20000),
    admin.from("membership_plans").select("id, name").eq("active", true).order("sort_order"),
  ]);
  // Plans for the bulk bar's "Give a membership plan".
  const plans = ((planRows ?? []) as { id: string; name: string }[]).filter((p) => !isTrialPlanName(p.name));
  const byId = new Map((profiles ?? []).map((p) => [p.id, p as Person & { mobile: string | null }]));

  const groups: Group[] = [];
  const collect = (kind: Group["kind"], label: string, ids: Set<string>) => {
    if (ids.size < 2) return;
    const people = Array.from(ids)
      .map((id) => byId.get(id))
      .filter((p): p is Person & { mobile: string | null } => !!p);
    if (people.length >= 2) groups.push({ kind, label, people });
  };

  // Same social handle / same platform account on different accounts.
  const handleMap = new Map<string, { label: string; ids: Set<string> }>();
  const accountMap = new Map<string, { label: string; ids: Set<string> }>();
  for (const s of (socials ?? []) as { creator_id: string; platform: string; handle: string | null; handle_key: string | null; platform_account_id: string | null }[]) {
    if (s.handle_key) {
      const k = `${s.platform}|${s.handle_key}`;
      const e = handleMap.get(k) ?? { label: `${s.platform} · ${s.handle ?? s.handle_key}`, ids: new Set<string>() };
      e.ids.add(s.creator_id);
      handleMap.set(k, e);
    }
    if (s.platform_account_id) {
      const k = `${s.platform}|${s.platform_account_id}`;
      const e = accountMap.get(k) ?? { label: `${s.platform} · id ${s.platform_account_id}`, ids: new Set<string>() };
      e.ids.add(s.creator_id);
      accountMap.set(k, e);
    }
  }
  for (const e of handleMap.values()) collect("Social handle", e.label, e.ids);
  for (const e of accountMap.values()) collect("Platform account", e.label, e.ids);

  // Same mobile number (compared by its last 9 digits).
  const mobileMap = new Map<string, Set<string>>();
  for (const p of byId.values()) {
    const d = mobileDigits(p.mobile);
    if (d.length < 7) continue;
    const k = d.slice(-9);
    const ids = mobileMap.get(k) ?? new Set<string>();
    ids.add(p.id);
    mobileMap.set(k, ids);
  }
  for (const [k, ids] of mobileMap) collect("Mobile number", `…${k}`, ids);

  const involved = new Set(groups.flatMap((g) => g.people.map((p) => p.id)));
  const count = (kind: Group["kind"]) => groups.filter((g) => g.kind === kind).length;

  // Filters: a name / username / handle, what they share, account type, account status.
  const q = (params.q ?? "").trim().toLowerCase();
  const KIND_KEY: Record<Group["kind"], string> = { "Social handle": "handle", "Platform account": "account", "Mobile number": "mobile" };
  const shown = groups.filter((g) => {
    if (params.kind && KIND_KEY[g.kind] !== params.kind) return false;
    if (params.type && !g.people.some((p) => p.account_type === params.type)) return false;
    if (params.status && !g.people.some((p) => p.status === params.status)) return false;
    if (q && !`${g.label} ${g.people.map((p) => `${displayName(p)} ${p.username ?? ""}`).join(" ")}`.toLowerCase().includes(q)) return false;
    return true;
  });

  return (
    <div>
      <PageHeader title="Duplicate Accounts" sub="Accounts that share a social handle, platform account or mobile number — one creator should have one BrandGills account." />

      <div className="dup-summary">
        <div className={`dup-stat${groups.length ? " hot" : ""}`}>
          <b>{groups.length}</b>
          <span>Possible duplicate groups</span>
        </div>
        <div className="dup-stat">
          <b>{involved.size}</b>
          <span>Accounts involved</span>
        </div>
        <div className="dup-stat">
          <b>{count("Social handle") + count("Platform account")}</b>
          <span>Shared social channels</span>
        </div>
        <div className="dup-stat">
          <b>{count("Mobile number")}</b>
          <span>Shared mobile numbers</span>
        </div>
      </div>

      {groups.length === 0 ? (
        <div className="dup-clear">
          <Icon name="shield" size={28} />
          <b>No duplicate accounts found</b>
          <p>Every social handle, platform account and mobile number belongs to a single account.</p>
        </div>
      ) : (
        <>
          <FilterBar
            basePath="/admin/duplicates"
            values={{ q: params.q, kind: params.kind, type: params.type, status: params.status }}
            search={{ placeholder: "Search name, username, handle or number" }}
            selects={[
              {
                name: "kind",
                label: "Shared",
                options: [
                  { value: "handle", label: "Social handle" },
                  { value: "account", label: "Platform account" },
                  { value: "mobile", label: "Mobile number" },
                ],
              },
              {
                name: "type",
                label: "Account",
                options: [
                  { value: "creator", label: "Creator" },
                  { value: "brand", label: "Brand" },
                  { value: "agency", label: "Agency" },
                  { value: "sales", label: "Sales" },
                ],
              },
              { name: "status", label: "Status", options: Object.entries(ACCOUNT_STATUS_LABEL).map(([value, label]) => ({ value, label: String(label) })) },
            ]}
            right={<span className="text-xs text-muted">{shown.length === groups.length ? `${groups.length} group${groups.length === 1 ? "" : "s"}` : `${shown.length} of ${groups.length} group${groups.length === 1 ? "" : "s"}`}</span>}
          />
          <div className="dup-bulk">
            <BulkUsersBar plans={plans} />
          </div>
          {shown.length === 0 && <p className="text-sm text-muted" style={{ padding: 16 }}>No group matches these filters.</p>}
          {shown.map((g, i) => (
          <section className="dup-group" key={i}>
            <div className="dup-group-head">
              <span className="dup-kind">{g.kind}</span>
              <span className="dup-key">{g.label}</span>
              <span className="text-xs text-muted">{g.people.length} accounts</span>
            </div>
            <div className="dup-people">
              {g.people
                .slice()
                .sort((a, b) => (a.created_at < b.created_at ? -1 : 1))
                .map((p, idx) => (
                  <div className="dup-person" key={p.id}>
                    <div className="dup-who">
                      {p.account_type !== "admin" && (
                        <input
                          type="checkbox"
                          className="bub-box"
                          data-bulk=""
                          data-type={p.account_type.charAt(0).toUpperCase() + p.account_type.slice(1)}
                          data-status={ACCOUNT_STATUS_LABEL[p.status] ?? p.status}
                          data-plan={p.membership_plan || "No plan"}
                          value={p.id}
                          aria-label={`Select ${displayName(p)}`}
                        />
                      )}
                    <div>
                      <b>{displayName(p)}</b> {idx === 0 && <span className="badge badge-neutral">Oldest</span>}
                      <small>
                        {p.username ? `@${p.username} · ` : ""}
                        {p.account_type} · joined {fmtDate(p.created_at)}
                      </small>
                    </div>
                    </div>
                    <div className="flex items-center gap-8">
                      <StatusBadge tone={ACCOUNT_STATUS_TONE[p.status] ?? "neutral"}>{ACCOUNT_STATUS_LABEL[p.status] ?? p.status}</StatusBadge>
                      <Link href={`/admin/users/${p.id}`} className="btn btn-secondary btn-sm">
                        Review &amp; act
                      </Link>
                    </div>
                  </div>
                ))}
            </div>
          </section>
          ))}
        </>
      )}
    </div>
  );
}
