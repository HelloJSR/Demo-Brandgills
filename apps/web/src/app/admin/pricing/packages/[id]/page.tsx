import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { AdminFormPage } from "@/components/admin/AdminFormPage";
import { ActionForm } from "@/components/admin/ActionForm";
import { StatusBadge } from "@/components/admin/AdminUi";
import { fmtAdmin } from "@/lib/format";
import { PackageFields, type PackageRow } from "../../fields";
import { saveCreditPackage } from "../../actions";

export default async function EditCreditPackagePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data } = await supabase.from("credit_packages").select("id, label, credits, price_inr, tag, active, sort_order").eq("id", id).maybeSingle();
  if (!data) notFound();
  const pkg = data as PackageRow;

  return (
    <AdminFormPage
      backHref="/admin/pricing"
      backLabel="Credits & Commission"
      title={`Edit “${pkg.label}”`}
      description="Changes apply to new purchases only — credits already bought are not affected."
      icon="target"
      meta={
        <>
          <StatusBadge tone={pkg.active ? "success" : "neutral"}>{pkg.active ? "Active" : "Hidden"}</StatusBadge>
          <span>
            {pkg.credits} credits · {fmtAdmin(Number(pkg.price_inr))} · {fmtAdmin(Number(pkg.price_inr) / pkg.credits)} per credit
          </span>
        </>
      }
    >
      <ActionForm action={saveCreditPackage.bind(null, pkg.id)} submitLabel="Save changes" redirectTo="/admin/pricing" cancelHref="/admin/pricing">
        <PackageFields pkg={pkg} />
      </ActionForm>
    </AdminFormPage>
  );
}
