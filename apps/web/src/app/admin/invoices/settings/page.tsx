import { AdminFormPage } from "@/components/admin/AdminFormPage";
import { InvoiceSettingsForm } from "@/components/admin/InvoiceSettingsForm";
import { getPlatformSettings } from "@/lib/platform-settings";
import { COMPANY_FALLBACK, cleanInvoiceFormat } from "@/lib/invoice-format";
import { DEFAULT_INVOICE_FORMAT, type InvoiceFormat } from "@brandgills/shared";
import { savePlatformSettings } from "@/app/admin/settings/actions";

// Admin → Finance → Invoices → Invoice Settings: what every invoice shows,
// with changes per country. Used by Billing, the PDF and the payment e-mail.
export default async function InvoiceSettingsPage() {
  const settings = await getPlatformSettings();
  const format: InvoiceFormat = { ...DEFAULT_INVOICE_FORMAT, ...cleanInvoiceFormat(settings.invoice?.format) };
  const countries: Record<string, Partial<InvoiceFormat>> = {};
  for (const [code, own] of Object.entries(settings.invoice?.countries ?? {})) countries[code] = cleanInvoiceFormat(own);
  const b = settings.billing;
  return (
    <AdminFormPage
      backHref="/admin/invoices"
      backLabel="Invoices"
      title="Invoice Settings"
      description="Choose what every invoice shows. Set one default, then change anything for a single country when its rules are different."
      icon="list"
    >
      <InvoiceSettingsForm
        saved={{ format, countries }}
        fallback={{ company: b.company_name || COMPANY_FALLBACK, address: b.address || "", taxNo: b.tax_id || "" }}
        action={savePlatformSettings.bind(null, "invoice")}
      />
    </AdminFormPage>
  );
}
