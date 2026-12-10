import { Icon } from "@/components/icons/Icon";

// Local-only check (never pushed): the payment result over full-screen chat.
export default function Page() {
  return (
    <div id="app" className="app-focus">
      <main className="content">
        <div className="stripe-return err" role="status">
          <Icon name="info" size={16} />
          <span>Payment cancelled — nothing was charged.</span>
        </div>
        <div className="chat-focus-page">
          <div className="chat-shell" style={{ border: "1px solid var(--color-border)", display: "grid", placeItems: "center" }}>CHAT IS VISIBLE</div>
        </div>
      </main>
    </div>
  );
}
