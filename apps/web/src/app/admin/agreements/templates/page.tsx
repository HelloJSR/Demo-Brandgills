import { AdminFormPage } from "@/components/admin/AdminFormPage";
import { AgreementTemplatesForm } from "@/components/admin/AgreementTemplatesForm";
import { getPlatformSettings } from "@/lib/platform-settings";
import { agreementTemplatesOf } from "@/lib/agreement-template";
import { savePlatformSettings } from "@/app/admin/settings/actions";

// Admin → Agreement Templates: the text every new agreement starts from.
export default async function AgreementTemplatesPage() {
  const settings = await getPlatformSettings();
  return (
    <AdminFormPage
      backHref="/admin/agreements"
      backLabel="Agreements"
      title="Agreement Templates"
      description="Write the agreement once. Every new agreement starts from this text, and you decide which parts a brand may change. Agreements already sent or signed stay as they are."
      icon="agreement"
    >
      <AgreementTemplatesForm saved={agreementTemplatesOf(settings)} action={savePlatformSettings.bind(null, "agreements")} />
    </AdminFormPage>
  );
}
