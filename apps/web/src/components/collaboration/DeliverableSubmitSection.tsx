"use client";

import { useState } from "react";
import { DeliverableSubmitBox, type ExistingDeliverable } from "@/components/collaboration/DeliverableSubmitBox";
import { Icon } from "@/components/icons/Icon";

/** One box per deliverable type — the ones already agreed in the contract
 *  (pre-filled, type locked) plus any extra ones the creator adds. Each
 *  box submits independently, so the other boxes stay exactly as they
 *  were when one gets submitted. */
export function DeliverableSubmitSection({
  collaborationId,
  expectedTypes,
  existingDeliverables,
}: {
  collaborationId: string;
  expectedTypes: string[];
  existingDeliverables: { type: string; status: string; submission_url: string | null; feedback: string | null; updated_at: string }[];
}) {
  const [extraTypes, setExtraTypes] = useState<string[]>([]);

  const existingByType = new Map(existingDeliverables.map((d) => [d.type, d]));
  // A submitted type not on the original list (e.g. added via "Add
  // Another" in an earlier visit, before a reload reset extraTypes) still
  // gets its own fixed box — excluded here only while it's still being
  // tracked live in extraTypes, so it isn't shown twice.
  const extraSubmittedTypes = existingDeliverables.map((d) => d.type).filter((t) => !expectedTypes.includes(t) && !extraTypes.includes(t));
  const fixedTypes = Array.from(new Set([...expectedTypes, ...extraSubmittedTypes]));

  function addExtra() {
    setExtraTypes((prev) => [...prev, ""]);
  }
  function removeExtra(i: number) {
    setExtraTypes((prev) => prev.filter((_, idx) => idx !== i));
  }
  function updateExtra(i: number, value: string) {
    setExtraTypes((prev) => prev.map((t, idx) => (idx === i ? value : t)));
  }

  return (
    <div>
      {fixedTypes.map((t) => (
        <DeliverableSubmitBox key={t} collaborationId={collaborationId} type={t} editableType={false} existing={existingByType.get(t) ?? null} />
      ))}
      {extraTypes.map((t, i) => (
        <DeliverableSubmitBox
          key={`extra-${i}`}
          collaborationId={collaborationId}
          type={t}
          editableType
          onTypeChange={(v) => updateExtra(i, v)}
          existing={(t ? existingByType.get(t) : undefined) ?? null}
          onRemove={() => removeExtra(i)}
        />
      ))}
      <button type="button" className="btn btn-secondary btn-sm deliverable-add-btn" onClick={addExtra}>
        <Icon name="plus" size={13} /> Add Another Deliverable
      </button>
    </div>
  );
}

export type { ExistingDeliverable };
