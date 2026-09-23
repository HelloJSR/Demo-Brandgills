import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { PlainTextBody, PublicShell } from "@/components/public/PublicShell";
import { fmtDate } from "@/lib/format";

async function getPost(slug: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("cms_entries")
    .select("title, excerpt, body, image_url, published_at")
    .eq("type", "blog")
    .eq("slug", slug)
    .eq("published", true)
    .maybeSingle();
  return data;
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const post = await getPost(slug);
  return { title: post ? `${post.title} · BrandGills Blog` : "BrandGills Blog", description: post?.excerpt ?? undefined };
}

export default async function PublicBlogPostPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const post = await getPost(slug);
  if (!post) notFound();
  return (
    <PublicShell>
      <article className="public-article">
        <Link href="/blog" className="link text-sm">
          ← All posts
        </Link>
        <h1>{post.title}</h1>
        {post.published_at && <div className="text-xs text-muted mb-16">{fmtDate(post.published_at)}</div>}
        {post.image_url && <div className="public-blog-cover public-blog-cover-lg" style={{ backgroundImage: `url('${post.image_url}')` }} />}
        <PlainTextBody text={post.body} />
      </article>
    </PublicShell>
  );
}
