"use client";

import { useActionState, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { PackageForm } from "@/app/creator/profile/ServicesSection";
import { addService, updateService, type ActionState } from "@/app/creator/profile/actions";
import type { CreatorService } from "@brandgills/shared";

// Add / edit a Services & Packages entry in a popup, right where the creator
// sees it — on their own Media Kit. Uses the same form and server actions as
// Profile → Packages & Pricing, so prices (stored in INR) behave the same.

function Editor({ service, country, onDone }: { service: CreatorService | null; country: string | null; onDone: () => void }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(service ? updateService : addService, undefined);

  // Close once the save succeeds — compared during render, so it lands in the
  // same commit as the action's result.
  const [seen, setSeen] = useState(state);
  if (state !== seen) {
    setSeen(state);
    if (state?.success) onDone();
  }

  return <PackageForm action={action} pending={pending} error={state?.error} defaults={service ?? undefined} onCancel={onDone} submitLabel={service ? "Save Changes" : "Add Package"} country={country} />;
}

export function PackageEditorModal({ open, service, country, onClose }: { open: boolean; service: CreatorService | null; country: string | null; onClose: () => void }) {
  return (
    <Modal open={open} onClose={onClose} title={service ? `Edit “${service.name}”` : "Add a package"} wide>
      {/* keyed so every open starts from a clean form */}
      <Editor key={service?.id ?? "new"} service={service} country={country} onDone={onClose} />
    </Modal>
  );
}
