import { templateVariables, type WaButton, type WaButtonType, type WaHeaderType, type WaTemplate } from "@/lib/whatsapp/types";

// Rules for the "Create template" form: the same checks WhatsApp applies, so
// problems show up in the form instead of as a rejection later. The server
// action repeats the ones that matter.

export const MEDIA_META: Record<"image" | "video" | "document", { label: string; accept: string; hint: string; maxMb: number }> = {
  image: { label: "Image", accept: "image/jpeg,image/png", hint: "JPG or PNG", maxMb: 5 },
  video: { label: "Video", accept: "video/mp4,video/3gpp", hint: "MP4 or 3GP", maxMb: 16 },
  document: { label: "Document", accept: "application/pdf", hint: "PDF", maxMb: 16 },
};
export const BUTTON_TEXT_MAX = 25;

export interface EditButton {
  type: WaButtonType;
  text: string;
  url: string;
  urlType: "static" | "dynamic";
  example: string;
  tracked: boolean;
  phone: string;
  code: string;
}

export const newButton = (type: WaButtonType): EditButton => ({ type, text: "", url: "", urlType: "static", example: "", tracked: type === "url", phone: "", code: "" });

export interface TemplateForm {
  name: string;
  category: "marketing" | "utility";
  language: string;
  headerType: WaHeaderType;
  headerText: string;
  headerExample: string;
  headerSample: { url: string; name: string; size: number } | null;
  body: string;
  examples: string[];
  footer: string;
  buttons: EditButton[];
}

export const emptyTemplateForm: TemplateForm = {
  name: "",
  category: "marketing",
  language: "en",
  headerType: "none",
  headerText: "",
  headerExample: "",
  headerSample: null,
  body: "",
  examples: [],
  footer: "",
  buttons: [],
};

export interface TemplateErrors {
  name: string | null;
  header: string[];
  headerSample: string | null;
  body: string[];
  samples: Record<number, string>;
  footer: string | null;
  buttons: Record<number, string[]>;
  buttonsGeneral: string[];
  /** Everything that stops the form being submitted. */
  blocking: string[];
}

export function validateTemplateForm(form: TemplateForm): TemplateErrors {
  const out: TemplateErrors = { name: null, header: [], headerSample: null, body: [], samples: {}, footer: null, buttons: {}, buttonsGeneral: [], blocking: [] };
  const push = (list: string[], msg: string) => {
    list.push(msg);
    out.blocking.push(msg);
  };

  if (!form.name.trim()) out.blocking.push((out.name = "Add a template name"));
  else if (!/^[a-z0-9_]+$/.test(form.name.trim())) out.blocking.push((out.name = "Use lowercase letters, numbers, and underscores only"));

  if (form.headerType === "text") {
    const hv = templateVariables(form.headerText);
    if (!form.headerText.trim()) push(out.header, "Add the header text, or set the header to None");
    if (hv.length > 1 || hv.some((n) => n !== "1")) push(out.header, "The header supports only one variable, {{1}}");
    if (hv.length === 1 && !form.headerExample.trim()) {
      out.headerSample = "Add sample text";
      out.blocking.push("Add a sample for the header variable");
    }
  } else if (form.headerType !== "none" && !form.headerSample) {
    push(out.header, `Upload a sample ${MEDIA_META[form.headerType].label.toLowerCase()}. WhatsApp reviews it with the template`);
  }

  const body = form.body.trim();
  const vars = templateVariables(body);
  if (!body) push(out.body, "Add the body text");
  if (form.body.length > 1024) push(out.body, "Body text must be 1024 characters or fewer");
  if (vars.length) {
    if (vars.some((n, i) => Number(n) !== i + 1)) push(out.body, "Number variables in order: {{1}}, {{2}}, {{3}}…");
    if (/^\{\{\s*\d+\s*\}\}/.test(body) || /\{\{\s*\d+\s*\}\}$/.test(body)) push(out.body, "Variables can't be at the start or end of the message");
    // WhatsApp rejects templates that are mostly placeholders.
    const words = body.replace(/\{\{\s*\d+\s*\}\}/g, " ").split(/[^\p{L}\p{N}]+/u).filter(Boolean).length;
    if (words < vars.length * 2 + 1) push(out.body, "Too many variables for this length. Add more text or use fewer variables");
    vars.forEach((_, i) => {
      if (!form.examples[i]?.trim()) {
        out.samples[i] = "Add sample text";
        if (!out.blocking.includes("Add a sample for every variable")) out.blocking.push("Add a sample for every variable");
      }
    });
  }

  if (/\{\{\s*\d+\s*\}\}/.test(form.footer)) out.blocking.push((out.footer = "The footer can't contain variables"));

  const by = (t: WaButtonType) => form.buttons.filter((b) => b.type === t).length;
  if (form.buttons.length > 10) push(out.buttonsGeneral, "You can add up to 10 buttons");
  if (by("url") > 2) push(out.buttonsGeneral, "Up to 2 website buttons");
  if (by("phone") > 1) push(out.buttonsGeneral, "Only 1 phone number button");
  if (by("copy_code") > 1) push(out.buttonsGeneral, "Only 1 copy offer code button");
  const texts = new Set<string>();
  form.buttons.forEach((b, i) => {
    const msgs: string[] = [];
    if (b.type !== "copy_code") {
      const t = b.text.trim();
      if (!t) msgs.push("Add button text");
      else if (t.length > BUTTON_TEXT_MAX) msgs.push(`Keep button text to ${BUTTON_TEXT_MAX} characters`);
      else if (texts.has(t.toLowerCase())) msgs.push("Button text must be unique");
      texts.add(t.toLowerCase());
    }
    if (b.type === "url") {
      if (!/^https?:\/\/\S+\.\S+/i.test(b.url.trim())) msgs.push("Enter a full link starting with https://");
      if (b.urlType === "dynamic" && !/^https?:\/\/\S+/i.test(b.example.trim())) msgs.push("Add a full sample link for review");
    }
    if (b.type === "phone" && !/^\d{8,15}$/.test(b.phone.replace(/\D/g, ""))) msgs.push("Enter a valid phone number with its country code");
    if (b.type === "copy_code" && !/^[A-Za-z0-9]{1,15}$/.test(b.code.trim())) msgs.push("Offer code: 1 to 15 letters or numbers");
    if (msgs.length) {
      out.buttons[i] = msgs;
      out.blocking.push(msgs[0]);
    }
  });
  return out;
}

/** What the server action expects for each button. */
export function serializeButtons(buttons: EditButton[]): WaButton[] {
  return buttons.map((b) => {
    if (b.type === "quick_reply") return { type: "quick_reply", text: b.text.trim() };
    if (b.type === "url") return { type: "url", text: b.text.trim(), value: b.url.trim(), url_type: b.urlType, example: b.example.trim(), tracked: b.urlType !== "dynamic" && b.tracked };
    if (b.type === "phone") return { type: "phone", text: b.text.trim(), value: b.phone.trim() };
    return { type: "copy_code", text: "Copy offer code", value: b.code.trim() };
  });
}

/** Buttons as the preview shows them. */
export function previewButtons(buttons: EditButton[]): WaButton[] {
  return buttons.map((b) => ({ type: b.type, text: b.type === "copy_code" ? "Copy offer code" : b.text || "Button text" }));
}

export const fmtSize = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);

/** An existing template as a new form ("Edit as copy"): same content, a new name. */
export function formFromTemplate(t: WaTemplate, name: string): TemplateForm {
  return {
    name,
    category: t.category,
    language: t.language,
    headerType: t.header_type,
    headerText: t.header_text ?? "",
    headerExample: t.header_example ?? "",
    headerSample: t.header_media_url ? { url: t.header_media_url, name: t.header_media_name ?? "sample", size: 0 } : null,
    body: t.body,
    examples: [...(t.examples ?? [])],
    footer: t.footer ?? "",
    buttons: (t.buttons ?? []).map((b) => ({
      ...newButton(b.type),
      text: b.type === "copy_code" ? "" : b.text,
      url: b.type === "url" ? (b.value ?? "") : "",
      urlType: b.url_type ?? "static",
      example: b.example ?? "",
      tracked: b.type === "url" ? b.tracked !== false : false,
      phone: b.type === "phone" ? (b.value ?? "") : "",
      code: b.type === "copy_code" ? (b.value ?? "") : "",
    })),
  };
}

/** WhatsApp template names: lowercase letters, numbers and underscores. */
export const toTemplateName = (s: string) => s.toLowerCase().replace(/[^a-z0-9_]/g, "_").slice(0, 60);
