import type { Metadata } from "next";
import { LoginScreen } from "@/components/auth/LoginScreen";

export const metadata: Metadata = { title: "Sales Team Login · BrandGills" };

// The Sales Team's own public sign-in page. Sales accounts are created by an
// admin or a team leader, so there is no sign-up link here.
export default function SalesLoginPage() {
  return <LoginScreen variant="sales" />;
}
