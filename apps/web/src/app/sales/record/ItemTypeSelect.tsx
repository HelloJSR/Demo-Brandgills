"use client";

import { useState } from "react";
import { OtherDetailField } from "@/components/ui/OtherDetailField";

// "Type" of a reported sale; choosing Other asks what it was.
export function ItemTypeSelect() {
  const [kind, setKind] = useState("onsite_service");
  return (
    <div className="field">
      <label htmlFor="item_type">Type</label>
      <select id="item_type" name="item_type" value={kind} onChange={(e) => setKind(e.target.value)}>
        <option value="onsite_service">On-site service</option>
        <option value="other">Other</option>
      </select>
      <OtherDetailField show={kind === "other"} name="item_type_other" label="What was sold?" placeholder="e.g. Brand workshop, Photoshoot add-on" />
    </div>
  );
}
