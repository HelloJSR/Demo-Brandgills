import { createClient } from "@/lib/supabase/server";

// Every admin mutation records who did what to which record, per the
// proposal's audit-trail requirement (§4.18, §9 "Activity Monitoring").
// Written with the admin's own session — admin_audit_log is admin-only
// under RLS, so a non-admin can never forge an entry.
export async function logAdminAction(
  adminId: string,
  action: string,
  opts: { targetUserId?: string | null; entityType?: string; entityId?: string; notes?: string | null; metadata?: Record<string, unknown> } = {},
) {
  const supabase = await createClient();
  await supabase.from("admin_audit_log").insert({
    admin_id: adminId,
    action,
    target_user_id: opts.targetUserId ?? null,
    entity_type: opts.entityType ?? null,
    entity_id: opts.entityId ?? null,
    notes: opts.notes ?? null,
    metadata: opts.metadata ?? {},
  });
}
