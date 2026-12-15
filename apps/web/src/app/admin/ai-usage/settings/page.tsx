import Link from "next/link";
import { Icon } from "@/components/icons/Icon";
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
        <FormSection
          title="Provider & models"
          hint="Text tools use the provider below. Images follow the image model: gpt-image-2 (or any gpt-image-…) uses OpenAI, Gemini / Imagen models (gemini-3.1-flash-image, imagen-…) use Google. Video follows the video model: gemini-omni-1.2-flash uses Google (3–15 seconds with sound, about $0.07 a second), kling-3.0 uses Kling AI; if the Kling key is missing, Google makes the video instead. Keys are server environment variables: OPENAI_API_KEY (gpt-image-…), KLING_API_KEY (Kling video), GEMINI_API_KEY, ANTHROPIC_API_KEY. Example text models — Gemini: gemini-3.6-flash (falls back to gemini-3.5-flash-lite when busy) · OpenAI: gpt-5-mini · Claude: claude-sonnet-5."
        >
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
        <FormSection title="Credit costs" hint="Every AI tool (captions, hashtags, blog, ad copy, image, poster, video…) has its own price — separately for creators and brands.">
          <Link href="/admin/access" className="btn btn-secondary btn-sm">
            <Icon name="lock" size={13} /> Set prices in Access Control → AI Content Studio
          </Link>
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
