import { notFound } from "next/navigation";
import { AdminFormPage, FormSection } from "@/components/admin/AdminFormPage";
import { ActionForm } from "@/components/admin/ActionForm";
import { StatusBadge } from "@/components/admin/AdminUi";
import { getPlatformSettings } from "@/lib/platform-settings";
import { ACCESS_RULES, ACCESS_RULE_KEYS, type AccessRuleKey } from "@brandgills/shared";
import { saveAccessRule } from "../actions";

const HIDE_LABEL: Record<string, string> = {
  name: "Real name (shown as e.g. “Beauty Creator”)",
  photo: "Profile photo",
};

export default async function EditAccessRulePage({ params }: { params: Promise<{ rule: string }> }) {
  const { rule } = await params;
  if (!(ACCESS_RULE_KEYS as readonly string[]).includes(rule)) notFound();
  const key = rule as AccessRuleKey;
  const meta = ACCESS_RULES[key];
  const current = (await getPlatformSettings()).access[key];

  return (
    <AdminFormPage
      backHref="/admin/access"
      backLabel="Access Control"
      title={meta.title}
      description={meta.description}
      icon="lock"
      meta={
        <>
          <StatusBadge tone={current.locked ? "warning" : "success"}>{current.locked ? "Locked" : "Open"}</StatusBadge>
          <span>
            Unlocked per {meta.per} · applies to {meta.appliesTo.join(", ")}
          </span>
        </>
      }
    >
      <ActionForm action={saveAccessRule.bind(null, key)} submitLabel="Save rule" redirectTo="/admin/access" cancelHref="/admin/access">
        <FormSection title="Lock" hint="Changes apply immediately. Hidden details are removed on the server, never just visually covered.">
          <label className="adm-toggle-row">
            <input type="checkbox" name="locked" defaultChecked={current.locked} />
            <div>
              <b>Locked</b>
              <span>Untick to show this to everyone for free.</span>
            </div>
          </label>
        </FormSection>
        <FormSection title="Unlock cost" hint={`Credits charged once per ${meta.per}. 0 = free to unlock.`}>
          <div className="field" style={{ maxWidth: 220 }}>
            <label htmlFor="credits">Credits</label>
            <input id="credits" name="credits" type="number" min="0" max="10000" step="1" defaultValue={current.credits} />
          </div>
        </FormSection>
        {key === "creator_profile" && (
          <FormSection title="Also hide until unlocked" hint="The @handle, social links and contact details are always hidden. Everything else on the profile stays open so brands can compare.">
            {(["name", "photo"] as const).map((f) => (
              <label className="adm-toggle-row" key={f}>
                <input type="checkbox" name={`hide_${f}`} defaultChecked={(current.hide ?? []).includes(f)} />
                <div>
                  <b>{HIDE_LABEL[f]}</b>
                </div>
              </label>
            ))}
          </FormSection>
        )}
        {key === "chat_contact" && (
          <FormSection title="Unlocking">
            <label className="adm-toggle-row">
              <input type="checkbox" name="allow_unlock" defaultChecked={current.allow_unlock !== false} />
              <div>
                <b>Let users pay to unlock contact sharing</b>
                <span>Untick to keep contact details hidden in every chat, with no way to unlock.</span>
              </div>
            </label>
          </FormSection>
        )}
      </ActionForm>
    </AdminFormPage>
  );
}
