import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { ACCOUNT_STATUS_LABEL, ACCOUNT_STATUS_TONE, accountLabel, displayName, isUuid } from "@/lib/admin/data";
import type { Profile } from "@brandgills/shared";

/** Shared loader for the per-user admin form pages (/admin/users/[id]/…). */
export async function loadAdminUser(id: string) {
  if (!isUuid(id)) notFound();
  const supabase = await createClient();
  const { data: profile } = await supabase.from("profiles").select("*").eq("id", id).maybeSingle<Profile>();
  if (!profile) notFound();
  return {
    supabase,
    profile,
    name: displayName(profile),
    back: `/admin/users/${id}`,
    roleLabel: accountLabel(profile),
    statusLabel: ACCOUNT_STATUS_LABEL[profile.status],
    statusTone: ACCOUNT_STATUS_TONE[profile.status],
  };
}
