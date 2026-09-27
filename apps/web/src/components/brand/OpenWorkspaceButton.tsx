import { Icon } from "@/components/icons/Icon";

/** Switches into a workspace (e.g. an agency's client brand) and opens its dashboard. */
export function OpenWorkspaceButton({ workspaceId, label = "Open" }: { workspaceId: string; label?: string }) {
  return (
    <a className="btn btn-gold btn-sm" href={`/api/workspace/switch?to=${encodeURIComponent(workspaceId)}`}>
      <Icon name="arrowRight" size={13} /> {label}
    </a>
  );
}
