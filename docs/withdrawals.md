# Withdrawals (creator payouts): how they work

Last updated: 2026-12-09, together with migrations `0115_withdrawal_hardening.sql` and `0116_brand_withdrawals.sql` (in `supabase/migrations`).

> **Run migrations 0115 and 0116 on Supabase before you deploy this code.** (0115 is already applied on the live project. Without 0116, brands get a "being set up" message.) Until it has run, creators get a "being set up" message when they try to withdraw, and admin Pay / Reject does nothing (the error goes to the server log).

## 1. Who gets what, and where

| Panel | Screen | What it does |
|---|---|---|
| **Creator** | Wallet → **Withdraw** tab (`/creator/wallet`) | Save bank details, request a withdrawal, and see each request's status, fee, amount received and admin note. |
| **Admin**: super admin and finance admin only | **Withdrawals** (`/admin/withdrawals`) | See requests and the bank to pay. **Mark Paid** (with bank reference / UTR), **Reject**, or **Mark Failed** a paid request that the bank sent back. |
| Admin | Transactions, Reports, Dashboard | Totals of paid withdrawals and the platform fee earned on them. |
| **Sales team** | Sales → Commissions → Request payout | A separate commission payout flow (`sales_payout_requests`); this change does not touch it. |
| **Brand / Agency** | Wallet → **Withdraw** tab (`/brand/wallet`, `/agency/wallet`) | Same flow as creators: take **unused wallet money** back to the bank. Money secured for campaigns or collaborations is already out of the balance, so it can't be withdrawn. **No platform fee** and no plan gate for brands. Only the account owner can withdraw or change bank details, never a team member or an agency working in the brand's workspace. |

## 2. Flow

```
Creator: Save bank details ──(changed? → email + 24 h wait)
   │
Creator: Request withdrawal
   │  checks: creator · active · KYC verified (new creators) · bank saved
   │          · no bank change in last 24 h · ≥ minimum · ≤ balance
   │          · fee < amount · no other request pending
   ▼
[ PENDING ]  amount held from the wallet (shown as "On hold")
   │                                   admins notified (in-app + email)
   ├── Admin sends money from the BrandGills bank → Mark Paid (UTR)
   │        ▼
   │     [ PAID ]  fee recorded as platform revenue · creator notified
   │        │
   │        └── bank sends it back → Mark Failed
   │                 ▼
   │              [ FAILED ]  full amount back in the wallet · creator notified
   │
   └── Admin → Reject (reason)
            ▼
         [ REJECTED ]  full amount back in the wallet · creator notified
```

Each request moves **once**: Pending → Paid or Rejected, and Paid → Failed. A second click, or two admins acting at the same time, cannot pay it twice or refund it twice.

## 3. Every function, and where it lives

### Creator side (`apps/web`)
| Function | File | What it does |
|---|---|---|
| `WithdrawSection` | `src/components/wallet/WithdrawSection.tsx` | Bank-details form and withdraw form. Shows a live fee / "you receive" preview and the minimum, and disables the button while a request is pending. |
| `WalletPage` | `src/components/wallet/WalletPage.tsx` | Withdraw tab, "Withdrawal Requests" table (status, fee, you receive, note), and the "on hold" line in the balance card and history. |
| `savePayoutDetails` | `src/lib/actions/wallet.ts` | Validates bank details (Indian account + IFSC, or IBAN + SWIFT) and saves them. If an existing account changes, the creator gets an email and in-app alert, and the database starts the 24-hour wait. |
| `requestWithdrawal` | `src/lib/actions/wallet.ts` | Allows creators, brands and agencies (account owner only). For creators it also checks KYC (verification gate), the `creator.withdraw` plan gate and the fee; brands pay no fee. Then it converts the amount to INR, applies the minimum from Admin → Pricing, and calls the `request_withdrawal` database function, notifies admins, and refunds gate credits if the request fails. |

### Admin side (`apps/web`)
| Function | File | What it does |
|---|---|---|
| `AdminWithdrawalsPage` | `src/app/admin/withdrawals/page.tsx` | List with filters (including **Failed**) and CSV export. Mark Paid / Reject on pending requests; Mark Failed on paid ones. Warns "No wallet hold found — do not pay" on a request that has no hold. |
| `markWithdrawalPaid` | `src/app/admin/withdrawals/actions.ts` | Calls `admin_settle_withdrawal('paid')`, then writes the audit log entry `payout.paid` and notifies the creator. |
| `rejectWithdrawal` | same | Calls `admin_settle_withdrawal('rejected')` (which refunds the hold), writes `payout.rejected` and notifies the creator. |
| `markWithdrawalFailed` | same | Calls `admin_settle_withdrawal('failed')` (which refunds the hold), writes `payout.failed` and notifies the creator. |
| `settleWithdrawal` (internal) | same | Checks the admin role (super or finance) and calls the database function. |

### Database (`supabase/migrations`)
| Item | Migration | What it does |
|---|---|---|
| `withdrawal_requests` table | 0014, 0057, **0115** | Request, bank snapshot, fee / net amount, link to the hold (`wallet_transaction_id`) and to the refund (`refund_transaction_id`), `processed_by`, `payout_reference`. Status: `pending · paid · rejected · failed`. |
| `wallet_transactions` + trigger `apply_wallet_transaction` | 0002 | The ledger. Each row moves `profiles.wallet_balance`. A withdrawal adds a `withdrawal` debit (the hold) and, when money comes back, a `withdrawal_reversal` credit. |
| **`request_withdrawal(...)`** | **0115**, **0116** (creators + brands + agencies) | Locks the creator's wallet row and re-checks everything. Then, in one transaction, it places the hold and creates the request: either both happen or neither does. |
| **`admin_settle_withdrawal(...)`** | **0115** | Checks the admin role, moves the status only if it is still the expected one, stamps the fee on the ledger when paid, and refunds exactly once when rejected or failed. |
| `stamp_payout_details_change` trigger | **0115** | Records when bank details last changed (users can't fake it). This is what drives the 24-hour wait. |
| RLS | 0014, 0050, **0115** | Users can only **read** their own requests. Creating or changing a request happens only through the two functions above, which only the server (service role) can call. |

There is nothing in NestJS (`apps/api`): it has no withdrawal code.

## 4. Error messages the creator can see
Not a creator · account not active · KYC not done · add bank details · bank changed in the last 24 h · below minimum · more than balance · fee higher than amount · a request is already pending.

## 5. Settings that drive it
- **Minimum withdrawal**: Admin → Pricing → Payouts (`payouts.min_withdrawal_inr`).
- **Platform fee %**: Admin → Pricing → Platform fees (`commission.default_pct`). It is fixed when the creator requests, so the creator sees exactly what they will receive.
- **Bank account admins pay from**: Admin → Settings → Billing & invoices.
- **KYC gate**: the `CREATOR_VERIFICATION_GATE` and `CREATOR_VERIFICATION_GATE_FROM` env vars. Creators who joined before the gate date are not asked for KYC.
- **24-hour wait after a bank change**: `PAYOUT_CHANGE_HOLD_HOURS` in `src/lib/actions/wallet.ts`.

## 6. Checks to run after migration 0115 (read-only SQL)
```sql
-- pending requests with no wallet hold behind them (reject these, don't pay)
select id, creator_id, amount, requested_at from withdrawal_requests
where status = 'pending' and wallet_transaction_id is null;

-- wallets that went negative before the fix
select id, account_type, wallet_balance from profiles where wallet_balance < 0;
```
