import type { ReactNode } from "react";

export function AuthShell({ wide, children }: { wide?: boolean; children: ReactNode }) {
  return (
    <div className="auth-wrap">
      <div className={`auth-card${wide ? " wide" : ""}`}>
        <AuthLogo />
        {children}
      </div>
    </div>
  );
}

export function AuthLogo() {
  return (
    <>
      <div className="auth-logo">
        <div className="mark">BG</div>
        <div className="name">
          BrandGills<span>.</span>
        </div>
      </div>
      <div className="auth-tagline">AI Powered Marketing Platform</div>
    </>
  );
}
