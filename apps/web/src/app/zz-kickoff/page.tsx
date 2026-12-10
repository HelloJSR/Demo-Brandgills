/* eslint-disable react-hooks/purity -- a local preview page; sample times are relative to now */
import { KickoffPanel } from "@/components/chat/KickoffPanel";
import { addDaysIso, todayIst, visitDue, productDue, type KickoffState } from "@/lib/kickoff";

// Local preview of the deal chat's visit / product card in each state (sample data; the buttons call the real actions).

const base: KickoffState = {
  kind: "visit",
  days: 3,
  place: "Brew & Co, Linking Road, Bandra West, Mumbai",
  dates: [],
  weekdays: [],
  rangeFrom: null,
  rangeTo: null,
  slots: [{ days: ["Mon", "Tue", "Wed", "Thu", "Fri"], from: "11:00", to: "17:00" }, { days: ["Sat", "Sun"], from: "10:00", to: "14:00" }],
  visitOn: null,
  visitConfirmedAt: null,
  shippedAt: null,
  tracking: null,
  receivedAt: null,
  clockStartedAt: null,
  dueAt: null, service: null,
};

export default function KickoffPreview() {
  const t = todayIst();
  const dates = [addDaysIso(t, 2), addDaysIso(t, 3), addDaysIso(t, 10)];
  const v = visitDue(dates[0], 3);
  const shipped = new Date(Date.now() - 2 * 86_400_000).toISOString();
  const received = new Date(Date.now() - 5 * 3600_000).toISOString();
  const cases: { title: string; role: "creator" | "brand"; k: KickoffState }[] = [
    { title: "Visit: creator picks a day", role: "creator", k: { ...base, dates } },
    { title: "Visit: brand waits", role: "brand", k: { ...base, dates } },
    { title: "Visit confirmed (creator)", role: "creator", k: { ...base, dates, visitOn: dates[0], clockStartedAt: v.startedAt, dueAt: v.dueAt } },
    { title: "Weekly campaign: creator picks any open day", role: "creator", k: { ...base, weekdays: ["Sat", "Sun"], rangeFrom: t, rangeTo: addDaysIso(t, 30), slots: [{ days: ["Sat", "Sun"], from: "10:00", to: "14:00" }] } },
    { title: "Event (one day)", role: "creator", k: { ...base, kind: "event", dates: [dates[1]], place: "Phoenix Mall atrium, Kurla" } },
    { title: "Product: brand marks shipped", role: "brand", k: { ...base, kind: "product", place: null } },
    { title: "Product: creator, shipped", role: "creator", k: { ...base, kind: "product", place: null, shippedAt: shipped, tracking: "Delhivery 1234 5678 90" } },
    { title: "Product: received, clock running (brand)", role: "brand", k: { ...base, kind: "product", place: null, shippedAt: shipped, receivedAt: received, clockStartedAt: received, dueAt: productDue(received, 3) } },
  ];
  return (
    <div id="app" className="shell-console portal-creator" style={{ minHeight: "100vh", flexShrink: 0, background: "var(--color-background)", color: "var(--color-text)" }}>
    <div style={{ maxWidth: 820, margin: "0 auto", padding: "24px 16px", display: "grid", gap: 18 }}>
      <h1 style={{ fontSize: 20 }}>Deal chat: visit / product card (preview)</h1>
      {cases.map((c) => (
        <div key={c.title} style={{ border: "1px dashed var(--color-border)", borderRadius: 6, paddingBottom: 10 }}>
          <div style={{ padding: "8px 20px 0", fontSize: 12, color: "var(--color-text-secondary)" }}>
            {c.title} · seen by the {c.role}
          </div>
          <KickoffPanel kickoff={c.k} stage="content_creation" viewerRole={c.role} partnerName={c.role === "brand" ? "Aanya Mehta" : "Brew & Co"} collaborationId="preview" />
        </div>
      ))}
    </div>
    </div>
  );
}
