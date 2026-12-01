import type { ReactNode } from "react";
import "../content-studio.css";
import "../studio.css";
import "../content-studio-emails.css";
import "../email-suite.css";
import "../whatsapp-suite.css";
import { StudioShell } from "@/components/content-studio/StudioShell";

// Local preview of the AI Content Studio (shell + pages) with sample data; the real
// pages live at /brand/ai-studio and need a signed-in brand. Saving needs a session,
// so changes answer with an error here. Never served on the live site (proxy.ts).
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <div className="hm" style={{ padding: "24px 28px", background: "var(--color-background)", minHeight: "100vh", color: "var(--color-text)" }}>
      <StudioShell basePath="/zz-content-studio" counts={{ calendar: 14, emails: 3, messaging: 3 }} canCreate>
        {children}
      </StudioShell>
    </div>
  );
}
