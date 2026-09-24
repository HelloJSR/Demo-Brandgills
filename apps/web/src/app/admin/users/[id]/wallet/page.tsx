import { AdminFormPage, FormSection } from "@/components/admin/AdminFormPage";
import { ActionForm } from "@/components/admin/ActionForm";
import { fmtAdmin, ADMIN_CURRENCY_CODE } from "@/lib/format";
import { adjustWallet } from "../../actions";
import { loadAdminUser } from "../load";

export default async function WalletAdjustmentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const u = await loadAdminUser(id);
  return (
    <AdminFormPage
      backHref={u.back}
      backLabel={u.name}
      title="Wallet adjustment / refund"
      description="Add or remove money from this user's wallet. It shows on their ledger with your reason."
      icon="wallet"
      meta={<span>Current balance {fmtAdmin(Number(u.profile.wallet_balance ?? 0))}</span>}
    >
      <ActionForm action={adjustWallet.bind(null, id)} submitLabel="Apply to wallet" confirmMessage="Apply this wallet adjustment?" redirectTo={u.back} cancelHref={u.back}>
        <FormSection title="Adjustment">
          <div className="adm-fields-2">
            <div className="field">
              <label htmlFor="kind">Type</label>
              <select id="kind" name="kind" defaultValue="adjustment">
                <option value="adjustment">Adjustment</option>
                <option value="refund">Refund (always a credit)</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="direction">Direction</label>
              <select id="direction" name="direction" defaultValue="credit">
                <option value="credit">Credit (+)</option>
                <option value="debit">Debit (−)</option>
              </select>
            </div>
          </div>
          <div className="field" style={{ maxWidth: 260 }}>
            <label htmlFor="amount">Amount ({ADMIN_CURRENCY_CODE})</label>
            <input id="amount" name="amount" type="number" min="1" step="0.01" required />
          </div>
        </FormSection>
        <FormSection title="Reason" hint="Shown on the user's ledger and kept in the audit log.">
          <div className="field">
            <label htmlFor="reason">Reason</label>
            <input id="reason" name="reason" placeholder="e.g. Refund for cancelled campaign" required />
          </div>
        </FormSection>
      </ActionForm>
    </AdminFormPage>
  );
}
