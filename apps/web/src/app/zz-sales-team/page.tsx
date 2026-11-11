import "./proto.css";
import "./agent-form.css";
import { SalesTeamProto } from "./SalesTeamProto";

// Temporary prototype — Sales "Add sales agent" + team hierarchy.
export default function Page() {
  return (
    <div id="app" className="shell-console">
      <div style={{ flex: 1, minWidth: 0, padding: 24, background: "var(--color-background)", minHeight: "100vh" }}>
        <SalesTeamProto />
      </div>
    </div>
  );
}
