import "./proto.css";
import { AccessProto } from "./AccessProto";

// Temporary prototype: Admin → Access Control portal cards, redesigned. Sample data only; nothing is saved.
export default function Page() {
  return (
    <div id="app" className="shell-console shell-admin">
      <div style={{ flex: 1, minWidth: 0, padding: 24, background: "var(--color-background)", minHeight: "100vh" }}>
        <AccessProto />
      </div>
    </div>
  );
}
