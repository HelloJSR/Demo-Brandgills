import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { PlainTextBody, PublicShell } from "@/components/public/PublicShell";

export const metadata: Metadata = { title: "FAQ · BrandGills" };

export default async function PublicFaqPage() {
  const supabase = await createClient();
  const { data } = await supabase.from("cms_entries").select("id, title, body").eq("type", "faq").eq("published", true).order("sort_order");
  const faqs = (data ?? []) as { id: string; title: string; body: string }[];

  return (
    <PublicShell>
      <article className="public-article">
        <h1>Frequently Asked Questions</h1>
        {faqs.length === 0 ? (
          <p className="text-muted">No FAQs published yet.</p>
        ) : (
          faqs.map((f) => (
            <details className="public-faq" key={f.id}>
              <summary>{f.title}</summary>
              <PlainTextBody text={f.body} />
            </details>
          ))
        )}
      </article>
    </PublicShell>
  );
}
