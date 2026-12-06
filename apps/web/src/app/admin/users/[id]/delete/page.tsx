import { notFound } from "next/navigation";
import { AdminFormPage, FormSection } from "@/components/admin/AdminFormPage";
import { ActionForm } from "@/components/admin/ActionForm";
import { StatusBadge } from "@/components/admin/AdminUi";
import { getAdminMoney } from "@/lib/admin/money";
import { deleteUserAccount } from "../../bulk-actions";
import { loadAdminUser } from "../load";

// Admin → Users → account → Manage → Delete account. Removes the login and the
// account for good (old test users, duplicates). Same rules as the bulk delete:
// not for administrators, and not while money is left in the wallet.
export default async function DeleteUserPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const u = await loadAdminUser(id);
  if (u.profile.account_type === "admin") notFound();
  const { fmtAdmin } = await getAdminMoney();
  const wallet = Number(u.profile.wallet_balance ?? 0);

  return (
    <AdminFormPage
      backHref={u.back}
      backLabel={u.name}
      title="Delete account"
      description="Deletes the account and its login for good. It can't be undone."
      icon="trash"
      meta={
        <>
          <StatusBadge tone={u.statusTone}>{u.statusLabel}</StatusBadge>
          <span>
            {u.name} · {u.roleLabel}
          </span>
        </>
      }
    >
      <ActionForm
        action={deleteUserAccount.bind(null, id)}
        submitLabel="Delete account"
        confirmMessage={`Delete ${u.name} for good? This can't be undone.`}
        redirectTo="/admin/users"
        cancelHref={u.back}
      >
        <FormSection title="What happens" hint="Use this for old test accounts and duplicates. To pause an account instead, use Suspend or Deactivate.">
          <ul className="udel-list">
            <li>The user can&apos;t sign in any more, and the email or mobile can be used to register again.</li>
            <li>Their profile, campaigns, offers and notifications are removed. Reviews they wrote or received are removed too.</li>
            <li>Chat messages and agreements stay for the other side, without their name.</li>
            <li>The audit log keeps a record of the deletion, with their name and email.</li>
          </ul>
          {wallet > 0 && (
            <div className="udel-warn">
              This account has {fmtAdmin(wallet)} in its wallet. Pay it out or clear it (Manage → Wallet adjustment) before deleting.
            </div>
          )}
        </FormSection>
        <FormSection title="Confirm">
          <div className="field">
            <label htmlFor="confirm">Type DELETE to confirm</label>
            <input id="confirm" name="confirm" autoComplete="off" placeholder="DELETE" required pattern="[Dd][Ee][Ll][Ee][Tt][Ee]" title="Type DELETE" />
          </div>
        </FormSection>
      </ActionForm>
    </AdminFormPage>
  );
}
