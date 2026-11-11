import "./proto.css";
import { PricingProto } from "./PricingProto";

// Temporary prototype: Admin → Credits & Commission, redesigned. Sample data only; nothing is saved.
export default function Page() {
  return (
    <div id="app" className="shell-console shell-admin">
      <div style={{ flex: 1, minWidth: 0, padding: 24, background: "var(--color-background)", minHeight: "100vh" }}>
        <PricingProto />
      </div>
    </div>
  );
}
