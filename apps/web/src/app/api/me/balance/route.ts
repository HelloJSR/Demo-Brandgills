import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

// The signed-in person's credits and wallet balance, for the top bar to stay
// live after anything that spends or adds credits. `id` is the account whose
// balance the top bar shows: the person themself, or a brand workspace they
// are an active member of.
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: NO_STORE });

  const wanted = new URL(request.url).searchParams.get("id") ?? user.id;
  if (!/^[0-9a-f-]{36}$/i.test(wanted)) return NextResponse.json({ error: "bad id" }, { status: 400, headers: NO_STORE });

  const admin = createAdminClient();
  if (wanted !== user.id) {
    const { data: member } = await admin.from("workspace_members").select("member_id").eq("workspace_id", wanted).eq("member_id", user.id).eq("status", "active").maybeSingle();
    if (!member) return NextResponse.json({ error: "forbidden" }, { status: 403, headers: NO_STORE });
  }

  const { data } = await admin.from("profiles").select("credits, wallet_balance").eq("id", wanted).maybeSingle();
  if (!data) return NextResponse.json({ error: "not found" }, { status: 404, headers: NO_STORE });
  return NextResponse.json({ credits: data.credits ?? 0, wallet: Number(data.wallet_balance ?? 0) }, { headers: NO_STORE });
}
