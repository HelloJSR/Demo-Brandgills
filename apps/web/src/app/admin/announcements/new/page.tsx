import { AdminFormPage } from "@/components/admin/AdminFormPage";
import { AnnouncementForm } from "@/components/announcements/AnnouncementForm";

export default function NewAnnouncementPage() {
  return (
    <AdminFormPage
      backHref="/admin/announcements"
      backLabel="Announcements"
      title="New announcement"
      description="Shows as a banner in the Creator & Brand portals — news, events, promotions or maintenance notices."
      icon="marketing"
    >
      <div className="adm-form-body adm-ann-body">
        <AnnouncementForm />
      </div>
    </AdminFormPage>
  );
}
