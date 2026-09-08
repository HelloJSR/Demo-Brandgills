import { COLLAB_STAGE_LABEL, type CollabStage } from "@brandgills/shared";

const STAGE_TONE: Record<string, "success" | "warning" | "danger" | "info" | "neutral" | "gold"> = {
  invitation: "info",
  agreement: "warning",
  scheduling: "warning",
  escrow_funded: "gold",
  content_submission: "info",
  review: "info",
  revision: "warning",
  approval: "gold",
  payment: "success",
  completion: "success",
  rating: "success",
  declined: "danger",
  cancelled: "danger",
};

export function StageBadge({ stage }: { stage: CollabStage }) {
  const tone = STAGE_TONE[stage] ?? "neutral";
  return <span className={`badge badge-${tone}`}>{COLLAB_STAGE_LABEL[stage]}</span>;
}
