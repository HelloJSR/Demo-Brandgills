import { redirect } from "next/navigation";

// The admin bell shows live work queues rather than stored notifications;
// its "View all" link lands on the dashboard's Needs Attention list.
export default function AdminNotificationsPage() {
  redirect("/admin/dashboard");
}
