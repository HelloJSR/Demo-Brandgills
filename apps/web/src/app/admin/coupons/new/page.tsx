import { createClient } from "@/lib/supabase/server";
import { AdminFormPage } from "@/components/admin/AdminFormPage";
import { ActionForm } from "@/components/admin/ActionForm";
import type { CouponPlanOption } from "@/components/admin/CouponAudienceFields";
import { CouponFields } from "../fields";
import { saveCoupon } from "../actions";

export default async function NewCouponPage() {
  const { data: plans } = await (await createClient()).from("membership_plans").select("id, name, audience, price_inr, active").order("sort_order");
  return (
    <AdminFormPage backHref="/admin/coupons" backLabel="Membership Coupons" title="New coupon" description="Set the discount and who it is for. Members enter the code on the membership plans." icon="loyalty">
      <ActionForm action={saveCoupon.bind(null, null)} submitLabel="Create coupon" redirectTo="/admin/coupons" cancelHref="/admin/coupons">
        <CouponFields plans={(plans ?? []) as CouponPlanOption[]} />
      </ActionForm>
    </AdminFormPage>
  );
}
