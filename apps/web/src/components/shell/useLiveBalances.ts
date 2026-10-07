"use client";

import { useEffect, useRef, useState } from "react";

export interface Balances {
  credits: number;
  wallet: number;
}

/**
 * Keeps the top bar's credits / wallet numbers current without a page reload.
 * It re-reads the balance right after any server action finishes (spending or
 * adding credits happens inside one), when the tab regains focus, and every
 * 30 seconds as a safety net. `initial` (from the server render) always wins
 * when a fresh page render brings new numbers.
 */
export function useLiveBalances(profileId: string | undefined, initial: Balances): Balances & { bumped: boolean } {
  const [live, setLive] = useState<Balances>(initial);
  const [bumped, setBumped] = useState(false);
  const last = useRef<Balances>(initial);

  // A new server render (navigation, router.refresh) hands in fresh numbers.
  useEffect(() => {
    setLive(initial);
    last.current = initial;
  }, [initial.credits, initial.wallet]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!profileId) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let alive = true;

    async function refresh() {
      try {
        const res = await originalFetch(`/api/me/balance?id=${profileId}`, { cache: "no-store" });
        if (!res.ok || !alive) return;
        const next = (await res.json()) as Balances;
        if (typeof next.credits !== "number") return;
        if (next.credits !== last.current.credits || next.wallet !== last.current.wallet) {
          if (next.credits !== last.current.credits) {
            setBumped(true);
            setTimeout(() => alive && setBumped(false), 900);
          }
          last.current = next;
          setLive(next);
        }
      } catch {
        /* offline — the next check will catch up */
      }
    }
    const soon = () => {
      clearTimeout(timer);
      timer = setTimeout(refresh, 350);
    };

    // Every server action is a POST carrying a Next-Action header: look again when one finishes.
    const originalFetch = window.fetch.bind(window);
    const patched: typeof window.fetch = async (input, init) => {
      const res = await originalFetch(input, init);
      try {
        const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
        const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
        if (method === "POST" && headers.has("next-action")) soon();
      } catch {
        /* ignore */
      }
      return res;
    };
    window.fetch = patched;

    const onVisible = () => document.visibilityState === "visible" && soon();
    window.addEventListener("focus", soon);
    document.addEventListener("visibilitychange", onVisible);
    const poll = setInterval(refresh, 30_000);

    return () => {
      alive = false;
      clearTimeout(timer);
      clearInterval(poll);
      window.removeEventListener("focus", soon);
      document.removeEventListener("visibilitychange", onVisible);
      if (window.fetch === patched) window.fetch = originalFetch;
    };
  }, [profileId]);

  return { ...live, bumped };
}
