// Mirrors packages/shared's account model. Kept local (rather than imported)
// to avoid cross-package TS project resolution inside Nest's ESM/nodenext
// build — revisit if the API needs more of the shared package later.
export type AccountType = 'creator' | 'brand' | 'agency' | 'sales' | 'admin';

export type AccountStatus =
  | 'pending_verification'
  | 'pending_approval'
  | 'active'
  | 'suspended'
  | 'rejected'
  | 'deactivated';

export interface Profile {
  id: string;
  account_type: AccountType;
  status: AccountStatus;
  full_name: string | null;
  business_name: string | null;
  username: string | null;
  mobile: string | null;
  category: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}
