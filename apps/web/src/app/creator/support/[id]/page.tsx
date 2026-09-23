import { notFound } from "next/navigation";
import { SupportTicketPage } from "@/components/support/SupportPages";
import { isUuid } from "@/lib/admin/data";

export default async function CreatorSupportTicketPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  return <SupportTicketPage ticketId={id} />;
}
