import "./proto.css";
import { PlatformFeeProto } from "./PlatformFeeProto";

// Temporary prototype: how the platform fee is charged to brands and creators. Sample data only; nothing is saved.
export default function Page() {
  return (
    <div id="app" className="shell-console shell-admin">
      <div style={{ flex: 1, minWidth: 0, padding: 24, background: "var(--color-background)", minHeight: "100vh" }}>
        <PlatformFeeProto />
      </div>
    </div>
  );
}
