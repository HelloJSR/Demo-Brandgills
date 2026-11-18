import Link from "next/link";
import { requireRole } from "@/lib/auth/require-role";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPlatformSettings } from "@/lib/platform-settings";
import { PageHeader } from "@/components/ui/PageHeader";
import { SectionCard, StatusBadge } from "@/components/admin/AdminUi";
import { ChangePasswordCard } from "@/components/account/ChangePasswordCard";
import { SalesProfileForm } from "@/components/sales/SalesProfileForm";
import { ENGAGEMENTS, type Engagement } from "@/lib/sales-agents";
import { fmtDate } from "@/lib/format";
import { Icon } from "@/components/icons/Icon";
import "../../sales-team.css";

// Sales → My Profile: the member's own details (they fill them in and edit them),
// plus what BrandGills manages (code, commission, sponsor …). Payouts have their own page.
export default async function SalesProfilePage() {
  const me = await requireRole("sales");
  const service = createAdminClient();
  const [settings, { data: sponsor }, { data: auth }, { data: det }] = await Promise.all([
    getPlatformSettings(),
    me.referred_by ? service.from("profiles").select("full_name, business_name, referral_code, account_type").eq("id", me.referred_by).maybeSingle() : Promise.resolve({ data: null }),
    service.auth.admin.getUserById(me.id),
    // Missing table (migration 0064 not run yet) just means empty fields.
    service.from("sales_agent_details").select("*").eq("profile_id", me.id).maybeSingle(),
  ]);
  const pct = me.sales_commission_pct ?? settings.sales.default_commission_pct;
  const d = (det ?? {}) as Record<string, unknown>;
  const s = (k: string) => (typeof d[k] === "string" ? (d[k] as string) : "");

  return (
    <div>
      <PageHeader title="My Profile" sub="Your details as a BrandGills Business Consultant. Keep them up to date so BrandGills and your team can reach you." />
      <div className="adm-grid adm-grid-2-1">
        <SalesProfileForm
          initial={{
            fullName: me.full_name ?? "",
            email: auth.user?.email ?? "",
            mobile: me.mobile ?? "",
            photoUrl: s("photo_url") || null,
            dob: s("date_of_birth"),
            gender: s("gender"),
            line1: s("address_line1"),
            line2: s("address_line2"),
            country: s("country") || me.country || "",
            state: s("state"),
            city: s("city"),
            postal: s("postal_code"),
            experience: s("experience"),
            languages: Array.isArray(d.languages) ? (d.languages as string[]) : [],
            emergencyName: s("emergency_name"),
            emergencyRelation: s("emergency_relation"),
            emergencyPhone: s("emergency_phone"),
          }}
        />
        <div>
          <SectionCard title="Your account">
            <ul className="sp-rules">
              <li>
                <span>Role</span>
                <b>BBC - BrandGills Business Consultant</b>
              </li>
              <li>
                <span>Referral code</span>
                <b>{me.referral_code ?? "Pending"}</b>
              </li>
              <li>
                <span>Your commission</span>
                <b>
                  {pct}%{me.sales_commission_pct == null ? " (standard)" : ""}
                </b>
              </li>
              <li>
                <span>Sponsor</span>
                <b>{sponsor && sponsor.account_type === "sales" ? `${sponsor.full_name || sponsor.business_name} (${sponsor.referral_code ?? "—"})` : "None — top of the tree"}</b>
              </li>
              {s("territory") && (
                <li>
                  <span>Territory</span>
                  <b>{s("territory")}</b>
                </li>
              )}
              {s("engagement") && s("engagement") in ENGAGEMENTS && (
                <li>
                  <span>Engagement</span>
                  <b>{ENGAGEMENTS[s("engagement") as Engagement]}</b>
                </li>
              )}
              <li>
                <span>Status</span>
                <StatusBadge tone={me.status === "active" ? "success" : "neutral"}>{me.status}</StatusBadge>
              </li>
              <li>
                <span>Member since</span>
                <b>{fmtDate(s("joining_date") || me.created_at)}</b>
              </li>
            </ul>
            <p className="text-xs text-muted mt-12">Your commission, sponsor and territory are set by BrandGills.</p>
            <Link href="/sales/payouts" className="btn btn-secondary btn-sm mt-12">
              <Icon name="wallet" size={13} /> Payouts &amp; bank details
            </Link>
          </SectionCard>
          <ChangePasswordCard />
        </div>
      </div>
    </div>
  );
}
