// "Markdown-lite": the only formatting the rich text editor can produce —
// **bold**, *italic*, [links](https://…), "## " headings, "> " quotes,
// "- " bullet lists and "1. " numbered lists. It is stored as plain text in the
// existing columns, so old data keeps working and nothing HTML ever reaches the
// database. Everything is HTML-escaped first, so the output is safe to inject.

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function inline(raw: string): string {
  let s = esc(raw);
  s = s.replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer nofollow">$1</a>');
  s = s.replace(/\*\*(?!\s)(.+?)(?<!\s)\*\*/g, "<strong>$1</strong>");
  s = s.replace(/(^|[^*])\*(?![\s*])(.+?)(?<![\s*])\*(?!\*)/g, "$1<em>$2</em>");
  return s;
}

export const BULLET_LINE = /^\s*[-*•]\s+/;
export const NUMBERED_LINE = /^\s*\d+[.)]\s+/;
export const HEADING_LINE = /^\s*#{1,3}\s+/;
export const QUOTE_LINE = /^\s*>\s?/;

const isBlockStart = (l: string) => BULLET_LINE.test(l) || NUMBERED_LINE.test(l) || HEADING_LINE.test(l) || QUOTE_LINE.test(l);

/** Safe HTML for a markdown-lite string. */
export function renderMarkdownLite(text: string | null | undefined): string {
  const lines = (text ?? "").replace(/\r\n/g, "\n").split("\n");
  const out: string[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
    } else if (HEADING_LINE.test(line)) {
      out.push(`<h4>${inline(line.replace(HEADING_LINE, ""))}</h4>`);
      i++;
    } else if (QUOTE_LINE.test(line)) {
      const q: string[] = [];
      while (i < lines.length && QUOTE_LINE.test(lines[i])) q.push(inline(lines[i++].replace(QUOTE_LINE, "")));
      out.push(`<blockquote>${q.join("<br>")}</blockquote>`);
    } else if (BULLET_LINE.test(line)) {
      const items: string[] = [];
      while (i < lines.length && BULLET_LINE.test(lines[i])) items.push(`<li>${inline(lines[i++].replace(BULLET_LINE, ""))}</li>`);
      out.push(`<ul>${items.join("")}</ul>`);
    } else if (NUMBERED_LINE.test(line)) {
      const items: string[] = [];
      while (i < lines.length && NUMBERED_LINE.test(lines[i])) items.push(`<li>${inline(lines[i++].replace(NUMBERED_LINE, ""))}</li>`);
      out.push(`<ol>${items.join("")}</ol>`);
    } else {
      const para: string[] = [];
      while (i < lines.length && lines[i].trim() && !isBlockStart(lines[i])) para.push(inline(lines[i++]));
      out.push(`<p>${para.join("<br>")}</p>`);
    }
  }
  return out.join("");
}

/** The text without any formatting marks — what word / character limits are counted on. */
export function plainText(text: string | null | undefined): string {
  return (text ?? "")
    .replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, "$1")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/(^|[^*])\*(?![\s*])(.+?)(?<![\s*])\*(?!\*)/g, "$1$2")
    .replace(/^\s*#{1,3}\s+/gm, "")
    .replace(/^\s*>\s?/gm, "")
    .replace(/^\s*[-*•]\s+/gm, "")
    .replace(/^\s*\d+[.)]\s+/gm, "");
}

export function countWordsOf(text: string | null | undefined): number {
  const t = plainText(text).trim();
  return t ? t.split(/\s+/).length : 0;
}
