"use client";

import { useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Icon } from "@/components/icons/Icon";
import { ProfileForm } from "./ProfileForm";
import { PortfolioSection } from "./PortfolioSection";
import { ServicesSection } from "./ServicesSection";
import type { CreatorProfile } from "@brandgills/shared";

interface PortfolioItem {
  id: string;
  brand_name: string;
  campaign_name: string | null;
  platform: string | null;
  result_text: string | null;
}
interface ServiceItem {
  id: string;
  name: string;
  price: number;
  deliverables: string | null;
  turnaround_days: number | null;
}

export function EditProfileModal({
  creatorProfile,
  portfolioItems,
  services,
}: {
  creatorProfile: CreatorProfile | null;
  portfolioItems: PortfolioItem[];
  services: ServiceItem[];
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button type="button" className="btn btn-secondary" onClick={() => setOpen(true)}>
        <Icon name="edit" size={15} /> Edit Profile
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Edit Profile" wide>
        <ProfileForm creatorProfile={creatorProfile} />
        <PortfolioSection items={portfolioItems} />
        <ServicesSection items={services} />
      </Modal>
    </>
  );
}
