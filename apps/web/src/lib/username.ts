import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { USERNAME_MAX, USERNAME_MIN, cleanUsername } from "@/lib/username-rules";

// A username is unique for everyone, whatever the capital letters, and made of
// lowercase letters and numbers only. Older accounts may have it stored with a
// leading "@", so a name counts as taken if either form exists.

export type UsernameCheck = { ok: true; username: string } | { ok: false; error: string; suggestions: string[] };

/** The people (other than `excludeId`) that already hold any of these names, as plain lowercase names. */
async function takenAmong(names: string[], excludeId?: string): Promise<Set<string>> {
  if (names.length === 0) return new Set();
  const forms = names.flatMap((n) => [n, `@${n}`]);
  const { data } = await createAdminClient().from("profiles").select("id, username").in("username", forms).limit(200);
  const taken = new Set<string>();
  for (const p of (data ?? []) as { id: string; username: string | null }[]) {
    if (p.id !== excludeId && p.username) taken.add(p.username.replace(/^@/, "").toLowerCase());
  }
  // Names saved with capital letters: compare those too, one by one (rare, small set).
  const { data: mixed } = await createAdminClient()
    .from("profiles")
    .select("id, username")
    .or(names.map((n) => `username.ilike.${n}`).join(","))
    .limit(200);
  for (const p of (mixed ?? []) as { id: string; username: string | null }[]) {
    if (p.id !== excludeId && p.username) taken.add(p.username.replace(/^@/, "").toLowerCase());
  }
  return taken;
}

export async function isUsernameTaken(username: string, excludeId?: string): Promise<boolean> {
  return (await takenAmong([username], excludeId)).has(username.toLowerCase());
}

/** Free names close to the one asked for: the same name with a number or a short word after it. */
export async function suggestUsernames(base: string, count = 3): Promise<string[]> {
  const stem = (base || "user").slice(0, USERNAME_MAX - 4);
  const rand = (digits: number) => String(Math.floor(Math.random() * 10 ** digits)).padStart(digits, "0");
  const candidates = Array.from(new Set([`${stem}1`, `${stem}${rand(2)}`, `${stem}official`.slice(0, USERNAME_MAX), `${stem}${rand(3)}`, `${stem}hq`, `${stem}${new Date().getFullYear() % 100}`, `${stem}${rand(2)}x`]));
  const taken = await takenAmong(candidates);
  return candidates.filter((c) => c.length >= USERNAME_MIN && c.length <= USERNAME_MAX && !taken.has(c)).slice(0, count);
}

/** Checks a typed username: right shape, and nobody else has it. */
export async function checkUsername(raw: string, excludeId?: string): Promise<UsernameCheck> {
  const text = raw.trim().replace(/^@/, "");
  if (!text) return { ok: false, error: "Enter a username.", suggestions: [] };
  const username = cleanUsername(text);
  if (username !== text.toLowerCase()) {
    const usable = username.length >= USERNAME_MIN && username.length <= USERNAME_MAX && !(await isUsernameTaken(username, excludeId));
    return { ok: false, error: "Use only letters and numbers: no spaces, dots, underscores or other symbols.", suggestions: usable ? [username] : [] };
  }
  if (username.length < USERNAME_MIN) return { ok: false, error: `A username needs at least ${USERNAME_MIN} letters or numbers.`, suggestions: [] };
  if (username.length > USERNAME_MAX) return { ok: false, error: `A username can have at most ${USERNAME_MAX} letters or numbers.`, suggestions: [] };
  if (await isUsernameTaken(username, excludeId)) {
    return { ok: false, error: "This username already exists.", suggestions: await suggestUsernames(username) };
  }
  return { ok: true, username };
}
