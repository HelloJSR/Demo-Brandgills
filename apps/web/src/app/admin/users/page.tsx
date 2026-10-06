import { AdminUsersView, type UsersSearch } from "@/components/admin/AdminUsersView";

export default async function AdminUsersPage({ searchParams }: { searchParams: Promise<UsersSearch> }) {
  return <AdminUsersView scope="all" params={await searchParams} basePath="/admin/users" />;
}
