import { COLLAB_STAGE_LABEL, type CollabStage } from "@brandgills/shared";
import { Icon } from "@/components/icons/Icon";

// The collaboration's steps from the signed agreement to the end:
// agreement, the brand's payment, content, approval, payout, done.
// A step shows its "waiting" name while it's the current one (e.g. "Awaiting Payment").

interface Step {
  done: string;
  waiting: string;
}

function stepsFor(paid: boolean): Step[] {
  return [
    { done: "Agreement Signed", waiting: "Agreement" },
    paid ? { done: "Payment Secured", waiting: "Awaiting Payment" } : { done: "Ready to Start", waiting: "Awaiting Start" },
    { done: "Content Submitted", waiting: "Content Due" },
    { done: "Approved", waiting: "Awaiting Approval" },
    paid ? { done: "Payout Released", waiting: "Payout" } : { done: "Exchange Done", waiting: "Exchange" },
    { done: "Completed", waiting: "Completion" },
  ];
}

/** Which step is current for a stage (6 = everything done). */
function currentStep(stage: CollabStage): number {
  switch (stage) {
    case "invitation":
    case "application":
    case "negotiation":
    case "agreement":
      return 0;
    case "scheduling":
      return 1;
    case "escrow_funded":
    case "content_creation":
      return 2;
    case "content_submission":
    case "review":
    case "revision":
      return 3;
    case "approval":
      return 4;
    case "payment":
      return 5;
    case "completion":
    case "rating":
      return 6;
    default:
      return 0;
  }
}

export function StageTimeline({ stage, paid = true }: { stage: CollabStage; paid?: boolean }) {
  if (stage === "declined" || stage === "cancelled") {
    return (
      <div className="badge badge-danger" style={{ display: "inline-flex" }}>
        {COLLAB_STAGE_LABEL[stage]}
      </div>
    );
  }

  const steps = stepsFor(paid);
  const current = currentStep(stage);
  return (
    <div className="stage-timeline">
      {steps.map((s, i) => {
        const done = i < current;
        const active = i === current;
        return (
          <div className={`stage-step${done ? " done" : ""}${active ? " active" : ""}`} key={s.done}>
            <div className="stage-dot">{done ? <Icon name="check" size={11} /> : i + 1}</div>
            <div className="stage-label">{active ? s.waiting : s.done}</div>
            {i < steps.length - 1 && <div className="stage-line" />}
          </div>
        );
      })}
    </div>
  );
}
