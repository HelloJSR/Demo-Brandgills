import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { PlainTextBody, PublicShell } from "@/components/public/PublicShell";
import { fmtDate } from "@/lib/format";

async function getPage(slug: string) {
  const supabase = await createClient();
  const { data } = await supabase.from("cms_entries").select("title, body, updated_at").eq("type", "page").eq("slug", slug).eq("published", true).maybeSingle();
  return data;
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const page = await getPage(slug);
  return { title: page ? `${page.title} · BrandGills` : "BrandGills" };
}

export default async function PublicCmsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const page = await getPage(slug);
  if (!page) notFound();
  return (
    <PublicShell>
      <article className="public-article">
        <h1>{page.title}</h1>
        <div className="text-xs text-muted mb-16">Last updated {fmtDate(page.updated_at)}</div>
        <PlainTextBody text={page.body} />
      </article>
    </PublicShell>
  );
}
