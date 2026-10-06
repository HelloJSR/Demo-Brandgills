import { COLLAB_STAGE_LABEL, COLLAB_STAGE_SEQUENCE, type CollabStage } from "@brandgills/shared";
import { Icon } from "@/components/icons/Icon";

// The deliverables timeline starts at content submission — everything before
// it (invitation, agreement, escrow) is already behind the collaboration once
// it shows up here.
const START: CollabStage = "content_submission";
const STEPS = COLLAB_STAGE_SEQUENCE.slice(COLLAB_STAGE_SEQUENCE.indexOf(START));

// Stages that aren't a step themselves sit on the nearest step.
const STEP_FOR: Partial<Record<CollabStage, CollabStage>> = {
  content_creation: "content_submission",
  review: "content_submission",
  revision: "content_submission",
  rating: "completion",
};

export function StageTimeline({ stage }: { stage: CollabStage }) {
  if (stage === "declined" || stage === "cancelled") {
    return (
      <div className="badge badge-danger" style={{ display: "inline-flex" }}>
        {COLLAB_STAGE_LABEL[stage]}
      </div>
    );
  }

  // Before submission starts, the first step is the one up next.
  const fullIndex = COLLAB_STAGE_SEQUENCE.indexOf(STEP_FOR[stage] ?? stage);
  const startIndex = COLLAB_STAGE_SEQUENCE.indexOf(START);
  const currentIndex = Math.max(0, (fullIndex >= 0 ? fullIndex : startIndex) - startIndex);

  return (
    <div className="stage-timeline">
      {STEPS.map((s, i) => {
        const done = i < currentIndex;
        const active = i === currentIndex;
        return (
          <div className={`stage-step${done ? " done" : ""}${active ? " active" : ""}`} key={s}>
            <div className="stage-dot">{done ? <Icon name="check" size={11} /> : i + 1}</div>
            <div className="stage-label">{COLLAB_STAGE_LABEL[s]}</div>
            {i < STEPS.length - 1 && <div className="stage-line" />}
          </div>
        );
      })}
    </div>
  );
}
