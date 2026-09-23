import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { AdminFormPage } from "@/components/admin/AdminFormPage";
import { AnnouncementForm } from "@/components/announcements/AnnouncementForm";
import { StatusBadge } from "@/components/admin/AdminUi";
import { isUuid } from "@/lib/admin/data";
import { announcementStatus } from "@/lib/announcements";
import { fmtDateTime, nowMs } from "@/lib/format";
import type { Announcement } from "@brandgills/shared";

const STATUS_META = {
  live: { label: "Live", tone: "success" },
  scheduled: { label: "Scheduled", tone: "info" },
  ended: { label: "Ended", tone: "neutral" },
  hidden: { label: "Hidden", tone: "neutral" },
} as const;

export default async function EditAnnouncementPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const supabase = await createClient();
  const { data } = await supabase.from("announcements").select("*").eq("id", id).maybeSingle();
  if (!data) notFound();
  const a = data as Announcement;
  const status = STATUS_META[announcementStatus(a, nowMs())];

  return (
    <AdminFormPage
      backHref="/admin/announcements"
      backLabel="Announcements"
      title="Edit announcement"
      description={a.title}
      icon="marketing"
      meta={
        <>
          <StatusBadge tone={status.tone}>{status.label}</StatusBadge>
          <span>Published {fmtDateTime(a.starts_at)}</span>
        </>
      }
    >
      <div className="adm-form-body adm-ann-body">
        <AnnouncementForm announcement={a} />
      </div>
    </AdminFormPage>
  );
}
