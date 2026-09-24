import { AdminFormPage, FormSection } from "@/components/admin/AdminFormPage";
import { ActionForm } from "@/components/admin/ActionForm";
import { getPlatformSettings } from "@/lib/platform-settings";
import { savePlatformSettings } from "../../settings/actions";

export default async function AiSettingsPage() {
  const settings = await getPlatformSettings();
  return (
    <AdminFormPage
      backHref="/admin/ai-usage"
      backLabel="AI Usage"
      title="AI providers, costs & limits"
      description="Which AI provider powers the Content Studio, what each generation costs in credits, and the free monthly allowance."
      icon="ai"
    >
      <ActionForm action={savePlatformSettings.bind(null, "ai")} submitLabel="Save AI settings" redirectTo="/admin/ai-usage" cancelHref="/admin/ai-usage">
        <FormSection title="Availability">
          <label className="adm-toggle-row">
            <input type="checkbox" name="enabled" defaultChecked={settings.ai.enabled} />
            <div>
              <b>AI tools enabled for users</b>
              <span>Turn off to hide the AI Content Studio in both portals.</span>
            </div>
          </label>
        </FormSection>
        <FormSection title="Provider & models" hint="The provider's API key is set as a server environment variable.">
          <div className="adm-fields-2">
            <div className="field">
              <label htmlFor="provider">Provider</label>
              <select id="provider" name="provider" defaultValue={settings.ai.provider}>
                <option value="openai">OpenAI</option>
                <option value="gemini">Google Gemini</option>
                <option value="anthropic">Anthropic Claude</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="text_model">Text model</label>
              <input id="text_model" name="text_model" defaultValue={settings.ai.text_model} />
            </div>
            <div className="field">
              <label htmlFor="image_model">Image model</label>
              <input id="image_model" name="image_model" defaultValue={settings.ai.image_model} />
            </div>
            <div className="field">
              <label htmlFor="video_model">Video model</label>
              <input id="video_model" name="video_model" defaultValue={settings.ai.video_model} />
            </div>
          </div>
        </FormSection>
        <FormSection title="Credit costs" hint="Deducted from the user's credits on every generation.">
          <div className="adm-fields-3">
            <div className="field">
              <label htmlFor="credits_per_text">Per text generation</label>
              <input id="credits_per_text" name="credits_per_text" type="number" min="0" defaultValue={settings.ai.credits_per_text} />
            </div>
            <div className="field">
              <label htmlFor="credits_per_image">Per image</label>
              <input id="credits_per_image" name="credits_per_image" type="number" min="0" defaultValue={settings.ai.credits_per_image} />
            </div>
            <div className="field">
              <label htmlFor="credits_per_video">Per video</label>
              <input id="credits_per_video" name="credits_per_video" type="number" min="0" defaultValue={settings.ai.credits_per_video} />
            </div>
          </div>
        </FormSection>
        <FormSection title="Free allowance" hint="Members get their plan's AI limit instead (set per plan under Membership Plans).">
          <div className="field" style={{ maxWidth: 260 }}>
            <label htmlFor="free_monthly_limit">Free generations / month</label>
            <input id="free_monthly_limit" name="free_monthly_limit" type="number" min="0" defaultValue={settings.ai.free_monthly_limit} />
          </div>
        </FormSection>
      </ActionForm>
    </AdminFormPage>
  );
}
