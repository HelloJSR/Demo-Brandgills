import { SupportListPage } from "@/components/support/SupportPages";

export default function BrandSupportPage({ searchParams }: { searchParams: Promise<{ collab?: string; category?: string; subject?: string }> }) {
  return <SupportListPage searchParams={searchParams} />;
}
