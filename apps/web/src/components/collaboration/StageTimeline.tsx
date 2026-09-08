import { COLLAB_STAGE_LABEL, COLLAB_STAGE_SEQUENCE, type CollabStage } from "@brandgills/shared";
import { Icon } from "@/components/icons/Icon";

export function StageTimeline({ stage }: { stage: CollabStage }) {
  if (stage === "declined" || stage === "cancelled") {
    return (
      <div className="badge badge-danger" style={{ display: "inline-flex" }}>
        {COLLAB_STAGE_LABEL[stage]}
      </div>
    );
  }

  const currentIndex = COLLAB_STAGE_SEQUENCE.indexOf(stage);

  return (
    <div className="stage-timeline">
      {COLLAB_STAGE_SEQUENCE.map((s, i) => {
        const done = currentIndex >= 0 && i < currentIndex;
        const active = i === currentIndex;
        return (
          <div className={`stage-step${done ? " done" : ""}${active ? " active" : ""}`} key={s}>
            <div className="stage-dot">{done ? <Icon name="check" size={11} /> : i + 1}</div>
            <div className="stage-label">{COLLAB_STAGE_LABEL[s]}</div>
            {i < COLLAB_STAGE_SEQUENCE.length - 1 && <div className="stage-line" />}
          </div>
        );
      })}
    </div>
  );
}
