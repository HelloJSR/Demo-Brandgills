import type { ReactNode } from "react";

// Auth screens are dark-only by design (see globals.css) — force it here so
// a light theme saved from a previous logged-in session (data-theme lives on
// <html>, set before first paint by the root layout's script) never leaks
// into login/register/etc. Runs before hydration, so no flash of light mode.
const AUTH_THEME_SCRIPT = `
try { document.documentElement.removeAttribute("data-theme"); } catch (e) {}
`;

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: AUTH_THEME_SCRIPT }} />
      {children}
    </>
  );
}
