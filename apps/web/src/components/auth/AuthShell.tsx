import type { ReactNode } from "react";
import { AuthFloaties } from "./AuthFloaties";
import { BrandLogo } from "@/components/brand/BrandLogo";

export function AuthShell({ wide, children }: { wide?: boolean; children: ReactNode }) {
  return (
    <div className="auth-wrap">
      <AuthFloaties />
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
        <BrandLogo kind="full" tone="onDark" priority />
      </div>
    </>
  );
}
