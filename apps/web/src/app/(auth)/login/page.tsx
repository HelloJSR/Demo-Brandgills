import { LoginScreen } from "@/components/auth/LoginScreen";
import { GOOGLE_LOGIN_NOTICES } from "@/lib/google-login";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ google?: string }> }) {
  const { google } = await searchParams;
  return <LoginScreen notice={google ? GOOGLE_LOGIN_NOTICES[google] : undefined} noticeOk={google === "created"} />;
}
