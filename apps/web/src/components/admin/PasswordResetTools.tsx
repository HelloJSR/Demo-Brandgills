"use client";

import { useState, useTransition } from "react";
import { Icon } from "@/components/icons/Icon";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { adminSendResetLink, adminSetTemporaryPassword, type PasswordActionState } from "@/app/admin/users/actions";

/** Admin → user page: reset a member's password in one click. */
export function PasswordResetTools({ userId, name }: { userId: string; name: string }) {
  const [result, setResult] = useState<PasswordActionState>(undefined);
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();
  const [confirm, confirmNode] = useConfirm();

  async function run(kind: "link" | "password") {
    const ok = await confirm(
      kind === "link"
        ? { title: "Send reset link", message: `E-mail ${name} a link to choose a new password? Their current password keeps working until they use it.`, confirmLabel: "Send link" }
        : { title: "Create new password", message: `Replace ${name}'s password with a one-time password and e-mail it? Their current password stops working now, and they choose their own at the next sign-in.`, confirmLabel: "Create & e-mail", tone: "danger" },
    );
    if (!ok) return;
    setCopied(false);
    start(async () => setResult(kind === "link" ? await adminSendResetLink(userId) : await adminSetTemporaryPassword(userId)));
  }

  return (
    <div className="pw-tools">
      {confirmNode}
      <div className="pw-tools-head">
        <span className="pw-tools-ic">
          <Icon name="lock" size={15} />
        </span>
        <div>
          <b>Password</b>
          <small>Reset this account&apos;s password. The user is told by e-mail.</small>
        </div>
        <div className="pw-tools-actions">
          <button type="button" className="btn btn-secondary btn-sm" disabled={pending} onClick={() => void run("link")}>
            <Icon name="mail" size={13} /> Send reset link
          </button>
          <button type="button" className="btn btn-gold btn-sm" disabled={pending} onClick={() => void run("password")}>
            <Icon name="refresh" size={13} /> {pending ? "Working…" : "Create & e-mail new password"}
          </button>
        </div>
      </div>
      {result?.error && <div className="auth-error mt-8">{result.error}</div>}
      {result?.success && (
        <div className="alert-banner success mt-8">
          <Icon name="checkCircle" size={15} />
          <span>{result.success}</span>
        </div>
      )}
      {result?.secret && (
        <div className="pw-secret">
          <small>{result.secret.label}</small>
          <code>{result.secret.value}</code>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() =>
              void navigator.clipboard.writeText(result.secret!.value).then(
                () => setCopied(true),
                () => setCopied(false),
              )
            }
          >
            <Icon name="copy" size={12} /> {copied ? "Copied" : "Copy"}
          </button>
        </div>
      )}
    </div>
  );
}
