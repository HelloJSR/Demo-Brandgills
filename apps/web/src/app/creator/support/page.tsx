import { SupportListPage } from "@/components/support/SupportPages";

export default function CreatorSupportPage({ searchParams }: { searchParams: Promise<{ collab?: string; category?: string; subject?: string }> }) {
  return <SupportListPage searchParams={searchParams} />;
}
