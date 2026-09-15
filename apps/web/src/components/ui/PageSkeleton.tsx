export function PageSkeleton() {
  return (
    <div>
      <div className="skeleton sk-row" style={{ width: 220, height: 24, marginBottom: 24 }} />
      <div className="grid grid-4 gap-16 mb-16">
        <div className="skeleton sk-card" />
        <div className="skeleton sk-card" />
        <div className="skeleton sk-card" />
        <div className="skeleton sk-card" />
      </div>
      <div className="skeleton sk-card" style={{ height: 320 }} />
    </div>
  );
}
