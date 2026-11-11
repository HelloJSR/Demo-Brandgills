import { DeliverablesBuilder } from "@/components/creator/DeliverablesBuilder";

// Temporary prototype — Packages & Pricing form with the new Deliverables builder.
export default function Page() {
  return (
    <div id="app" className="portal-creator">
      <div style={{ flex: 1, minWidth: 0, padding: 24, background: "var(--color-background)", minHeight: "100vh" }}>
        <div className="card" style={{ maxWidth: 1180, margin: "0 auto" }}>
          <h3 style={{ marginTop: 0 }}>Add package</h3>
          <form>
            <div className="input-row">
              <div className="field">
                <label htmlFor="name">Package Name</label>
                <input id="name" name="name" type="text" defaultValue="Growth Pack" />
              </div>
              <div className="field">
                <label htmlFor="price">Price (AED)</label>
                <input id="price" name="price" type="number" min="0" defaultValue={1500} />
              </div>
              <div className="field">
                <label htmlFor="turnaround_days">Turnaround (days)</label>
                <input id="turnaround_days" name="turnaround_days" type="number" min="0" defaultValue={5} />
              </div>
            </div>
            <div className="field">
              <label>Deliverables</label>
              <DeliverablesBuilder
                currency="AED"
                suggestedPlatforms={["Instagram", "YouTube"]}
                defaultValue={"Instagram · Reel × 2 (30s)\nInstagram · Story × 3 (3 frames)\nInstagram · Post × 1\nYouTube · YT Shorts × 1 (60s)\nIncludes · Raw files\nIncludes · Brand tag + link"}
                defaultRates={JSON.stringify({ "Instagram|reel": 450, "Instagram|story": 120, "Instagram|post": 250, "YouTube|yt shorts": 400 })}
              />
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
