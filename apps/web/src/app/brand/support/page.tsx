import { SupportListPage } from "@/components/support/SupportPages";

export default function BrandSupportPage({ searchParams }: { searchParams: Promise<{ collab?: string; category?: string; subject?: string; status?: string }> }) {
  return <SupportListPage searchParams={searchParams} />;
}
