import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { AdminFormPage } from "@/components/admin/AdminFormPage";
import { ActionForm } from "@/components/admin/ActionForm";
import { StatusBadge } from "@/components/admin/AdminUi";
import { isUuid } from "@/lib/admin/data";
import type { Coupon } from "@/lib/coupons";
import type { CouponPlanOption } from "@/components/admin/CouponAudienceFields";
import { CouponFields } from "../fields";
import { saveCoupon } from "../actions";

export default async function EditCouponPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const supabase = await createClient();
  const [{ data }, { data: plans }] = await Promise.all([supabase.from("membership_coupons").select("*").eq("id", id).maybeSingle(), supabase.from("membership_plans").select("id, name, audience, price_inr, active").order("sort_order")]);
  if (!data) notFound();
  const coupon = { ...data, audiences: data.audiences ?? [], plan_ids: data.plan_ids ?? [] } as Coupon;

  return (
    <AdminFormPage
      backHref="/admin/coupons"
      backLabel="Membership Coupons"
      title={`Edit ${coupon.code}`}
      description="Changes apply to new purchases. Memberships already bought keep their discount."
      icon="loyalty"
      meta={
        <>
          <StatusBadge tone={coupon.active ? "success" : "neutral"}>{coupon.active ? "Active" : "Paused"}</StatusBadge>
          <span>
            Used {coupon.redeemed_count} time{coupon.redeemed_count === 1 ? "" : "s"}
          </span>
        </>
      }
    >
      <ActionForm action={saveCoupon.bind(null, coupon.id)} submitLabel="Save changes" redirectTo="/admin/coupons" cancelHref="/admin/coupons">
        <CouponFields coupon={coupon} plans={(plans ?? []) as CouponPlanOption[]} />
      </ActionForm>
    </AdminFormPage>
  );
}
