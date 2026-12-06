import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/PageHeader";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { ActionForm } from "@/components/admin/ActionForm";
import { SectionCard } from "@/components/admin/AdminUi";
import { PersonCell } from "@/components/ui/cells";
import { Icon } from "@/components/icons/Icon";
import { EmptyState } from "@/components/ui/EmptyState";
import { accountLabel, displayName, getPhotosMap, sanitizeSearch } from "@/lib/admin/data";
import { getFeatured, featuredOrder, type FeaturedKind } from "@/lib/featured";
import { setFeaturedPlacement } from "../reviews/actions";
import type { AccountType } from "@brandgills/shared";

// Admin → Featured: the creators and brands the admin puts first. Featured
// creators lead the brands' Find Creators list; featured brands' campaigns lead
// the creators' Find Collaborations list. Position 1 shows first; featured
// without a position come after the numbered ones (lib/featured.ts).

type Search = { tab?: string; q?: string };
type Person = { id: string; account_type: AccountType; full_name: string | null; business_name: string | null; username: string | null; metadata: Record<string, unknown> | null; status: string };

const KIND: Record<FeaturedKind, { tab: string; title: string; one: string; types: AccountType[]; where: string }> = {
  creator: { tab: "creators", title: "Creators", one: "creator", types: ["creator"], where: "first in the brands' Find Creators list" },
  brand: { tab: "brands", title: "Brands / Agencies", one: "brand", types: ["brand", "agency"], where: "their campaigns first in the creators' Find Collaborations list" },
};

export default async function AdminFeaturedPage({ searchParams }: { searchParams: Promise<Search> }) {
  const params = await searchParams;
  const kind: FeaturedKind = params.tab === "brands" ? "brand" : "creator";
  const k = KIND[kind];
  const q = sanitizeSearch(params.q);
  const supabase = await createClient();

  const all = await getFeatured();
  const entries = [...all.values()];
  const mine = entries.filter((e) => e.kind === kind);
  const ids = mine.map((e) => e.id);

  // Search to add: accounts of this kind matching the name, not featured yet.
  let found: Person[] = [];
  if (q) {
    const { data } = await supabase
      .from("profiles")
      .select("id, account_type, full_name, business_name, username, metadata, status")
      .in("account_type", k.types)
      .or(`full_name.ilike.%${q}%,business_name.ilike.%${q}%,username.ilike.%${q}%,mobile.ilike.%${q}%`)
      .order("created_at", { ascending: false })
      .limit(12);
    found = ((data ?? []) as Person[]).filter((p) => !all.has(p.id));
  }
  const [{ data: people }, photos] = await Promise.all([
    ids.length ? supabase.from("profiles").select("id, account_type, full_name, business_name, username, metadata, status").in("id", ids) : Promise.resolve({ data: [] }),
    getPhotosMap([...ids, ...found.map((p) => p.id)]),
  ]);
  const byId = new Map(((people ?? []) as Person[]).map((p) => [p.id, p]));
  const rows = mine
    .filter((e) => byId.has(e.id))
    .sort((a, b) => featuredOrder(a) - featuredOrder(b) || displayName(byId.get(a.id)).localeCompare(displayName(byId.get(b.id))));

  const counts = { creator: entries.filter((e) => e.kind === "creator").length, brand: entries.filter((e) => e.kind === "brand").length };

  return (
    <div>
      <PageHeader title="Featured" sub="Creators and brands you put first. Position 1 shows first; featured without a position come after the numbered ones." />
      <div className="grid grid-2 mb-16">
        <MetricCard label="Featured creators" value={counts.creator} icon="creators" note="Lead Find Creators (brand panel)" />
        <MetricCard label="Featured brands" value={counts.brand} icon="brands" note="Lead Find Collaborations (creator panel)" />
      </div>

      <div className="aud-tabs" role="tablist" style={{ marginBottom: 16 }}>
        {(["creator", "brand"] as const).map((x) => (
          <Link key={x} href={`/admin/featured?tab=${KIND[x].tab}`} className={`aud-tab${x === kind ? " active" : ""}`} role="tab" aria-selected={x === kind}>
            <Icon name={x === "creator" ? "creators" : "brands"} size={14} /> {KIND[x].title} <span className="feat-count">{counts[x]}</span>
          </Link>
        ))}
      </div>

      <SectionCard title={`Add a featured ${k.one}`}>
        <form method="get" action="/admin/featured" className="feat-search">
          <input type="hidden" name="tab" value={k.tab} />
          <label className="aus-search">
            <Icon name="search" size={14} />
            <input name="q" defaultValue={q} placeholder={`Search ${k.one}s by name, username or mobile`} aria-label={`Search ${k.one}s`} />
          </label>
          <button type="submit" className="btn btn-secondary btn-sm">
            Search
          </button>
        </form>
        {q &&
          (found.length === 0 ? (
            <p className="text-sm text-muted" style={{ marginTop: 12 }}>
              No {k.one}s match “{q}” that aren&apos;t featured already.
            </p>
          ) : (
            <div className="feat-list" style={{ marginTop: 12 }}>
              {found.map((p) => (
                <div className="feat-row" key={p.id}>
                  <PersonCell href={`/admin/users/${p.id}`} name={displayName(p)} avatarUrl={photos.get(p.id)} sub={accountLabel(p)} />
                  <ActionForm action={setFeaturedPlacement.bind(null, p.id, kind, true)} submitLabel="Feature" submitClassName="btn btn-gold btn-sm" inline className="feat-pos-form">
                    <input name="position" type="number" min="1" max="999" step="1" placeholder="Position" className="admin-input-sm feat-pos" aria-label="Position (optional)" />
                  </ActionForm>
                </div>
              ))}
            </div>
          ))}
      </SectionCard>

      <SectionCard title={`Featured ${k.title.toLowerCase()} · ${rows.length}`}>
        <p className="text-xs text-muted mb-12">
          Shown {k.where}, with a Featured badge. Change a position and press Save; empty = after the numbered ones.
        </p>
        {rows.length === 0 ? (
          <EmptyState icon="star" title={`No featured ${k.one}s yet`} desc={`Search above to feature a ${k.one}, or tick them in All Users and choose Bulk → Feature.`} compact />
        ) : (
          <div className="feat-list">
            {rows.map((e, i) => {
              const p = byId.get(e.id)!;
              return (
                <div className="feat-row" key={e.id}>
                  <span className="feat-n">{i + 1}</span>
                  <PersonCell href={`/admin/users/${e.id}`} name={displayName(p)} avatarUrl={photos.get(e.id)} sub={`${accountLabel(p)}${p.status !== "active" ? ` · ${p.status.replace(/_/g, " ")}` : ""}`} />
                  <ActionForm action={setFeaturedPlacement.bind(null, e.id, kind, true)} submitLabel="Save" submitClassName="btn btn-secondary btn-sm" inline className="feat-pos-form">
                    <input name="position" type="number" min="1" max="999" step="1" defaultValue={e.rank ?? ""} placeholder="—" className="admin-input-sm feat-pos" aria-label={`Position of ${displayName(p)}`} />
                  </ActionForm>
                  <ActionForm action={setFeaturedPlacement.bind(null, e.id, kind, false)} submitLabel="Unfeature" submitClassName="btn btn-ghost btn-sm" confirmMessage={`Stop featuring ${displayName(p)}?`} inline />
                </div>
              );
            })}
          </div>
        )}
      </SectionCard>
    </div>
  );
}
