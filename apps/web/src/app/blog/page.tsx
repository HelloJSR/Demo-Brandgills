import Link from "next/link";
import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { PublicShell } from "@/components/public/PublicShell";
import { fmtDate } from "@/lib/format";

export const metadata: Metadata = { title: "Blog · BrandGills" };

export default async function PublicBlogPage() {
  const supabase = await createClient();
  const { data } = await supabase
    .from("cms_entries")
    .select("id, slug, title, excerpt, image_url, published_at")
    .eq("type", "blog")
    .eq("published", true)
    .order("published_at", { ascending: false });
  const posts = (data ?? []) as { id: string; slug: string; title: string; excerpt: string | null; image_url: string | null; published_at: string | null }[];

  return (
    <PublicShell>
      <article className="public-article">
        <h1>Blog</h1>
        {posts.length === 0 ? (
          <p className="text-muted">No posts yet.</p>
        ) : (
          <div className="public-blog-list">
            {posts.map((p) => (
              <Link href={`/blog/${p.slug}`} className="public-blog-card" key={p.id}>
                {p.image_url && <div className="public-blog-cover" style={{ backgroundImage: `url('${p.image_url}')` }} />}
                <div>
                  <h2>{p.title}</h2>
                  {p.excerpt && <p className="text-sm text-muted">{p.excerpt}</p>}
                  {p.published_at && <div className="text-xs text-muted">{fmtDate(p.published_at)}</div>}
                </div>
              </Link>
            ))}
          </div>
        )}
      </article>
    </PublicShell>
  );
}
