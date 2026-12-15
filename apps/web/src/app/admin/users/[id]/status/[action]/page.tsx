import { notFound } from "next/navigation";
import { AdminFormPage, FormSection } from "@/components/admin/AdminFormPage";
import { ActionForm } from "@/components/admin/ActionForm";
import { StatusBadge } from "@/components/admin/AdminUi";
import type { IconName } from "@/components/icons/Icon";
import { changeAccountStatus, requestMoreInfo } from "../../../actions";
import { loadAdminUser } from "../../load";
import { AiTextarea } from "@/components/ai/AiTextarea";

// Account-status changes that need a written reason/note get their own page.
// (Approve and Reactivate are one-click buttons on the user page.)
const ACTIONS = {
  request_info: {
    title: "Request more information",
    desc: "The account stays pending; the user is asked for what's missing.",
    field: "note",
    label: "What's missing?",
    placeholder: "e.g. GST certificate, company website…",
    submit: "Send request",
    icon: "info",
    confirm: undefined,
    required: true,
    allowed: ["pending_approval"],
  },
  reject: {
    title: "Reject registration",
    desc: "The user can't use the platform. They see your reason.",
    field: "reason",
    label: "Reason (shown to the user)",
    placeholder: "e.g. Business details couldn't be verified",
    submit: "Reject registration",
    icon: "close",
    confirm: "Reject this registration?",
    required: false,
    allowed: ["pending_approval", "pending_verification"],
  },
  suspend: {
    title: "Suspend account",
    desc: "The user is signed out of every portal page until you reactivate them.",
    field: "reason",
    label: "Reason (shown to the user)",
    placeholder: "e.g. Repeated attempts to share contact details",
    submit: "Suspend account",
    icon: "lock",
    confirm: "Suspend this account? The user will be signed out of every portal page.",
    required: false,
    allowed: ["active"],
  },
  deactivate: {
    title: "Deactivate account",
    desc: "Closes the account. It can be reactivated later.",
    field: "reason",
    label: "Reason (optional)",
    placeholder: "e.g. Closed at the user's request",
    submit: "Deactivate account",
    icon: "eyeOff",
    confirm: "Deactivate this account?",
    required: false,
    allowed: ["pending_verification", "pending_approval", "active", "suspended", "rejected"],
  },
} as const satisfies Record<string, { icon: IconName; allowed: readonly string[] } & Record<string, unknown>>;

export default async function AccountStatusActionPage({ params }: { params: Promise<{ id: string; action: string }> }) {
  const { id, action } = await params;
  if (!(action in ACTIONS)) notFound();
  const a = ACTIONS[action as keyof typeof ACTIONS];
  const u = await loadAdminUser(id);
  if (u.profile.account_type === "admin" || !(a.allowed as readonly string[]).includes(u.profile.status)) notFound();

  const serverAction = action === "request_info" ? requestMoreInfo.bind(null, id) : changeAccountStatus.bind(null, id, action);

  return (
    <AdminFormPage
      backHref={u.back}
      backLabel={u.name}
      title={a.title}
      description={a.desc}
      icon={a.icon}
      meta={
        <>
          <StatusBadge tone={u.statusTone}>{u.statusLabel}</StatusBadge>
          <span>
            {u.name} · {u.roleLabel}
          </span>
        </>
      }
    >
      <ActionForm action={serverAction} submitLabel={a.submit} confirmMessage={a.confirm} redirectTo={u.back} cancelHref={u.back}>
        <FormSection title="Message" hint="The user is notified in-app (and by e-mail when enabled).">
          <div className="field">
            <label htmlFor={a.field}>{a.label}</label>
            <AiTextarea id={a.field} suggest="user_status_reason" name={a.field} rows={4} placeholder={a.placeholder} required={a.required} />
          </div>
        </FormSection>
      </ActionForm>
    </AdminFormPage>
  );
}
