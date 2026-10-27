import Link from "next/link";
import type { ReactNode } from "react";
import { BrandLogo } from "@/components/brand/BrandLogo";

// Minimal chrome for the public CMS pages (terms, privacy, FAQ, blog).
export function PublicShell({ children }: { children: ReactNode }) {
  return (
    <div className="public-shell">
      <header className="public-header">
        <Link href="/" className="public-logo">
          <BrandLogo priority />
        </Link>
        <nav className="public-nav">
          <Link href="/blog">Blog</Link>
          <Link href="/faq">FAQ</Link>
          <Link href="/login" className="btn btn-gold btn-sm">
            Sign in
          </Link>
        </nav>
      </header>
      <main className="public-main">{children}</main>
      <footer className="public-footer">
        <Link href="/p/terms">Terms of Service</Link>
        <Link href="/p/privacy">Privacy Policy</Link>
        <span>© {new Date().getFullYear()} BrandGills</span>
      </footer>
    </div>
  );
}

/** Renders admin-authored plain text as paragraphs — never as HTML. */
export function PlainTextBody({ text }: { text: string }) {
  const paragraphs = text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  return (
    <div className="public-body">
      {paragraphs.map((p, i) => (
        <p key={i}>
          {p.split("\n").map((line, j) => (
            <span key={j}>
              {j > 0 && <br />}
              {line}
            </span>
          ))}
        </p>
      ))}
    </div>
  );
}
