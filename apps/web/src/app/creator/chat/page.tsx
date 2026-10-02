import { Icon } from "@/components/icons/Icon";

export default function CreatorChatIndexPage() {
  return (
    <div className="chat-empty">
      <div className="empty-state">
        <div className="es-icon">
          <Icon name="chatDouble" size={26} />
        </div>
        <h3>Select a conversation</h3>
        <p>Pick a collaboration on the left to see the full chat and collaboration context.</p>
      </div>
    </div>
  );
}
