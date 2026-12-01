"use client";

import { useRouter } from "next/navigation";
import { TemplateEditor } from "@/components/whatsapp/WaTemplates";
import { formFromTemplate, toTemplateName } from "@/components/whatsapp/templateRules";
import type { WaTemplate } from "@/lib/whatsapp/types";

// AI Content Studio → Messaging → the WhatsApp message editor, full screen (the same
// form and checks as WhatsApp Marketing → Templates, laid out like the email builder).
export function MessageEditorPage({ businessName, name, copyOf, backHref }: { businessName: string; name: string; copyOf: WaTemplate | null; backHref: string }) {
  const router = useRouter();
  const clean = toTemplateName(name.trim());
  const initial = copyOf ? formFromTemplate(copyOf, clean || toTemplateName(`${copyOf.name}_copy`)) : { name: clean };
  return (
    <TemplateEditor
      variant="page"
      businessName={businessName}
      initial={initial}
      onClose={() => router.push(backHref)}
      onSaved={(text) => {
        router.push(`${backHref}?saved=${encodeURIComponent(text)}`);
        router.refresh();
      }}
    />
  );
}
