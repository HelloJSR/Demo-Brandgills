import { renderMarkdownLite } from "@/lib/markdown-lite";

// Shows text written in the rich text editor (markdown-lite) with its
// formatting. Safe: the text is HTML-escaped before any tag is added.

export function RichText({ text, className = "" }: { text: string | null | undefined; className?: string }) {
  return <div className={`rich-text ${className}`.trim()} dangerouslySetInnerHTML={{ __html: renderMarkdownLite(text) }} />;
}
