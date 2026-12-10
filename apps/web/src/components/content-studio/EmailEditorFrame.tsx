"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { saveStudioDesign, saveStudioDesignCopy } from "@/lib/actions/content-emails";
import { aiAssist, type AiAssistMode } from "@/lib/actions/ai-assist";
import type { StudioDesignInput } from "@/lib/content-studio/email-types";

// AI Content Studio → Emails → the drag-and-drop email builder.
// The builder itself is a self-contained page (public/builder/email-builder.html,
// design: public/zz-email-builder.html) shown full screen in a frame. This
// component is its link to the app: it hands it the template and brand, and does
// the saving and the AI writing for it with the signed-in session. Messages are
// only taken from that frame, on this site's own origin.

export interface EmailEditorFrameProps {
  template: { id: string; name: string; subject: string; body: string; design: unknown; updated: boolean };
  brand: { name: string; address: string; email: string };
  aiEnabled: boolean;
  /** Where Back goes (the Emails page, agency-aware). */
  backHref: string;
}

type FromBuilder = { src?: string; type?: string; req?: number; mode?: string; dirty?: boolean; payload?: StudioDesignInput; kind?: string; block?: string; text?: string; subject?: string; context?: string };

/** Three versions of a piece of email copy: shorter, friendlier, Hinglish. */
async function rewrite(text: string, block: string, context: string) {
  const field = block === "heading" ? "Email heading" : "Email paragraph";
  const variants: [string, AiAssistMode, string][] = text
    ? [
        ["Shorter", "shorten", ""],
        ["Friendlier", "friendly", ""],
        ["Hinglish", "improve", "Rewrite it in Hinglish (Hindi in Roman script mixed with English). Keep the meaning and any {{placeholders}}."],
      ]
    : [
        ["Idea 1", "write", "Write it short and punchy."],
        ["Idea 2", "write", "Write it warm and friendly."],
        ["Idea 3", "write", "Write it in Hinglish (Hindi in Roman script mixed with English)."],
      ];
  const results = await Promise.all(
    variants.map(([, mode, instruction]) => aiAssist({ mode, instruction, field, current: text, context, maxLength: block === "heading" ? 90 : 600 })),
  );
  const items = results.flatMap((r, i) => ("text" in r && r.text.trim() ? [{ label: variants[i][0], text: r.text.trim() }] : []));
  const firstError = results.find((r): r is { error: string } => "error" in r);
  return items.length ? { items } : { error: firstError?.error ?? "AI didn't suggest anything. Try again." };
}

/** Four subject-line ideas for the email. */
async function subjects(subject: string, context: string) {
  const res = await aiAssist({
    mode: "write",
    field: "Email subject line",
    instruction: "Write 4 different subject lines for this marketing email, one per line, each under 60 characters. You may use {{first_name}} in some. No numbering, no quotes.",
    current: subject,
    context: context.slice(0, 1500),
    maxLength: 400,
  });
  if ("error" in res) return { error: res.error };
  const items = res.text
    .split("\n")
    .map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "").replace(/^["“”']+|["“”']+$/g, "").trim())
    .filter((l) => l.length >= 3)
    .slice(0, 4)
    .map((text) => ({ label: "", text }));
  return items.length ? { items } : { error: "No ideas this time. Try again." };
}

export function EmailEditorFrame({ template, brand, aiEnabled, backHref }: EmailEditorFrameProps) {
  const router = useRouter();
  const frame = useRef<HTMLIFrameElement>(null);
  const [confirm, confirmUi] = useConfirm();
  const initRef = useRef({ template, brand, aiEnabled });

  useEffect(() => {
    const win = () => frame.current?.contentWindow ?? null;
    const reply = (req: number | undefined, data: Record<string, unknown>) => win()?.postMessage({ src: "email-app", req, ...data }, window.location.origin);
    const sendInit = () => {
      const theme = document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark";
      const { template: t, brand: b, aiEnabled: ai } = initRef.current;
      win()?.postMessage({ src: "email-app", type: "init", template: t, brand: b, ai, theme }, window.location.origin);
    };

    const onMessage = async (e: MessageEvent<FromBuilder>) => {
      // Only our own builder frame, on our own origin.
      if (e.origin !== window.location.origin || e.source !== win() || e.data?.src !== "email-builder") return;
      const d = e.data;
      if (d.type === "ready") return sendInit();
      if (d.type === "back") {
        if (d.dirty && !(await confirm({ title: "Leave without saving?", message: "Your latest changes to this email aren't saved yet.", confirmLabel: "Leave", tone: "danger" }))) return;
        router.push(backHref);
        return;
      }
      if (d.type === "save" && d.payload) {
        const res = d.mode === "copy" ? await saveStudioDesignCopy(d.payload) : await saveStudioDesign(initRef.current.template.id, d.payload);
        if ("error" in res) return reply(d.req, { error: res.error });
        router.refresh();
        return reply(d.req, { ok: true, name: res.template.name });
      }
      if (d.type === "ai") {
        if (!initRef.current.aiEnabled) return reply(d.req, { error: "AI isn't switched on for this platform yet." });
        try {
          const res = d.kind === "subjects" ? await subjects(String(d.subject ?? ""), String(d.context ?? "")) : await rewrite(String(d.text ?? ""), String(d.block ?? "text"), String(d.context ?? ""));
          return reply(d.req, res);
        } catch {
          return reply(d.req, { error: "AI couldn't answer this time. Please try again." });
        }
      }
    };

    window.addEventListener("message", onMessage);
    // The builder may have said "ready" before this page hydrated; it ignores a second init.
    const f = frame.current;
    if (f?.contentDocument?.readyState === "complete") sendInit();
    f?.addEventListener("load", sendInit);
    return () => {
      window.removeEventListener("message", onMessage);
      f?.removeEventListener("load", sendInit);
    };
  }, [backHref, confirm, router]);

  return (
    <div className="email-editor-frame">
      <iframe ref={frame} src="/builder/email-builder.html" title={`Email builder: ${template.name}`} />
      {confirmUi}
    </div>
  );
}
