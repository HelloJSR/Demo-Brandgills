import { AppShell } from "@/components/shell/AppShell";

// Local preview of the brand sidebar with the membership plan card. Never pushed.
export default function ZzSidebarPlanPage() {
  return (
    <AppShell role="brand" name="Demo Brand" walletBalance={0} credits={2000} plan={{ name: "Startup Plan", daysLeft: 30 }} notifications={[]}>
      <div style={{ padding: 24 }}>Sidebar preview</div>
    </AppShell>
  );
}
