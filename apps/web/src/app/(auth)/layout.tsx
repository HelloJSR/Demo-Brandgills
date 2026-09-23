import type { ReactNode } from "react";

// Auth screens follow the same theme as the rest of the app (set before
// first paint by the root layout's script — light by default). Light mode
// gets its own white-and-gold treatment in auth-light.css; dark keeps the
// original black-and-gold look.
export default function AuthLayout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
